# TuBill — Build Status

**Last Updated:** 2026-12-12

## Completed Phases
- **Phase 1 — Foundation:** Shared package (`@tubill/shared`), Hono + Cloudflare Workers backend, Firestore REST DataStore & MemoryDataStore, Firebase Auth JWKS verification, Firestore security rules & indexes, Angular 19 PWA shell with English & Hindi i18n.
- **Phase 2 — Business Management:** Business onboarding (with GSTIN checksum validation), Business settings, Customers (with ledger & CSV export), Suppliers, Categories, Products (with CSV import/export & bulk price update).
- **Phase 3 — Inventory:** Auditable inventory movement ledger, manual stock adjustments, low-stock alerts, purchase inward & sale outward stock transactions.
- **Phase 4 — Billing:** Integer-paise GST calculation engine (CGST+SGST vs IGST, inclusive/exclusive, discounts, cess, rounding), Quick Billing POS, atomic financial-year invoice numbering, immutable invoice snapshots, browser-side PDF generation (download/print/share), WhatsApp (`wa.me`) sharing.
- **Phase 5 — Payments & Purchases:** Purchase management, idempotent customer receipts & supplier payments, split payments, party outstandings.
- **Phase 6 — Reports & Dashboard:** Live DB-backed Dashboard with date range filters & charts; GST, HSN, Cash Flow, Stock Valuation, and Outstanding reports with CSV export.
- **Phase 7 — PWA & Offline:** Angular Service Worker (`ngsw-config.json`), Web Manifest, Dexie.js IndexedDB offline catalog cache & offline draft invoices with idempotent sync.
- **Phase 8 — Production Readiness:** Unit & integration test suite, production Angular build, free-tier deployment, security, and user documentation.

## Tests Executed & Verification
- `backend` TypeScript check (`tsc --noEmit`): **Passed (0 errors)**
- `backend` Vitest suite (`npm test`): **Passed — 2 test files, 10 tests passed**
  - `tests/gst-and-utils.test.ts` (8 tests): GSTIN checksum, financial year, INR words, intra-state CGST+SGST, inter-state IGST, tax-inclusive, discounts, non-GST stripping.
  - `tests/api-integration.test.ts` (2 tests): Auth rejection, cross-business tenant isolation (`403`), product/purchase stock ledger, concurrent invoice numbering, idempotency, immutable finalized invoice check (`409`), split payment, live dashboard aggregation.
- `frontend` production PWA build (`ng build`): **Passed (0 errors)**, output at `frontend/dist/tubill`.

## Deployment Status
- Ready for free-tier deployment to Firebase Hosting (Spark), Cloud Firestore (Spark), Firebase Auth (Spark), and Cloudflare Workers (Free). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Remaining Manual Configuration
- Add your Firebase project credentials to `frontend/src/environments/environment.ts` / `environment.prod.ts` and Cloudflare Worker secrets (`wrangler secret put`) before deploying to production.
