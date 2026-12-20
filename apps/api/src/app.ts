import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { env } from './config/env';
import { createHttpLogger, logger as defaultLogger } from './config/logger';
import { createHealthRouter, type HealthDependencies } from './modules/health/health.routes';
import { errorHandler, notFoundHandler } from './shared/middlewares/error-handler';

export interface CreateAppOptions {
  logger?: Logger;
  corsOrigins?: string[];
  healthDeps?: HealthDependencies;
  configureRoutes?: (app: Express) => void;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const appLogger = options.logger ?? defaultLogger;
  const allowedOrigins = options.corsOrigins ?? [env.WEB_URL];

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    }),
  );
  app.use(createHttpLogger(appLogger));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  app.use('/v1/health', createHealthRouter(options.healthDeps));

  if (options.configureRoutes) {
    options.configureRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
