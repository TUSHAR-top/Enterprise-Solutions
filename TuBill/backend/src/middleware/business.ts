import { MiddlewareHandler } from 'hono';
import { Business, BusinessMember } from '@tubill/shared';
import { AppContextEnv } from '../config/env';
import { fail } from '../utils/response';

export const businessMiddleware: MiddlewareHandler<AppContextEnv> = async (c, next) => {
  const businessId = c.req.header('X-Business-Id') || c.req.param('businessId');
  if (!businessId) {
    return fail(c, 'MISSING_BUSINESS_ID', 'X-Business-Id header is required', 400);
  }

  const user = c.get('user');
  const db = c.get('db');
  const memberId = `${businessId}_${user.uid}`;
  const membership = await db.get<BusinessMember>('businessMembers', memberId);

  if (!membership || !membership.active) {
    return fail(c, 'FORBIDDEN', 'You do not have access to this business', 403);
  }

  const business = await db.get<Business>('businesses', businessId);
  if (!business) {
    return fail(c, 'NOT_FOUND', 'Business not found', 404);
  }

  c.set('businessId', businessId);
  c.set('membership', membership);
  c.set('business', business);

  return next();
};
