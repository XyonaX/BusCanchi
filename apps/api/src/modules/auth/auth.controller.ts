import type {
  ForgotPasswordInput,
  GoogleAuthBodyInput,
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  UpdateProfileInput,
  VerifyEmailInput,
} from '@canchi/shared';
import type { Request, RequestHandler } from 'express';
import { env } from '../../config/env';
import { AppError } from '../../shared/errors/app-error';
import { getAuthContext } from '../../shared/middlewares/require-auth';
import { getValidatedBody } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { AuthService, SessionClientMetadata } from './auth.service';
import {
  clearOAuthStateCookie,
  clearRefreshTokenCookie,
  readOAuthStateCookie,
  readRefreshTokenCookie,
  setOAuthStateCookie,
  setRefreshTokenCookie,
} from './cookies';

export interface AuthController {
  register: RequestHandler;
  verifyEmail: RequestHandler;
  resendVerification: RequestHandler;
  login: RequestHandler;
  refresh: RequestHandler;
  logout: RequestHandler;
  me: RequestHandler;
  updateMe: RequestHandler;
  forgotPassword: RequestHandler;
  resetPassword: RequestHandler;
  googleStart: RequestHandler;
  googleCallback: RequestHandler;
  googleIdTokenLogin: RequestHandler;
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
        // Clear the refresh cookie only on explicit 401 auth rejections so transient
        // 5xx/network errors never silently log the user out.
        if (err instanceof AppError && err.statusCode === 401) {
          clearRefreshTokenCookie(res);
        }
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

    updateMe: async (req, res) => {
      const auth = getAuthContext(req);
      const dto = getValidatedBody<UpdateProfileInput>(req);
      const result = await authService.updateMe(auth.userId, dto);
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

    googleStart: async (req, res) => {
      const webBase = env.WEB_URL.replace(/\/$/, '');
      if (!authService.isGoogleOAuthConfigured()) {
        res.redirect(302, `${webBase}/login?error=google_oauth_unavailable`);
        return;
      }

      const { redirectUrl, stateCookieValue } = authService.startGoogleOAuth(req.query.returnUrl);
      setOAuthStateCookie(res, stateCookieValue);
      res.redirect(302, redirectUrl);
    },

    googleCallback: async (req, res) => {
      const webBase = env.WEB_URL.replace(/\/$/, '');
      const cookieValue = readOAuthStateCookie(req);
      clearOAuthStateCookie(res);

      if (typeof req.query.error === 'string' && req.query.error.length > 0) {
        res.redirect(302, `${webBase}/login?error=google_auth_cancelled`);
        return;
      }

      try {
        const { session, returnUrl } = await authService.handleGoogleOAuthCallback(
          {
            code: req.query.code,
            state: req.query.state,
            cookieValue,
          },
          extractClientMeta(req),
        );

        setRefreshTokenCookie(res, session.refreshToken, session.refreshMaxAgeMs);
        res.redirect(302, `${webBase}${returnUrl}`);
      } catch {
        res.redirect(302, `${webBase}/login?error=google_auth_failed`);
      }
    },

    googleIdTokenLogin: async (req, res) => {
      const dto = getValidatedBody<GoogleAuthBodyInput>(req);
      const result = await authService.authenticateWithGoogleIdToken(
        dto.idToken,
        extractClientMeta(req),
      );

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
  };
}
