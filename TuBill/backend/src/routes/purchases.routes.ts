import { Hono } from 'hono';
import { z } from 'zod';
import { Payment, Purchase, Supplier } from '@tubill/shared';
import { AppContextEnv } from '../config/env';
import { businessMiddleware } from '../middleware/business';
import { recordAuditLog } from '../services/audit.service';
import { calculateGstInvoice } from '../services/gst.service';
import { applyStockMovementTx } from '../services/inventory.service';
import { fail, ok } from '../utils/response';

const purchaseSchema = z.object({
  supplierId: z.string().min(1),
  supplierInvoiceNumber: z.string().min(1).max(60),
  purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  isInterState: z.boolean().default(false),
  additionalChargesPaise: z.number().int().min(0).default(0),
  amountPaidPaise: z.number().int().min(0).default(0),
  paymentMode: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque', 'credit', 'other']).default('cash'),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().max(100).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        productName: z.string().min(1),
        hsnCode: z.string().optional(),
        unit: z.string().default('PCS'),
        quantity: z.number().positive(),
        ratePaise: z.number().int().min(0),
        discountPaise: z.number().int().min(0).default(0),
        gstRate: z.number().min(0).max(28).default(0),
        cessRate: z.number().min(0).max(100).default(0)
      })
    )
    .min(1)
});

export const purchasesRoutes = new Hono<AppContextEnv>();
purchasesRoutes.use('*', businessMiddleware);

purchasesRoutes.get('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const list = await db.query<Purchase>('purchases', {
    filters: [{ field: 'businessId', op: '==', value: businessId }],
    orderBy: { field: 'createdAt', direction: 'desc' },
    limit: 200
  });
  return ok(c, list);
});

purchasesRoutes.post('/', async (c) => {
  const business = c.get('business')!;
  const user = c.get('user');
  const db = c.get('db');
  const parsed = purchaseSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid purchase payload', 400, parsed.error.flatten());
  }

  const d = parsed.data;
  const idempotencyKey = d.idempotencyKey || c.req.header('Idempotency-Key');
  if (idempotencyKey) {
    const dup = await db.query<Purchase>('purchases', {
      filters: [
        { field: 'businessId', op: '==', value: business.id },
        { field: 'idempotencyKey', op: '==', value: idempotencyKey }
      ]
    });
    if (dup.length > 0) return ok(c, dup[0], 'Duplicate purchase prevented');
  }

  const supplier = await db.get<Supplier>('suppliers', d.supplierId);
  if (!supplier || supplier.businessId !== business.id) {
    return fail(c, 'NOT_FOUND', 'Supplier not found', 404);
  }

  const calc = calculateGstInvoice({
    isGstRegistered: true,
    invoiceType: 'tax_invoice',
    sellerStateCode: business.stateCode,
    placeOfSupplyStateCode: d.isInterState ? '97' : business.stateCode,
    taxInclusive: false,
    items: d.items
  });

  const grandTotalPaise = calc.grandTotalPaise + d.additionalChargesPaise;
  const amountPaidPaise = Math.min(grandTotalPaise, d.amountPaidPaise);
  const balanceDuePaise = Math.max(0, grandTotalPaise - amountPaidPaise);
  const paymentStatus = balanceDuePaise === 0 ? 'paid' : amountPaidPaise > 0 ? 'partial' : 'unpaid';
  const purchaseDate = d.purchaseDate || new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  const purchaseId = crypto.randomUUID();

  const purchase: Purchase = {
    id: purchaseId,
    businessId: business.id,
    supplierId: supplier.id,
    supplierName: supplier.name,
    supplierGstin: supplier.gstin,
    supplierInvoiceNumber: d.supplierInvoiceNumber.trim(),
    purchaseDate,
    status: 'recorded',
    isInterState: d.isInterState,
    items: calc.items,
    additionalChargesPaise: d.additionalChargesPaise,
    taxableTotalPaise: calc.taxableTotalPaise,
    cgstTotalPaise: calc.cgstTotalPaise,
    sgstTotalPaise: calc.sgstTotalPaise,
    igstTotalPaise: calc.igstTotalPaise,
    cessTotalPaise: calc.cessTotalPaise,
    grandTotalPaise,
    amountPaidPaise,
    balanceDuePaise,
    paymentStatus,
    notes: d.notes,
    idempotencyKey,
    createdBy: user.uid,
    createdAt: now,
    updatedAt: now
  };

  await db.runTransaction(async (tx) => {
    for (const item of calc.items) {
      if (item.productId) {
        await applyStockMovementTx(tx, {
          businessId: business.id,
          productId: item.productId,
          type: 'purchase_in',
          quantityDelta: item.quantity,
          negativeStockAllowed: true,
          uid: user.uid,
          referenceType: 'purchase',
          referenceId: purchaseId,
          referenceNumber: purchase.supplierInvoiceNumber,
          notes: `Purchase ${purchase.supplierInvoiceNumber}`
        });
      }
    }

    if (balanceDuePaise > 0) {
      const sup = await tx.get<Supplier>('suppliers', supplier.id);
      if (sup) {
        tx.set('suppliers', sup.id, {
          ...sup,
          outstandingPayablePaise: sup.outstandingPayablePaise + balanceDuePaise,
          updatedAt: now
        });
      }
    }

    if (amountPaidPaise > 0) {
      const payId = crypto.randomUUID();
      const payment: Payment = {
        id: payId,
        businessId: business.id,
        partyType: 'supplier',
        partyId: supplier.id,
        partyName: supplier.name,
        referenceType: 'purchase',
        referenceId: purchaseId,
        referenceNumber: purchase.supplierInvoiceNumber,
        amountPaise: amountPaidPaise,
        mode: d.paymentMode,
        paymentDate: purchaseDate,
        idempotencyKey: `${purchaseId}_init`,
        createdBy: user.uid,
        createdAt: now
      };
      tx.set('payments', payId, payment);
    }

    tx.set('purchases', purchaseId, purchase);
    await recordAuditLog(tx, {
      businessId: business.id,
      uid: user.uid,
      action: 'RECORD_PURCHASE',
      entityType: 'purchase',
      entityId: purchaseId,
      details: { supplierInvoiceNumber: purchase.supplierInvoiceNumber, grandTotalPaise }
    });
  });

  return ok(c, purchase, 'Purchase recorded and stock updated', 201);
});
