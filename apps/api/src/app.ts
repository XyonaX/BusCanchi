import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { env } from './config/env';
import { createHttpLogger, logger as defaultLogger } from './config/logger';
import { LoggingAdminModerationNotificationDispatcher } from './modules/admin/admin-notification.dispatcher';
import { createAdminController } from './modules/admin/admin.controller';
import { PrismaAdminRepository } from './modules/admin/admin.repository';
import { createAdminRouter } from './modules/admin/admin.routes';
import { AdminService } from './modules/admin/admin.service';
import { createAuthController } from './modules/auth/auth.controller';
import { PrismaAuthRepository } from './modules/auth/auth.repository';
import { createAuthRouter } from './modules/auth/auth.routes';
import { AuthService } from './modules/auth/auth.service';
import {
  NodemailerAuthEmailDispatcher,
  NoopAuthEmailDispatcher,
} from './modules/auth/email.dispatcher';
import {
  HttpGoogleOAuthProvider,
  UnconfiguredGoogleOAuthProvider,
  type GoogleOAuthProvider,
} from './modules/auth/google-oauth.provider';
import { createAvailabilityController } from './modules/availability/availability.controller';
import { PrismaAvailabilityRepository } from './modules/availability/availability.repository';
import { createAvailabilityRouter } from './modules/availability/availability.routes';
import { AvailabilityService } from './modules/availability/availability.service';
import { LoggingBookingNotificationDispatcher } from './modules/bookings/booking-notification.dispatcher';
import { createBookingsController } from './modules/bookings/bookings.controller';
import { PrismaBookingsRepository } from './modules/bookings/bookings.repository';
import { createBookingsRouter, createVenueAgendaRouter } from './modules/bookings/bookings.routes';
import { BookingsService } from './modules/bookings/bookings.service';
import { createCourtsController } from './modules/courts/courts.controller';
import { PrismaCourtsRepository } from './modules/courts/courts.repository';
import { createCourtsRouter, createVenueCourtsRouter } from './modules/courts/courts.routes';
import { CourtsService } from './modules/courts/courts.service';
import { createHealthRouter, type HealthDependencies } from './modules/health/health.routes';
import { InMemoryKpisCache, RedisKpisCache, type KpisCache } from './modules/kpis/kpis.cache';
import { createKpisController } from './modules/kpis/kpis.controller';
import { PrismaKpisRepository } from './modules/kpis/kpis.repository';
import { createKpisRouter } from './modules/kpis/kpis.routes';
import { KpisService } from './modules/kpis/kpis.service';
import { createMembersController } from './modules/members/members.controller';
import { PrismaMembersRepository } from './modules/members/members.repository';
import { createVenueMembersRouter } from './modules/members/members.routes';
import { MembersService } from './modules/members/members.service';
import { createOrganizationsController } from './modules/organizations/organizations.controller';
import { PrismaOrganizationsRepository } from './modules/organizations/organizations.repository';
import { createOrganizationsRouter } from './modules/organizations/organizations.routes';
import { OrganizationsService } from './modules/organizations/organizations.service';
import { createOpenMatchesController } from './modules/open-matches/open-matches.controller';
import { PrismaOpenMatchesRepository } from './modules/open-matches/open-matches.repository';
import {
  createBookingOpenMatchRouter,
  createOpenMatchesRouter,
} from './modules/open-matches/open-matches.routes';
import { OpenMatchesService } from './modules/open-matches/open-matches.service';
import { createRecurringSeriesController } from './modules/recurring-series/recurring-series.controller';
import { PrismaRecurringSeriesRepository } from './modules/recurring-series/recurring-series.repository';
import {
  createRecurringSeriesRouter,
  createVenueRecurringSeriesRouter,
} from './modules/recurring-series/recurring-series.routes';
import { RecurringSeriesService } from './modules/recurring-series/recurring-series.service';
import {
  HttpMercadoPagoOAuthClient,
  InMemoryMpOAuthStateStore,
  RedisMpOAuthStateStore,
  UnconfiguredMercadoPagoOAuthClient,
  type MercadoPagoOAuthClient,
  type MpOAuthStateStore,
} from './modules/payments/mp-oauth';
import { HttpMercadoPagoGateway, MockMercadoPagoGateway } from './modules/payments/payment-gateway';
import { createPaymentsController } from './modules/payments/payments.controller';
import { PrismaPaymentsRepository } from './modules/payments/payments.repository';
import { RepositorySellerTokenResolver } from './modules/payments/seller-token-resolver';
import { createNotificationsController } from './modules/notifications/notifications.controller';
import { createNotificationsRouter } from './modules/notifications/notifications.routes';
import { NotificationsService } from './modules/notifications/notifications.service';
import { PrismaPushSubscriptionsRepository } from './modules/notifications/push-subscriptions.repository';
import { VapidWebPushTransport } from './modules/notifications/web-push.transport';
import {
  createBookingRefundRouter,
  createMercadoPagoWebhookRouter,
  createOrganizationMercadoPagoRouter,
  createPaymentsRouter,
} from './modules/payments/payments.routes';
import { PaymentsService } from './modules/payments/payments.service';
import { PrismaOperatingHoursRepository } from './modules/pricing/operating-hours.repository';
import { createPricingController } from './modules/pricing/pricing.controller';
import {
  createCourtPricingRulesRouter,
  createPricingRulesRouter,
  createVenueHoursRouter,
} from './modules/pricing/pricing.routes';
import { PricingService } from './modules/pricing/pricing.service';
import { PriceQuoteService } from './modules/pricing/price-quote.service';
import { PrismaPricingRulesRepository } from './modules/pricing/pricing-rules.repository';
import {
  LocalDiskReceiptStorage,
  ObjectStorageReceiptStorage,
  type ReceiptStorage,
} from './modules/receipts/receipt-storage';
import { createReceiptsController } from './modules/receipts/receipts.controller';
import { PrismaReceiptsRepository } from './modules/receipts/receipts.repository';
import { createReceiptsRouter } from './modules/receipts/receipts.routes';
import { ReceiptsService } from './modules/receipts/receipts.service';
import { createSearchController } from './modules/search/search.controller';
import { PrismaSearchRepository } from './modules/search/search.repository';
import { createSearchRouter } from './modules/search/search.routes';
import { SearchService } from './modules/search/search.service';
import { createVenuesController } from './modules/venues/venues.controller';
import { PrismaVenuesRepository } from './modules/venues/venues.repository';
import { createVenuesRouter } from './modules/venues/venues.routes';
import { VenuesService } from './modules/venues/venues.service';
import { createVenuePhotosController } from './modules/venues/venue-photos.controller';
import { PrismaVenuePhotosRepository } from './modules/venues/venue-photos.repository';
import { createVenuePhotosRouter } from './modules/venues/venue-photos.routes';
import { VenuePhotosService } from './modules/venues/venue-photos.service';
import {
  createObjectStorageFromEnv,
  resolvePublicAssetUrl,
  type ObjectStorage,
} from './shared/storage/object-storage';
import {
  BullMqHoldExpirationScheduler,
  NoopHoldExpirationScheduler,
  type HoldExpirationScheduler,
} from './queues/hold-expiration.queue';
import {
  InMemoryAvailabilityCache,
  RedisAvailabilityCache,
  type AvailabilityCache,
  type AvailabilityCacheInvalidator,
} from './shared/cache/availability-cache';
import { InMemorySlotLock, RedisSlotLock, type SlotLock } from './shared/cache/slot-lock';
import { errorHandler, notFoundHandler } from './shared/middlewares/error-handler';
import { createRequireVenueRole } from './shared/middlewares/rbac';
import { PrismaRbacRepository, type RbacRepository } from './shared/middlewares/rbac.repository';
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
  googleOAuthProvider?: GoogleOAuthProvider;
  searchService?: SearchService | false;
  organizationsService?: OrganizationsService | false;
  venuesService?: VenuesService | false;
  venuePhotosService?: VenuePhotosService | false;
  objectStorage?: ObjectStorage;
  courtsService?: CourtsService | false;
  pricingService?: PricingService | false;
  availabilityService?: AvailabilityService | false;
  bookingsService?: BookingsService | false;
  adminService?: AdminService | false;
  membersService?: MembersService | false;
  kpisService?: KpisService | false;
  kpisCache?: KpisCache;
  receiptsService?: ReceiptsService | false;
  receiptStorage?: ReceiptStorage;
  paymentsService?: PaymentsService | false;
  mpOAuthClient?: MercadoPagoOAuthClient;
  mpOAuthStateStore?: MpOAuthStateStore;
  notificationsService?: NotificationsService | false;
  recurringSeriesService?: RecurringSeriesService | false;
  openMatchesService?: OpenMatchesService | false;
  rbacRepo?: RbacRepository;
  availabilityCache?: AvailabilityCache;
  cacheInvalidator?: AvailabilityCacheInvalidator;
  slotLock?: SlotLock;
  holdExpirationScheduler?: HoldExpirationScheduler;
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
    const activeGoogleProvider =
      options.googleOAuthProvider ??
      (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? new HttpGoogleOAuthProvider({
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            callbackUrl: env.GOOGLE_CALLBACK_URL,
          })
        : new UnconfiguredGoogleOAuthProvider());
    const activeAuthService =
      options.authService ??
      new AuthService(
        new PrismaAuthRepository(),
        env.NODE_ENV === 'test'
          ? new NoopAuthEmailDispatcher()
          : new NodemailerAuthEmailDispatcher(),
        () => new Date(),
        activeGoogleProvider,
      );

    app.use('/v1/auth', createAuthRouter(createAuthController(activeAuthService)));
  }

  const envStorage = options.objectStorage
    ? { storage: options.objectStorage, isRemote: false }
    : createObjectStorageFromEnv(env);
  const activeObjectStorage = envStorage.storage;
  const resolvePhotoUrl = (value: string): string =>
    resolvePublicAssetUrl(activeObjectStorage, value) ?? value;
  const resolveNullablePhotoUrl = (value: string | null): string | null =>
    resolvePublicAssetUrl(activeObjectStorage, value);

  if (options.searchService !== false) {
    const activeSearchService =
      options.searchService ??
      new SearchService(new PrismaSearchRepository(), resolveNullablePhotoUrl);
    app.use('/v1/search', createSearchRouter(createSearchController(activeSearchService)));
  }

  const shouldMountDomainRoutes =
    options.organizationsService !== false ||
    options.venuesService !== false ||
    options.venuePhotosService !== false ||
    options.courtsService !== false ||
    options.pricingService !== false ||
    options.availabilityService !== false ||
    options.bookingsService !== false ||
    options.adminService !== false ||
    options.membersService !== false ||
    options.kpisService !== false ||
    options.receiptsService !== false ||
    options.paymentsService !== false ||
    options.notificationsService !== false ||
    options.recurringSeriesService !== false ||
    options.openMatchesService !== false;

  if (shouldMountDomainRoutes) {
    const activeAvailabilityCache =
      options.availabilityCache ??
      (env.NODE_ENV === 'test' ? new InMemoryAvailabilityCache() : new RedisAvailabilityCache());
    const activeCacheInvalidator = options.cacheInvalidator ?? activeAvailabilityCache;
    const activeKpisCache =
      options.kpisCache ??
      (env.NODE_ENV === 'test' ? new InMemoryKpisCache() : new RedisKpisCache());
    const activeRbacRepo = options.rbacRepo ?? new PrismaRbacRepository();
    const requireVenueRole = createRequireVenueRole(activeRbacRepo);
    const sharedOrganizationsRepo =
      options.organizationsService === false && options.venuesService === false
        ? null
        : new PrismaOrganizationsRepository();

    if (options.organizationsService !== false && sharedOrganizationsRepo) {
      const activeOrgsService =
        options.organizationsService ?? new OrganizationsService(sharedOrganizationsRepo);
      app.use(
        '/v1/organizations',
        createOrganizationsRouter(createOrganizationsController(activeOrgsService)),
      );
    }

    if (options.venuesService !== false && sharedOrganizationsRepo) {
      const activeVenuesService =
        options.venuesService ??
        new VenuesService(
          new PrismaVenuesRepository(),
          sharedOrganizationsRepo,
          activeCacheInvalidator,
        );
      app.use(
        '/v1/venues',
        createVenuesRouter(createVenuesController(activeVenuesService), requireVenueRole),
      );
    }

    if (options.venuePhotosService !== false) {
      const activeVenuePhotosService =
        options.venuePhotosService ??
        new VenuePhotosService(
          new PrismaVenuePhotosRepository(),
          activeObjectStorage,
          activeCacheInvalidator,
        );
      app.use(
        '/v1/venues',
        createVenuePhotosRouter(
          createVenuePhotosController(activeVenuePhotosService),
          requireVenueRole,
        ),
      );
    }

    if (options.courtsService !== false) {
      const activeCourtsService =
        options.courtsService ??
        new CourtsService(new PrismaCourtsRepository(), activeRbacRepo, activeCacheInvalidator);
      const courtsController = createCourtsController(activeCourtsService);
      app.use('/v1/venues', createVenueCourtsRouter(courtsController, requireVenueRole));
      app.use('/v1/courts', createCourtsRouter(courtsController));
    }

    if (options.pricingService !== false) {
      const activePricingService =
        options.pricingService ??
        new PricingService(
          new PrismaOperatingHoursRepository(),
          new PrismaPricingRulesRepository(),
          new PrismaCourtsRepository(),
          activeRbacRepo,
          activeCacheInvalidator,
        );
      const pricingController = createPricingController(activePricingService);
      app.use('/v1/venues', createVenueHoursRouter(pricingController, requireVenueRole));
      app.use('/v1/courts', createCourtPricingRulesRouter(pricingController));
      app.use('/v1/pricing-rules', createPricingRulesRouter(pricingController));
    }

    if (options.adminService !== false) {
      const activeAdminService =
        options.adminService ??
        new AdminService(
          new PrismaAdminRepository(),
          activeCacheInvalidator,
          new LoggingAdminModerationNotificationDispatcher(),
        );
      app.use('/v1/admin', createAdminRouter(createAdminController(activeAdminService)));
    }

    if (options.membersService !== false) {
      const activeMembersService =
        options.membersService ?? new MembersService(new PrismaMembersRepository());
      app.use(
        '/v1/venues',
        createVenueMembersRouter(createMembersController(activeMembersService), requireVenueRole),
      );
    }

    if (options.kpisService !== false) {
      const activeKpisService =
        options.kpisService ?? new KpisService(new PrismaKpisRepository(), activeKpisCache);
      app.use('/v1/kpis', createKpisRouter(createKpisController(activeKpisService)));
    }

    if (options.receiptsService !== false) {
      const activeReceiptStorage =
        options.receiptStorage ??
        (envStorage.isRemote
          ? new ObjectStorageReceiptStorage(activeObjectStorage)
          : new LocalDiskReceiptStorage());
      const activeReceiptsService =
        options.receiptsService ??
        new ReceiptsService(new PrismaReceiptsRepository(), activeReceiptStorage, activeRbacRepo);
      app.use(
        '/v1/bookings',
        createReceiptsRouter(createReceiptsController(activeReceiptsService)),
      );
    }

    const activeSlotLock =
      options.slotLock ?? (env.NODE_ENV === 'test' ? new InMemorySlotLock() : new RedisSlotLock());

    let activePaymentsService: PaymentsService | undefined;
    if (options.paymentsService !== false) {
      const paymentsRepo = new PrismaPaymentsRepository();
      const activeGateway = env.MP_ACCESS_TOKEN
        ? new HttpMercadoPagoGateway({ platformAccessToken: env.MP_ACCESS_TOKEN })
        : new MockMercadoPagoGateway();
      const activeMpOAuthClient =
        options.mpOAuthClient ??
        (env.MP_CLIENT_ID && env.MP_CLIENT_SECRET
          ? new HttpMercadoPagoOAuthClient({
              clientId: env.MP_CLIENT_ID,
              clientSecret: env.MP_CLIENT_SECRET,
              redirectUri: env.MP_OAUTH_REDIRECT_URI,
            })
          : new UnconfiguredMercadoPagoOAuthClient());
      const activeMpOAuthStateStore =
        options.mpOAuthStateStore ??
        (env.NODE_ENV === 'test' ? new InMemoryMpOAuthStateStore() : new RedisMpOAuthStateStore());
      const sellerTokenResolver = new RepositorySellerTokenResolver({
        repo: paymentsRepo,
        oauthClient: activeMpOAuthClient,
        encryptionKey: env.MP_TOKEN_ENCRYPTION_KEY,
        logger: appLogger,
      });

      activePaymentsService =
        options.paymentsService ??
        new PaymentsService(
          paymentsRepo,
          activeGateway,
          sellerTokenResolver,
          {
            webUrl: env.WEB_URL,
            apiPublicUrl: env.API_PUBLIC_URL,
            webhookSecret: env.MP_WEBHOOK_SECRET,
            marketplaceFeePercent: env.MP_MARKETPLACE_FEE_PERCENT,
            sandboxMode: env.MP_SANDBOX,
            tokenEncryptionKey: env.MP_TOKEN_ENCRYPTION_KEY,
          },
          () => new Date(),
          activeRbacRepo,
          activeSlotLock,
          activeAvailabilityCache,
          activeKpisCache,
          activeMpOAuthClient,
          activeMpOAuthStateStore,
          appLogger,
        );
      const paymentsController = createPaymentsController(activePaymentsService);
      const mpWebhookRouter = createMercadoPagoWebhookRouter(paymentsController);
      app.use('/v1/payments', createPaymentsRouter(paymentsController));
      app.use('/v1/payments/webhooks/mercadopago', mpWebhookRouter);
      app.use('/v1/webhooks/mercadopago', mpWebhookRouter);
      app.use('/v1/organizations', createOrganizationMercadoPagoRouter(paymentsController));
      app.use('/v1/bookings', createBookingRefundRouter(paymentsController));
    }

    if (options.notificationsService !== false) {
      const activeNotificationsService =
        options.notificationsService ??
        new NotificationsService(
          new PrismaPushSubscriptionsRepository(),
          new VapidWebPushTransport({
            publicKey: env.VAPID_PUBLIC_KEY,
            privateKey: env.VAPID_PRIVATE_KEY,
            subject: env.VAPID_SUBJECT,
          }),
          appLogger,
        );
      app.use(
        '/v1/notifications',
        createNotificationsRouter(createNotificationsController(activeNotificationsService)),
      );
    }

    // Mount recurring series & open matches routes BEFORE public /:slug so they are never shadowed.
    if (options.recurringSeriesService !== false) {
      const sharedCourtsRepo = new PrismaCourtsRepository();
      const sharedVenuesRepo = new PrismaVenuesRepository();
      const sharedHoursRepo = new PrismaOperatingHoursRepository();
      const sharedRulesRepo = new PrismaPricingRulesRepository();
      const activeRecurringSeriesService =
        options.recurringSeriesService ??
        new RecurringSeriesService(
          new PrismaRecurringSeriesRepository(),
          new PriceQuoteService(
            sharedCourtsRepo,
            sharedVenuesRepo,
            sharedHoursRepo,
            sharedRulesRepo,
          ),
          activeRbacRepo,
          activeSlotLock,
          activeAvailabilityCache,
          activeKpisCache,
        );
      const recurringSeriesController = createRecurringSeriesController(
        activeRecurringSeriesService,
      );
      app.use(
        '/v1/venues',
        createVenueRecurringSeriesRouter(recurringSeriesController, requireVenueRole),
      );
      app.use('/v1/recurring-series', createRecurringSeriesRouter(recurringSeriesController));
    }

    if (options.openMatchesService !== false) {
      const activeOpenMatchesService =
        options.openMatchesService ?? new OpenMatchesService(new PrismaOpenMatchesRepository());
      const openMatchesController = createOpenMatchesController(activeOpenMatchesService);
      app.use('/v1/bookings', createBookingOpenMatchRouter(openMatchesController));
      app.use('/v1/open-matches', createOpenMatchesRouter(openMatchesController));
    }

    // Mount B2B agenda/manual booking routes BEFORE public /:slug so they are never shadowed.
    if (options.bookingsService !== false) {
      const sharedCourtsRepo = new PrismaCourtsRepository();
      const sharedVenuesRepo = new PrismaVenuesRepository();
      const sharedHoursRepo = new PrismaOperatingHoursRepository();
      const sharedRulesRepo = new PrismaPricingRulesRepository();
      const activeHoldExpirationScheduler =
        options.holdExpirationScheduler ??
        (env.NODE_ENV === 'test'
          ? new NoopHoldExpirationScheduler()
          : new BullMqHoldExpirationScheduler());
      const activeBookingsService =
        options.bookingsService ??
        new BookingsService(
          new PrismaBookingsRepository(),
          sharedCourtsRepo,
          sharedVenuesRepo,
          new PriceQuoteService(
            sharedCourtsRepo,
            sharedVenuesRepo,
            sharedHoursRepo,
            sharedRulesRepo,
          ),
          activeSlotLock,
          activeAvailabilityCache,
          new LoggingBookingNotificationDispatcher(),
          () => new Date(),
          activeHoldExpirationScheduler,
          activeKpisCache,
          activePaymentsService,
        );
      const bookingsController = createBookingsController(activeBookingsService);
      app.use('/v1/bookings', createBookingsRouter(bookingsController));
      app.use('/v1/venues', createVenueAgendaRouter(bookingsController, requireVenueRole));
    }

    // Mount public availability & venue slug routes AFTER protected /v1/venues/* routes
    // so `/mine`, `/:venueId/courts`, `/:venueId/hours`, and `/:venueId/agenda` are never shadowed by `/:slug`.
    if (options.availabilityService !== false) {
      const activeAvailabilityService =
        options.availabilityService ??
        new AvailabilityService(
          new PrismaAvailabilityRepository(),
          activeAvailabilityCache,
          () => new Date(),
          resolvePhotoUrl,
        );
      app.use(
        '/v1/venues',
        createAvailabilityRouter(createAvailabilityController(activeAvailabilityService)),
      );
    }
  }

  if (options.configureRoutes) {
    options.configureRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
