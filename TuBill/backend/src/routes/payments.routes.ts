import { Hono } from 'hono';
import { z } from 'zod';
import { Customer, Invoice, Payment, Purchase, Supplier } from '@tubill/shared';
import { AppContextEnv } from '../config/env';
import { businessMiddleware } from '../middleware/business';
import { recordAuditLog } from '../services/audit.service';
import { fail, ok } from '../utils/response';

const paymentSchema = z.object({
  partyType: z.enum(['customer', 'supplier']),
  partyId: z.string().min(1),
  referenceType: z.enum(['invoice', 'purchase', 'advance']).default('advance'),
  referenceId: z.string().optional(),
  amountPaise: z.number().int().positive(),
  mode: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque', 'other']),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  referenceNo: z.string().max(100).optional(),
  notes: z.string().max(300).optional(),
  idempotencyKey: z.string().min(4).max(100).optional()
});

export const paymentsRoutes = new Hono<AppContextEnv>();
paymentsRoutes.use('*', businessMiddleware);

paymentsRoutes.get('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const partyType = c.req.query('partyType');

  let list = await db.query<Payment>('payments', {
    filters: [{ field: 'businessId', op: '==', value: businessId }],
    orderBy: { field: 'createdAt', direction: 'desc' },
    limit: 200
  });
  if (partyType) list = list.filter((p) => p.partyType === partyType);
  return ok(c, list);
});

paymentsRoutes.post('/', async (c) => {
  const businessId = c.get('businessId')!;
  const user = c.get('user');
  const db = c.get('db');
  const parsed = paymentSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid payment payload', 400, parsed.error.flatten());
  }

  const d = parsed.data;
  const idempotencyKey = d.idempotencyKey || c.req.header('Idempotency-Key') || crypto.randomUUID();

  const existing = await db.query<Payment>('payments', {
    filters: [
      { field: 'businessId', op: '==', value: businessId },
      { field: 'idempotencyKey', op: '==', value: idempotencyKey }
    ]
  });
  if (existing.length > 0) {
    return ok(c, existing[0], 'Duplicate payment prevented (idempotent)');
  }

  const paymentDate = d.paymentDate || new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  const paymentId = crypto.randomUUID();

  try {
    const payment = await db.runTransaction(async (tx) => {
      let partyName = '';
      let referenceNumber: string | undefined;

      if (d.partyType === 'customer') {
        const cust = await tx.get<Customer>('customers', d.partyId);
        if (!cust || cust.businessId !== businessId) throw new Error('PARTY_NOT_FOUND');
        partyName = cust.name;
        tx.set('customers', cust.id, {
          ...cust,
          outstandingBalancePaise: Math.max(0, cust.outstandingBalancePaise - d.amountPaise),
          updatedAt: now
        });

        if (d.referenceType === 'invoice' && d.referenceId) {
          const inv = await tx.get<Invoice>('invoices', d.referenceId);
          if (inv && inv.businessId === businessId) {
            referenceNumber = inv.invoiceNumber;
            const newPaid = Math.min(inv.grandTotalPaise, inv.amountPaidPaise + d.amountPaise);
            const newDue = Math.max(0, inv.grandTotalPaise - newPaid);
            tx.set('invoices', inv.id, {
              ...inv,
              amountPaidPaise: newPaid,
              balanceDuePaise: newDue,
              paymentStatus: newDue === 0 ? 'paid' : 'partial',
              updatedAt: now
            });
          }
        }
      } else {
        const sup = await tx.get<Supplier>('suppliers', d.partyId);
        if (!sup || sup.businessId !== businessId) throw new Error('PARTY_NOT_FOUND');
        partyName = sup.name;
        tx.set('suppliers', sup.id, {
          ...sup,
          outstandingPayablePaise: Math.max(0, sup.outstandingPayablePaise - d.amountPaise),
          updatedAt: now
        });

        if (d.referenceType === 'purchase' && d.referenceId) {
          const pur = await tx.get<Purchase>('purchases', d.referenceId);
          if (pur && pur.businessId === businessId) {
            referenceNumber = pur.supplierInvoiceNumber;
            const newPaid = Math.min(pur.grandTotalPaise, pur.amountPaidPaise + d.amountPaise);
            const newDue = Math.max(0, pur.grandTotalPaise - newPaid);
            tx.set('purchases', pur.id, {
              ...pur,
              amountPaidPaise: newPaid,
              balanceDuePaise: newDue,
              paymentStatus: newDue === 0 ? 'paid' : 'partial',
              updatedAt: now
            });
          }
        }
      }

      const record: Payment = {
        id: paymentId,
        businessId,
        partyType: d.partyType,
        partyId: d.partyId,
        partyName,
        referenceType: d.referenceType,
        referenceId: d.referenceId,
        referenceNumber,
        amountPaise: d.amountPaise,
        mode: d.mode,
        paymentDate,
        referenceNo: d.referenceNo,
        notes: d.notes,
        idempotencyKey,
        createdBy: user.uid,
        createdAt: now
      };
      tx.set('payments', paymentId, record);

      await recordAuditLog(tx, {
        businessId,
        uid: user.uid,
        action: 'RECORD_PAYMENT',
        entityType: 'payment',
        entityId: paymentId,
        details: { partyType: d.partyType, amountPaise: d.amountPaise }
      });

      return record;
    });

    return ok(c, payment, 'Payment recorded', 201);
  } catch (e: any) {
    if (String(e?.message) === 'PARTY_NOT_FOUND') {
      return fail(c, 'NOT_FOUND', 'Customer or supplier not found', 404);
    }
    throw e;
  }
});
