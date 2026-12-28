import type { Request, RequestHandler } from 'express';
import type { ZodType } from 'zod';

export interface ValidatedRequestData {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

/* eslint-disable @typescript-eslint/no-namespace */
declare global {
  namespace Express {
    interface Request {
      validated?: ValidatedRequestData;
    }
  }
}
/* eslint-enable @typescript-eslint/no-namespace */

function ensureValidatedBag(req: Request): ValidatedRequestData {
  if (!req.validated) {
    req.validated = {};
  }
  return req.validated;
}

export function validateBody<TOutput>(schema: ZodType<TOutput>): RequestHandler {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(parsed.error);
      return;
    }
    req.body = parsed.data;
    ensureValidatedBag(req).body = parsed.data;
    next();
  };
}

export function validateQuery<TOutput>(schema: ZodType<TOutput>): RequestHandler {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      next(parsed.error);
      return;
    }
    // Express 5 defines req.query as a getter on IncomingMessage.prototype; redefine on instance
    Object.defineProperty(req, 'query', {
      value: parsed.data,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    ensureValidatedBag(req).query = parsed.data;
    next();
  };
}

export function validateParams<TOutput>(schema: ZodType<TOutput>): RequestHandler {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      next(parsed.error);
      return;
    }
    req.params = parsed.data as Record<string, string>;
    ensureValidatedBag(req).params = parsed.data;
    next();
  };
}

export function getValidatedBody<T>(req: Request): T {
  return (req.validated?.body ?? req.body) as T;
}

export function getValidatedQuery<T>(req: Request): T {
  return (req.validated?.query ?? req.query) as T;
}

export function getValidatedParams<T>(req: Request): T {
  return (req.validated?.params ?? req.params) as T;
}
