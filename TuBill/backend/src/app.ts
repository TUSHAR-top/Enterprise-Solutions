import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { AppContextEnv } from './config/env';
import { authMiddleware } from './middleware/auth';
import { DataStore, FirestoreRestDataStore, MemoryDataStore } from './repositories/datastore';
import { authRoutes } from './routes/auth.routes';
import { businessesRoutes } from './routes/businesses.routes';
import { categoriesRoutes, productsRoutes } from './routes/catalog.routes';
import { expensesRoutes } from './routes/expenses.routes';
import { inventoryRoutes } from './routes/inventory.routes';
import { invoicesRoutes } from './routes/invoices.routes';
import { customersRoutes, suppliersRoutes } from './routes/parties.routes';
import { paymentsRoutes } from './routes/payments.routes';
import { purchasesRoutes } from './routes/purchases.routes';
import { dashboardRoutes, exportRoutes, reportsRoutes } from './routes/reports.routes';
import { fail, ok } from './utils/response';

const sharedMemoryDb = new MemoryDataStore();

export function createApp(injectedDb?: DataStore) {
  const app = new Hono<AppContextEnv>();

  app.use('*', async (c, next) => {
    const origin = c.env?.CORS_ORIGIN || '*';
    const corsMiddleware = cors({
      origin,
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'X-Business-Id', 'Idempotency-Key']
    });
    return corsMiddleware(c, next);
  });

  app.use('*', async (c, next) => {
    c.set('requestId', crypto.randomUUID());
    if (injectedDb) {
      c.set('db', injectedDb);
    } else if (
      c.env?.FIREBASE_PROJECT_ID &&
      c.env?.FIREBASE_CLIENT_EMAIL &&
      c.env?.FIREBASE_PRIVATE_KEY &&
      c.env?.DEV_MODE !== 'true'
    ) {
      c.set(
        'db',
        new FirestoreRestDataStore(
          c.env.FIREBASE_PROJECT_ID,
          c.env.FIREBASE_CLIENT_EMAIL,
          c.env.FIREBASE_PRIVATE_KEY
        )
      );
    } else {
      c.set('db', sharedMemoryDb);
    }
    return next();
  });

  app.onError((err, c) => {
    console.error(`[${c.get('requestId')}] Unhandled error:`, err);
    return fail(c, 'INTERNAL_ERROR', 'An unexpected server error occurred', 500);
  });

  app.get('/api/v1/health', (c) =>
    ok(c, {
      service: 'TuBill API',
      status: 'healthy',
      timestamp: new Date().toISOString()
    })
  );

  app.use('/api/v1/*', authMiddleware);

  app.route('/api/v1/auth', authRoutes);
  app.route('/api/v1/businesses', businessesRoutes);
  app.route('/api/v1/dashboard', dashboardRoutes);
  app.route('/api/v1/categories', categoriesRoutes);
  app.route('/api/v1/products', productsRoutes);
  app.route('/api/v1/inventory', inventoryRoutes);
  app.route('/api/v1/customers', customersRoutes);
  app.route('/api/v1/suppliers', suppliersRoutes);
  app.route('/api/v1/invoices', invoicesRoutes);
  app.route('/api/v1/purchases', purchasesRoutes);
  app.route('/api/v1/payments', paymentsRoutes);
  app.route('/api/v1/expenses', expensesRoutes);
  app.route('/api/v1/reports', reportsRoutes);
  app.route('/api/v1/export', exportRoutes);

  return app;
}
