import { Injectable, inject, signal } from '@angular/core';
import { Customer, Product } from '@tubill/shared';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { OfflineDraftInvoice, offlineDb } from './offline-db.service';

@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly isOnline = signal(navigator.onLine);
  readonly syncState = signal<'idle' | 'syncing' | 'error'>('idle');
  readonly pendingCount = signal(0);

  constructor() {
    window.addEventListener('online', () => {
      this.isOnline.set(true);
      this.syncPendingDrafts();
    });
    window.addEventListener('offline', () => this.isOnline.set(false));
    this.refreshPendingCount();
  }

  async refreshPendingCount(): Promise<void> {
    const count = await offlineDb.draftInvoices
      .where('syncStatus')
      .anyOf(['pending', 'failed'])
      .count();
    this.pendingCount.set(count);
  }

  async cacheBusinessCatalog(businessId: string): Promise<void> {
    if (!this.isOnline()) return;
    try {
      const [products, customers] = await Promise.all([
        this.api.get<Product[]>('/products'),
        this.api.get<Customer[]>('/customers')
      ]);
      await offlineDb.transaction('rw', offlineDb.products, offlineDb.customers, async () => {
        await offlineDb.products.where('businessId').equals(businessId).delete();
        await offlineDb.customers.where('businessId').equals(businessId).delete();
        if (products.length) await offlineDb.products.bulkPut(products);
        if (customers.length) await offlineDb.customers.bulkPut(customers);
      });
    } catch {
      // Non-fatal cache refresh error
    }
  }

  async saveOfflineDraft(draft: Omit<OfflineDraftInvoice, 'syncStatus' | 'createdAt' | 'updatedAt'>): Promise<void> {
    const now = new Date().toISOString();
    await offlineDb.draftInvoices.put({
      ...draft,
      syncStatus: 'pending',
      createdAt: now,
      updatedAt: now
    });
    await this.refreshPendingCount();
  }

  async getOfflineDrafts(businessId: string): Promise<OfflineDraftInvoice[]> {
    return offlineDb.draftInvoices.where('businessId').equals(businessId).toArray();
  }

  async syncPendingDrafts(): Promise<number> {
    const businessId = this.auth.activeBusiness()?.id;
    if (!this.isOnline() || !businessId) return 0;

    const pending = await offlineDb.draftInvoices
      .where('businessId')
      .equals(businessId)
      .filter((d) => d.syncStatus === 'pending' || d.syncStatus === 'failed')
      .toArray();

    if (pending.length === 0) return 0;

    this.syncState.set('syncing');
    let syncedCount = 0;

    for (const draft of pending) {
      await offlineDb.draftInvoices.update(draft.localId, { syncStatus: 'syncing' });
      try {
        // Server allocates official invoice number using idempotencyKey
        await this.api.post('/invoices', {
          ...draft.payload,
          idempotencyKey: draft.localId
        });
        await offlineDb.draftInvoices.delete(draft.localId);
        syncedCount++;
      } catch (e: any) {
        await offlineDb.draftInvoices.update(draft.localId, {
          syncStatus: 'failed',
          lastError: e?.message || 'Sync failed',
          updatedAt: new Date().toISOString()
        });
        this.syncState.set('error');
      }
    }

    await this.refreshPendingCount();
    if (this.syncState() !== 'error') {
      this.syncState.set('idle');
    }
    return syncedCount;
  }
}
