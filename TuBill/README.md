# TuBill — Smart Billing. Simple Business.

A zero-paid-services, cross-platform GST billing, invoicing, and inventory management platform for Indian businesses (English & Hindi).

## Tech Stack (100% Free-Tier & Open Source)
- **Frontend:** Angular + Angular Material + PWA + Dexie.js (IndexedDB) + jsPDF
- **Authentication:** Firebase Authentication (Spark Plan)
- **Backend API:** Cloudflare Workers + Hono + TypeScript
- **Database:** Cloud Firestore (Spark Plan)
- **Hosting:** Firebase Hosting (Spark Plan) & Cloudflare Workers Free Plan

## Architecture Diagram

![TuBill Architecture Diagram](docs/architecture-diagram.jpg)

```mermaid
flowchart TB
  subgraph Client["Client Layer — Angular 19 PWA (Firebase Hosting Spark)"]
    UI["Responsive UI + Material<br/>Desktop Sidebar & Mobile Bottom Nav<br/>English & Hindi (EN / हिंदी)"]
    Modules["Feature Modules<br/>POS Billing, Invoices, Purchases, Products,<br/>Inventory, Customers, Suppliers, Payments, Reports"]
    PDF["Browser PDF Engine<br/>(jsPDF + AutoTable)<br/>Download, Print, Share"]
    Offline["Offline-First Layer<br/>(Dexie.js IndexedDB + Service Worker)<br/>Catalog Cache & Pending Draft Queue"]
    UI --> Modules
    Modules --> PDF
    Modules --> Offline
  end

  subgraph Shared["Shared Package (@tubill/shared)"]
    SharedCode["GSTIN Checksum Validator, Indian State Codes,<br/>Integer Paise Math, Financial Year Utils, TypeScript Models"]
  end

  subgraph Auth["Identity — Firebase Auth (Spark)"]
    FBAuth["Email/Password Auth<br/>Issues Signed Firebase ID Token (JWT)"]
  end

  subgraph Backend["Trusted API — Cloudflare Workers (Hono + TypeScript)"]
    AuthMW["Auth Middleware<br/>JWKS JWT Verification (jose)<br/>+ DEV_MODE Local Fallback"]
    BizMW["Tenant Isolation Middleware<br/>Verifies businessMembers/{businessId}_{uid}"]
    Engine["Core Engines<br/>• Integer-Paise GST Engine (CGST+SGST / IGST)<br/>• Atomic FY Invoice Numbering<br/>• Transactional Inventory Ledger<br/>• Idempotency & Audit Logger"]
    Routes["REST API (/api/v1/*)<br/>businesses, products, inventory, customers,<br/>suppliers, invoices, purchases, payments, reports"]
    AuthMW --> BizMW --> Routes --> Engine
  end

  subgraph Data["Database — Cloud Firestore (Spark) / MemoryDataStore (DEV_MODE)"]
    FS["Business-Scoped Collections<br/>users, businesses, businessMembers, products,<br/>stockBalances, inventoryMovements, customers, suppliers,<br/>invoices, invoiceCounters, purchases, payments, expenses, auditLogs"]
    Rules["Strict Firestore Security Rules<br/>Default Deny + Backend-Only Financial Writes"]
  end

  Client -->|"Sign In / ID Token"| Auth
  Client -->|"HTTPS + Bearer JWT + X-Business-Id + Idempotency-Key"| AuthMW
  Offline -->|"Sync Pending Drafts on Reconnect"| AuthMW
  Engine -->|"OAuth2 RS256 Service Account + Firestore REST API v1"| FS
  Shared -.->|"Imported at Build Time"| Client
  Shared -.->|"Imported at Build Time"| Backend
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full architectural details and [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) for collection schemas.

## Project Structure
- `frontend/` — Angular PWA application
- `backend/` — Hono API for Cloudflare Workers
- `shared/` — Shared TypeScript models, GSTIN checksum validator, Indian state codes, paise math
- `firestore/` — Firestore security rules & composite indexes
- `docs/` — Architecture, Database Schema, API, Deployment, Security, and User Guide

## Quick Start (Local Development)

### 1. Prerequisites
- Node.js 20+ and npm
- Firebase CLI (`npm install -g firebase-tools`)
- Wrangler CLI (`npm install -g wrangler`)

### 2. Install Dependencies
```bash
npm install --prefix shared
npm install --prefix backend
npm install --prefix frontend
```

### 3. Configure Environment
- Copy `backend/.dev.vars.example` to `backend/.dev.vars` and fill in your Firebase project ID and service account credentials (or use `DEV_MODE=true` with local in-memory/emulator testing).
- Update `frontend/src/environments/environment.ts` with your Firebase Web App config.

### 4. Run Locally
```bash
# Terminal 1: Backend (Cloudflare Workers via Wrangler)
cd backend
npm run dev

# Terminal 2: Frontend (Angular Dev Server)
cd frontend
npm start
```

### 5. Run Tests
```bash
# Backend unit & integration tests (GST engine, invoice numbering, inventory, auth)
cd backend
npm test

# Frontend unit tests & production build check
cd frontend
npm run build
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for full free-tier deployment instructions.
