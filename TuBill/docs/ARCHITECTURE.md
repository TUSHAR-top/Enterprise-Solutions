# TuBill — System Architecture

**Tagline:** Smart Billing. Simple Business.

## 1. Overview & Zero-Paid-Services Architecture

TuBill is a cross-platform GST billing, invoicing, and inventory management platform built for Indian businesses using strictly free-tier and open-source technologies:

```
┌─────────────────────────────────────────────────────────────────────────┐
│  Angular 19+ PWA (Firebase Hosting - Spark Plan)                        │
│  • Angular Material UI + Responsive Desktop/Mobile Layouts              │
│  • Bilingual i18n (English & Hindi)                                     │
│  • Offline-First Drafts & Cache (IndexedDB via Dexie.js)                │
│  • Browser-Side PDF Generation (jsPDF + AutoTable)                      │
└───────────────┬─────────────────────────────────────────┬───────────────┘
                │ Firebase Auth SDK                       │ HTTPS + Bearer ID Token
                ▼                                         ▼
┌───────────────────────────────┐         ┌───────────────────────────────┐
│  Firebase Authentication      │         │  Cloudflare Workers API       │
│  (Spark Plan)                 │         │  (Hono + TypeScript)          │
│  • Email/Password             │         │  • JWKS / Google Public Key   │
│  • Password Reset             │         │    JWT Verification           │
└───────────────────────────────┘         │  • Business Tenant Isolation  │
                                          │  • Paise-based GST Engine     │
                                          │  • Atomic Invoice Numbering   │
                                          │  • Inventory Ledger & Sync    │
                                          └───────────────┬───────────────┘
                                                          │ Firestore REST API
                                                          │ (OAuth2 Service Account
                                                          │  via Web Crypto JWT)
                                                          ▼
                                          ┌───────────────────────────────┐
                                          │  Cloud Firestore (Spark Plan) │
                                          │  • Business-scoped Collections│
                                          │  • Strict Security Rules      │
                                          │  • Composite Indexes          │
                                          └───────────────────────────────┘
```

### Why This Architecture?
1. **Zero Mandatory Billing:** Firebase Spark plan provides Auth, Hosting, and Firestore (50K reads/20K writes/day) without a credit card. Cloudflare Workers Free plan provides 100K requests/day.
2. **Trusted Server-Side Logic:** Cloudflare Workers run Hono in a V8 isolate. Financial math (integer paise), GST split (CGST+SGST vs IGST), invoice number allocation, and stock ledger updates happen on the server—never trusted from the client.
3. **Cloudflare Workers Compatibility:** `firebase-admin` relies on Node.js gRPC and is incompatible with Workers. Instead, TuBill verifies Firebase ID tokens using `jose` / Web Crypto against Google's public JWKS (`https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com`) and communicates with Cloud Firestore via the official Firestore REST API using short-lived OAuth2 tokens signed via Web Crypto RS256.
4. **Offline-First PWA:** Dexie.js stores local product/customer caches and offline invoice drafts. Finalized invoice numbers are allocated **only** by the backend upon sync, using idempotency keys to prevent duplicate submissions.

## 2. Repository Structure

```
TuBill/
├── frontend/                 # Angular PWA (Material, Dexie, jsPDF, EN/HI i18n)
├── backend/                  # Cloudflare Workers + Hono REST API
├── shared/                   # Shared TypeScript models, GSTIN validator, constants, paise math
├── firestore/                # firestore.rules & firestore.indexes.json
├── docs/                     # Architecture, DB schema, API, Deployment, Security, User Guide
├── BUILD_STATUS.md           # Phase-by-phase progress & test tracking
└── README.md                 # Setup, local dev, testing, and deployment guide
```

## 3. Core Architectural Principles

1. **Integer Paise Arithmetic:** All monetary values are computed in integer paise (`1 INR = 100 paise`) using `Math.round` at defined tax/line boundaries to eliminate IEEE-754 floating-point drift.
2. **Immutable Invoice Snapshots:** Once an invoice is finalized (`status = 'finalized'`), seller details, buyer details, line items, HSN codes, rates, and tax breakdowns are frozen. Subsequent product edits never alter historical invoices.
3. **Auditable Inventory Ledger:** `stockBalances` are updated alongside an immutable `inventoryMovements` ledger entry (purchase inward, sale outward, adjustment, sales return, purchase return).
4. **Tenant Isolation:** Every business-scoped document carries `businessId`. Backend middleware verifies the authenticated user's membership in `businessMembers` before any read or write.
5. **Bilingual UI (English & Hindi):** All UI labels, navigation, forms, and key messages support instant switching between English (`en`) and Hindi (`hi`).
6. **Multi-Business & SaaS Readiness:** `businessMembers` models many-to-many user-to-business relationships with roles (`owner`, `staff`, `accountant`), enabling future multi-business switching and subscription tiers without schema rewrites.
