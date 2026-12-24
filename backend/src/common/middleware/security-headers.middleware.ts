import { Injectable, NestMiddleware } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { ConfigService } from '@nestjs/config';

/**
 * Security Headers Middleware
 *
 * Implements comprehensive security headers including:
 * - Content Security Policy (CSP)
 * - HTTP Strict Transport Security (HSTS)
 * - X-Frame-Options
 * - X-Content-Type-Options
 * - Referrer-Policy
 * - Permissions-Policy
 * - Cross-Origin-Opener-Policy
 * - Cross-Origin-Resource-Policy
 */
@Injectable()
export class SecurityHeadersMiddleware implements NestMiddleware {
  constructor(private configService: ConfigService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const isProduction = nodeEnv === 'production';
    const corsOrigins = this.configService.get<string>('CORS_ORIGINS', 'http://localhost:3000').split(',');
    const frontendUrl = corsOrigins[0] || 'http://localhost:3000';

    // ============================================
    // Content Security Policy (CSP)
    // ============================================
    // CSP directives to prevent XSS and data injection attacks
    const cspDirectives = [
      // Default sources
      "default-src 'self'",
      // Scripts: allow self, inline scripts (for Next.js), and eval (for dev tools)
      `script-src 'self' 'unsafe-inline' ${isProduction ? '' : "'unsafe-eval'"} https://js.stripe.com https://cdn.jsdelivr.net`,
      // Styles: allow self, inline styles, and Google Fonts
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
      // Fonts: allow self and Google Fonts
      "font-src 'self' https://fonts.gstatic.com data:",
      // Images: allow self, data URIs, blob, and configured origins
      `img-src 'self' data: blob: ${corsOrigins.join(' ')} https://*.s3.amazonaws.com https://*.cloudfront.net`,
      // Connect: allow API calls to self and payment gateways
      `connect-src 'self' ${corsOrigins.join(' ')} https://api.stripe.com https://*.razorpay.com https://*.paypal.com wss:`,
      // Frame: allow self and payment provider frames
      "frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://*.razorpay.com https://*.paypal.com",
      // Object: deny all plugins
      "object-src 'none'",
      // Base URI: restrict to self
      "base-uri 'self'",
      // Form action: restrict to self and configured origins
      `form-action 'self' ${corsOrigins.join(' ')}`,
      // Frame ancestors: deny embedding (or allow specific origins if needed)
      "frame-ancestors 'none'",
      // Upgrade insecure requests in production
      isProduction ? 'upgrade-insecure-requests' : '',
      // Block all mixed content in production
      isProduction ? 'block-all-mixed-content' : '',
    ].filter(Boolean).join('; ');

    res.setHeader('Content-Security-Policy', cspDirectives);

    // ============================================
    // HTTP Strict Transport Security (HSTS)
    // ============================================
    // Force HTTPS for 1 year. Not for sub-domains: a tenant's own domain can have some that are not ours.
    if (isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    }

    // ============================================
    // X-Frame-Options
    // ============================================
    // Prevent clickjacking - deny all framing
    res.setHeader('X-Frame-Options', 'DENY');

    // ============================================
    // X-Content-Type-Options
    // ============================================
    // Prevent MIME type sniffing
    res.setHeader('X-Content-Type-Options', 'nosniff');

    // ============================================
    // Referrer-Policy
    // ============================================
    // Control referrer information sent with requests
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    // ============================================
    // Permissions-Policy (formerly Feature-Policy)
    // ============================================
    // Restrict browser features/APIs
    const permissionsPolicy = [
      'accelerometer=()',
      'camera=()',
      'geolocation=()',
      'gyroscope=()',
      'magnetometer=()',
      'microphone=()',
      'payment=(self)',
      'usb=()',
      'interest-cohort=()',
    ].join(', ');
    res.setHeader('Permissions-Policy', permissionsPolicy);

    // ============================================
    // Cross-Origin-Opener-Policy (COOP)
    // ============================================
    // Isolate browsing context
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

    // ============================================
    // Cross-Origin-Resource-Policy (CORP)
    // ============================================
    // Control cross-origin resource loading
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

    // ============================================
    // Cross-Origin-Embedder-Policy (COEP)
    // ============================================
    // Require cross-origin resources to be explicitly allowed
    // Note: Only enable if all resources support CORS
    // res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');

    // ============================================
    // X-Permitted-Cross-Domain-Policies
    // ============================================
    // Control Adobe Flash/PDF cross-domain policies (legacy)
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');

    // ============================================
    // Cache-Control for API responses
    // ============================================
    // Prevent caching of sensitive API responses
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }

    next();
  }
}