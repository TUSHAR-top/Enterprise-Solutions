import { InventoryMovement, InventoryMovementType, Product } from '@tubill/shared';
import { TransactionContext } from '../repositories/datastore';

export interface StockBalanceDoc {
  id: string;
  businessId: string;
  productId: string;
  quantity: number;
  updatedAt: string;
}

export async function applyStockMovementTx(
  tx: TransactionContext,
  params: {
    businessId: string;
    productId: string;
    type: InventoryMovementType;
    quantityDelta: number;
    negativeStockAllowed: boolean;
    uid: string;
    referenceType?: 'invoice' | 'purchase' | 'manual' | 'credit_note' | 'debit_note';
    referenceId?: string;
    referenceNumber?: string;
    notes?: string;
  }
): Promise<{ product: Product; movement: InventoryMovement }> {
  const product = await tx.get<Product>('products', params.productId);
  if (!product || product.businessId !== params.businessId) {
    throw new Error(`PRODUCT_NOT_FOUND:${params.productId}`);
  }

  const balanceId = `${params.businessId}_${params.productId}`;
  const balanceDoc = await tx.get<StockBalanceDoc>('stockBalances', balanceId);
  const currentQty = balanceDoc ? balanceDoc.quantity : product.currentStock;
  const newQty = Number((currentQty + params.quantityDelta).toFixed(4));

  if (!params.negativeStockAllowed && newQty < 0) {
    throw new Error(`INSUFFICIENT_STOCK:${product.name}`);
  }

  const now = new Date().toISOString();
  tx.set('stockBalances', balanceId, {
    id: balanceId,
    businessId: params.businessId,
    productId: params.productId,
    quantity: newQty,
    updatedAt: now
  });

  const updatedProduct: Product = {
    ...product,
    currentStock: newQty,
    updatedAt: now
  };
  tx.set('products', product.id, updatedProduct);

  const movementId = crypto.randomUUID();
  const movement: InventoryMovement = {
    id: movementId,
    businessId: params.businessId,
    productId: product.id,
    productName: product.name,
    type: params.type,
    quantityDelta: params.quantityDelta,
    balanceAfter: newQty,
    referenceType: params.referenceType,
    referenceId: params.referenceId,
    referenceNumber: params.referenceNumber,
    notes: params.notes,
    createdBy: params.uid,
    createdAt: now
  };
  tx.set('inventoryMovements', movementId, movement);

  return { product: updatedProduct, movement };
}
