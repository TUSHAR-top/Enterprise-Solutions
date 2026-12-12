import { Hono } from 'hono';
import { z } from 'zod';
import { Category, Product } from '@tubill/shared';
import { AppContextEnv } from '../config/env';
import { businessMiddleware } from '../middleware/business';
import { recordAuditLog } from '../services/audit.service';
import { fail, ok } from '../utils/response';

const categorySchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(300).optional()
});

const productSchema = z.object({
  name: z.string().min(1).max(150),
  sku: z.string().min(1).max(60),
  barcode: z.string().max(60).optional(),
  hsnCode: z.string().max(12).optional(),
  categoryId: z.string().optional(),
  categoryName: z.string().max(80).optional(),
  brand: z.string().max(80).optional(),
  description: z.string().max(500).optional(),
  unit: z.string().min(1).max(20).default('PCS'),
  purchasePricePaise: z.number().int().min(0),
  sellingPricePaise: z.number().int().min(0),
  mrpPaise: z.number().int().min(0).default(0),
  gstRate: z.number().min(0).max(28).default(0),
  cessRate: z.number().min(0).max(100).default(0),
  openingStock: z.number().min(0).default(0),
  minStockLevel: z.number().min(0).default(5),
  imageUrl: z.string().max(500).optional(),
  active: z.boolean().default(true)
});

export const categoriesRoutes = new Hono<AppContextEnv>();
categoriesRoutes.use('*', businessMiddleware);

categoriesRoutes.get('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const list = await db.query<Category>('categories', {
    filters: [
      { field: 'businessId', op: '==', value: businessId },
      { field: 'active', op: '==', value: true }
    ]
  });
  return ok(c, list);
});

categoriesRoutes.post('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const parsed = categorySchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid category', 400, parsed.error.flatten());
  }
  const now = new Date().toISOString();
  const cat: Category = {
    id: crypto.randomUUID(),
    businessId,
    name: parsed.data.name.trim(),
    description: parsed.data.description?.trim(),
    active: true,
    createdAt: now,
    updatedAt: now
  };
  await db.set('categories', cat.id, cat);
  return ok(c, cat, 'Category created', 201);
});

categoriesRoutes.delete('/:id', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const existing = await db.get<Category>('categories', c.req.param('id'));
  if (!existing || existing.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Category not found', 404);
  }
  await db.set('categories', existing.id, { ...existing, active: false, updatedAt: new Date().toISOString() });
  return ok(c, { id: existing.id }, 'Category archived');
});

export const productsRoutes = new Hono<AppContextEnv>();
productsRoutes.use('*', businessMiddleware);

productsRoutes.get('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const search = (c.req.query('search') || '').trim().toLowerCase();
  const categoryId = c.req.query('categoryId');
  const stockFilter = c.req.query('stock'); // 'low' | 'out'

  let list = await db.query<Product>('products', {
    filters: [
      { field: 'businessId', op: '==', value: businessId },
      { field: 'active', op: '==', value: true }
    ]
  });

  if (search) {
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(search) ||
        p.sku.toLowerCase().includes(search) ||
        (p.barcode && p.barcode.toLowerCase().includes(search)) ||
        (p.hsnCode && p.hsnCode.toLowerCase().includes(search))
    );
  }
  if (categoryId) {
    list = list.filter((p) => p.categoryId === categoryId);
  }
  if (stockFilter === 'low') {
    list = list.filter((p) => p.currentStock <= p.minStockLevel);
  } else if (stockFilter === 'out') {
    list = list.filter((p) => p.currentStock <= 0);
  }

  list.sort((a, b) => a.name.localeCompare(b.name));
  return ok(c, list);
});

productsRoutes.post('/', async (c) => {
  const businessId = c.get('businessId')!;
  const user = c.get('user');
  const db = c.get('db');
  const parsed = productSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid product data', 400, parsed.error.flatten());
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const productId = crypto.randomUUID();
  const product: Product = {
    id: productId,
    businessId,
    name: d.name.trim(),
    sku: d.sku.trim(),
    barcode: d.barcode?.trim(),
    hsnCode: d.hsnCode?.trim(),
    categoryId: d.categoryId,
    categoryName: d.categoryName,
    brand: d.brand?.trim(),
    description: d.description?.trim(),
    unit: d.unit.trim().toUpperCase(),
    purchasePricePaise: d.purchasePricePaise,
    sellingPricePaise: d.sellingPricePaise,
    mrpPaise: d.mrpPaise || d.sellingPricePaise,
    gstRate: d.gstRate,
    cessRate: d.cessRate,
    openingStock: d.openingStock,
    currentStock: d.openingStock,
    minStockLevel: d.minStockLevel,
    imageUrl: d.imageUrl,
    active: true,
    createdAt: now,
    updatedAt: now
  };

  await db.runTransaction(async (tx) => {
    tx.set('products', productId, product);
    tx.set('stockBalances', `${businessId}_${productId}`, {
      id: `${businessId}_${productId}`,
      businessId,
      productId,
      quantity: d.openingStock,
      updatedAt: now
    });
    if (d.openingStock > 0) {
      const movId = crypto.randomUUID();
      tx.set('inventoryMovements', movId, {
        id: movId,
        businessId,
        productId,
        productName: product.name,
        type: 'opening',
        quantityDelta: d.openingStock,
        balanceAfter: d.openingStock,
        referenceType: 'manual',
        notes: 'Opening stock',
        createdBy: user.uid,
        createdAt: now
      });
    }
    await recordAuditLog(tx, {
      businessId,
      uid: user.uid,
      action: 'CREATE_PRODUCT',
      entityType: 'product',
      entityId: productId,
      details: { name: product.name, sku: product.sku }
    });
  });

  return ok(c, product, 'Product created', 201);
});

productsRoutes.post('/import', async (c) => {
  const businessId = c.get('businessId')!;
  const user = c.get('user');
  const db = c.get('db');
  const body = await c.req.json().catch(() => null);
  const schema = z.object({ items: z.array(productSchema).min(1).max(200) });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid product import payload', 400, parsed.error.flatten());
  }

  const now = new Date().toISOString();
  const created: Product[] = [];
  for (const d of parsed.data.items) {
    const productId = crypto.randomUUID();
    const product: Product = {
      id: productId,
      businessId,
      name: d.name.trim(),
      sku: d.sku.trim(),
      barcode: d.barcode?.trim(),
      hsnCode: d.hsnCode?.trim(),
      categoryId: d.categoryId,
      categoryName: d.categoryName,
      brand: d.brand?.trim(),
      description: d.description?.trim(),
      unit: d.unit.trim().toUpperCase(),
      purchasePricePaise: d.purchasePricePaise,
      sellingPricePaise: d.sellingPricePaise,
      mrpPaise: d.mrpPaise || d.sellingPricePaise,
      gstRate: d.gstRate,
      cessRate: d.cessRate,
      openingStock: d.openingStock,
      currentStock: d.openingStock,
      minStockLevel: d.minStockLevel,
      active: true,
      createdAt: now,
      updatedAt: now
    };
    await db.set('products', productId, product);
    await db.set('stockBalances', `${businessId}_${productId}`, {
      id: `${businessId}_${productId}`,
      businessId,
      productId,
      quantity: d.openingStock,
      updatedAt: now
    });
    created.push(product);
  }

  await recordAuditLog(db, {
    businessId,
    uid: user.uid,
    action: 'IMPORT_PRODUCTS',
    entityType: 'product',
    entityId: 'bulk',
    details: { count: created.length }
  });

  return ok(c, { importedCount: created.length, items: created }, 'Products imported', 201);
});

productsRoutes.post('/bulk-price', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const schema = z.object({
    updates: z
      .array(
        z.object({
          productId: z.string(),
          sellingPricePaise: z.number().int().min(0),
          purchasePricePaise: z.number().int().min(0).optional(),
          mrpPaise: z.number().int().min(0).optional()
        })
      )
      .min(1)
      .max(200)
  });
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid bulk price payload', 400, parsed.error.flatten());
  }

  const now = new Date().toISOString();
  let updatedCount = 0;
  for (const u of parsed.data.updates) {
    const p = await db.get<Product>('products', u.productId);
    if (p && p.businessId === businessId) {
      await db.set('products', p.id, {
        ...p,
        sellingPricePaise: u.sellingPricePaise,
        purchasePricePaise: u.purchasePricePaise ?? p.purchasePricePaise,
        mrpPaise: u.mrpPaise ?? p.mrpPaise,
        updatedAt: now
      });
      updatedCount++;
    }
  }

  return ok(c, { updatedCount }, 'Prices updated');
});

productsRoutes.get('/:id', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const p = await db.get<Product>('products', c.req.param('id'));
  if (!p || p.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Product not found', 404);
  }
  return ok(c, p);
});

productsRoutes.put('/:id', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const existing = await db.get<Product>('products', c.req.param('id'));
  if (!existing || existing.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Product not found', 404);
  }

  const parsed = productSchema.partial().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid product update', 400, parsed.error.flatten());
  }

  // Prevent direct currentStock overwrite via product edit; stock must go through inventory ledger
  const { openingStock: _ignoredOpening, ...rest } = parsed.data;
  const updated: Product = {
    ...existing,
    ...rest,
    updatedAt: new Date().toISOString()
  };

  await db.set('products', existing.id, updated);
  return ok(c, updated, 'Product updated');
});

productsRoutes.delete('/:id', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const existing = await db.get<Product>('products', c.req.param('id'));
  if (!existing || existing.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Product not found', 404);
  }
  await db.set('products', existing.id, {
    ...existing,
    active: false,
    updatedAt: new Date().toISOString()
  });
  return ok(c, { id: existing.id }, 'Product archived');
});
