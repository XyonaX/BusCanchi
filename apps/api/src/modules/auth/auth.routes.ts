import {
  forgotPasswordSchema,
  googleAuthBodySchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '@canchi/shared';
import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody } from '../../shared/middlewares/validate';
import type { AuthController } from './auth.controller';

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
  router.post('/google', validateBody(googleAuthBodySchema), controller.googleIdTokenLogin);
  router.get('/me', requireAuth, controller.me);

  return router;
}
