import {
  forgotPasswordSchema,
  googleAuthBodySchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '@canchi/shared';
import { Router, type RequestHandler } from 'express';
import { env } from '../../config/env';
import { AppError } from '../../shared/errors/app-error';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody } from '../../shared/middlewares/validate';
import type { AuthController } from './auth.controller';

const requireJsonAndAllowedOrigin: RequestHandler = (req, _res, next) => {
  if (!req.is('application/json')) {
    next(
      AppError.badRequest(
        'Content-Type must be application/json',
        undefined,
        'unsupported_media_type',
      ),
    );
    return;
  }

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    const allowedOrigin = new URL(env.WEB_URL).origin;
    if (origin !== allowedOrigin) {
      next(AppError.forbidden('Origin is not allowed', 'invalid_origin'));
      return;
    }
  }

  next();
};

export function createAuthRouter(controller: AuthController): Router {
  const router = Router();

  router.post('/register', validateBody(registerSchema), controller.register);
  router.post('/verify-email', validateBody(verifyEmailSchema), controller.verifyEmail);
  router.post(
    '/resend-verification',
    validateBody(resendVerificationSchema),
    controller.resendVerification,
  );
  router.post('/login', validateBody(loginSchema), controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.post('/forgot-password', validateBody(forgotPasswordSchema), controller.forgotPassword);
  router.post('/reset-password', validateBody(resetPasswordSchema), controller.resetPassword);
  router.get('/google', controller.googleStart);
  router.get('/google/callback', controller.googleCallback);
  router.post(
    '/google',
    requireJsonAndAllowedOrigin,
    validateBody(googleAuthBodySchema),
    controller.googleIdTokenLogin,
  );
  router.get('/me', requireAuth, controller.me);
  router.patch('/me', requireAuth, validateBody(updateProfileSchema), controller.updateMe);

  return router;
}
