import { DataStore, TransactionContext } from '../repositories/datastore';

export async function recordAuditLog(
  target: DataStore | TransactionContext,
  params: {
    businessId: string;
    uid: string;
    action: string;
    entityType: string;
    entityId: string;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  const id = crypto.randomUUID();
  const doc = {
    id,
    businessId: params.businessId,
    uid: params.uid,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    details: params.details || {},
    createdAt: new Date().toISOString()
  };

  if ('query' in target) {
    await target.set('auditLogs', id, doc);
  } else {
    target.set('auditLogs', id, doc);
  }
}
