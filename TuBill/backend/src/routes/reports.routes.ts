import { Hono } from 'hono';
import {
  Customer,
  DashboardSummary,
  Expense,
  InventoryMovement,
  Invoice,
  Payment,
  Product,
  Purchase,
  Supplier
} from '@tubill/shared';
import { AppContextEnv } from '../config/env';
import { businessMiddleware } from '../middleware/business';
import { ok } from '../utils/response';

function resolveDateRange(range: string | undefined, from?: string, to?: string): { start: string; end: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  switch (range) {
    case 'today':
      return { start: today, end: today };
    case 'yesterday': {
      const y = new Date(now);
      y.setUTCDate(y.getUTCDate() - 1);
      const ys = y.toISOString().slice(0, 10);
      return { start: ys, end: ys };
    }
    case '7d': {
      const d = new Date(now);
      d.setUTCDate(d.getUTCDate() - 6);
      return { start: d.toISOString().slice(0, 10), end: today };
    }
    case 'prev_month': {
      const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
      return { start: first.toISOString().slice(0, 10), end: last.toISOString().slice(0, 10) };
    }
    case 'month': {
      const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      return { start: first.toISOString().slice(0, 10), end: today };
    }
    case 'custom':
      return { start: from || '2000-01-01', end: to || today };
    case '30d':
    default: {
      const d = new Date(now);
      d.setUTCDate(d.getUTCDate() - 29);
      return { start: d.toISOString().slice(0, 10), end: today };
    }
  }
}

export const dashboardRoutes = new Hono<AppContextEnv>();
dashboardRoutes.use('*', businessMiddleware);

dashboardRoutes.get('/', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const { start, end } = resolveDateRange(c.req.query('range'), c.req.query('from'), c.req.query('to'));
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;

  const [invoices, purchases, expenses, products, customers, suppliers, payments] = await Promise.all([
    db.query<Invoice>('invoices', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
    db.query<Purchase>('purchases', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
    db.query<Expense>('expenses', {
      filters: [
        { field: 'businessId', op: '==', value: businessId },
        { field: 'active', op: '==', value: true }
      ]
    }),
    db.query<Product>('products', {
      filters: [
        { field: 'businessId', op: '==', value: businessId },
        { field: 'active', op: '==', value: true }
      ]
    }),
    db.query<Customer>('customers', {
      filters: [
        { field: 'businessId', op: '==', value: businessId },
        { field: 'active', op: '==', value: true }
      ]
    }),
    db.query<Supplier>('suppliers', {
      filters: [
        { field: 'businessId', op: '==', value: businessId },
        { field: 'active', op: '==', value: true }
      ]
    }),
    db.query<Payment>('payments', {
      filters: [{ field: 'businessId', op: '==', value: businessId }],
      orderBy: { field: 'createdAt', direction: 'desc' },
      limit: 10
    })
  ]);

  const finalized = invoices.filter((i) => i.status === 'finalized' && i.invoiceType !== 'credit_note');
  const totalSalesTodayPaise = finalized
    .filter((i) => i.invoiceDate === today)
    .reduce((s, i) => s + i.grandTotalPaise, 0);
  const totalSalesMonthPaise = finalized
    .filter((i) => i.invoiceDate >= monthStart && i.invoiceDate <= today)
    .reduce((s, i) => s + i.grandTotalPaise, 0);

  const rangeInvoices = finalized.filter((i) => i.invoiceDate >= start && i.invoiceDate <= end);
  const totalSalesRangePaise = rangeInvoices.reduce((s, i) => s + i.grandTotalPaise, 0);

  const rangePurchases = purchases.filter((p) => p.purchaseDate >= start && p.purchaseDate <= end);
  const totalPurchasesPaise = rangePurchases.reduce((s, p) => s + p.grandTotalPaise, 0);

  const rangeExpenses = expenses.filter((e) => e.expenseDate >= start && e.expenseDate <= end);
  const totalExpensesPaise = rangeExpenses.reduce((s, e) => s + e.amountPaise, 0);

  const outstandingReceivablesPaise = customers.reduce((s, cu) => s + cu.outstandingBalancePaise, 0);
  const outstandingPayablesPaise = suppliers.reduce((s, su) => s + su.outstandingPayablePaise, 0);
  const estimatedGrossProfitPaise = totalSalesRangePaise - totalPurchasesPaise - totalExpensesPaise;

  // Sales trend by date
  const trendMap = new Map<string, number>();
  for (const inv of rangeInvoices) {
    trendMap.set(inv.invoiceDate, (trendMap.get(inv.invoiceDate) || 0) + inv.grandTotalPaise);
  }
  const salesTrend = Array.from(trendMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, totalPaise]) => ({ date, totalPaise }));

  // Payment mode breakdown
  const modeMap = new Map<string, number>();
  for (const p of payments) {
    if (p.partyType === 'customer') {
      modeMap.set(p.mode, (modeMap.get(p.mode) || 0) + p.amountPaise);
    }
  }
  const paymentModeBreakdown = Array.from(modeMap.entries()).map(([mode, totalPaise]) => ({
    mode,
    totalPaise
  }));

  // Top products
  const prodMap = new Map<string, { productName: string; quantity: number; revenuePaise: number }>();
  for (const inv of rangeInvoices) {
    for (const item of inv.items) {
      const existing = prodMap.get(item.productName) || {
        productName: item.productName,
        quantity: 0,
        revenuePaise: 0
      };
      existing.quantity += item.quantity;
      existing.revenuePaise += item.totalPaise;
      prodMap.set(item.productName, existing);
    }
  }
  const topProducts = Array.from(prodMap.values())
    .sort((a, b) => b.revenuePaise - a.revenuePaise)
    .slice(0, 5);

  const recentInvoices = [...invoices]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);

  const summary: DashboardSummary = {
    totalSalesTodayPaise,
    totalSalesMonthPaise,
    totalSalesRangePaise,
    totalPurchasesPaise,
    outstandingReceivablesPaise,
    outstandingPayablesPaise,
    totalExpensesPaise,
    estimatedGrossProfitPaise,
    totalProducts: products.length,
    lowStockCount: products.filter((p) => p.currentStock <= p.minStockLevel).length,
    totalCustomers: customers.length,
    totalSuppliers: suppliers.length,
    recentInvoices,
    recentPayments: payments.slice(0, 8),
    salesTrend,
    paymentModeBreakdown,
    topProducts
  };

  return ok(c, summary);
});

export const reportsRoutes = new Hono<AppContextEnv>();
reportsRoutes.use('*', businessMiddleware);

reportsRoutes.get('/summary', async (c) => {
  const businessId = c.get('businessId')!;
  const db = c.get('db');
  const from = c.req.query('from') || '2000-01-01';
  const to = c.req.query('to') || '2099-12-31';

  const [invoices, purchases, expenses, payments, products, customers, suppliers, movements] =
    await Promise.all([
      db.query<Invoice>('invoices', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
      db.query<Purchase>('purchases', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
      db.query<Expense>('expenses', {
        filters: [
          { field: 'businessId', op: '==', value: businessId },
          { field: 'active', op: '==', value: true }
        ]
      }),
      db.query<Payment>('payments', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
      db.query<Product>('products', {
        filters: [
          { field: 'businessId', op: '==', value: businessId },
          { field: 'active', op: '==', value: true }
        ]
      }),
      db.query<Customer>('customers', {
        filters: [
          { field: 'businessId', op: '==', value: businessId },
          { field: 'active', op: '==', value: true }
        ]
      }),
      db.query<Supplier>('suppliers', {
        filters: [
          { field: 'businessId', op: '==', value: businessId },
          { field: 'active', op: '==', value: true }
        ]
      }),
      db.query<InventoryMovement>('inventoryMovements', {
        filters: [{ field: 'businessId', op: '==', value: businessId }],
        orderBy: { field: 'createdAt', direction: 'desc' },
        limit: 200
      })
    ]);

  const sales = invoices.filter(
    (i) => i.status === 'finalized' && i.invoiceDate >= from && i.invoiceDate <= to
  );
  const filteredPurchases = purchases.filter((p) => p.purchaseDate >= from && p.purchaseDate <= to);
  const filteredExpenses = expenses.filter((e) => e.expenseDate >= from && e.expenseDate <= to);
  const filteredPayments = payments.filter((p) => p.paymentDate >= from && p.paymentDate <= to);

  // GST Summary
  const gstSummary = sales.reduce(
    (acc, inv) => {
      acc.taxablePaise += inv.taxableTotalPaise;
      acc.cgstPaise += inv.cgstTotalPaise;
      acc.sgstPaise += inv.sgstTotalPaise;
      acc.igstPaise += inv.igstTotalPaise;
      acc.cessPaise += inv.cessTotalPaise;
      acc.totalPaise += inv.grandTotalPaise;
      return acc;
    },
    { taxablePaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0, cessPaise: 0, totalPaise: 0 }
  );

  // HSN Summary
  const hsnMap = new Map<
    string,
    { hsnCode: string; quantity: number; taxablePaise: number; taxPaise: number; totalPaise: number }
  >();
  for (const inv of sales) {
    for (const item of inv.items) {
      const hsn = item.hsnCode || 'UNCLASSIFIED';
      const entry = hsnMap.get(hsn) || {
        hsnCode: hsn,
        quantity: 0,
        taxablePaise: 0,
        taxPaise: 0,
        totalPaise: 0
      };
      entry.quantity += item.quantity;
      entry.taxablePaise += item.taxableValuePaise;
      entry.taxPaise += item.cgstPaise + item.sgstPaise + item.igstPaise + item.cessPaise;
      entry.totalPaise += item.totalPaise;
      hsnMap.set(hsn, entry);
    }
  }

  // Cash flow
  const totalInflowPaise = filteredPayments
    .filter((p) => p.partyType === 'customer')
    .reduce((s, p) => s + p.amountPaise, 0);
  const totalOutflowPaise =
    filteredPayments.filter((p) => p.partyType === 'supplier').reduce((s, p) => s + p.amountPaise, 0) +
    filteredExpenses.reduce((s, e) => s + e.amountPaise, 0);

  return ok(c, {
    period: { from, to },
    salesCount: sales.length,
    salesTotalPaise: gstSummary.totalPaise,
    purchasesCount: filteredPurchases.length,
    purchasesTotalPaise: filteredPurchases.reduce((s, p) => s + p.grandTotalPaise, 0),
    expensesTotalPaise: filteredExpenses.reduce((s, e) => s + e.amountPaise, 0),
    gstSummary,
    hsnSummary: Array.from(hsnMap.values()),
    customerOutstandings: customers.filter((cu) => cu.outstandingBalancePaise > 0),
    supplierOutstandings: suppliers.filter((su) => su.outstandingPayablePaise > 0),
    stockValuationPaise: products.reduce(
      (s, p) => s + Math.round(p.currentStock * p.purchasePricePaise),
      0
    ),
    lowStockProducts: products.filter((p) => p.currentStock <= p.minStockLevel),
    recentMovements: movements.slice(0, 50),
    cashFlow: {
      inflowPaise: totalInflowPaise,
      outflowPaise: totalOutflowPaise,
      netPaise: totalInflowPaise - totalOutflowPaise
    },
    salesInvoices: sales,
    purchases: filteredPurchases,
    expenses: filteredExpenses,
    payments: filteredPayments
  });
});

export const exportRoutes = new Hono<AppContextEnv>();
exportRoutes.use('*', businessMiddleware);

exportRoutes.get('/json', async (c) => {
  const business = c.get('business')!;
  const businessId = business.id;
  const db = c.get('db');

  const [categories, products, customers, suppliers, invoices, purchases, payments, expenses, movements] =
    await Promise.all([
      db.query('categories', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
      db.query('products', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
      db.query('customers', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
      db.query('suppliers', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
      db.query('invoices', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
      db.query('purchases', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
      db.query('payments', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
      db.query('expenses', { filters: [{ field: 'businessId', op: '==', value: businessId }] }),
      db.query('inventoryMovements', { filters: [{ field: 'businessId', op: '==', value: businessId }] })
    ]);

  return ok(c, {
    exportedAt: new Date().toISOString(),
    business,
    categories,
    products,
    customers,
    suppliers,
    invoices,
    purchases,
    payments,
    expenses,
    inventoryMovements: movements
  });
});
