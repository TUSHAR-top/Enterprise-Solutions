import Dexie, { Table } from 'dexie';
import { Customer, Product } from '@tubill/shared';

export interface OfflineDraftInvoice {
  localId: string;
  businessId: string;
  payload: any;
  customerName: string;
  grandTotalPaise: number;
  syncStatus: 'pending' | 'syncing' | 'synced' | 'failed';
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

class TuBillDexieDB extends Dexie {
  products!: Table<Product, string>;
  customers!: Table<Customer, string>;
  draftInvoices!: Table<OfflineDraftInvoice, string>;

  constructor() {
    super('TuBillOfflineDB');
    this.version(1).stores({
      products: 'id, businessId, name, sku, barcode',
      customers: 'id, businessId, name, mobile',
      draftInvoices: 'localId, businessId, syncStatus, updatedAt'
    });
  }
}

export const offlineDb = new TuBillDexieDB();
