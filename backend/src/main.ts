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
import { stopInTime } from './common/stop-in-time';
import { initErrorReporting, ReportingLogger } from './common/monitoring/error-reporting';
import { startHeartbeat } from './common/monitoring/worker-heartbeat';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './redis/redis.service';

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
  stopInTime();
  initErrorReporting();
  const app = await NestFactory.create(AppModule, {
    logger: new ReportingLogger('', { logLevels: logLevels() }),
    rawBody: true, // required for payment webhook signature verification
  });

  // Again, for a SENTRY_DSN that comes from a .env file: Nest has read it by now.
  initErrorReporting();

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
    startHeartbeat(() => Promise.all([app.get(RedisService).ping(), app.get(PrismaService).platform.$queryRaw`SELECT 1`]));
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

  // Swagger API docs at /api/docs. Off by default in production (it maps the
  // whole API surface, admin routes included); opt in with SWAGGER_ENABLED=true.
  const swaggerEnabled = configService.get<string>('SWAGGER_ENABLED', nodeEnv === 'production' ? 'false' : 'true') === 'true';

  // nginx sets some of these too, but the API must not depend on what stands in front of it.
  app.use(helmet({
    // Answers are data and files, never pages. Only the Swagger page needs scripts and styles.
    contentSecurityPolicy: swaggerEnabled ? false : { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    frameguard: { action: 'deny' },
    // Not for sub-domains: a tenant's own domain can have some that are not ours.
    hsts: nodeEnv === 'production' && { maxAge: 31_536_000, includeSubDomains: false },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));
  app.use(cookieParser());

  // Request ID: echo or generate X-Request-ID for tracing/log correlation.
  app.use((req: any, res: any, next: () => void) => {
    const given = req.headers['x-request-id'];
    const id = typeof given === 'string' && /^[\w-]{1,64}$/.test(given) ? given : randomUUID();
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
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID', 'X-Tenant'],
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
    }),
  );

  // Global filters
  app.useGlobalFilters(new GlobalExceptionFilter());

  // Global interceptors
  app.useGlobalInterceptors(new LoggingInterceptor());
  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalInterceptors(new TimeoutInterceptor());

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
