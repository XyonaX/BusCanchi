import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import pino, { type DestinationStream, type Logger, type LoggerOptions } from 'pino';
import pinoHttp, { type HttpLogger } from 'pino-http';
import { env } from './env';

export const SENSITIVE_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.refreshToken',
];

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9._-]{1,128}$/;

export function resolveRequestId(req: IncomingMessage, res?: ServerResponse): string {
  const headerValue = req.headers['x-request-id'];
  const candidate = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const requestId =
    typeof candidate === 'string' && SAFE_REQUEST_ID_RE.test(candidate) ? candidate : randomUUID();

  if (res && !res.headersSent) {
    res.setHeader('x-request-id', requestId);
  }
  return requestId;
}

export function createLogger(overrides: LoggerOptions = {}, stream?: DestinationStream): Logger {
  const usePretty = env.NODE_ENV === 'development' && !stream;

  const options: LoggerOptions = {
    level: env.LOG_LEVEL,
    redact: {
      paths: SENSITIVE_REDACT_PATHS,
      censor: '[REDACTED]',
    },
    ...(usePretty
      ? {
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'SYS:standard',
              ignore: 'pid,hostname',
            },
          },
        }
      : {}),
    ...overrides,
  };

  return stream ? pino(options, stream) : pino(options);
}

export const logger = createLogger();

export function createHttpLogger(customLogger: Logger = logger): HttpLogger {
  return pinoHttp({
    logger: customLogger,
    genReqId: (req, res) => resolveRequestId(req, res),
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
  });
}
