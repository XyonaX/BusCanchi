import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { logger } from '../../config/logger';
import { AppError } from '../errors/app-error';

interface PrismaLikeKnownRequestError extends Error {
  code: string;
  meta?: Record<string, unknown>;
}

function isPrismaKnownRequestError(err: unknown): err is PrismaLikeKnownRequestError {
  return (
    err instanceof Error &&
    err.name === 'PrismaClientKnownRequestError' &&
    typeof (err as unknown as Record<string, unknown>).code === 'string'
  );
}

function isBookingOverlapConstraintError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.message.includes('booking_no_overlap_active') || err.message.includes('23P01'))
  );
}

function isBodyParserSyntaxError(err: unknown): err is SyntaxError & { status?: number } {
  return (
    err instanceof SyntaxError &&
    typeof (err as unknown as Record<string, unknown>).status === 'number' &&
    (err as unknown as { status: number }).status === 400 &&
    'body' in err
  );
}

export interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export const notFoundHandler: RequestHandler = (req, res) => {
  const body: ErrorResponseBody = {
    error: {
      code: 'not_found',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  };
  res.status(404).json(body);
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const reqLog = req.log ?? logger;

  if (err instanceof AppError) {
    const body: ErrorResponseBody = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    };
    res.status(err.statusCode).json(body);
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
      code: issue.code,
    }));
    const body: ErrorResponseBody = {
      error: {
        code: 'validation_error',
        message: 'Request validation failed',
        details,
      },
    };
    res.status(400).json(body);
    return;
  }

  if (isBookingOverlapConstraintError(err)) {
    res.status(409).json({
      error: {
        code: 'booking_slot_conflict',
        message: 'The selected court time slot overlaps with an active booking',
      },
    } satisfies ErrorResponseBody);
    return;
  }

  if (isPrismaKnownRequestError(err)) {
    if (err.code === 'P2002') {
      const target = err.meta?.target;
      res.status(409).json({
        error: {
          code: 'conflict',
          message: 'A record with the provided unique field already exists',
          ...(target !== undefined ? { details: { target } } : {}),
        },
      } satisfies ErrorResponseBody);
      return;
    }

    if (err.code === 'P2025') {
      res.status(404).json({
        error: {
          code: 'not_found',
          message: 'Requested record was not found',
        },
      } satisfies ErrorResponseBody);
      return;
    }

    if (err.code === 'P2003') {
      res.status(400).json({
        error: {
          code: 'foreign_key_violation',
          message: 'Referenced related record does not exist',
        },
      } satisfies ErrorResponseBody);
      return;
    }

    res.status(400).json({
      error: {
        code: 'database_request_error',
        message: 'Database constraint or request error',
        details: { prismaCode: err.code },
      },
    } satisfies ErrorResponseBody);
    return;
  }

  if (isBodyParserSyntaxError(err)) {
    res.status(400).json({
      error: {
        code: 'invalid_json',
        message: 'Malformed JSON payload',
      },
    } satisfies ErrorResponseBody);
    return;
  }

  reqLog.error({ err }, 'Unhandled application error');

  res.status(500).json({
    error: {
      code: 'internal_error',
      message: 'Internal server error',
    },
  } satisfies ErrorResponseBody);
};
