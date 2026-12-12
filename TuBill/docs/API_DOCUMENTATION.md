# TuBill — Backend REST API Documentation

Base URL: `/api/v1`

## Response Envelope

Success:
```json
{
  "success": true,
  "data": {},
  "message": "Operation completed successfully"
}
```

Error:
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable error message"
  }
}
```

## Authentication & Headers
- `Authorization: Bearer <firebase_id_token>` (Required on all `/api/v1/*` routes except `/api/v1/health`)
- `X-Business-Id: <businessId>` (Required on business-scoped routes)
- `Idempotency-Key: <uuid>` (Supported/Required on financial mutations: invoice finalize, payments, purchases)

## Endpoints

| Module | Method | Path | Description |
|---|---|---|---|
| Health | GET | `/api/v1/health` | Service health check |
| Auth/User | GET | `/api/v1/auth/me` | Get current user profile & businesses |
| Auth/User | PUT | `/api/v1/auth/me` | Update user profile / language preference |
| Businesses | POST | `/api/v1/businesses` | Onboard a new business (creates membership) |
| Businesses | GET | `/api/v1/businesses/:id` | Get business details |
| Businesses | PUT | `/api/v1/businesses/:id` | Update business profile, tax, invoice settings |
| Dashboard | GET | `/api/v1/dashboard` | KPIs, charts, recent invoices (`?range=today\|7d\|30d\|month\|prev_month\|custom&from=&to=`) |
| Categories | GET/POST | `/api/v1/categories` | List or create product categories |
| Categories | PUT/DELETE | `/api/v1/categories/:id` | Update or archive category |
| Products | GET/POST | `/api/v1/products` | List (search/filter/paginate) or create product |
| Products | POST | `/api/v1/products/import` | Bulk CSV import |
| Products | POST | `/api/v1/products/bulk-price` | Bulk price update |
| Products | GET/PUT/DELETE | `/api/v1/products/:id` | Get, update, or archive product |
| Inventory | GET | `/api/v1/inventory/movements` | Stock movement ledger |
| Inventory | POST | `/api/v1/inventory/adjust` | Manual stock adjustment (inward/outward) |
| Inventory | GET | `/api/v1/inventory/low-stock` | Products below `minStockLevel` |
| Customers | GET/POST | `/api/v1/customers` | List or create customer |
| Customers | POST | `/api/v1/customers/import` | Bulk CSV import |
| Customers | GET/PUT/DELETE | `/api/v1/customers/:id` | Get, update, archive customer |
| Customers | GET | `/api/v1/customers/:id/ledger` | Customer sales & payment ledger |
| Suppliers | GET/POST | `/api/v1/suppliers` | List or create supplier |
| Suppliers | GET/PUT/DELETE | `/api/v1/suppliers/:id` | Get, update, archive supplier |
| Suppliers | GET | `/api/v1/suppliers/:id/ledger` | Supplier purchases & payment ledger |
| Invoices | GET | `/api/v1/invoices` | List invoices (filter by status, type, date) |
| Invoices | POST | `/api/v1/invoices/calculate` | Preview server-side GST calculation |
| Invoices | POST | `/api/v1/invoices` | Create draft or directly finalize invoice |
| Invoices | GET/PUT | `/api/v1/invoices/:id` | Get invoice or update draft |
| Invoices | POST | `/api/v1/invoices/:id/finalize` | Atomically allocate number, deduct stock, freeze snapshot |
| Invoices | POST | `/api/v1/invoices/:id/cancel` | Cancel finalized invoice (reverses stock, logs audit) |
| Invoices | POST | `/api/v1/invoices/:id/credit-note` | Create sales return / credit note |
| Purchases | GET/POST | `/api/v1/purchases` | List or record purchase (inward stock + supplier balance) |
| Purchases | POST | `/api/v1/purchases/:id/return` | Purchase return (outward stock) |
| Payments | GET/POST | `/api/v1/payments` | List or record customer/supplier payment (idempotent) |
| Expenses | GET/POST/PUT/DELETE | `/api/v1/expenses` | Manage business expenses |
| Reports | GET | `/api/v1/reports/:type` | Sales, Purchase, GST, HSN, Outstanding, Stock, Expense, Cashflow |
| Export | GET | `/api/v1/export/json` | Full structured JSON business data export |
