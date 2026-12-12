import { Hono } from 'hono';
import { z } from 'zod';
import {
  Business,
  BusinessMember,
  UserProfile,
  getStateByCode,
  validateGstin,
  validatePan
} from '@tubill/shared';
import { AppContextEnv } from '../config/env';
import { businessMiddleware } from '../middleware/business';
import { recordAuditLog } from '../services/audit.service';
import { fail, ok } from '../utils/response';

const businessSchema = z.object({
  businessName: z.string().min(2).max(150),
  ownerName: z.string().min(2).max(100),
  mobile: z.string().min(10).max(15),
  email: z.string().email(),
  address: z.string().min(3).max(300),
  stateCode: z.string().length(2),
  district: z.string().min(2).max(100),
  pinCode: z.string().regex(/^[0-9]{6}$/, 'PIN code must be 6 digits'),
  isGstRegistered: z.boolean(),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  businessType: z.enum([
    'retail',
    'wholesale',
    'distributor',
    'trader',
    'manufacturer',
    'service',
    'freelancer',
    'other'
  ]),
  businessCategory: z.string().min(2).max(100),
  logoBase64: z.string().max(300000).optional(),
  financialYearStartMonth: z.number().int().min(1).max(12).default(4),
  invoicePrefix: z.string().min(1).max(12).default('TUB'),
  invoiceStartNumber: z.number().int().min(1).default(1),
  defaultTaxInclusive: z.boolean().default(false),
  negativeStockAllowed: z.boolean().default(false),
  lowStockThreshold: z.number().min(0).default(5),
  bankDetails: z
    .object({
      bankName: z.string().max(100).optional(),
      accountNumber: z.string().max(30).optional(),
      ifsc: z.string().max(15).optional(),
      upiId: z.string().max(100).optional()
    })
    .optional(),
  defaultNotes: z.string().max(500).optional(),
  defaultTerms: z.string().max(1000).optional()
});

export const businessesRoutes = new Hono<AppContextEnv>();

businessesRoutes.post('/', async (c) => {
  const user = c.get('user');
  const db = c.get('db');
  const body = await c.req.json().catch(() => null);
  const parsed = businessSchema.safeParse(body);
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid business details', 400, parsed.error.flatten());
  }

  const data = parsed.data;
  const state = getStateByCode(data.stateCode);
  if (!state) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid Indian state code', 400);
  }

  let normalizedGstin: string | undefined;
  let normalizedPan = data.pan?.trim().toUpperCase() || undefined;

  if (data.isGstRegistered) {
    if (!data.gstin) {
      return fail(c, 'VALIDATION_ERROR', 'GSTIN is required for GST-registered businesses', 400);
    }
    const gstCheck = validateGstin(data.gstin);
    if (!gstCheck.valid) {
      return fail(c, 'VALIDATION_ERROR', gstCheck.error || 'Invalid GSTIN', 400);
    }
    normalizedGstin = data.gstin.trim().toUpperCase();
    normalizedPan = normalizedPan || gstCheck.pan;
  }

  if (normalizedPan && !validatePan(normalizedPan)) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid PAN format', 400);
  }

  const now = new Date().toISOString();
  const businessId = crypto.randomUUID();
  const business: Business = {
    id: businessId,
    ownerUid: user.uid,
    businessName: data.businessName.trim(),
    ownerName: data.ownerName.trim(),
    mobile: data.mobile.trim(),
    email: data.email.trim().toLowerCase(),
    address: data.address.trim(),
    stateCode: state.code,
    stateName: state.name,
    district: data.district.trim(),
    pinCode: data.pinCode,
    isGstRegistered: data.isGstRegistered,
    gstin: normalizedGstin,
    pan: normalizedPan,
    businessType: data.businessType,
    businessCategory: data.businessCategory.trim(),
    logoBase64: data.logoBase64,
    financialYearStartMonth: data.financialYearStartMonth,
    invoicePrefix: data.invoicePrefix.trim().toUpperCase(),
    invoiceStartNumber: data.invoiceStartNumber,
    defaultTaxInclusive: data.defaultTaxInclusive,
    bankDetails: data.bankDetails,
    defaultNotes: data.defaultNotes,
    defaultTerms: data.defaultTerms,
    negativeStockAllowed: data.negativeStockAllowed,
    lowStockThreshold: data.lowStockThreshold,
    createdAt: now,
    updatedAt: now
  };

  const memberId = `${businessId}_${user.uid}`;
  const membership: BusinessMember = {
    id: memberId,
    businessId,
    uid: user.uid,
    role: 'owner',
    active: true,
    createdAt: now
  };

  await db.runTransaction(async (tx) => {
    tx.set('businesses', businessId, business);
    tx.set('businessMembers', memberId, membership);

    const profile = await tx.get<UserProfile>('users', user.uid);
    if (profile && !profile.defaultBusinessId) {
      tx.set('users', user.uid, { ...profile, defaultBusinessId: businessId, updatedAt: now });
    }
    await recordAuditLog(tx, {
      businessId,
      uid: user.uid,
      action: 'CREATE_BUSINESS',
      entityType: 'business',
      entityId: businessId,
      details: { businessName: business.businessName }
    });
  });

  return ok(c, business, 'Business onboarded successfully', 201);
});

businessesRoutes.get('/:businessId', businessMiddleware, async (c) => {
  return ok(c, c.get('business'));
});

businessesRoutes.put('/:businessId', businessMiddleware, async (c) => {
  const existing = c.get('business')!;
  const user = c.get('user');
  const db = c.get('db');
  const body = await c.req.json().catch(() => null);
  const parsed = businessSchema.partial().safeParse(body);
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid business update', 400, parsed.error.flatten());
  }

  const d = parsed.data;
  const stateCode = d.stateCode ?? existing.stateCode;
  const state = getStateByCode(stateCode);
  if (!state) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid state code', 400);
  }

  const isGstRegistered = d.isGstRegistered ?? existing.isGstRegistered;
  let gstin = d.gstin !== undefined ? d.gstin.trim().toUpperCase() : existing.gstin;
  if (isGstRegistered) {
    if (!gstin) {
      return fail(c, 'VALIDATION_ERROR', 'GSTIN is required for GST-registered businesses', 400);
    }
    const check = validateGstin(gstin);
    if (!check.valid) {
      return fail(c, 'VALIDATION_ERROR', check.error || 'Invalid GSTIN', 400);
    }
  } else {
    gstin = undefined;
  }

  const updated: Business = {
    ...existing,
    ...d,
    stateCode: state.code,
    stateName: state.name,
    isGstRegistered,
    gstin,
    invoicePrefix: (d.invoicePrefix ?? existing.invoicePrefix).trim().toUpperCase(),
    updatedAt: new Date().toISOString()
  };

  await db.set('businesses', existing.id, updated);
  await recordAuditLog(db, {
    businessId: existing.id,
    uid: user.uid,
    action: 'UPDATE_BUSINESS',
    entityType: 'business',
    entityId: existing.id
  });

  return ok(c, updated, 'Business updated successfully');
});
