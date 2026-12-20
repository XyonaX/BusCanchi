import type { PlatformRole } from '@canchi/shared';
import type { Request, RequestHandler } from 'express';
import { verifyAccessToken } from '../../modules/auth/jwt';
import { AppError } from '../errors/app-error';

export interface AuthContext {
  userId: string;
  email: string;
  platformRole: PlatformRole;
}

/* eslint-disable @typescript-eslint/no-namespace */
declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
/* eslint-enable @typescript-eslint/no-namespace */

export const requireAuth: RequestHandler = (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(AppError.unauthorized('Bearer access token is required', 'missing_access_token'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next(AppError.unauthorized('Bearer access token is required', 'missing_access_token'));
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    req.auth = {
      userId: payload.sub,
      email: payload.email,
      platformRole: payload.role,
    };
    next();
  } catch (err) {
    next(err);
  }
};

export function getAuthContext(req: Request): AuthContext {
  if (!req.auth) {
    throw AppError.unauthorized('Authentication required', 'unauthorized');
  }
  return req.auth;
}
