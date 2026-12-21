import { registerAs } from '@nestjs/config';

const splitList = (value: string) =>
  value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/** APP_SECRET is required in production: fail fast instead of booting
 *  with a well-known development secret. */
export default registerAs('app', () => {
  const isProd = process.env.NODE_ENV === 'production';
  const appSecret = process.env.APP_SECRET;

  if (isProd && !appSecret) {
    throw new Error('APP_SECRET must be set in production');
  }

  const corsOrigins = splitList(process.env.CORS_ORIGINS || 'http://localhost:3000');

  // Public URL of the web app, used in emails (password reset, receipts) and
  // OAuth redirects. Defaults to the first CORS origin, which is the web app
  // in every supported deployment.
  const frontendUrl = (process.env.FRONTEND_URL || corsOrigins[0] || 'http://localhost:3000').replace(/\/+$/, '');

  if (isProd && /localhost|127\.0\.0\.1/.test(frontendUrl)) {
    console.warn(
      `[config] FRONTEND_URL resolves to ${frontendUrl} in production. Emailed links ` +
        '(password reset, receipts) and OAuth redirects will point there; set FRONTEND_URL ' +
        'to the public web-app URL.',
    );
  }

  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.PORT || '3001', 10),
    appUrl: process.env.APP_URL || 'http://localhost:3001',
    frontendUrl,
    appSecret: appSecret || 'dev-secret-change-in-production',
    corsOrigins,
    rateLimitTtl: parseInt(process.env.RATE_LIMIT_TTL || '60', 10),
    rateLimitMax: parseInt(process.env.RATE_LIMIT_MAX || '100', 10),
    logLevel: process.env.LOG_LEVEL || 'info',
    logFormat: process.env.LOG_FORMAT || 'json',
    sentryDsn: process.env.SENTRY_DSN || '',
  };
});
