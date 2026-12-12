# TuBill — Security & Data Integrity

## 1. Authentication & Token Verification
- Frontend uses Firebase Authentication (Email/Password).
- Every protected API request sends `Authorization: Bearer <Firebase ID Token>`.
- Cloudflare Workers verifies the JWT signature, issuer (`https://securetoken.google.com/<projectId>`), audience (`<projectId>`), and expiry using Google's public JWKS via `jose`.
- `DEV_MODE` dev-tokens are strictly disabled when `DEV_MODE !== "true"`.

## 2. Business Tenant Isolation
- Every business-scoped collection includes `businessId`.
- `businessMiddleware` checks `businessMembers/{businessId}_{uid}` on every request and rejects cross-business access with `403 Forbidden`.
- Firestore security rules (`firestore/firestore.rules`) enforce `allow read, write: if false;` by default and restrict direct client writes to financial, counter, and stock collections.

## 3. Financial & Inventory Integrity
- **Integer Paise Math:** All GST, discount, and total calculations run in integer paise on the backend.
- **Atomic Invoice Numbering:** `invoiceCounters/{businessId}_{financialYear}` is incremented inside a database transaction only upon finalization.
- **Immutable Invoice Snapshots:** Finalized invoices cannot be edited (`409 Conflict`). Corrections use Cancellation (reversing stock & ledger) or Credit Notes.
- **Idempotency Keys:** Invoice creation/finalization, purchases, and payments accept `Idempotency-Key` to prevent duplicate records during retries or offline sync.
