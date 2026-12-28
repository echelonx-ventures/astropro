import { ConsentGuard } from './common/guards/consent.guard';
import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtGlobalModule } from './common/jwt-global.module';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { HealthController } from './health.controller';
import { DatabaseModule } from './database/database.module';
import { RedisModule } from './redis/redis.module';
import { CacheModule } from './common/cache/cache.module';
import { VersioningModule } from './common/versioning/versioning.module';
import { LoggingModule } from './common/logging/logging.module';
import { MonitoringModule } from './common/monitoring/monitoring.module';
import { PlatformSettingsModule } from './modules/platform-settings/platform-settings.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { ConsultantsModule } from './modules/consultants/consultants.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { AiModule } from './modules/ai/ai.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { AdminModule } from './modules/admin/admin.module';
import { MessagingModule } from './modules/messaging/messaging.module';
import { WebsocketsModule } from './modules/websockets/websockets.module';
import { ElasticsearchModule } from './modules/elasticsearch/elasticsearch.module';
import { QueueModule } from './queue/queue.module';
import { QueueProcessorsModule } from './queue/queue-processors.module';
import { ComplianceModule } from './modules/compliance/compliance.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { BackupModule } from './modules/backup/backup.module';
import { AstrologyModule } from './modules/astrology/astrology.module';
import { TenantMiddleware } from './database/tenant-sites.service';
import { ActingTenantGuard } from './modules/tenants/acting-tenant.guard';
import { TenantsModule } from './modules/tenants/tenants.module';
import { ContactModule } from './modules/contact/contact.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { ThrottlerAlertGuard } from './common/guards/throttler-alert.guard';
import { VersioningGuard } from './common/versioning/versioning.guard';
import {
  databaseConfig,
  redisConfig,
  jwtConfig,
  oauthConfig,
  storageConfig,
  documentsConfig,
  emailConfig,
  smsConfig,
  paymentConfig,
  aiConfig,
  meetingConfig,
  legalConfig,
  appConfig,
} from './config';

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local', '.env.production'],
      load: [
        appConfig,
        databaseConfig,
        redisConfig,
        jwtConfig,
        oauthConfig,
        storageConfig,
        documentsConfig,
        emailConfig,
        smsConfig,
        paymentConfig,
        aiConfig,
        meetingConfig,
        legalConfig,
      ],
    }),

    // Rate limiting for each visitor and address: RATE_LIMIT_MAX requests in RATE_LIMIT_TTL seconds.
    // The guard is provided separately.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        { ttl: (config.get<number>('app.rateLimitTtl') || 60) * 1000, limit: config.get<number>('app.rateLimitMax') || 100 },
      ],
    }),

    // Task Scheduling
    ScheduleModule.forRoot(),

    // Infrastructure
    DatabaseModule,
    RedisModule,
    CacheModule,
    VersioningModule,
    LoggingModule,
    MonitoringModule,
    PlatformSettingsModule,

    // Domain Modules
    AuthModule,
    UsersModule,
    ConsultantsModule,
    AppointmentsModule,
    PaymentsModule,
    DocumentsModule,
    AiModule,
    NotificationsModule,
    AdminModule,
    MessagingModule,
    WebsocketsModule,
    ElasticsearchModule,
    QueueModule,
    QueueProcessorsModule,
    ComplianceModule,
    AnalyticsModule,
    BackupModule,
    AstrologyModule,
    ContactModule,
    TenantsModule,
    // Provides JwtService globally so the global JwtAuthGuard can resolve it
    // in every module's context (the guard is instantiated per-module).
    JwtGlobalModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    // Global guards: rate limiting everywhere with alerting, authentication on every
    // route (opt-out with @Public()), and role checks where @Roles() is set.
    { provide: APP_GUARD, useClass: ThrottlerAlertGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: ActingTenantGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: ConsentGuard },
    { provide: APP_GUARD, useClass: VersioningGuard },
  ],
})
export class AppModule implements NestModule {
  /**
   * Express 5 leaves `body` undefined when a request has none, such as signing
   * out. Handlers read fields of it, so give them an empty one.
   */
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: Request, _res: Response, next: NextFunction) => {
        req.body ??= {};
        next();
      }, TenantMiddleware)
      .forRoutes('{*splat}');
  }
}