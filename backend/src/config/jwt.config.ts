import { registerAs } from '@nestjs/config';
import { secondsFromEnv } from './duration';
import { secretFromEnv } from './production-secret';

export default registerAs('jwt', () => {
  return {
    accessSecret: secretFromEnv('JWT_ACCESS_SECRET', 'dev-access-secret'),
    refreshSecret: secretFromEnv('JWT_REFRESH_SECRET', 'dev-refresh-secret'),
    accessExpiration: process.env.JWT_ACCESS_EXPIRATION || '15m',
    accessExpirationSeconds: secondsFromEnv('JWT_ACCESS_EXPIRATION', '15m'),
    refreshExpirationSeconds: secondsFromEnv('JWT_REFRESH_EXPIRATION', '30d'),
    issuer: 'consultancy-platform',
    audience: 'consultancy-platform-users',
  };
});
