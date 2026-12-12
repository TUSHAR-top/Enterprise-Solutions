import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { MemoryDataStore } from '../src/repositories/datastore';

function req(
  app: ReturnType<typeof createApp>,
  method: string,
  path: string,
  opts?: { token?: string; businessId?: string; body?: unknown; headers?: Record<string, string> }
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts?.headers || {})
  };
  if (opts?.token) headers['Authorization'] = `Bearer ${opts.token}`;
  if (opts?.businessId) headers['X-Business-Id'] = opts.businessId;

  return app.request(
    path,
    {
      method,
      headers,
      body: opts?.body ? JSON.stringify(opts.body) : undefined
    },
    { DEV_MODE: 'true', FIREBASE_PROJECT_ID: 'tubill-test' }
  );
}

describe('TuBill API Integration & Security', () => {
  it('rejects unauthenticated requests and enforces cross-business tenant isolation', async () => {
    const db = new MemoryDataStore();
    const app = createApp(db);

    const unauth = await req(app, 'GET', '/api/v1/auth/me');
    expect(unauth.status).toBe(401);

    // User 1 creates business
    const bRes = await req(app, 'POST', '/api/v1/businesses', {
      token: 'dev:user1:u1@example.com',
      body: {
        businessName: 'Sharma Electronics',
        ownerName: 'Rahul Sharma',
        mobile: '9876543210',
        email: 'rahul@sharma.in',
        address: 'MG Road',
        stateCode: '27',
        district: 'Pune',
        pinCode: '411001',
        isGstRegistered: true,
        gstin: '27AAPFU0939F1ZV',
        businessType: 'retail',
        businessCategory: 'Electronics'
      }
    });
    expect(bRes.status).toBe(201);
    const bJson = (await bRes.json()) as any;
    const businessId = bJson.data.id;

    // User 2 tries to access User 1's business products -> 403 Forbidden
    const crossAccess = await req(app, 'GET', '/api/v1/products', {
      token: 'dev:user2:u2@example.com',
      businessId
    });
    expect(crossAccess.status).toBe(403);
  });

  it('handles full billing lifecycle: product, customer, purchase, concurrent invoices, split payment & reports', async () => {
    const db = new MemoryDataStore();
    const app = createApp(db);
    const token = 'dev:owner1:owner@tubill.in';

    const bRes = await req(app, 'POST', '/api/v1/businesses', {
      token,
      body: {
        businessName: 'TuBill Mart',
        ownerName: 'Amit Verma',
        mobile: '9876543210',
        email: 'amit@tubill.in',
        address: 'Main Bazaar',
        stateCode: '27',
        district: 'Mumbai',
        pinCode: '400001',
        isGstRegistered: true,
        gstin: '27AAPFU0939F1ZV',
        businessType: 'retail',
        businessCategory: 'General Store',
        invoicePrefix: 'TUB'
      }
    });
    const businessId = ((await bRes.json()) as any).data.id;

    // Create product with 10 opening stock
    const pRes = await req(app, 'POST', '/api/v1/products', {
      token,
      businessId,
      body: {
        name: 'Wireless Mouse',
        sku: 'WM-001',
        hsnCode: '8471',
        unit: 'PCS',
        purchasePricePaise: 30000,
        sellingPricePaise: 50000,
        gstRate: 18,
        openingStock: 10,
        minStockLevel: 3
      }
    });
    expect(pRes.status).toBe(201);
    const product = ((await pRes.json()) as any).data;

    // Create supplier & purchase 5 more units -> stock becomes 15
    const supRes = await req(app, 'POST', '/api/v1/suppliers', {
      token,
      businessId,
      body: { name: 'Tech Distributors', mobile: '9988776655', stateCode: '27' }
    });
    const supplier = ((await supRes.json()) as any).data;

    const purRes = await req(app, 'POST', '/api/v1/purchases', {
      token,
      businessId,
      body: {
        supplierId: supplier.id,
        supplierInvoiceNumber: 'SUP-101',
        amountPaidPaise: 0,
        items: [
          {
            productId: product.id,
            productName: product.name,
            unit: 'PCS',
            quantity: 5,
            ratePaise: 30000,
            gstRate: 18
          }
        ]
      }
    });
    expect(purRes.status).toBe(201);

    // Create customer
    const custRes = await req(app, 'POST', '/api/v1/customers', {
      token,
      businessId,
      body: { name: 'Kiran Traders', mobile: '9123456789', stateCode: '27', customerType: 'b2b' }
    });
    const customer = ((await custRes.json()) as any).data;

    // Concurrent invoice finalization -> unique sequential numbers & accurate stock deduction
    const [inv1Res, inv2Res] = await Promise.all([
      req(app, 'POST', '/api/v1/invoices', {
        token,
        businessId,
        body: {
          customerId: customer.id,
          customerName: customer.name,
          finalize: true,
          idempotencyKey: 'inv-key-1',
          items: [
            {
              productId: product.id,
              productName: product.name,
              hsnCode: '8471',
              unit: 'PCS',
              quantity: 2,
              ratePaise: 50000,
              gstRate: 18
            }
          ],
          paymentSplits: [
            { mode: 'upi', amountPaise: 50000 },
            { mode: 'cash', amountPaise: 50000 }
          ]
        }
      }),
      req(app, 'POST', '/api/v1/invoices', {
        token,
        businessId,
        body: {
          customerId: customer.id,
          customerName: customer.name,
          finalize: true,
          idempotencyKey: 'inv-key-2',
          items: [
            {
              productId: product.id,
              productName: product.name,
              hsnCode: '8471',
              unit: 'PCS',
              quantity: 1,
              ratePaise: 50000,
              gstRate: 18
            }
          ],
          paymentSplits: [{ mode: 'cash', amountPaise: 59000 }]
        }
      })
    ]);

    expect(inv1Res.status).toBe(201);
    expect(inv2Res.status).toBe(201);
    const inv1 = ((await inv1Res.json()) as any).data;
    const inv2 = ((await inv2Res.json()) as any).data;
    expect(inv1.invoiceNumber).not.toBe(inv2.invoiceNumber);
    expect(inv1.grandTotalPaise).toBe(118000);
    expect(inv1.balanceDuePaise).toBe(18000);
    expect(inv1.paymentStatus).toBe('partial');

    // Duplicate invoice submission with same idempotencyKey returns existing invoice
    const dupInvRes = await req(app, 'POST', '/api/v1/invoices', {
      token,
      businessId,
      body: {
        customerId: customer.id,
        customerName: customer.name,
        finalize: true,
        idempotencyKey: 'inv-key-1',
        items: [
          {
            productId: product.id,
            productName: product.name,
            unit: 'PCS',
            quantity: 2,
            ratePaise: 50000,
            gstRate: 18
          }
        ]
      }
    });
    const dupInv = ((await dupInvRes.json()) as any).data;
    expect(dupInv.id).toBe(inv1.id);

    // Finalized invoice cannot be edited
    const editFinal = await req(app, 'PUT', `/api/v1/invoices/${inv1.id}`, {
      token,
      businessId,
      body: {
        customerName: 'Tampered',
        items: [{ productName: 'X', unit: 'PCS', quantity: 1, ratePaise: 100, gstRate: 0 }]
      }
    });
    expect(editFinal.status).toBe(409);

    // Stock should be 10 + 5 - 2 - 1 = 12
    const prodCheck = await req(app, 'GET', `/api/v1/products/${product.id}`, { token, businessId });
    expect(((await prodCheck.json()) as any).data.currentStock).toBe(12);

    // Dashboard reflects real data
    const dashRes = await req(app, 'GET', '/api/v1/dashboard?range=30d', { token, businessId });
    const dash = ((await dashRes.json()) as any).data;
    expect(dash.totalSalesRangePaise).toBe(177000);
    expect(dash.outstandingReceivablesPaise).toBe(18000);
  });
});
