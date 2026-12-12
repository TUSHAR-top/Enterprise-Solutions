import { SignJWT, importPKCS8 } from 'jose';

export interface QueryFilter {
  field: string;
  op: '==' | '>=' | '<=' | '>' | '<';
  value: string | number | boolean;
}

export interface QueryOptions {
  filters?: QueryFilter[];
  orderBy?: { field: string; direction?: 'asc' | 'desc' };
  limit?: number;
}

export interface TransactionContext {
  get<T>(collection: string, id: string): Promise<T | null>;
  set<T extends Record<string, any>>(collection: string, id: string, data: T): void;
  delete(collection: string, id: string): void;
}

export interface DataStore {
  get<T>(collection: string, id: string): Promise<T | null>;
  set<T extends Record<string, any>>(collection: string, id: string, data: T): Promise<void>;
  delete(collection: string, id: string): Promise<void>;
  query<T>(collection: string, options?: QueryOptions): Promise<T[]>;
  runTransaction<R>(fn: (tx: TransactionContext) => Promise<R>): Promise<R>;
}

/**
 * In-memory DataStore for unit/integration tests and local DEV_MODE without Firestore credentials.
 * Uses a promise-chain mutex for serialized atomic transactions.
 */
export class MemoryDataStore implements DataStore {
  private store = new Map<string, Map<string, Record<string, any>>>();
  private txLock: Promise<void> = Promise.resolve();

  private getCol(name: string): Map<string, Record<string, any>> {
    let col = this.store.get(name);
    if (!col) {
      col = new Map();
      this.store.set(name, col);
    }
    return col;
  }

  async get<T>(collection: string, id: string): Promise<T | null> {
    const doc = this.getCol(collection).get(id);
    return doc ? (structuredClone(doc) as T) : null;
  }

  async set<T extends Record<string, any>>(collection: string, id: string, data: T): Promise<void> {
    this.getCol(collection).set(id, structuredClone(data));
  }

  async delete(collection: string, id: string): Promise<void> {
    this.getCol(collection).delete(id);
  }

  async query<T>(collection: string, options?: QueryOptions): Promise<T[]> {
    let items = Array.from(this.getCol(collection).values()).map((d) => structuredClone(d));

    if (options?.filters) {
      for (const f of options.filters) {
        items = items.filter((item) => {
          const val = item[f.field];
          switch (f.op) {
            case '==':
              return val === f.value;
            case '>=':
              return val >= f.value;
            case '<=':
              return val <= f.value;
            case '>':
              return val > f.value;
            case '<':
              return val < f.value;
          }
        });
      }
    }

    if (options?.orderBy) {
      const { field, direction = 'asc' } = options.orderBy;
      items.sort((a, b) => {
        const va = a[field];
        const vb = b[field];
        if (va === vb) return 0;
        const cmp = va < vb ? -1 : 1;
        return direction === 'asc' ? cmp : -cmp;
      });
    }

    if (options?.limit && options.limit > 0) {
      items = items.slice(0, options.limit);
    }

    return items as T[];
  }

  async runTransaction<R>(fn: (tx: TransactionContext) => Promise<R>): Promise<R> {
    let release!: () => void;
    const prev = this.txLock;
    this.txLock = new Promise<void>((res) => {
      release = res;
    });

    await prev;
    try {
      const stagedWrites: Array<{ type: 'set' | 'delete'; collection: string; id: string; data?: any }> = [];
      const tx: TransactionContext = {
        get: async <T>(collection: string, id: string): Promise<T | null> => {
          // Check staged writes first
          for (let i = stagedWrites.length - 1; i >= 0; i--) {
            const w = stagedWrites[i];
            if (w.collection === collection && w.id === id) {
              return w.type === 'delete' ? null : (structuredClone(w.data) as T);
            }
          }
          return this.get<T>(collection, id);
        },
        set: <T extends Record<string, any>>(collection: string, id: string, data: T) => {
          stagedWrites.push({ type: 'set', collection, id, data: structuredClone(data) });
        },
        delete: (collection: string, id: string) => {
          stagedWrites.push({ type: 'delete', collection, id });
        }
      };

      const result = await fn(tx);
      for (const w of stagedWrites) {
        if (w.type === 'set') {
          this.getCol(w.collection).set(w.id, w.data);
        } else {
          this.getCol(w.collection).delete(w.id);
        }
      }
      return result;
    } finally {
      release();
    }
  }
}

/**
 * Cloud Firestore REST API v1 DataStore for Cloudflare Workers.
 * Uses Web Crypto RS256 via `jose` to mint short-lived Google OAuth2 access tokens.
 */
export class FirestoreRestDataStore implements DataStore {
  private cachedToken: { token: string; expiresAt: number } | null = null;
  private readonly baseUrl: string;

  constructor(
    private readonly projectId: string,
    private readonly clientEmail: string,
    private readonly privateKeyPem: string
  ) {
    this.baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
  }

  private async getAccessToken(): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    if (this.cachedToken && this.cachedToken.expiresAt - 60 > now) {
      return this.cachedToken.token;
    }

    const normalizedPem = this.privateKeyPem.replace(/\\n/g, '\n');
    const privateKey = await importPKCS8(normalizedPem, 'RS256');
    const assertion = await new SignJWT({
      scope: 'https://www.googleapis.com/auth/datastore'
    })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(this.clientEmail)
      .setSubject(this.clientEmail)
      .setAudience('https://oauth2.googleapis.com/token')
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(privateKey);

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion
      })
    });

    if (!res.ok) {
      throw new Error(`Failed to obtain Google OAuth2 token: ${res.status}`);
    }

    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.cachedToken = {
      token: json.access_token,
      expiresAt: now + (json.expires_in || 3600)
    };
    return this.cachedToken.token;
  }

  private toFirestoreValue(val: any): any {
    if (val === null || val === undefined) return { nullValue: null };
    if (typeof val === 'boolean') return { booleanValue: val };
    if (typeof val === 'number') {
      return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
    }
    if (typeof val === 'string') return { stringValue: val };
    if (Array.isArray(val)) {
      return { arrayValue: { values: val.map((v) => this.toFirestoreValue(v)) } };
    }
    if (typeof val === 'object') {
      const fields: Record<string, any> = {};
      for (const [k, v] of Object.entries(val)) {
        if (v !== undefined) {
          fields[k] = this.toFirestoreValue(v);
        }
      }
      return { mapValue: { fields } };
    }
    return { stringValue: String(val) };
  }

  private fromFirestoreValue(val: any): any {
    if (!val || typeof val !== 'object') return null;
    if ('nullValue' in val) return null;
    if ('booleanValue' in val) return val.booleanValue;
    if ('integerValue' in val) return Number(val.integerValue);
    if ('doubleValue' in val) return Number(val.doubleValue);
    if ('stringValue' in val) return val.stringValue;
    if ('timestampValue' in val) return val.timestampValue;
    if ('arrayValue' in val) {
      return (val.arrayValue.values || []).map((v: any) => this.fromFirestoreValue(v));
    }
    if ('mapValue' in val) {
      const obj: Record<string, any> = {};
      for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
        obj[k] = this.fromFirestoreValue(v);
      }
      return obj;
    }
    return null;
  }

  private toDocument(data: Record<string, any>): { fields: Record<string, any> } {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined) {
        fields[k] = this.toFirestoreValue(v);
      }
    }
    return { fields };
  }

  private fromDocument<T>(doc: any): T {
    const obj: Record<string, any> = {};
    for (const [k, v] of Object.entries(doc.fields || {})) {
      obj[k] = this.fromFirestoreValue(v);
    }
    return obj as T;
  }

  async get<T>(collection: string, id: string): Promise<T | null> {
    const token = await this.getAccessToken();
    const res = await fetch(`${this.baseUrl}/${collection}/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Firestore GET failed: ${res.status}`);
    const doc = await res.json();
    return this.fromDocument<T>(doc);
  }

  async set<T extends Record<string, any>>(collection: string, id: string, data: T): Promise<void> {
    const token = await this.getAccessToken();
    const res = await fetch(`${this.baseUrl}/${collection}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(this.toDocument(data))
    });
    if (!res.ok) throw new Error(`Firestore SET failed: ${res.status}`);
  }

  async delete(collection: string, id: string): Promise<void> {
    const token = await this.getAccessToken();
    const res = await fetch(`${this.baseUrl}/${collection}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok && res.status !== 404) throw new Error(`Firestore DELETE failed: ${res.status}`);
  }

  async query<T>(collection: string, options?: QueryOptions): Promise<T[]> {
    const token = await this.getAccessToken();
    const structuredQuery: any = {
      from: [{ collectionId: collection }]
    };

    if (options?.filters && options.filters.length > 0) {
      const opMap: Record<string, string> = {
        '==': 'EQUAL',
        '>=': 'GREATER_THAN_OR_EQUAL',
        '<=': 'LESS_THAN_OR_EQUAL',
        '>': 'GREATER_THAN',
        '<': 'LESS_THAN'
      };
      const filters = options.filters.map((f) => ({
        fieldFilter: {
          field: { fieldPath: f.field },
          op: opMap[f.op],
          value: this.toFirestoreValue(f.value)
        }
      }));
      structuredQuery.where =
        filters.length === 1
          ? filters[0]
          : { compositeFilter: { op: 'AND', filters } };
    }

    if (options?.orderBy) {
      structuredQuery.orderBy = [
        {
          field: { fieldPath: options.orderBy.field },
          direction: options.orderBy.direction === 'desc' ? 'DESCENDING' : 'ASCENDING'
        }
      ];
    }

    if (options?.limit) {
      structuredQuery.limit = options.limit;
    }

    const res = await fetch(`${this.baseUrl}:runQuery`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ structuredQuery })
    });

    if (!res.ok) throw new Error(`Firestore QUERY failed: ${res.status}`);
    const rows = (await res.json()) as Array<{ document?: any }>;
    return rows.filter((r) => r.document).map((r) => this.fromDocument<T>(r.document));
  }

  async runTransaction<R>(fn: (tx: TransactionContext) => Promise<R>): Promise<R> {
    const token = await this.getAccessToken();
    const beginRes = await fetch(`${this.baseUrl}:beginTransaction`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ options: { readWrite: {} } })
    });
    if (!beginRes.ok) throw new Error(`Firestore beginTransaction failed: ${beginRes.status}`);
    const { transaction } = (await beginRes.json()) as { transaction: string };

    const writes: any[] = [];
    const docBase = `projects/${this.projectId}/databases/(default)/documents`;
    const tx: TransactionContext = {
      get: async <T>(collection: string, id: string): Promise<T | null> => {
        const res = await fetch(
          `${this.baseUrl}/${collection}/${encodeURIComponent(id)}?transaction=${encodeURIComponent(transaction)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`Firestore tx GET failed: ${res.status}`);
        return this.fromDocument<T>(await res.json());
      },
      set: <T extends Record<string, any>>(collection: string, id: string, data: T) => {
        writes.push({
          update: {
            name: `${docBase}/${collection}/${id}`,
            ...this.toDocument(data)
          }
        });
      },
      delete: (collection: string, id: string) => {
        writes.push({
          delete: `${docBase}/${collection}/${id}`
        });
      }
    };

    try {
      const result = await fn(tx);
      const commitRes = await fetch(`${this.baseUrl}:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ transaction, writes })
      });
      if (!commitRes.ok) throw new Error(`Firestore commit failed: ${commitRes.status}`);
      return result;
    } catch (e) {
      await fetch(`${this.baseUrl}:rollback`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ transaction })
      }).catch(() => {});
      throw e;
    }
  }
}
