# TuBill — Firestore Database Schema

## 1. Design Principles
- **Business-Scoped Collections:** Top-level collections with `businessId` indexed fields to avoid deep subcollection query limits and keep composite indexes predictable.
- **No Unbounded Arrays:** Line items in invoices/purchases are stored in structured sub-arrays only within reasonable invoice size limits (or normalized where needed); ledgers (`inventoryMovements`, `payments`, `auditLogs`) are separate collections paginated by `createdAt`.
- **Server-Trusted Financial State:** `invoiceCounters`, `stockBalances`, `inventoryMovements`, finalized `invoices`, and `payments` are written exclusively by the Cloudflare Workers backend.

## 2. Collections

### `users/{uid}`
- `uid`: string (Firebase Auth UID)
- `email`: string
- `displayName`: string
- `phone`: string?
- `preferredLanguage`: `'en' | 'hi'`
- `defaultBusinessId`: string?
- `createdAt`, `updatedAt`: ISO timestamp

### `businesses/{businessId}`
- `id`: string
- `ownerUid`: string
- `businessName`: string
- `ownerName`: string
- `mobile`: string
- `email`: string
- `address`: string
- `stateCode`: string (2-digit Indian GST state code, e.g. `'27'` for Maharashtra)
- `stateName`: string
- `district`: string
- `pinCode`: string
- `isGstRegistered`: boolean
- `gstin`: string? (15-char validated format + checksum)
- `pan`: string?
- `businessType`: `'retail' | 'wholesale' | 'distributor' | 'trader' | 'manufacturer' | 'service' | 'freelancer' | 'other'`
- `businessCategory`: string
- `logoBase64`: string? (small compressed data URL to avoid paid storage)
- `financialYearStartMonth`: number (default `4` for April)
- `invoicePrefix`: string (e.g. `'TUB'`)
- `invoiceStartNumber`: number (default `1`)
- `defaultTaxInclusive`: boolean
- `bankDetails`: `{ bankName, accountNumber, ifsc, upiId }`?
- `defaultNotes`: string?
- `defaultTerms`: string?
- `negativeStockAllowed`: boolean
- `lowStockThreshold`: number
- `createdAt`, `updatedAt`: ISO timestamp

### `businessMembers/{businessId}_{uid}`
- `id`: string (`${businessId}_${uid}`)
- `businessId`: string
- `uid`: string
- `role`: `'owner' | 'manager' | 'cashier'`
- `active`: boolean
- `createdAt`: ISO timestamp

### `categories/{categoryId}`
- `id`, `businessId`, `name`, `description?`, `active`, `createdAt`, `updatedAt`

### `products/{productId}`
- `id`, `businessId`, `name`, `sku`, `barcode?`, `hsnCode?`, `categoryId?`, `categoryName?`, `brand?`, `description?`
- `unit`: string (PCS, KG, LTR, BOX, MTR, etc.)
- `purchasePricePaise`: number
- `sellingPricePaise`: number
- `mrpPaise`: number
- `gstRate`: number (0, 5, 12, 18, 28)
- `cessRate`: number (0+)
- `openingStock`: number
- `currentStock`: number (mirrored from `stockBalances` for fast listing)
- `minStockLevel`: number
- `imageUrl?`: string
- `active`: boolean
- `createdAt`, `updatedAt`

### `stockBalances/{businessId}_{productId}`
- `id`, `businessId`, `productId`, `quantity`: number, `updatedAt`

### `inventoryMovements/{movementId}`
- `id`, `businessId`, `productId`, `productName`
- `type`: `'opening' | 'purchase_in' | 'sale_out' | 'adjustment_in' | 'adjustment_out' | 'sale_return_in' | 'purchase_return_out'`
- `quantityDelta`: number (positive or negative)
- `balanceAfter`: number
- `referenceType?`: `'invoice' | 'purchase' | 'manual' | 'credit_note' | 'debit_note'`
- `referenceId?`: string
- `referenceNumber?`: string
- `notes?`: string
- `createdBy`: string (uid)
- `createdAt`: ISO timestamp

### `customers/{customerId}`
- `id`, `businessId`, `name`, `businessName?`, `mobile`, `email?`, `gstin?`, `billingAddress?`, `shippingAddress?`, `stateCode?`, `stateName?`, `pinCode?`
- `customerType`: `'retail' | 'wholesale' | 'b2b' | 'walk_in'`
- `openingBalancePaise`: number
- `outstandingBalancePaise`: number
- `creditLimitPaise`: number
- `notes?`, `active`: boolean, `createdAt`, `updatedAt`

### `suppliers/{supplierId}`
- `id`, `businessId`, `name`, `companyName?`, `mobile`, `email?`, `gstin?`, `address?`, `stateCode?`, `stateName?`, `pinCode?`
- `openingPayablePaise`: number
- `outstandingPayablePaise`: number
- `notes?`, `active`: boolean, `createdAt`, `updatedAt`

### `invoiceCounters/{businessId}_{financialYear}`
- `id`, `businessId`, `financialYear` (e.g. `'2026-27'`), `prefix`, `lastSequence`: number, `updatedAt`

### `invoices/{invoiceId}`
- `id`, `businessId`, `invoiceType`: `'tax_invoice' | 'bill_of_supply' | 'non_gst' | 'credit_note' | 'debit_note'`
- `status`: `'draft' | 'finalized' | 'cancelled'`
- `invoiceNumber`: string? (null/temp for draft, allocated e.g. `TUB/2026-27/0001` on finalize)
- `invoiceDate`: string (YYYY-MM-DD)
- `financialYear`: string (`'2026-27'`)
- `idempotencyKey`: string?
- `sellerSnapshot`: `{ businessName, gstin, address, stateCode, stateName, mobile, email, bankDetails }`
- `customerId?`, `customerName`, `customerMobile?`, `customerGstin?`, `billingAddress?`, `shippingAddress?`
- `placeOfSupplyStateCode`: string
- `placeOfSupplyStateName`: string
- `isInterState`: boolean
- `reverseCharge`: boolean
- `taxInclusive`: boolean
- `items`: Array of immutable item snapshots (`productId`, `productName`, `hsnCode`, `unit`, `quantity`, `ratePaise`, `discountPaise`, `taxableValuePaise`, `gstRate`, `cgstPaise`, `sgstPaise`, `igstPaise`, `cessRate`, `cessPaise`, `totalPaise`)
- `subtotalPaise`, `itemDiscountTotalPaise`, `invoiceDiscountPaise`, `taxableTotalPaise`
- `cgstTotalPaise`, `sgstTotalPaise`, `igstTotalPaise`, `cessTotalPaise`, `roundOffPaise`, `grandTotalPaise`
- `amountPaidPaise`, `balanceDuePaise`, `paymentStatus`: `'unpaid' | 'partial' | 'paid'`
- `paymentSplits`: Array of `{ mode, amountPaise, reference? }`
- `notes?`, `terms?`, `linkedInvoiceId?` (for credit/debit notes)
- `createdBy`, `finalizedAt?`, `cancelledAt?`, `cancelReason?`, `createdAt`, `updatedAt`

### `purchases/{purchaseId}`
- `id`, `businessId`, `supplierId`, `supplierName`, `supplierGstin?`, `supplierInvoiceNumber`, `purchaseDate`
- `status`: `'recorded' | 'returned' | 'cancelled'`
- `isInterState`: boolean
- `items`: Array of `{ productId, productName, hsnCode?, unit, quantity, ratePaise, discountPaise, taxableValuePaise, gstRate, cgstPaise, sgstPaise, igstPaise, totalPaise }`
- `additionalChargesPaise`, `taxableTotalPaise`, `cgstTotalPaise`, `sgstTotalPaise`, `igstTotalPaise`, `grandTotalPaise`
- `amountPaidPaise`, `balanceDuePaise`, `paymentStatus`: `'unpaid' | 'partial' | 'paid'`
- `notes?`, `idempotencyKey?`, `createdBy`, `createdAt`, `updatedAt`

### `payments/{paymentId}`
- `id`, `businessId`, `partyType`: `'customer' | 'supplier'`
- `partyId`, `partyName`
- `referenceType?`: `'invoice' | 'purchase' | 'advance'`
- `referenceId?`, `referenceNumber?`
- `amountPaise`, `mode`: `'cash' | 'upi' | 'card' | 'bank_transfer' | 'cheque' | 'other'`
- `paymentDate`, `referenceNo?`, `notes?`, `idempotencyKey`
- `createdBy`, `createdAt`

### `expenses/{expenseId}`
- `id`, `businessId`, `category`, `description`, `amountPaise`, `gstAmountPaise`, `expenseDate`, `paymentMode`, `supplierId?`, `supplierName?`, `notes?`, `active`: boolean, `createdBy`, `createdAt`, `updatedAt`

### `auditLogs/{logId}`
- `id`, `businessId`, `uid`, `action`, `entityType`, `entityId`, `details`, `createdAt`
