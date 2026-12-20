import { registerSchema, resendVerificationSchema, verifyEmailSchema } from '@canchi/shared';
import { Router } from 'express';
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

  return router;
}
