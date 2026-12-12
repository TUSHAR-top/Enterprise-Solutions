import { Hono } from 'hono';
import { z } from 'zod';
import { InventoryMovement, Product } from '@tubill/shared';
import { AppContextEnv } from '../config/env';
import { businessMiddleware } from '../middleware/business';
import { applyStockMovementTx } from '../services/inventory.service';
import { fail, ok } from '../utils/response';

const adjustSchema = z.object({
  productId: z.string().min(1),
  type: z.enum(['adjustment_in', 'adjustment_out']),
  quantity: z.number().positive(),
  notes: z.string().max(300).optional()
});

export const inventoryRoutes = new Hono<AppContextEnv>();
inventoryRoutes.use('*', businessMiddleware);

inventoryRoutes.get('/movements', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const productId = c.req.query('productId');

  let list = await db.query<InventoryMovement>('inventoryMovements', {
    filters: [{ field: 'businessId', op: '==', value: businessId }],
    orderBy: { field: 'createdAt', direction: 'desc' },
    limit: 200
  });

  if (productId) {
    list = list.filter((m) => m.productId === productId);
  }

  return ok(c, list);
});

inventoryRoutes.get('/low-stock', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const products = await db.query<Product>('products', {
    filters: [
      { field: 'businessId', op: '==', value: businessId },
      { field: 'active', op: '==', value: true }
    ]
  });
  const lowStock = products.filter((p) => p.currentStock <= p.minStockLevel);
  return ok(c, lowStock);
});

inventoryRoutes.post('/adjust', async (c) => {
  const businessId = c.get('businessId')!;
  const business = c.get('business')!;
  const user = c.get('user');
  const db = c.get('db');

  const parsed = adjustSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid stock adjustment', 400, parsed.error.flatten());
  }

  const { productId, type, quantity, notes } = parsed.data;
  const delta = type === 'adjustment_in' ? quantity : -quantity;

  try {
    const result = await db.runTransaction((tx) =>
      applyStockMovementTx(tx, {
        businessId,
        productId,
        type,
        quantityDelta: delta,
        negativeStockAllowed: business.negativeStockAllowed,
        uid: user.uid,
        referenceType: 'manual',
        notes: notes || 'Manual stock adjustment'
      })
    );
    return ok(c, result, 'Stock adjusted successfully');
  } catch (e: any) {
    const msg = String(e?.message || '');
    if (msg.startsWith('PRODUCT_NOT_FOUND')) {
      return fail(c, 'NOT_FOUND', 'Product not found', 404);
    }
    if (msg.startsWith('INSUFFICIENT_STOCK')) {
      return fail(c, 'INSUFFICIENT_STOCK', `Insufficient stock for ${msg.split(':')[1]}`, 400);
    }
    throw e;
  }
});
