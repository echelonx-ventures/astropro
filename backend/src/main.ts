import { NestFactory } from '@nestjs/core';
import type { Express } from 'express';
import { ValidationPipe, type LogLevel } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'crypto';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';

/**
 * Initialise Sentry only when SENTRY_DSN is configured.
 * The SDK is loaded lazily so the app still boots without it installed.
 */
function initSentry(dsn: string, environment: string): void {
  if (!dsn) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Sentry = require('@sentry/node');
    Sentry.init({
      dsn,
      environment,
      tracesSampleRate: environment === 'production' ? 0.1 : 1.0,
    });
    console.log('Sentry initialised');
  } catch {
    console.warn('SENTRY_DSN is set but @sentry/node is not installed — skipping');
  }
}

/**
 * Nest log levels from LOG_LEVEL (error | warn | info | debug | verbose).
 * Defaults to `info` in production so debug output (which can include user
 * ids, emails and payloads) is not written to production logs.
 */
function logLevels(): LogLevel[] {
  const order: LogLevel[] = ['error', 'warn', 'log', 'debug', 'verbose'];
  const requested = (process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'verbose'))
    .toLowerCase()
    .replace('info', 'log') as LogLevel;
  const idx = order.indexOf(requested);
  return order.slice(0, idx === -1 ? 3 : idx + 1);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: logLevels(),
    rawBody: true, // required for payment webhook signature verification
  });

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 3001);
  const nodeEnv = configService.get<string>('NODE_ENV', 'development');
  const workerMode = configService.get<string>('WORKER_MODE') === 'true';

  // ── Worker mode —─────────────────────────────────────────────────────────
  // When WORKER_MODE=true the process acts as a background-job processor only
  // (BullMQ queues from QueueModule). No HTTP server, no middleware, no
  // Swagger. In `docker-compose.prod.yml` the worker service sets this flag.
  if (workerMode) {
    app.enableShutdownHooks();
    // app.listen() normally runs the lifecycle hooks; without it they must be
    // triggered explicitly or the BullMQ workers (created in onModuleInit by
    // @nestjs/bullmq) never start and the worker does nothing.
    // The HTTP adapter is never bound — no port needed.
    await app.init();
    console.log(`
  ╔══════════════════════════════════════════════════════════╗
  ║  Consultancy Platform Worker                             ║
  ║  Environment: ${nodeEnv?.padEnd(44)}║
  ║  Mode: WORKER (no HTTP)                                  ║
  ╚══════════════════════════════════════════════════════════╝
    `);
    return; // ← skips everything below: no HTTP, no middleware, no Swagger
  }

  const corsOrigins = configService.get<string[]>('app.corsOrigins', ['http://localhost:3000']);

  // Sentry (only when DSN is configured)
  initSentry(configService.get<string>('app.sentryDsn', ''), nodeEnv ?? 'development');

  // Security
  app.use(helmet({
    contentSecurityPolicy: false, // We handle CSP in our custom middleware
    crossOriginEmbedderPolicy: false, // We handle COEP in our custom middleware
    crossOriginOpenerPolicy: false, // We handle COOP in our custom middleware
    crossOriginResourcePolicy: false, // We handle CORP in our custom middleware
    dnsPrefetchControl: true,
    frameguard: false, // We handle X-Frame-Options in our custom middleware
    hidePoweredBy: true,
    hsts: false, // We handle HSTS in our custom middleware
    ieNoOpen: true,
    noSniff: false, // We handle X-Content-Type-Options in our custom middleware
    originAgentCluster: true,
    permittedCrossDomainPolicies: false, // We handle this in our custom middleware
    referrerPolicy: false, // We handle Referrer-Policy in our custom middleware
    xssFilter: true,
  }));
  app.use(cookieParser());

  // Custom security headers are configured via helmet above and SecurityHeadersMiddleware is registered
  // as middleware in app.module if needed. For demo/local we rely on helmet defaults.

  // Request ID: echo or generate X-Request-ID for tracing/log correlation.
  app.use((req: any, res: any, next: () => void) => {
    const id = req.headers['x-request-id'] || randomUUID();
    req.id = id;
    res.setHeader('X-Request-ID', id);
    next();
  });

  // Behind the nginx reverse proxy, X-Forwarded-* headers carry the real
  // client IP. Without trusting the proxy, rate limiting sees every request
  // as coming from the proxy IP (mass lockout risk on shared NAT).
  (app.getHttpAdapter().getInstance() as Express).set('trust proxy', 1);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
    exposedHeaders: ['X-Request-ID'],
  });

  // Global prefix
  app.setGlobalPrefix('api/v1');

  // Global pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      disableErrorMessages: nodeEnv === 'production',
    }),
  );

  // Global filters
  app.useGlobalFilters(new GlobalExceptionFilter());

  // Global interceptors
  app.useGlobalInterceptors(new LoggingInterceptor());
  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalInterceptors(new TimeoutInterceptor());

  // Swagger API docs at /api/docs. Off by default in production (it maps the
  // whole API surface, admin routes included); opt in with SWAGGER_ENABLED=true.
  const swaggerEnabled = configService.get<string>('SWAGGER_ENABLED', nodeEnv === 'production' ? 'false' : 'true') === 'true';
  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Consultancy Platform API')
      .setDescription('Production API for consultancy bookings, payments and documents')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const swaggerDoc = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, swaggerDoc, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  // Graceful shutdown
  app.enableShutdownHooks();

  await app.listen(port, '0.0.0.0');
  
  console.log(`
  ╔══════════════════════════════════════════════════════════╗
  ║  Consultancy Platform API                                ║
  ║  Environment: ${nodeEnv?.padEnd(44)}║
  ║  Port: ${String(port).padEnd(49)}║
  ║  URL: http://localhost:${String(port).padEnd(33)}║
  ╚══════════════════════════════════════════════════════════╝
  `);
}

bootstrap();
