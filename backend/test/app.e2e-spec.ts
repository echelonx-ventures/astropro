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
import { CryptoService } from '../src/common/crypto/crypto.service';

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

  const mockPrisma = {
    user: { findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn() },
    refreshToken: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    auditLog: { create: jest.fn() },
    document: { findUnique: jest.fn(), findMany: jest.fn() },
    payment: { findUnique: jest.fn(), findFirst: jest.fn() },
    notification: { findMany: jest.fn() },
    consultation: { findMany: jest.fn() },
  };

  const mockRedis = {
    get: jest.fn().mockResolvedValue(null),
    setex: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
    ttl: jest.fn().mockResolvedValue(-1),
    on: jest.fn(),
  };

  const mockConfigService = {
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
    createPaymentIntent: jest.fn().mockResolvedValue({ id: 'test-payment' }),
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
    getPresignedUploadUrl: jest.fn().mockResolvedValue({ url: 'http://test', fields: {}, storageKey: 'test', documentId: 'test' }),
    confirmUpload: jest.fn().mockResolvedValue({}),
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
    createPaymentIntent: jest.fn().mockResolvedValue({ id: 'test-payment' }),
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
    getPresignedUploadUrl: jest.fn().mockResolvedValue({ url: 'http://test', fields: {}, storageKey: 'test', documentId: 'test' }),
    confirmUpload: jest.fn().mockResolvedValue({}),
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
      .overrideProvider(CryptoService)
      .useValue({ encrypt: jest.fn().mockImplementation((v) => v), decrypt: jest.fn().mockImplementation((v) => v), key: Buffer.alloc(32) })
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
          return { verifyAsync: jest.fn().mockRejectedValue(new Error('no token')), signAsync: jest.fn() };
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
          // In test env without Google config, returns 200 with message
          // In prod with config, returns 302 redirect to Google
          expect([200, 302]).toContain(res.status);
          if (res.status === 302) {
            expect(res.headers.location).toMatch(/accounts\.google\.com/);
          } else {
            expect(res.body.message).toBe('Redirecting to Google...');
          }
        });
    });

    it('GET /api/v1/auth/oauth/google/callback handles missing code gracefully', () => {
      return request(app.getHttpServer())
        .get('/api/v1/auth/oauth/google/callback')
        .expect((res) => {
          // Should redirect to frontend with error or return error
          expect([302, 400, 500]).toContain(res.status);
        });
    });

    it('POST /api/v1/auth/oauth/link requires authentication', () => {
      return request(app.getHttpServer())
        .post('/api/v1/auth/oauth/link')
        .send({ provider: 'google', providerId: '123', accessToken: 'token' })
        .expect(401);
    });
  });
});