import { Module, Global, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { VersioningGuard } from './versioning.guard';
import { VersioningMiddleware } from './versioning.middleware';

@Global()
@Module({
  providers: [VersioningGuard],
  exports: [VersioningGuard],
})
export class VersioningModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(VersioningMiddleware).forRoutes('api/*splat');
  }
}