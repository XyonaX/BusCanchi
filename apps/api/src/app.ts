import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { env } from './config/env';
import { createHttpLogger, logger as defaultLogger } from './config/logger';
import { createAuthController } from './modules/auth/auth.controller';
import { PrismaAuthRepository } from './modules/auth/auth.repository';
import { createAuthRouter } from './modules/auth/auth.routes';
import { AuthService } from './modules/auth/auth.service';
import {
  NodemailerAuthEmailDispatcher,
  NoopAuthEmailDispatcher,
} from './modules/auth/email.dispatcher';
import { createHealthRouter, type HealthDependencies } from './modules/health/health.routes';
import { createSearchController } from './modules/search/search.controller';
import { PrismaSearchRepository } from './modules/search/search.repository';
import { createSearchRouter } from './modules/search/search.routes';
import { SearchService } from './modules/search/search.service';
import { errorHandler, notFoundHandler } from './shared/middlewares/error-handler';
import {
  createAuthRateLimiter,
  createBookingHoldRateLimiter,
  createPublicRateLimiter,
  InMemoryRateLimitStore,
  RedisRateLimitStore,
  type RateLimitStore,
} from './shared/middlewares/rate-limit';

export interface CreateAppOptions {
  logger?: Logger;
  corsOrigins?: string[];
  healthDeps?: HealthDependencies;
  authService?: AuthService | false;
  searchService?: SearchService | false;
  rateLimitStore?: RateLimitStore | false;
  rateLimitOverrides?: {
    authMax?: number;
    bookingHoldMax?: number;
    publicMax?: number;
  };
  configureRoutes?: (app: Express) => void;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const appLogger = options.logger ?? defaultLogger;
  const allowedOrigins = options.corsOrigins ?? [env.WEB_URL];

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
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

  if (options.rateLimitStore !== false) {
    const activeStore =
      options.rateLimitStore ??
      (env.NODE_ENV === 'test' ? new InMemoryRateLimitStore() : new RedisRateLimitStore());

    app.use('/v1/auth', createAuthRateLimiter(activeStore, options.rateLimitOverrides?.authMax));
    app.use(
      '/v1/bookings/hold',
      createBookingHoldRateLimiter(activeStore, options.rateLimitOverrides?.bookingHoldMax),
    );
    app.use('/v1', createPublicRateLimiter(activeStore, options.rateLimitOverrides?.publicMax));
  }

  app.use('/v1/health', createHealthRouter(options.healthDeps));

  if (options.authService !== false) {
    const activeAuthService =
      options.authService ??
      new AuthService(
        new PrismaAuthRepository(),
        env.NODE_ENV === 'test'
          ? new NoopAuthEmailDispatcher()
          : new NodemailerAuthEmailDispatcher(),
      );

    app.use('/v1/auth', createAuthRouter(createAuthController(activeAuthService)));
  }

  if (options.searchService !== false) {
    const activeSearchService =
      options.searchService ?? new SearchService(new PrismaSearchRepository());
    app.use('/v1/search', createSearchRouter(createSearchController(activeSearchService)));
  }

  if (options.configureRoutes) {
    options.configureRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
