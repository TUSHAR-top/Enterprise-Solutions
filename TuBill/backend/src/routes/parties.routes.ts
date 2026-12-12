import { Hono } from 'hono';
import { z } from 'zod';
import {
  Customer,
  Invoice,
  Payment,
  Purchase,
  Supplier,
  getStateByCode,
  validateGstin
} from '@tubill/shared';
import { AppContextEnv } from '../config/env';
import { businessMiddleware } from '../middleware/business';
import { fail, ok } from '../utils/response';

const customerSchema = z.object({
  name: z.string().min(1).max(120),
  businessName: z.string().max(150).optional(),
  mobile: z.string().min(10).max(15),
  email: z.string().email().optional().or(z.literal('')),
  gstin: z.string().optional().or(z.literal('')),
  billingAddress: z.string().max(300).optional(),
  shippingAddress: z.string().max(300).optional(),
  stateCode: z.string().length(2).optional().or(z.literal('')),
  pinCode: z.string().max(10).optional(),
  customerType: z.enum(['retail', 'wholesale', 'b2b', 'walk_in']).default('retail'),
  openingBalancePaise: z.number().int().default(0),
  creditLimitPaise: z.number().int().min(0).default(0),
  notes: z.string().max(500).optional()
});

const supplierSchema = z.object({
  name: z.string().min(1).max(120),
  companyName: z.string().max(150).optional(),
  mobile: z.string().min(10).max(15),
  email: z.string().email().optional().or(z.literal('')),
  gstin: z.string().optional().or(z.literal('')),
  address: z.string().max(300).optional(),
  stateCode: z.string().length(2).optional().or(z.literal('')),
  pinCode: z.string().max(10).optional(),
  openingPayablePaise: z.number().int().default(0),
  notes: z.string().max(500).optional()
});

export const customersRoutes = new Hono<AppContextEnv>();
customersRoutes.use('*', businessMiddleware);

customersRoutes.get('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const search = (c.req.query('search') || '').trim().toLowerCase();

  let list = await db.query<Customer>('customers', {
    filters: [
      { field: 'businessId', op: '==', value: businessId },
      { field: 'active', op: '==', value: true }
    ]
  });

  if (search) {
    list = list.filter(
      (cu) =>
        cu.name.toLowerCase().includes(search) ||
        cu.mobile.includes(search) ||
        (cu.businessName && cu.businessName.toLowerCase().includes(search)) ||
        (cu.gstin && cu.gstin.toLowerCase().includes(search))
    );
  }
  list.sort((a, b) => a.name.localeCompare(b.name));
  return ok(c, list);
});

customersRoutes.post('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const parsed = customerSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid customer data', 400, parsed.error.flatten());
  }

  const d = parsed.data;
  let gstin = d.gstin?.trim().toUpperCase() || undefined;
  let stateCode = d.stateCode || undefined;

  if (gstin) {
    const check = validateGstin(gstin);
    if (!check.valid) {
      return fail(c, 'VALIDATION_ERROR', check.error || 'Invalid customer GSTIN', 400);
    }
    stateCode = stateCode || check.stateCode;
  }

  const state = stateCode ? getStateByCode(stateCode) : undefined;
  const now = new Date().toISOString();
  const customer: Customer = {
    id: crypto.randomUUID(),
    businessId,
    name: d.name.trim(),
    businessName: d.businessName?.trim(),
    mobile: d.mobile.trim(),
    email: d.email || undefined,
    gstin,
    billingAddress: d.billingAddress?.trim(),
    shippingAddress: d.shippingAddress?.trim(),
    stateCode: state?.code,
    stateName: state?.name,
    pinCode: d.pinCode?.trim(),
    customerType: d.customerType,
    openingBalancePaise: d.openingBalancePaise,
    outstandingBalancePaise: d.openingBalancePaise,
    creditLimitPaise: d.creditLimitPaise,
    notes: d.notes?.trim(),
    active: true,
    createdAt: now,
    updatedAt: now
  };

  await db.set('customers', customer.id, customer);
  return ok(c, customer, 'Customer created', 201);
});

customersRoutes.post('/import', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const parsed = z
    .object({ items: z.array(customerSchema).min(1).max(200) })
    .safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid customer import payload', 400);
  }

  const now = new Date().toISOString();
  const created: Customer[] = [];
  for (const d of parsed.data.items) {
    const state = d.stateCode ? getStateByCode(d.stateCode) : undefined;
    const customer: Customer = {
      id: crypto.randomUUID(),
      businessId,
      name: d.name.trim(),
      businessName: d.businessName?.trim(),
      mobile: d.mobile.trim(),
      email: d.email || undefined,
      gstin: d.gstin?.trim().toUpperCase() || undefined,
      billingAddress: d.billingAddress?.trim(),
      shippingAddress: d.shippingAddress?.trim(),
      stateCode: state?.code,
      stateName: state?.name,
      pinCode: d.pinCode?.trim(),
      customerType: d.customerType,
      openingBalancePaise: d.openingBalancePaise,
      outstandingBalancePaise: d.openingBalancePaise,
      creditLimitPaise: d.creditLimitPaise,
      notes: d.notes?.trim(),
      active: true,
      createdAt: now,
      updatedAt: now
    };
    await db.set('customers', customer.id, customer);
    created.push(customer);
  }
  return ok(c, { importedCount: created.length }, 'Customers imported', 201);
});

customersRoutes.put('/:id', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const existing = await db.get<Customer>('customers', c.req.param('id'));
  if (!existing || existing.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Customer not found', 404);
  }
  const parsed = customerSchema.partial().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid customer update', 400, parsed.error.flatten());
  }
  const d = parsed.data;
  if (d.gstin) {
    const check = validateGstin(d.gstin);
    if (!check.valid) return fail(c, 'VALIDATION_ERROR', check.error || 'Invalid GSTIN', 400);
  }
  const state = d.stateCode ? getStateByCode(d.stateCode) : undefined;
  const updated: Customer = {
    ...existing,
    ...d,
    email: d.email === '' ? undefined : d.email ?? existing.email,
    gstin: d.gstin === '' ? undefined : d.gstin?.toUpperCase() ?? existing.gstin,
    stateCode: state ? state.code : existing.stateCode,
    stateName: state ? state.name : existing.stateName,
    updatedAt: new Date().toISOString()
  };
  await db.set('customers', existing.id, updated);
  return ok(c, updated, 'Customer updated');
});

customersRoutes.delete('/:id', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const existing = await db.get<Customer>('customers', c.req.param('id'));
  if (!existing || existing.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Customer not found', 404);
  }
  await db.set('customers', existing.id, { ...existing, active: false, updatedAt: new Date().toISOString() });
  return ok(c, { id: existing.id }, 'Customer archived');
});

customersRoutes.get('/:id/ledger', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const customerId = c.req.param('id');
  const customer = await db.get<Customer>('customers', customerId);
  if (!customer || customer.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Customer not found', 404);
  }

  const invoices = await db.query<Invoice>('invoices', {
    filters: [
      { field: 'businessId', op: '==', value: businessId },
      { field: 'customerId', op: '==', value: customerId }
    ]
  });
  const payments = await db.query<Payment>('payments', {
    filters: [
      { field: 'businessId', op: '==', value: businessId },
      { field: 'partyId', op: '==', value: customerId }
    ]
  });

  return ok(c, { customer, invoices, payments });
});

export const suppliersRoutes = new Hono<AppContextEnv>();
suppliersRoutes.use('*', businessMiddleware);

suppliersRoutes.get('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const search = (c.req.query('search') || '').trim().toLowerCase();

  let list = await db.query<Supplier>('suppliers', {
    filters: [
      { field: 'businessId', op: '==', value: businessId },
      { field: 'active', op: '==', value: true }
    ]
  });
  if (search) {
    list = list.filter(
      (s) =>
        s.name.toLowerCase().includes(search) ||
        s.mobile.includes(search) ||
        (s.companyName && s.companyName.toLowerCase().includes(search))
    );
  }
  list.sort((a, b) => a.name.localeCompare(b.name));
  return ok(c, list);
});

suppliersRoutes.post('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const parsed = supplierSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid supplier data', 400, parsed.error.flatten());
  }
  const d = parsed.data;
  if (d.gstin) {
    const check = validateGstin(d.gstin);
    if (!check.valid) return fail(c, 'VALIDATION_ERROR', check.error || 'Invalid GSTIN', 400);
  }
  const state = d.stateCode ? getStateByCode(d.stateCode) : undefined;
  const now = new Date().toISOString();
  const supplier: Supplier = {
    id: crypto.randomUUID(),
    businessId,
    name: d.name.trim(),
    companyName: d.companyName?.trim(),
    mobile: d.mobile.trim(),
    email: d.email || undefined,
    gstin: d.gstin?.trim().toUpperCase() || undefined,
    address: d.address?.trim(),
    stateCode: state?.code,
    stateName: state?.name,
    pinCode: d.pinCode?.trim(),
    openingPayablePaise: d.openingPayablePaise,
    outstandingPayablePaise: d.openingPayablePaise,
    notes: d.notes?.trim(),
    active: true,
    createdAt: now,
    updatedAt: now
  };
  await db.set('suppliers', supplier.id, supplier);
  return ok(c, supplier, 'Supplier created', 201);
});

suppliersRoutes.put('/:id', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const existing = await db.get<Supplier>('suppliers', c.req.param('id'));
  if (!existing || existing.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Supplier not found', 404);
  }
  const parsed = supplierSchema.partial().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid supplier update', 400, parsed.error.flatten());
  }
  const d = parsed.data;
  if (d.gstin) {
    const check = validateGstin(d.gstin);
    if (!check.valid) return fail(c, 'VALIDATION_ERROR', check.error || 'Invalid GSTIN', 400);
  }
  const state = d.stateCode ? getStateByCode(d.stateCode) : undefined;
  const updated: Supplier = {
    ...existing,
    ...d,
    email: d.email === '' ? undefined : d.email ?? existing.email,
    gstin: d.gstin === '' ? undefined : d.gstin?.toUpperCase() ?? existing.gstin,
    stateCode: state ? state.code : existing.stateCode,
    stateName: state ? state.name : existing.stateName,
    updatedAt: new Date().toISOString()
  };
  await db.set('suppliers', existing.id, updated);
  return ok(c, updated, 'Supplier updated');
});

suppliersRoutes.delete('/:id', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const existing = await db.get<Supplier>('suppliers', c.req.param('id'));
  if (!existing || existing.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Supplier not found', 404);
  }
  await db.set('suppliers', existing.id, { ...existing, active: false, updatedAt: new Date().toISOString() });
  return ok(c, { id: existing.id }, 'Supplier archived');
});

suppliersRoutes.get('/:id/ledger', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const supplierId = c.req.param('id');
  const supplier = await db.get<Supplier>('suppliers', supplierId);
  if (!supplier || supplier.businessId !== businessId) {
    return fail(c, 'NOT_FOUND', 'Supplier not found', 404);
  }

  const purchases = await db.query<Purchase>('purchases', {
    filters: [
      { field: 'businessId', op: '==', value: businessId },
      { field: 'supplierId', op: '==', value: supplierId }
    ]
  });
  const payments = await db.query<Payment>('payments', {
    filters: [
      { field: 'businessId', op: '==', value: businessId },
      { field: 'partyId', op: '==', value: supplierId }
    ]
  });

  return ok(c, { supplier, purchases, payments });
});
