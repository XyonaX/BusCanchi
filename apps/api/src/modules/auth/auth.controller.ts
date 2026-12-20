import type { RegisterInput, ResendVerificationInput, VerifyEmailInput } from '@canchi/shared';
import type { RequestHandler } from 'express';
import { getValidatedBody } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { AuthService } from './auth.service';

export interface AuthController {
  register: RequestHandler;
  verifyEmail: RequestHandler;
  resendVerification: RequestHandler;
}

export function createAuthController(authService: AuthService): AuthController {
  return {
    register: async (req, res) => {
      const dto = getValidatedBody<RegisterInput>(req);
      const result = await authService.register(dto);
      sendData(res, result, 201);
    },

    verifyEmail: async (req, res) => {
      const dto = getValidatedBody<VerifyEmailInput>(req);
      const result = await authService.verifyEmail(dto);
      sendData(res, result, 200);
    },

    resendVerification: async (req, res) => {
      const dto = getValidatedBody<ResendVerificationInput>(req);
      const result = await authService.resendVerification(dto);
      sendData(res, result, 200);
    },
  };
}
