import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from '@canchi/shared';
import type { Request, RequestHandler } from 'express';
import { getAuthContext } from '../../shared/middlewares/require-auth';
import { getValidatedBody } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { AuthService, SessionClientMetadata } from './auth.service';
import { clearRefreshTokenCookie, readRefreshTokenCookie, setRefreshTokenCookie } from './cookies';

export interface AuthController {
  register: RequestHandler;
  verifyEmail: RequestHandler;
  resendVerification: RequestHandler;
  login: RequestHandler;
  refresh: RequestHandler;
  logout: RequestHandler;
  me: RequestHandler;
  forgotPassword: RequestHandler;
  resetPassword: RequestHandler;
}

function extractClientMeta(req: Request): SessionClientMetadata {
  const ua = req.headers['user-agent'];
  return {
    userAgent: typeof ua === 'string' ? ua.slice(0, 512) : undefined,
    ipAddress: req.ip || req.socket.remoteAddress,
  };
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

    login: async (req, res) => {
      const dto = getValidatedBody<LoginInput>(req);
      const result = await authService.login(dto, extractClientMeta(req));

      setRefreshTokenCookie(res, result.refreshToken, result.refreshMaxAgeMs);

      sendData(
        res,
        {
          accessToken: result.accessToken,
          expiresIn: result.expiresIn,
          user: result.user,
        },
        200,
      );
    },

    refresh: async (req, res) => {
      const rawCookie = readRefreshTokenCookie(req);
      try {
        const result = await authService.refresh(rawCookie, extractClientMeta(req));
        setRefreshTokenCookie(res, result.refreshToken, result.refreshMaxAgeMs);
        sendData(
          res,
          {
            accessToken: result.accessToken,
            expiresIn: result.expiresIn,
          },
          200,
        );
      } catch (err) {
        clearRefreshTokenCookie(res);
        throw err;
      }
    },

    logout: async (req, res) => {
      const rawCookie = readRefreshTokenCookie(req);
      await authService.logout(rawCookie);
      clearRefreshTokenCookie(res);
      res.status(204).send();
    },

    me: async (req, res) => {
      const auth = getAuthContext(req);
      const result = await authService.getMe(auth.userId);
      sendData(res, result, 200);
    },

    forgotPassword: async (req, res) => {
      const dto = getValidatedBody<ForgotPasswordInput>(req);
      const result = await authService.forgotPassword(dto);
      sendData(res, result, 200);
    },

    resetPassword: async (req, res) => {
      const dto = getValidatedBody<ResetPasswordInput>(req);
      const result = await authService.resetPassword(dto);
      clearRefreshTokenCookie(res);
      sendData(res, result, 200);
    },
  };
}
