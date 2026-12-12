import { Hono } from 'hono';
import { z } from 'zod';
import { Business, BusinessMember, UserProfile } from '@tubill/shared';
import { AppContextEnv } from '../config/env';
import { fail, ok } from '../utils/response';

const updateMeSchema = z.object({
  displayName: z.string().min(1).max(100).optional(),
  phone: z.string().max(20).optional(),
  preferredLanguage: z.enum(['en', 'hi']).optional(),
  defaultBusinessId: z.string().optional()
});

export const authRoutes = new Hono<AppContextEnv>();

authRoutes.get('/me', async (c) => {
  const user = c.get('user');
  const db = c.get('db');
  const now = new Date().toISOString();

  let profile = await db.get<UserProfile>('users', user.uid);
  if (!profile) {
    profile = {
      uid: user.uid,
      email: user.email,
      displayName: user.name || user.email.split('@')[0] || 'User',
      preferredLanguage: 'en',
      createdAt: now,
      updatedAt: now
    };
    await db.set('users', user.uid, profile);
  }

  const memberships = await db.query<BusinessMember>('businessMembers', {
    filters: [
      { field: 'uid', op: '==', value: user.uid },
      { field: 'active', op: '==', value: true }
    ]
  });

  const businesses: Business[] = [];
  for (const m of memberships) {
    const b = await db.get<Business>('businesses', m.businessId);
    if (b) businesses.push(b);
  }

  return ok(c, { profile, businesses, memberships });
});

authRoutes.put('/me', async (c) => {
  const user = c.get('user');
  const db = c.get('db');
  const body = await c.req.json().catch(() => null);
  const parsed = updateMeSchema.safeParse(body);
  if (!parsed.success) {
    return fail(c, 'VALIDATION_ERROR', 'Invalid profile update payload', 400, parsed.error.flatten());
  }

  const now = new Date().toISOString();
  const existing = await db.get<UserProfile>('users', user.uid);
  const updated: UserProfile = {
    uid: user.uid,
    email: user.email,
    displayName: parsed.data.displayName ?? existing?.displayName ?? user.name ?? 'User',
    phone: parsed.data.phone ?? existing?.phone,
    preferredLanguage: parsed.data.preferredLanguage ?? existing?.preferredLanguage ?? 'en',
    defaultBusinessId: parsed.data.defaultBusinessId ?? existing?.defaultBusinessId,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };

  await db.set('users', user.uid, updated);
  return ok(c, updated, 'Profile updated');
});
