import { Hono } from 'hono';
import { z } from 'zod';
import {
  Customer,
  Invoice,
  Payment,
  formatInvoiceNumber,
  getFinancialYear,
  getStateByCode
} from '@tubill/shared';
import { AppContextEnv } from '../config/env';
import { businessMiddleware } from '../middleware/business';
import { recordAuditLog } from '../services/audit.service';
import { calculateGstInvoice } from '../services/gst.service';
import { applyStockMovementTx } from '../services/inventory.service';
import { fail, ok } from '../utils/response';

const itemSchema = z.object({
  productId: z.string().optional(),
  productName: z.string().min(1).max(150),
  hsnCode: z.string().max(12).optional(),
  unit: z.string().min(1).max(20).default('PCS'),
  quantity: z.number().positive(),
  ratePaise: z.number().int().min(0),
  discountPaise: z.number().int().min(0).default(0),
  gstRate: z.number().min(0).max(28).default(0),
  cessRate: z.number().min(0).max(100).default(0)
});

const paymentSplitSchema = z.object({
  mode: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque', 'credit', 'other']),
  amountPaise: z.number().int().min(0),
  reference: z.string().max(100).optional()
});

const invoicePayloadSchema = z.object({
  invoiceType: z
    .enum(['tax_invoice', 'bill_of_supply', 'non_gst', 'credit_note', 'debit_note'])
    .default('tax_invoice'),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  customerId: z.string().optional(),
  customerName: z.string().min(1).max(150).default('Walk-in Customer'),
  customerMobile: z.string().max(20).optional(),
  customerGstin: z.string().max(15).optional(),
  billingAddress: z.string().max(300).optional(),
  shippingAddress: z.string().max(300).optional(),
  placeOfSupplyStateCode: z.string().length(2).optional(),
  reverseCharge: z.boolean().default(false),
  taxInclusive: z.boolean().optional(),
  invoiceDiscountPaise: z.number().int().min(0).default(0),
  items: z.array(itemSchema).min(1),
  paymentSplits: z.array(paymentSplitSchema).default([]),
  notes: z.string().max(500).optional(),
  terms: z.string().max(1000).optional(),
  finalize: z.boolean().default(false),
  idempotencyKey: z.string().max(100).optional(),
  linkedInvoiceId: z.string().optional()
});

interface InvoiceCounterDoc {
  id: string;
  businessId: string;
  financialYear: string;
  prefix: string;
  lastSequence: number;
  updatedAt: string;
}

export const invoicesRoutes = new Hono<AppContextEnv>();
invoicesRoutes.use('*', businessMiddleware);

invoicesRoutes.post('/calculate', async (c) => {
  const business = c.get('business')!;
  const parsed = invoicePayloadSchema
    .pick({
      invoiceType: true,
      placeOfSupplyStateCode: true,
      taxInclusive: true,
      invoiceDiscountPaise: true,
      items: true
    })
    .safeParse(await c.req.json().catch(() => null));

  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid calculation payload', 400, parsed.error.flatten());
  }

  const d = parsed.data;
  const calc = calculateGstInvoice({
    isGstRegistered: business.isGstRegistered,
    invoiceType: d.invoiceType,
    sellerStateCode: business.stateCode,
    placeOfSupplyStateCode: d.placeOfSupplyStateCode || business.stateCode,
    taxInclusive: d.taxInclusive ?? business.defaultTaxInclusive,
    invoiceDiscountPaise: d.invoiceDiscountPaise,
    items: d.items
  });

  return ok(c, calc);
});

invoicesRoutes.get('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const status = c.req.query('status');
  const type = c.req.query('type');

  let list = await db.query<Invoice>('invoices', {
    filters: [{ field: 'businessId', op: '==', value: businessId }],
    orderBy: { field: 'createdAt', direction: 'desc' },
    limit: 200
  });

  if (status) list = list.filter((i) => i.status === status);
  if (type) list = list.filter((i) => i.invoiceType === type);

  return ok(c, list);
});

invoicesRoutes.get('/:id', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const inv = await db.get<Invoice>('invoices', c.req.param('id'));
  if (!inv || inv.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Invoice not found', 404);
  }
  return ok(c, inv);
});

invoicesRoutes.post('/', async (c) => {
  const business = c.get('business')!;
  const businessId = business.id;
  const user = c.get('user');
  const db = c.get('db');

  const body = await c.req.json().catch(() => null);
  const parsed = invoicePayloadSchema.safeParse(body);
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid invoice payload', 400, parsed.error.flatten());
  }

  const d = parsed.data;
  const idempotencyKey = d.idempotencyKey || c.req.header('Idempotency-Key');

  if (idempotencyKey) {
    const existing = await db.query<Invoice>('invoices', {
      filters: [
        { field: 'businessId', op: '==', value: businessId },
        { field: 'idempotencyKey', op: '==', value: idempotencyKey }
      ]
    });
    if (existing.length > 0) {
      return ok(c, existing[0], 'Duplicate request prevented (idempotent)');
    }
  }

  const invoiceDate = d.invoiceDate || new Date().toISOString().slice(0, 10);
  const financialYear = getFinancialYear(invoiceDate, business.financialYearStartMonth);
  const posCode = d.placeOfSupplyStateCode || business.stateCode;
  const posState = getStateByCode(posCode) || { code: business.stateCode, name: business.stateName };
  const effectiveType = business.isGstRegistered ? d.invoiceType : 'non_gst';

  const calc = calculateGstInvoice({
    isGstRegistered: business.isGstRegistered,
    invoiceType: effectiveType,
    sellerStateCode: business.stateCode,
    placeOfSupplyStateCode: posState.code,
    taxInclusive: d.taxInclusive ?? business.defaultTaxInclusive,
    invoiceDiscountPaise: d.invoiceDiscountPaise,
    items: d.items
  });

  const nonCreditPaid = d.paymentSplits
    .filter((s) => s.mode !== 'credit')
    .reduce((sum, s) => sum + s.amountPaise, 0);
  const amountPaidPaise = Math.min(calc.grandTotalPaise, nonCreditPaid);
  const balanceDuePaise = Math.max(0, calc.grandTotalPaise - amountPaidPaise);
  const paymentStatus =
    balanceDuePaise === 0 ? 'paid' : amountPaidPaise > 0 ? 'partial' : 'unpaid';

  const now = new Date().toISOString();
  const invoiceId = crypto.randomUUID();

  const draftInvoice: Invoice = {
    id: invoiceId,
    businessId,
    invoiceType: effectiveType,
    status: 'draft',
    invoiceDate,
    financialYear,
    idempotencyKey,
    sellerSnapshot: {
      businessName: business.businessName,
      gstin: business.gstin,
      address: `${business.address}, ${business.district}, ${business.stateName} - ${business.pinCode}`,
      stateCode: business.stateCode,
      stateName: business.stateName,
      mobile: business.mobile,
      email: business.email,
      logoBase64: business.logoBase64,
      bankDetails: business.bankDetails
    },
    customerId: d.customerId,
    customerName: d.customerName,
    customerMobile: d.customerMobile,
    customerGstin: d.customerGstin?.toUpperCase(),
    billingAddress: d.billingAddress,
    shippingAddress: d.shippingAddress,
    placeOfSupplyStateCode: posState.code,
    placeOfSupplyStateName: posState.name,
    isInterState: calc.isInterState,
    reverseCharge: d.reverseCharge,
    taxInclusive: d.taxInclusive ?? business.defaultTaxInclusive,
    items: calc.items,
    subtotalPaise: calc.subtotalPaise,
    itemDiscountTotalPaise: calc.itemDiscountTotalPaise,
    invoiceDiscountPaise: calc.invoiceDiscountPaise,
    taxableTotalPaise: calc.taxableTotalPaise,
    cgstTotalPaise: calc.cgstTotalPaise,
    sgstTotalPaise: calc.sgstTotalPaise,
    igstTotalPaise: calc.igstTotalPaise,
    cessTotalPaise: calc.cessTotalPaise,
    roundOffPaise: calc.roundOffPaise,
    grandTotalPaise: calc.grandTotalPaise,
    amountPaidPaise,
    balanceDuePaise,
    paymentStatus,
    paymentSplits: d.paymentSplits,
    notes: d.notes ?? business.defaultNotes,
    terms: d.terms ?? business.defaultTerms,
    linkedInvoiceId: d.linkedInvoiceId,
    createdBy: user.uid,
    createdAt: now,
    updatedAt: now
  };

  if (!d.finalize) {
    await db.set('invoices', invoiceId, draftInvoice);
    return ok(c, draftInvoice, 'Draft invoice saved', 201);
  }

  try {
    const finalized = await finalizeInvoiceTx(db, business, draftInvoice, user.uid);
    return ok(c, finalized, 'Invoice finalized', 201);
  } catch (e: any) {
    const msg = String(e?.message || '');
    if (msg.startsWith('INSUFFICIENT_STOCK')) {
      return fail(c, 'INSUFFICIENT_STOCK', `Insufficient stock for ${msg.split(':')[1]}`, 400);
    }
    if (msg.startsWith('PRODUCT_NOT_FOUND')) {
      return fail(c, 'NOT_FOUND', 'One or more products were not found', 404);
    }
    throw e;
  }
});

invoicesRoutes.put('/:id', async (c) => {
  const business = c.get('business')!;
  const db = c.get('db');
  const existing = await db.get<Invoice>('invoices', c.req.param('id'));
  if (!existing || existing.businessId !== business.id) {
    return fail(c, 'NOT_FOUND', 'Invoice not found', 404);
  }
  if (existing.status !== 'draft') {
    return fail(c, 'IMMUTABLE_INVOICE', 'Finalized or cancelled invoices cannot be edited', 409);
  }

  const parsed = invoicePayloadSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid invoice update', 400, parsed.error.flatten());
  }

  const d = parsed.data;
  const posCode = d.placeOfSupplyStateCode || existing.placeOfSupplyStateCode;
  const posState = getStateByCode(posCode) || { code: business.stateCode, name: business.stateName };
  const effectiveType = business.isGstRegistered ? d.invoiceType : 'non_gst';
  const calc = calculateGstInvoice({
    isGstRegistered: business.isGstRegistered,
    invoiceType: effectiveType,
    sellerStateCode: business.stateCode,
    placeOfSupplyStateCode: posState.code,
    taxInclusive: d.taxInclusive ?? existing.taxInclusive,
    invoiceDiscountPaise: d.invoiceDiscountPaise,
    items: d.items
  });

  const nonCreditPaid = d.paymentSplits
    .filter((s) => s.mode !== 'credit')
    .reduce((sum, s) => sum + s.amountPaise, 0);
  const amountPaidPaise = Math.min(calc.grandTotalPaise, nonCreditPaid);
  const balanceDuePaise = Math.max(0, calc.grandTotalPaise - amountPaidPaise);
  const paymentStatus =
    balanceDuePaise === 0 ? 'paid' : amountPaidPaise > 0 ? 'partial' : 'unpaid';

  const updated: Invoice = {
    ...existing,
    invoiceType: effectiveType,
    invoiceDate: d.invoiceDate || existing.invoiceDate,
    customerId: d.customerId,
    customerName: d.customerName,
    customerMobile: d.customerMobile,
    customerGstin: d.customerGstin?.toUpperCase(),
    billingAddress: d.billingAddress,
    shippingAddress: d.shippingAddress,
    placeOfSupplyStateCode: posState.code,
    placeOfSupplyStateName: posState.name,
    isInterState: calc.isInterState,
    reverseCharge: d.reverseCharge,
    taxInclusive: d.taxInclusive ?? existing.taxInclusive,
    items: calc.items,
    subtotalPaise: calc.subtotalPaise,
    itemDiscountTotalPaise: calc.itemDiscountTotalPaise,
    invoiceDiscountPaise: calc.invoiceDiscountPaise,
    taxableTotalPaise: calc.taxableTotalPaise,
    cgstTotalPaise: calc.cgstTotalPaise,
    sgstTotalPaise: calc.sgstTotalPaise,
    igstTotalPaise: calc.igstTotalPaise,
    cessTotalPaise: calc.cessTotalPaise,
    roundOffPaise: calc.roundOffPaise,
    grandTotalPaise: calc.grandTotalPaise,
    amountPaidPaise,
    balanceDuePaise,
    paymentStatus,
    paymentSplits: d.paymentSplits,
    notes: d.notes,
    terms: d.terms,
    updatedAt: new Date().toISOString()
  };

  await db.set('invoices', existing.id, updated);
  return ok(c, updated, 'Draft updated');
});

invoicesRoutes.post('/:id/finalize', async (c) => {
  const business = c.get('business')!;
  const user = c.get('user');
  const db = c.get('db');
  const existing = await db.get<Invoice>('invoices', c.req.param('id'));
  if (!existing || existing.businessId !== business.id) {
    return fail(c, 'NOT_FOUND', 'Invoice not found', 404);
  }
  if (existing.status === 'finalized') {
    return ok(c, existing, 'Invoice already finalized');
  }
  if (existing.status === 'cancelled') {
    return fail(c, 'INVALID_STATE', 'Cancelled invoice cannot be finalized', 409);
  }

  try {
    const finalized = await finalizeInvoiceTx(db, business, existing, user.uid);
    return ok(c, finalized, 'Invoice finalized');
  } catch (e: any) {
    const msg = String(e?.message || '');
    if (msg.startsWith('INSUFFICIENT_STOCK')) {
      return fail(c, 'INSUFFICIENT_STOCK', `Insufficient stock for ${msg.split(':')[1]}`, 400);
    }
    throw e;
  }
});

invoicesRoutes.post('/:id/cancel', async (c) => {
  const business = c.get('business')!;
  const user = c.get('user');
  const db = c.get('db');
  const body = await c.req.json().catch(() => ({}));
  const reason = typeof body?.reason === 'string' ? body.reason : 'Cancelled by user';

  const existing = await db.get<Invoice>('invoices', c.req.param('id'));
  if (!existing || existing.businessId !== business.id) {
    return fail(c, 'NOT_FOUND', 'Invoice not found', 404);
  }
  if (existing.status === 'cancelled') {
    return fail(c, 'INVALID_STATE', 'Invoice is already cancelled', 409);
  }

  const now = new Date().toISOString();
  const cancelled: Invoice = {
    ...existing,
    status: 'cancelled',
    cancelledAt: now,
    cancelReason: reason,
    updatedAt: now
  };

  await db.runTransaction(async (tx) => {
    if (existing.status === 'finalized') {
      // Reverse stock deductions
      for (const item of existing.items) {
        if (item.productId) {
          await applyStockMovementTx(tx, {
            businessId: business.id,
            productId: item.productId,
            type: 'sale_return_in',
            quantityDelta: item.quantity,
            negativeStockAllowed: true,
            uid: user.uid,
            referenceType: 'invoice',
            referenceId: existing.id,
            referenceNumber: existing.invoiceNumber,
            notes: `Cancelled invoice ${existing.invoiceNumber}`
          });
        }
      }
      // Reverse customer balance due
      if (existing.customerId && existing.balanceDuePaise > 0) {
        const cust = await tx.get<Customer>('customers', existing.customerId);
        if (cust) {
          tx.set('customers', cust.id, {
            ...cust,
            outstandingBalancePaise: Math.max(0, cust.outstandingBalancePaise - existing.balanceDuePaise),
            updatedAt: now
          });
        }
      }
    }

    tx.set('invoices', existing.id, cancelled);
    await recordAuditLog(tx, {
      businessId: business.id,
      uid: user.uid,
      action: 'CANCEL_INVOICE',
      entityType: 'invoice',
      entityId: existing.id,
      details: { invoiceNumber: existing.invoiceNumber, reason }
    });
  });

  return ok(c, cancelled, 'Invoice cancelled');
});

async function finalizeInvoiceTx(
  db: any,
  business: any,
  invoice: Invoice,
  uid: string
): Promise<Invoice> {
  return db.runTransaction(async (tx: any) => {
    const now = new Date().toISOString();
    const counterId = `${business.id}_${invoice.financialYear}`;
    const counter = await tx.get('invoiceCounters', counterId) as InvoiceCounterDoc | null;
    const nextSeq = counter ? counter.lastSequence + 1 : Math.max(1, business.invoiceStartNumber || 1);

    tx.set('invoiceCounters', counterId, {
      id: counterId,
      businessId: business.id,
      financialYear: invoice.financialYear,
      prefix: business.invoicePrefix,
      lastSequence: nextSeq,
      updatedAt: now
    });

    const prefix = invoice.invoiceType === 'credit_note' ? `${business.invoicePrefix}-CN` : business.invoicePrefix;
    const invoiceNumber = formatInvoiceNumber(prefix, invoice.financialYear, nextSeq);

    // Stock movements
    const isReturn = invoice.invoiceType === 'credit_note';
    for (const item of invoice.items) {
      if (item.productId) {
        await applyStockMovementTx(tx, {
          businessId: business.id,
          productId: item.productId,
          type: isReturn ? 'sale_return_in' : 'sale_out',
          quantityDelta: isReturn ? item.quantity : -item.quantity,
          negativeStockAllowed: business.negativeStockAllowed,
          uid,
          referenceType: isReturn ? 'credit_note' : 'invoice',
          referenceId: invoice.id,
          referenceNumber: invoiceNumber,
          notes: `${isReturn ? 'Credit Note' : 'Invoice'} ${invoiceNumber}`
        });
      }
    }

    // Update customer outstanding if balanceDue > 0
    if (invoice.customerId && invoice.balanceDuePaise > 0 && !isReturn) {
      const cust = await tx.get('customers', invoice.customerId) as Customer | null;
      if (cust) {
        tx.set('customers', cust.id, {
          ...cust,
          outstandingBalancePaise: cust.outstandingBalancePaise + invoice.balanceDuePaise,
          updatedAt: now
        });
      }
    }

    // Record payment entries for non-credit splits
    for (let idx = 0; idx < invoice.paymentSplits.length; idx++) {
      const split = invoice.paymentSplits[idx];
      if (split.mode !== 'credit' && split.amountPaise > 0) {
        const payId = crypto.randomUUID();
        const payment: Payment = {
          id: payId,
          businessId: business.id,
          partyType: 'customer',
          partyId: invoice.customerId || 'walk_in',
          partyName: invoice.customerName,
          referenceType: 'invoice',
          referenceId: invoice.id,
          referenceNumber: invoiceNumber,
          amountPaise: split.amountPaise,
          mode: split.mode,
          paymentDate: invoice.invoiceDate,
          referenceNo: split.reference,
          idempotencyKey: `${invoice.id}_split_${idx}`,
          createdBy: uid,
          createdAt: now
        };
        tx.set('payments', payId, payment);
      }
    }

    const finalized: Invoice = {
      ...invoice,
      status: 'finalized',
      invoiceNumber,
      finalizedAt: now,
      updatedAt: now
    };
    tx.set('invoices', invoice.id, finalized);

    await recordAuditLog(tx, {
      businessId: business.id,
      uid,
      action: 'FINALIZE_INVOICE',
      entityType: 'invoice',
      entityId: invoice.id,
      details: { invoiceNumber, grandTotalPaise: finalized.grandTotalPaise }
    });

    return finalized;
  });
}
