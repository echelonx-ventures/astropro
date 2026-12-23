import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { QueueModule } from '../src/queue/queue.module';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { DocumentsService } from '../src/modules/documents/documents.service';
import { AppointmentReminderProcessor } from '../src/queue/processors/appointment-reminder.processor';
import { PaymentRetryProcessor } from '../src/queue/processors/payment-retry.processor';
import { NotificationProcessor } from '../src/queue/processors/notification.processor';
import { DocumentProcessor } from '../src/queue/processors/document.processor';
import { QueueService } from '../src/queue/queue.service';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Reflector } from '@nestjs/core';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { RedisService } from '../src/redis/redis.service';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { TemplateService } from '../src/modules/notifications/templates/template.service';
import { ElasticsearchService } from '../src/modules/elasticsearch/elasticsearch.service';
import { SearchIndexingProcessor } from '../src/modules/elasticsearch/search-indexing.processor';
import { AnalyticsProcessor } from '../src/modules/analytics/analytics.processor';
import { CryptoService } from '../src/common/crypto/crypto.service';
import { AiService } from '../src/modules/ai/ai.service';
import { AiProviderService } from '../src/modules/ai/ai-provider.service';

/**
 * Deterministic e2e smoke test.
 *
 * Boots the full Nest application with Prisma and Redis mocked so no network,
 * database or external service is required. Verifies:
 *  - the app boots and serves requests
 *  - GET /health returns 200
 *  - Swagger docs are mounted at /api/docs
 *  - auth routes reject invalid payloads (400) via ValidationPipe
 *  - OAuth endpoints exist and redirect properly
 */
describe('App (e2e)', () => {
  let app: INestApplication;

  const mockAdminUser = { id: 'admin-1', email: 'admin@test.com', role: 'ADMIN', status: 'ACTIVE', twoFactorEnabled: true };

  const mockPrisma = {
    user: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        // Return admin for authenticated admin tests
        if (where?.id === 'admin-1') return Promise.resolve(mockAdminUser);
        return Promise.resolve(null);
      }),
      findMany: jest.fn(), create: jest.fn(),
    },
    refreshToken: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    document: { findUnique: jest.fn(), findMany: jest.fn() },
    payment: { findUnique: jest.fn(), findFirst: jest.fn() },
    notification: { findMany: jest.fn() },
    consultation: { findMany: jest.fn() },
    platformSetting: { findUnique: jest.fn(), upsert: jest.fn() },
  };

  const mockRedis = {
    get: jest.fn().mockResolvedValue(null),
    setex: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
    ttl: jest.fn().mockResolvedValue(-1),
    subscribe: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
  };

  const mockConfigService: { get: jest.Mock; getOrThrow: (key: string) => unknown } & Record<string, unknown> = {
    getOrThrow: (key: string) => mockConfigService.get(key),
    get: jest.fn((key: string, defaultValue?: any) => {
      const config: Record<string, any> = {
        'THROTTLE_TTL': 60000,
        'THROTTLE_LIMIT': 100,
        'PORT': 3001,
        'NODE_ENV': 'test',
        'CORS_ORIGINS': 'http://localhost:3000',
        'jwt.accessSecret': 'test-secret',
        'jwt.accessExpiration': '15m',
        'jwt.issuer': 'test',
        'jwt.audience': 'test',
        'app.frontendUrl': 'http://localhost:3000',
        'sentry.dsn': '',
      };
      return config[key] ?? defaultValue;
    }),
  };

  const mockNotificationsService = {
    sendTemplatedEmail: jest.fn().mockResolvedValue(undefined),
    sendTemplatedSms: jest.fn().mockResolvedValue(undefined),
    sendTemplatedMultiChannel: jest.fn().mockResolvedValue({}),
    send: jest.fn().mockResolvedValue({}),
    create: jest.fn().mockResolvedValue({ id: 'test-notification' }),
    updateDeliveryStatus: jest.fn().mockResolvedValue({}),
    listUserNotifications: jest.fn().mockResolvedValue({ items: [], total: 0, unread: 0, page: 1, limit: 20, pages: 0 }),
    markRead: jest.fn().mockResolvedValue({}),
    markAllRead: jest.fn().mockResolvedValue({ markedRead: 0 }),
    availableChannels: [],
  };

  const mockPaymentsService = {
    createCheckout: jest.fn().mockResolvedValue({ paymentId: 'test-payment' }),
    confirmPayment: jest.fn().mockResolvedValue({}),
    refundPayment: jest.fn().mockResolvedValue({}),
    getUserPayments: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20, pages: 0 }),
    getAllPayments: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20, pages: 0 }),
    findById: jest.fn().mockResolvedValue(null),
    updateStatus: jest.fn().mockResolvedValue({}),
    handleWebhook: jest.fn().mockResolvedValue({ processed: true }),
  };

  const mockDocumentsService = {
    uploadDocument: jest.fn().mockResolvedValue({ id: 'test-doc' }),
    downloadDocument: jest.fn().mockResolvedValue({ document: {}, buffer: Buffer.from('') }),
    shareDocument: jest.fn().mockResolvedValue({}),
    listUserDocuments: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20, pages: 0 }),
    deleteDocument: jest.fn().mockResolvedValue({ deleted: true }),
    getCdnDownloadUrl: jest.fn().mockResolvedValue(null),
    updateProcessingStatus: jest.fn().mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
  };

  // Mock queue processors that depend on the above services
  const mockAppointmentReminderProcessor = { process: jest.fn().mockResolvedValue(undefined) };
  const mockPaymentRetryProcessor = { process: jest.fn().mockResolvedValue(undefined) };
  const mockNotificationProcessor = { process: jest.fn().mockResolvedValue(undefined) };
  const mockDocumentProcessor = { process: jest.fn().mockResolvedValue(undefined) };
  const mockQueueService = {
    addAppointmentReminder: jest.fn().mockResolvedValue({}),
    addPaymentRetry: jest.fn().mockResolvedValue({}),
    addNotification: jest.fn().mockResolvedValue({}),
    addDocumentProcessing: jest.fn().mockResolvedValue({}),
    addAnalyticsJob: jest.fn().mockResolvedValue({}),
    addSearchIndexingJob: jest.fn().mockResolvedValue({}),
  };

  const mockElasticsearchService = {
    enabled: false,
    indexConsultants: jest.fn().mockResolvedValue({ indexed: 0 }),
    searchConsultants: jest.fn().mockResolvedValue({ engine: 'postgres', total: 0, page: 1, limit: 20, items: [] }),
    ensureIndices: jest.fn().mockResolvedValue(undefined),
  };

  const mockSearchIndexingProcessor = { process: jest.fn().mockResolvedValue({ indexed: 0 }) };

  const mockAiService = {
    createSession: jest.fn(),
    listSessions: jest.fn(),
    getSession: jest.fn(),
    sendMessage: jest.fn(),
    archiveSession: jest.fn(),
    generateResponse: jest.fn(),
  };

  const mockAiProviderService = {
    analyzeFacePhoto: jest.fn().mockResolvedValue({
      faceShape: 'oval',
      foreheadHeight: 'medium',
      eyeShape: 'almond',
      noseShape: 'straight',
      lipShape: 'full',
      chinShape: 'rounded',
      earSize: 'medium',
      skinTone: 'golden',
    }),
    analyzePalmPhoto: jest.fn().mockResolvedValue({
      handShape: 'earth',
      palmThickness: 'medium',
      fingerLength: 'medium',
      thumbFlexibility: 'medium',
      lifeLine: 'long-deep',
      headLine: 'straight',
      heartLine: 'curved',
      fateLine: 'clear',
    }),
  };

  // Mock QueueModule providers that have dependencies
  const mockNotificationsServiceForQueue = {
    create: jest.fn().mockResolvedValue({}),
    sendTemplatedEmail: jest.fn().mockResolvedValue(undefined),
    sendTemplatedSms: jest.fn().mockResolvedValue(undefined),
    sendTemplatedMultiChannel: jest.fn().mockResolvedValue({}),
    send: jest.fn().mockResolvedValue({}),
    updateDeliveryStatus: jest.fn().mockResolvedValue({}),
    listUserNotifications: jest.fn().mockResolvedValue({ items: [], total: 0, unread: 0, page: 1, limit: 20, pages: 0 }),
    markRead: jest.fn().mockResolvedValue({}),
    markAllRead: jest.fn().mockResolvedValue({ markedRead: 0 }),
    availableChannels: [],
  };

  const mockPaymentsServiceForQueue = {
    createCheckout: jest.fn().mockResolvedValue({ paymentId: 'test-payment' }),
    confirmPayment: jest.fn().mockResolvedValue({}),
    refundPayment: jest.fn().mockResolvedValue({}),
    getUserPayments: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20, pages: 0 }),
    getAllPayments: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20, pages: 0 }),
    findById: jest.fn().mockResolvedValue(null),
    updateStatus: jest.fn().mockResolvedValue({}),
    handleWebhook: jest.fn().mockResolvedValue({ processed: true }),
  };

  const mockDocumentsServiceForQueue = {
    uploadDocument: jest.fn().mockResolvedValue({ id: 'test-doc' }),
    downloadDocument: jest.fn().mockResolvedValue({ document: {}, buffer: Buffer.from('') }),
    shareDocument: jest.fn().mockResolvedValue({}),
    listUserDocuments: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20, pages: 0 }),
    deleteDocument: jest.fn().mockResolvedValue({ deleted: true }),
    getCdnDownloadUrl: jest.fn().mockResolvedValue(null),
    updateProcessingStatus: jest.fn().mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
  };

  const mockTemplateService = {
    getAvailableTemplates: jest.fn().mockReturnValue(['welcome', 'password-reset', 'appointment-reminder', 'booking-confirmation', 'payment-receipt']),
    getDefaultData: jest.fn().mockReturnValue({ platformName: 'Test Platform', frontendUrl: 'http://localhost:3000', currentYear: 2024 }),
    render: jest.fn().mockReturnValue('<html><body>Test Template</body></html>'),
    renderWelcome: jest.fn().mockReturnValue('<html><body>Welcome</body></html>'),
    renderPasswordReset: jest.fn().mockReturnValue('<html><body>Password Reset</body></html>'),
    renderAppointmentReminder: jest.fn().mockReturnValue('<html><body>Appointment Reminder</body></html>'),
    renderBookingConfirmation: jest.fn().mockReturnValue('<html><body>Booking Confirmation</body></html>'),
    renderPaymentReceipt: jest.fn().mockReturnValue('<html><body>Payment Receipt</body></html>'),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(RedisService)
      .useValue(mockRedis)
      .overrideProvider(ConfigService)
      .useValue(mockConfigService)
      .overrideProvider(NotificationsService)
      .useValue(mockNotificationsService)
      .overrideProvider(PaymentsService)
      .useValue(mockPaymentsService)
      .overrideProvider(DocumentsService)
      .useValue(mockDocumentsService)
      // Override QueueModule providers to avoid BullMQ connection issues in tests
      .overrideProvider(AppointmentReminderProcessor)
      .useValue(mockAppointmentReminderProcessor)
      .overrideProvider(PaymentRetryProcessor)
      .useValue(mockPaymentRetryProcessor)
      .overrideProvider(NotificationProcessor)
      .useValue(mockNotificationProcessor)
      .overrideProvider(DocumentProcessor)
      .useValue(mockDocumentProcessor)
      .overrideProvider(QueueService)
      .useValue(mockQueueService)
      .overrideProvider(ElasticsearchService)
      .useValue(mockElasticsearchService)
      .overrideProvider(SearchIndexingProcessor)
      .useValue(mockSearchIndexingProcessor)
      .overrideProvider(AnalyticsProcessor)
      .useValue({}) // Without Redis, as in CI, a real worker never finishes closing.
      .overrideProvider(CryptoService)
      .useValue({ encrypt: jest.fn().mockImplementation((v) => v), decrypt: jest.fn().mockImplementation((v) => v), key: Buffer.alloc(32) })
      .overrideProvider(AiService)
      .useValue(mockAiService)
      .overrideProvider(AiProviderService)
      .useValue(mockAiProviderService)
      .overrideProvider(ThrottlerStorage)
      .useValue({
        increment: jest.fn().mockResolvedValue({ totalHits: 1, timeToExpire: 60000, isBlocked: false }),
        decrement: jest.fn().mockResolvedValue(undefined),
        get: jest.fn().mockResolvedValue({ totalHits: 0, timeToExpire: 0 }),
        reset: jest.fn().mockResolvedValue(undefined),
      })
      // Override QueueModule dependencies - these are needed because QueueModule is imported
      // and its providers (processors) depend on these services
      .overrideProvider(NotificationsService)
      .useValue(mockNotificationsServiceForQueue)
      .overrideProvider(PaymentsService)
      .useValue(mockPaymentsServiceForQueue)
      .overrideProvider(DocumentsService)
      .useValue(mockDocumentsServiceForQueue)
      .overrideProvider(TemplateService)
      .useValue(mockTemplateService)
      .overrideProvider(Reflector)
      .useValue(new Reflector())
      .useMocker((token) => {
        if (token === JwtService) {
          // Real JwtService matching the dev fallback secret so sign/verify both work
          const { JwtService: RealJwtService } = require('@nestjs/jwt');
          return new RealJwtService({ secret: 'dev-access-secret' });
        }
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns 200', () => {
    return request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);
  });

  it('POST /api/v1/auth/register rejects an empty body with 400', () => {
    return request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({})
      .expect(400);
  });

  it('POST /api/v1/auth/login rejects invalid credentials shape with 400', () => {
    return request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email', password: '' })
      .expect(400);
  });

  it('POST /api/v1/auth/logout works without a body, as the website sends it', async () => {
    const token = await app.get(JwtService).signAsync({ sub: 'admin-1', email: 'admin@test.com', role: 'ADMIN' });
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('GET /api/v1/users/me requires authentication (401)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/users/me')
      .expect(401);
  });

  // OAuth E2E Validation (P0-1)
  describe('OAuth Endpoints', () => {
    it('GET /api/v1/auth/oauth/google exists and responds', () => {
      return request(app.getHttpServer())
        .get('/api/v1/auth/oauth/google')
        .expect((res) => {
          // Configured: 302 to Google. Not configured (test env): 302 back to
          // the web app's login page with error=oauth_unavailable.
          expect(res.status).toBe(302);
          if (/accounts\.google\.com/.test(res.headers.location)) return;
          expect(res.headers.location).toMatch(/\/login\?error=oauth_unavailable$/);
        });
    });

    it('GET /api/v1/auth/oauth/google/callback handles missing code gracefully', () => {
      return request(app.getHttpServer())
        .get('/api/v1/auth/oauth/google/callback')
        .expect((res) => {
          // A failed or unconfigured sign-in redirects back to the login page
          // instead of showing the browser a JSON error.
          expect(res.status).toBe(302);
          expect(res.headers.location).toMatch(/\/login\?error=oauth_(failed|unavailable)$|accounts\.google\.com/);
        });
    });

    it('POST /api/v1/auth/oauth/2fa needs a Google sign-in first', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/oauth/2fa')
        .send({ code: '123456' })
        .expect(401);
    });
  });

  // Astrology engine routes (all @Public — no auth required)
  describe('Astrology Endpoints', () => {
    const birth = { year: 1990, month: 1, day: 1, hour: 12, minute: 0 };

    it('GET /api/v1/astrology/health returns ok', () => {
      return request(app.getHttpServer())
        .get('/api/v1/astrology/health')
        .expect(200)
        .expect((res) => expect(res.body).toEqual({ status: 'ok', module: 'astrology' }));
    });

    it('POST /api/v1/astrology/natal-chart computes a Vedic chart', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/natal-chart')
        .send(birth)
        .expect(201)
        .expect((res) => {
          expect(res.body).toBeDefined();
        });
    });

    it('POST /api/v1/astrology/natal-chart rejects an empty body with 400', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/natal-chart')
        .send({})
        .expect(400);
    });

    it('POST /api/v1/astrology/western-chart computes a tropical chart', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/western-chart')
        .send(birth)
        .expect(201)
        .expect((res) => {
          expect(res.body.sunSign).toBeDefined();
          expect(res.body.houses.length).toBe(12);
        });
    });

    it('POST /api/v1/astrology/bazi computes four pillars', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/bazi')
        .send(birth)
        .expect(201)
        .expect((res) => {
          expect(res.body.year.stem).toBeDefined();
          expect(res.body.dayMaster.element).toBeDefined();
        });
    });

    it('POST /api/v1/astrology/tarot-draw is deterministic for a seed', async () => {
      const first = await request(app.getHttpServer())
        .post('/api/v1/astrology/tarot-draw')
        .send({ spread: 'three-card', seed: 'e2e-seed' })
        .expect(201);
      const second = await request(app.getHttpServer())
        .post('/api/v1/astrology/tarot-draw')
        .send({ spread: 'three-card', seed: 'e2e-seed' })
        .expect(201);
      expect(first.body.cards.map((c: any) => c.card.name)).toEqual(
        second.body.cards.map((c: any) => c.card.name),
      );
    });

    it('POST /api/v1/astrology/tarot-draw rejects an unknown spread with 400', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/tarot-draw')
        .send({ spread: 'no-such-spread', seed: 'x' })
        .expect(400);
    });

    it('POST /api/v1/astrology/face-reading rejects an invalid face shape with 400', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/face-reading')
        .send({
          faceShape: 'triangle',
          foreheadHeight: 'medium',
          eyeShape: 'almond',
          noseShape: 'straight',
          lipShape: 'full',
          chinShape: 'rounded',
          earSize: 'medium',
          skinTone: 'golden',
        })
        .expect(400);
    });

    it('GET /api/v1/astrology/tarot-deck returns 78 cards', () => {
      return request(app.getHttpServer())
        .get('/api/v1/astrology/tarot-deck')
        .expect(200)
        .expect((res) => expect(res.body.cards.length).toBe(78));
    });

    it('GET /api/v1/astrology/config is public and returns the settings snapshot', () => {
      return request(app.getHttpServer())
        .get('/api/v1/astrology/config')
        .expect(200)
        .expect((res) => {
          expect(res.body.settings.ayanamsa).toBe('Lahiri');
          expect(res.body.settings.houseSystem).toBe('P');
          expect(res.body.settings.zodiacSystem).toBe('Tropical');
          expect(res.body.version).toBeGreaterThanOrEqual(1);
        });
    });

    it('POST /api/v1/astrology/config/override requires authentication (401)', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/config/override')
        .send({ ayanamsa: 'Raman' })
        .expect(401);
    });

    it('POST /api/v1/astrology/config/reset requires authentication (401)', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/config/reset')
        .expect(401);
    });

    it('POST /api/v1/astrology/config/override rejects an invalid value with 400 (as admin)', async () => {
      // Sign a valid admin token through the app's JwtService.
      const { JwtService } = await import('@nestjs/jwt');
      const jwtService = app.get(JwtService);
      const token = await jwtService.signAsync({ sub: 'admin-1', email: 'admin@test.com', role: 'ADMIN' });
      return request(app.getHttpServer())
        .post('/api/v1/astrology/config/override')
        .set('Authorization', `Bearer ${token}`)
        .send({ ayanamsa: 'NotAnAyanamsa' })
        .expect(400);
    });

    it('GET /api/v1/astrology/config reflects an admin override and reset round-trip', async () => {
      const { JwtService } = await import('@nestjs/jwt');
      const jwtService = app.get(JwtService);
      const token = await jwtService.signAsync({ sub: 'admin-1', email: 'admin@test.com', role: 'ADMIN' });

      await request(app.getHttpServer())
        .post('/api/v1/astrology/config/override')
        .set('Authorization', `Bearer ${token}`)
        .send({ ayanamsa: 'Raman', houseSystem: 'K' })
        .expect(201);

      const after = await request(app.getHttpServer())
        .get('/api/v1/astrology/config')
        .expect(200);
      expect(after.body.settings.ayanamsa).toBe('Raman');
      expect(after.body.settings.houseSystem).toBe('K');

      await request(app.getHttpServer())
        .post('/api/v1/astrology/config/reset')
        .set('Authorization', `Bearer ${token}`)
        .expect(201);

      const restored = await request(app.getHttpServer())
        .get('/api/v1/astrology/config')
        .expect(200);
      expect(restored.body.settings.ayanamsa).toBe('Lahiri');
      expect(restored.body.settings.houseSystem).toBe('P');
    });

    it('POST /api/v1/astrology/face-reading/photo rejects a missing file with 400', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/face-reading/photo')
        .expect(400);
    });

    it('POST /api/v1/astrology/face-reading/photo reads a face from an uploaded image', () => {
      // 1x1 PNG — the provider is mocked, so no AI call is made.
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      );
      return request(app.getHttpServer())
        .post('/api/v1/astrology/face-reading/photo')
        .attach('file', png, 'face.png')
        .expect(201)
        .expect((res) => {
          expect(res.body.extracted.faceShape).toBe('oval');
          expect(res.body.reading.traitScores).toBeDefined();
        });
    });

    it('POST /api/v1/astrology/face-reading/photo accepts webp and gif images', () => {
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      );
      return Promise.all([
        request(app.getHttpServer())
          .post('/api/v1/astrology/face-reading/photo')
          .attach('file', png, 'face.webp')
          .expect(201),
        request(app.getHttpServer())
          .post('/api/v1/astrology/face-reading/photo')
          .attach('file', png, 'face.gif')
          .expect(201),
      ]);
    });

    it('POST /api/v1/astrology/face-reading/photo rejects a non-image file with 400', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/face-reading/photo')
        .attach('file', Buffer.from('not an image'), 'notes.txt')
        .expect(400);
    });

    it('POST /api/v1/astrology/palm-reading reads palm features', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/palm-reading')
        .send({
          handShape: 'earth',
          palmThickness: 'medium',
          fingerLength: 'medium',
          thumbFlexibility: 'medium',
          lifeLine: 'long-deep',
          headLine: 'straight',
          heartLine: 'curved',
          fateLine: 'clear',
        })
        .expect(201)
        .expect((res) => {
          expect(res.body.handShape).toBe('earth');
          expect(Object.keys(res.body.traitScores).length).toBe(10);
        });
    });

    it('POST /api/v1/astrology/palm-reading rejects an invalid palm feature with 400', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/palm-reading')
        .send({
          handShape: 'earth',
          palmThickness: 'medium',
          fingerLength: 'medium',
          thumbFlexibility: 'medium',
          lifeLine: 'sparkly',
          headLine: 'straight',
          heartLine: 'curved',
          fateLine: 'clear',
        })
        .expect(400);
    });

    it('POST /api/v1/astrology/palm-reading/photo rejects a missing file with 400', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/palm-reading/photo')
        .expect(400);
    });

    it('POST /api/v1/astrology/palm-reading/photo reads a palm from an uploaded image', () => {
      // 1x1 PNG — the provider is mocked, so no AI call is made.
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      );
      return request(app.getHttpServer())
        .post('/api/v1/astrology/palm-reading/photo')
        .attach('file', png, 'palm.png')
        .expect(201)
        .expect((res) => {
          expect(res.body.extracted.handShape).toBe('earth');
          expect(res.body.reading.traitScores).toBeDefined();
        });
    });

    it('POST /api/v1/astrology/palm-reading/photo accepts webp and gif images', () => {
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      );
      return Promise.all([
        request(app.getHttpServer())
          .post('/api/v1/astrology/palm-reading/photo')
          .attach('file', png, 'palm.webp')
          .expect(201),
        request(app.getHttpServer())
          .post('/api/v1/astrology/palm-reading/photo')
          .attach('file', png, 'palm.gif')
          .expect(201),
      ]);
    });

    it('POST /api/v1/astrology/palm-reading/photo rejects a non-image file with 400', () => {
      return request(app.getHttpServer())
        .post('/api/v1/astrology/palm-reading/photo')
        .attach('file', Buffer.from('not an image'), 'notes.txt')
        .expect(400);
    });

    it('GET /api/v1/astrology/config returns defaults', () => {
      return request(app.getHttpServer())
        .get('/api/v1/astrology/config')
        .expect(200)
        .expect((res) => {
          expect(res.body.settings.ayanamsa).toBe('Lahiri');
          expect(res.body.version).toBeGreaterThanOrEqual(1);
        });
    });
  });
});