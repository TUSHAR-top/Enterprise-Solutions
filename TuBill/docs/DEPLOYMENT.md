# TuBill — Free-Tier Deployment Guide

TuBill is designed to run **100% on free tiers** without requiring a paid cloud billing plan (no Firebase Blaze, no paid APIs).

## 1. Firebase Setup (Spark Plan)
1. Go to [Firebase Console](https://console.firebase.google.com/) and create a project (Spark Plan — Free).
2. Enable **Authentication** → Sign-in method → **Email/Password**.
3. Create **Cloud Firestore** database in production mode.
4. Register a **Web App** in Project Settings and copy the config into `frontend/src/environments/environment.prod.ts`.
5. Generate a **Service Account Key** (Project Settings → Service Accounts → Generate new private key) for the Cloudflare Worker to access Firestore via REST API. **Never commit this JSON file to Git.**

## 2. Deploy Firestore Rules & Indexes
```bash
npm install -g firebase-tools
firebase login
firebase use --add   # select your Firebase project
firebase deploy --only firestore
```

## 3. Deploy Backend (Cloudflare Workers Free Plan)
1. Install Wrangler: `npm install -g wrangler` and run `wrangler login`.
2. Configure secrets securely on Cloudflare:
```bash
cd backend
wrangler secret put FIREBASE_PROJECT_ID
wrangler secret put FIREBASE_CLIENT_EMAIL
wrangler secret put FIREBASE_PRIVATE_KEY
```
3. Update `CORS_ORIGIN` in `backend/wrangler.toml` to your Firebase Hosting URL (e.g., `https://your-project.web.app`).
4. Deploy:
```bash
npm run deploy
```
5. Copy the deployed `*.workers.dev` URL into `frontend/src/environments/environment.prod.ts` (`apiUrl`).

## 4. Build & Deploy Frontend (Firebase Hosting Spark Plan)
```bash
cd frontend
npm run build
cd ..
firebase deploy --only hosting
```

## 5. Backup & Restore Guidance (Free Tier)
- Firebase Spark plan does **not** include automated scheduled Firestore backups.
- Use **Settings → Export Full JSON Backup** regularly to download a complete structured JSON snapshot of your business data.
- Use CSV exports in Products, Customers, Suppliers, Expenses, Inventory, and Reports for spreadsheet archival.
- Store backups in a secure, encrypted drive or offline storage.
