import { Hono } from 'hono';
import { z } from 'zod';
import { Expense } from '@tubill/shared';
import { AppContextEnv } from '../config/env';
import { businessMiddleware } from '../middleware/business';
import { fail, ok } from '../utils/response';

const expenseSchema = z.object({
  category: z.string().min(1).max(80),
  description: z.string().min(1).max(200),
  amountPaise: z.number().int().positive(),
  gstAmountPaise: z.number().int().min(0).default(0),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  paymentMode: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque', 'other']).default('cash'),
  supplierId: z.string().optional(),
  supplierName: z.string().optional(),
  notes: z.string().max(400).optional()
});

export const expensesRoutes = new Hono<AppContextEnv>();
expensesRoutes.use('*', businessMiddleware);

expensesRoutes.get('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const list = await db.query<Expense>('expenses', {
    filters: [
      { field: 'businessId', op: '==', value: businessId },
      { field: 'active', op: '==', value: true }
    ],
    orderBy: { field: 'expenseDate', direction: 'desc' },
    limit: 200
  });
  return ok(c, list);
});

expensesRoutes.post('/', async (c) => {
  const businessId = c.get('businessId')!;
  const user = c.get('user');
  const db = c.get('db');
  const parsed = expenseSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid expense payload', 400, parsed.error.flatten());
  }
  const d = parsed.data;
  const now = new Date().toISOString();
  const expense: Expense = {
    id: crypto.randomUUID(),
    businessId,
    category: d.category.trim(),
    description: d.description.trim(),
    amountPaise: d.amountPaise,
    gstAmountPaise: d.gstAmountPaise,
    expenseDate: d.expenseDate || now.slice(0, 10),
    paymentMode: d.paymentMode,
    supplierId: d.supplierId,
    supplierName: d.supplierName,
    notes: d.notes,
    active: true,
    createdBy: user.uid,
    createdAt: now,
    updatedAt: now
  };
  await db.set('expenses', expense.id, expense);
  return ok(c, expense, 'Expense recorded', 201);
});

expensesRoutes.delete('/:id', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const existing = await db.get<Expense>('expenses', c.req.param('id'));
  if (!existing || existing.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Expense not found', 404);
  }
  await db.set('expenses', existing.id, { ...existing, active: false, updatedAt: new Date().toISOString() });
  return ok(c, { id: existing.id }, 'Expense archived');
});
