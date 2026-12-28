import { Injectable, Scope, Inject } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

export type LogLevel = 'error' | 'warn' | 'log' | 'debug' | 'verbose';

export interface LogContext {
  correlationId?: string;
  userId?: string;
  sessionId?: string;
  ip?: string;
  userAgent?: string;
  method?: string;
  url?: string;
  statusCode?: number;
  duration?: number;
  [key: string]: any;
}

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  context: LogContext;
  service: string;
  environment: string;
  version: string;
  traceId?: string;
  spanId?: string;
}

/**
 * Enhanced Logger Service with structured logging, correlation IDs, and audit trail support
 */
@Injectable({ scope: Scope.TRANSIENT })
export class AppLoggerService {
  private readonly logger = new Logger(AppLoggerService.name);
  private readonly serviceName: string;
  private readonly environment: string;
  private readonly version: string;
  private readonly enableJsonOutput: boolean;
  private readonly logLevel: LogLevel;
  private request?: Request;

  constructor(
    private configService: ConfigService,
    @Inject(REQUEST) request?: Request,
  ) {
    this.serviceName = this.configService.get<string>('APP_NAME', 'astropro-api');
    this.environment = this.configService.get<string>('NODE_ENV', 'development');
    this.version = this.configService.get<string>('APP_VERSION', '1.0.0');
    this.enableJsonOutput = this.configService.get<boolean>('LOG_JSON_OUTPUT', true);
    this.logLevel = this.configService.get<LogLevel>('LOG_LEVEL', 'debug');
    this.request = request;
  }

  /**
   * Set request context for correlation ID extraction
   */
  setRequest(request: Request): void {
    this.request = request;
  }

  /**
   * Extract correlation ID from request or generate new one
   */
  private getCorrelationId(): string {
    if (this.request) {
      return (this.request.headers['x-request-id'] as string) ||
             (this.request.headers['x-correlation-id'] as string) ||
             randomUUID();
    }
    return randomUUID();
  }

  /**
   * Build base context from request
   */
  private getBaseContext(additionalContext: LogContext = {}): LogContext {
    const correlationId = this.getCorrelationId();

    return {
      correlationId,
      userId: (this.request as any)?.user?.id,
      sessionId: (this.request as any)?.sessionId,
      ip: this.request?.ip,
      userAgent: this.request?.headers['user-agent'],
      method: this.request?.method,
      url: this.request?.url,
      ...additionalContext,
    };
  }

  /**
   * Format log entry as structured JSON or human-readable string
   */
  private formatLog(
    level: LogLevel,
    message: string,
    context: LogContext,
    error?: Error,
  ): string {
    const correlationId = context.correlationId || 'no-correlation-id';
    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      context: {
        ...context,
        // Include error details if present
        ...(error && {
          error: {
            name: error.name,
            message: error.message,
            stack: error.stack,
          },
        }),
      },
      service: this.serviceName,
      environment: this.environment,
      version: this.version,
      traceId: correlationId,
      spanId: correlationId?.substring(0, 8),
    };

    if (this.enableJsonOutput) {
      return JSON.stringify(entry);
    }

    // Human-readable format for development
    const ctxParts = Object.entries(context)
      .filter(([_, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`)
      .join(' ');

    return `[${entry.timestamp}] ${level.toUpperCase()} [${correlationId}] ${message} ${ctxParts}`;
  }

  /**
   * Check if log level should be output
   */
  private shouldLog(level: LogLevel): boolean {
    const levels: Record<LogLevel, number> = {
      error: 0,
      warn: 1,
      log: 2,
      debug: 3,
      verbose: 4,
    };
    return levels[level] <= levels[this.logLevel];
  }

  /**
   * Log error message
   */
  error(message: string, trace?: string, context?: LogContext): void {
    if (!this.shouldLog('error')) return;

    const baseContext = this.getBaseContext(context);
    const formatted = this.formatLog('error', message, baseContext);

    if (this.enableJsonOutput) {
      console.error(formatted);
    } else {
      this.logger.error(message, trace, baseContext.correlationId);
    }
  }

  /**
   * Log warning message
   */
  warn(message: string, context?: LogContext): void {
    if (!this.shouldLog('warn')) return;

    const baseContext = this.getBaseContext(context);
    const formatted = this.formatLog('warn', message, baseContext);

    if (this.enableJsonOutput) {
      console.warn(formatted);
    } else {
      this.logger.warn(message, baseContext.correlationId);
    }
  }

  /**
   * Log info message
   */
  log(message: string, context?: LogContext): void {
    if (!this.shouldLog('log')) return;

    const baseContext = this.getBaseContext(context);
    const formatted = this.formatLog('log', message, baseContext);

    if (this.enableJsonOutput) {
      console.log(formatted);
    } else {
      this.logger.log(message, baseContext.correlationId);
    }
  }

  /**
   * Log debug message
   */
  debug(message: string, context?: LogContext): void {
    if (!this.shouldLog('debug')) return;

    const baseContext = this.getBaseContext(context);
    const formatted = this.formatLog('debug', message, baseContext);

    if (this.enableJsonOutput) {
      console.debug(formatted);
    } else {
      this.logger.debug(message, baseContext.correlationId);
    }
  }

  /**
   * Log verbose message
   */
  verbose(message: string, context?: LogContext): void {
    if (!this.shouldLog('verbose')) return;

    const baseContext = this.getBaseContext(context);
    const formatted = this.formatLog('verbose', message, baseContext);

    if (this.enableJsonOutput) {
      console.debug(formatted);
    } else {
      this.logger.verbose(message, baseContext.correlationId);
    }
  }

  /**
   * Log HTTP request/response
   */
  logHttpRequest(
    method: string,
    url: string,
    statusCode: number,
    duration: number,
    context?: LogContext,
  ): void {
    const level = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'log';
    const message = `HTTP ${method} ${url} ${statusCode} ${duration}ms`;
    const logContext = {
      ...context,
      method,
      url,
      statusCode,
      duration,
    };

    switch (level) {
      case 'error':
        this.error(message, undefined, logContext);
        break;
      case 'warn':
        this.warn(message, logContext);
        break;
      case 'log':
      default:
        this.log(message, logContext);
        break;
    }
  }

  /**
   * Log audit event (for compliance/audit trail)
   */
  logAudit(event: {
    action: string;
    entityType: string;
    entityId: string;
    userId?: string;
    details?: Record<string, any>;
    result: 'success' | 'failure';
    errorMessage?: string;
  }): void {
    const baseContext = this.getBaseContext({
      auditAction: event.action,
      auditEntityType: event.entityType,
      auditEntityId: event.entityId,
      auditResult: event.result,
      ...event.details,
    });

    if (event.result === 'failure') {
      this.error(`AUDIT: ${event.action} ${event.entityType}:${event.entityId} - ${event.errorMessage || 'Failed'}`, undefined, baseContext);
    } else {
      this.log(`AUDIT: ${event.action} ${event.entityType}:${event.entityId} - Success`, baseContext);
    }
  }

  /**
   * Log security event (for security monitoring)
   */
  logSecurity(event: {
    type: 'auth_failure' | 'auth_success' | 'permission_denied' | 'rate_limit' | 'suspicious_activity' | 'data_access';
    userId?: string;
    ip?: string;
    details?: Record<string, any>;
    severity: 'low' | 'medium' | 'high' | 'critical';
  }): void {
    const baseContext = this.getBaseContext({
      securityType: event.type,
      securitySeverity: event.severity,
      ...event.details,
    });

    const message = `SECURITY: ${event.type} - ${event.severity.toUpperCase()}`;

    switch (event.severity) {
      case 'critical':
      case 'high':
        this.error(message, undefined, baseContext);
        break;
      case 'medium':
        this.warn(message, baseContext);
        break;
      default:
        this.log(message, baseContext);
    }
  }

  /**
   * Log business event (for analytics/metrics)
   */
  logBusiness(event: {
    event: string;
    entityType?: string;
    entityId?: string;
    userId?: string;
    metadata?: Record<string, any>;
  }): void {
    const baseContext = this.getBaseContext({
      businessEvent: event.event,
      businessEntityType: event.entityType,
      businessEntityId: event.entityId,
      ...event.metadata,
    });

    this.log(`BUSINESS: ${event.event}`, baseContext);
  }

  /**
   * Log performance metric
   */
  logPerformance(metric: {
    operation: string;
    duration: number;
    success: boolean;
    metadata?: Record<string, any>;
  }): void {
    const baseContext = this.getBaseContext({
      perfOperation: metric.operation,
      perfDuration: metric.duration,
      perfSuccess: metric.success,
      ...metric.metadata,
    });

    const level = metric.success ? 'debug' : 'warn';
    this[level](`PERF: ${metric.operation} took ${metric.duration}ms`, baseContext);
  }

  /**
   * Create child logger with additional context
   */
  child(_context: LogContext): AppLoggerService {
    const childLogger = new AppLoggerService(this.configService);
    childLogger.request = this.request;
    return childLogger;
  }
}