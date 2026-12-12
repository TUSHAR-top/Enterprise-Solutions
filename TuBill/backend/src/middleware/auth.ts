import { MiddlewareHandler } from 'hono';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { AppContextEnv } from '../config/env';
import { fail } from '../utils/response';

const FIREBASE_JWKS_URL = new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
);
const jwks = createRemoteJWKSet(FIREBASE_JWKS_URL);

export const authMiddleware: MiddlewareHandler<AppContextEnv> = async (c, next) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return fail(c, 'UNAUTHORIZED', 'Missing or invalid Authorization header', 401);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return fail(c, 'UNAUTHORIZED', 'Empty bearer token', 401);
  }

  // Allow explicit DEV_MODE test tokens only when DEV_MODE === 'true'
  if (c.env?.DEV_MODE === 'true' && token.startsWith('dev:')) {
    const [, uid, email, name] = token.split(':');
    if (!uid) {
      return fail(c, 'UNAUTHORIZED', 'Invalid dev token format', 401);
    }
    c.set('user', {
      uid,
      email: email || `${uid}@dev.tubill.local`,
      name: name || 'Dev User'
    });
    return next();
  }

  const projectId = c.env?.FIREBASE_PROJECT_ID;
  if (!projectId) {
    return fail(
      c,
      'SERVER_CONFIG_ERROR',
      'FIREBASE_PROJECT_ID is not configured (for local dev without Firebase, set DEV_MODE=true in backend/.dev.vars)',
      500
    );
  }

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId
    });

    const uid = payload.sub;
    if (!uid || typeof uid !== 'string') {
      return fail(c, 'UNAUTHORIZED', 'Token missing subject claim', 401);
    }

    c.set('user', {
      uid,
      email: typeof payload.email === 'string' ? payload.email : '',
      name: typeof payload.name === 'string' ? payload.name : undefined
    });

    return next();
  } catch {
    return fail(c, 'UNAUTHORIZED', 'Invalid or expired Firebase ID token', 401);
  }
};
