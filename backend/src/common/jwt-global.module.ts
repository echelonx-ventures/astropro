import { Global, Module } from '@nestjs/common';
import { JwtModule, type JwtSignOptions } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';

/**
 * Provides JwtService globally so the global JwtAuthGuard (registered via
 * APP_GUARD in AppModule) can resolve it in every module's context.
 *
 * Without a @Global() provider, Nest instantiates the global guard inside
 * each domain module (UsersModule, ConsultantsModule, ...) and fails with
 * "Nest can't resolve dependencies of the JwtAuthGuard (JwtService)" because
 * JwtService only lives in AuthModule's scope.
 */
@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('jwt.accessSecret'),
        signOptions: {
          expiresIn: config.get<JwtSignOptions['expiresIn']>('jwt.accessExpiration', '15m'),
          issuer: config.get<string>('jwt.issuer'),
          audience: config.get<string>('jwt.audience'),
        },
      }),
      inject: [ConfigService],
    }),
  ],
  exports: [JwtModule],
})
export class JwtGlobalModule {}