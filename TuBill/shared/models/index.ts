export type LanguageCode = 'en' | 'hi';

export type BusinessType =
  | 'retail'
  | 'wholesale'
  | 'distributor'
  | 'trader'
  | 'manufacturer'
  | 'service'
  | 'freelancer'
  | 'other';

export type PaymentMode =
  | 'cash'
  | 'upi'
  | 'card'
  | 'bank_transfer'
  | 'cheque'
  | 'credit'
  | 'other';

export type InvoiceType =
  | 'tax_invoice'
  | 'bill_of_supply'
  | 'non_gst'
  | 'credit_note'
  | 'debit_note';

export type InvoiceStatus = 'draft' | 'finalized' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'partial' | 'paid';

export type InventoryMovementType =
  | 'opening'
  | 'purchase_in'
  | 'sale_out'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'sale_return_in'
  | 'purchase_return_out';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  preferredLanguage: LanguageCode;
  defaultBusinessId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BankDetails {
  bankName?: string;
  accountNumber?: string;
  ifsc?: string;
  upiId?: string;
}

export interface Business {
  id: string;
  ownerUid: string;
  businessName: string;
  ownerName: string;
  mobile: string;
  email: string;
  address: string;
  stateCode: string;
  stateName: string;
  district: string;
  pinCode: string;
  isGstRegistered: boolean;
  gstin?: string;
  pan?: string;
  businessType: BusinessType;
  businessCategory: string;
  logoBase64?: string;
  financialYearStartMonth: number;
  invoicePrefix: string;
  invoiceStartNumber: number;
  defaultTaxInclusive: boolean;
  bankDetails?: BankDetails;
  defaultNotes?: string;
  defaultTerms?: string;
  negativeStockAllowed: boolean;
  lowStockThreshold: number;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessMember {
  id: string;
  businessId: string;
  uid: string;
  role: 'owner' | 'manager' | 'cashier';
  active: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  businessId: string;
  name: string;
  description?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  businessId: string;
  name: string;
  sku: string;
  barcode?: string;
  hsnCode?: string;
  categoryId?: string;
  categoryName?: string;
  brand?: string;
  description?: string;
  unit: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  mrpPaise: number;
  gstRate: number;
  cessRate: number;
  openingStock: number;
  currentStock: number;
  minStockLevel: number;
  imageUrl?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryMovement {
  id: string;
  businessId: string;
  productId: string;
  productName: string;
  type: InventoryMovementType;
  quantityDelta: number;
  balanceAfter: number;
  referenceType?: 'invoice' | 'purchase' | 'manual' | 'credit_note' | 'debit_note';
  referenceId?: string;
  referenceNumber?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  businessId: string;
  name: string;
  businessName?: string;
  mobile: string;
  email?: string;
  gstin?: string;
  billingAddress?: string;
  shippingAddress?: string;
  stateCode?: string;
  stateName?: string;
  pinCode?: string;
  customerType: 'retail' | 'wholesale' | 'b2b' | 'walk_in';
  openingBalancePaise: number;
  outstandingBalancePaise: number;
  creditLimitPaise: number;
  notes?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  businessId: string;
  name: string;
  companyName?: string;
  mobile: string;
  email?: string;
  gstin?: string;
  address?: string;
  stateCode?: string;
  stateName?: string;
  pinCode?: string;
  openingPayablePaise: number;
  outstandingPayablePaise: number;
  notes?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceItemInput {
  productId?: string;
  productName: string;
  hsnCode?: string;
  unit: string;
  quantity: number;
  ratePaise: number;
  discountPaise?: number;
  gstRate: number;
  cessRate?: number;
}

export interface InvoiceItemSnapshot extends InvoiceItemInput {
  discountPaise: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  cessRate: number;
  cessPaise: number;
  totalPaise: number;
}

export interface PaymentSplit {
  mode: PaymentMode;
  amountPaise: number;
  reference?: string;
}

export interface SellerSnapshot {
  businessName: string;
  gstin?: string;
  address: string;
  stateCode: string;
  stateName: string;
  mobile: string;
  email: string;
  logoBase64?: string;
  bankDetails?: BankDetails;
}

export interface Invoice {
  id: string;
  businessId: string;
  invoiceType: InvoiceType;
  status: InvoiceStatus;
  invoiceNumber?: string;
  invoiceDate: string;
  financialYear: string;
  idempotencyKey?: string;
  sellerSnapshot: SellerSnapshot;
  customerId?: string;
  customerName: string;
  customerMobile?: string;
  customerGstin?: string;
  billingAddress?: string;
  shippingAddress?: string;
  placeOfSupplyStateCode: string;
  placeOfSupplyStateName: string;
  isInterState: boolean;
  reverseCharge: boolean;
  taxInclusive: boolean;
  items: InvoiceItemSnapshot[];
  subtotalPaise: number;
  itemDiscountTotalPaise: number;
  invoiceDiscountPaise: number;
  taxableTotalPaise: number;
  cgstTotalPaise: number;
  sgstTotalPaise: number;
  igstTotalPaise: number;
  cessTotalPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  amountPaidPaise: number;
  balanceDuePaise: number;
  paymentStatus: PaymentStatus;
  paymentSplits: PaymentSplit[];
  notes?: string;
  terms?: string;
  linkedInvoiceId?: string;
  createdBy: string;
  finalizedAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Purchase {
  id: string;
  businessId: string;
  supplierId: string;
  supplierName: string;
  supplierGstin?: string;
  supplierInvoiceNumber: string;
  purchaseDate: string;
  status: 'recorded' | 'returned' | 'cancelled';
  isInterState: boolean;
  items: InvoiceItemSnapshot[];
  additionalChargesPaise: number;
  taxableTotalPaise: number;
  cgstTotalPaise: number;
  sgstTotalPaise: number;
  igstTotalPaise: number;
  cessTotalPaise: number;
  grandTotalPaise: number;
  amountPaidPaise: number;
  balanceDuePaise: number;
  paymentStatus: PaymentStatus;
  notes?: string;
  idempotencyKey?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  businessId: string;
  partyType: 'customer' | 'supplier';
  partyId: string;
  partyName: string;
  referenceType?: 'invoice' | 'purchase' | 'advance';
  referenceId?: string;
  referenceNumber?: string;
  amountPaise: number;
  mode: PaymentMode;
  paymentDate: string;
  referenceNo?: string;
  notes?: string;
  idempotencyKey: string;
  createdBy: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  businessId: string;
  category: string;
  description: string;
  amountPaise: number;
  gstAmountPaise: number;
  expenseDate: string;
  paymentMode: PaymentMode;
  supplierId?: string;
  supplierName?: string;
  notes?: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummary {
  totalSalesTodayPaise: number;
  totalSalesMonthPaise: number;
  totalSalesRangePaise: number;
  totalPurchasesPaise: number;
  outstandingReceivablesPaise: number;
  outstandingPayablesPaise: number;
  totalExpensesPaise: number;
  estimatedGrossProfitPaise: number;
  totalProducts: number;
  lowStockCount: number;
  totalCustomers: number;
  totalSuppliers: number;
  recentInvoices: Invoice[];
  recentPayments: Payment[];
  salesTrend: Array<{ date: string; totalPaise: number }>;
  paymentModeBreakdown: Array<{ mode: string; totalPaise: number }>;
  topProducts: Array<{ productName: string; quantity: number; revenuePaise: number }>;
}
