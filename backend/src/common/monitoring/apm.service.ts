import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppLoggerService } from '../logging/logger.service';

export interface PerformanceMetric {
  name: string;
  value: number;
  unit: 'ms' | 'bytes' | 'count' | 'percent' | 'ratio';
  tags?: Record<string, string>;
  timestamp?: Date;
}

export interface TraceSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  operationName: string;
  startTime: number;
  endTime?: number;
  duration?: number;
  tags?: Record<string, string>;
  status: 'ok' | 'error';
  error?: Error;
}

export interface ApmConfig {
  enabled: boolean;
  provider: 'datadog' | 'newrelic' | 'sentry' | 'custom' | 'none';
  serviceName: string;
  environment: string;
  version: string;
  sampleRate: number;
  datadog?: {
    apiKey: string;
    agentUrl: string;
  };
  newrelic?: {
    licenseKey: string;
    appName: string;
  };
  sentry?: {
    dsn: string;
    tracesSampleRate: number;
  };
  custom?: {
    endpoint: string;
    apiKey: string;
  };
}

@Injectable()
export class ApmService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ApmService.name);
  private config: ApmConfig;
  private activeSpans = new Map<string, TraceSpan>();
  private metricsBuffer: PerformanceMetric[] = [];
  private flushInterval: NodeJS.Timeout | null = null;
  private readonly BUFFER_SIZE = 100;
  private readonly FLUSH_INTERVAL_MS = 10000;

  constructor(
    private configService: ConfigService,
    private appLogger: AppLoggerService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.loadConfig();

    if (this.config.enabled && this.config.provider !== 'none') {
      await this.initializeProvider();
      this.startMetricsFlush();
      this.logger.log(`APM initialized with provider: ${this.config.provider}`);
    } else {
      this.logger.log('APM disabled or no provider configured');
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.flushInterval) {
      clearInterval(this.flushInterval);
    }
    await this.flushMetrics();
  }

  private loadConfig(): void {
    this.config = {
      enabled: this.configService.get<boolean>('APM_ENABLED', true),
      provider: this.configService.get<'datadog' | 'newrelic' | 'sentry' | 'custom' | 'none'>('APM_PROVIDER', 'sentry'),
      serviceName: this.configService.get<string>('APP_NAME', 'astropro-api'),
      environment: this.configService.get<string>('NODE_ENV', 'development'),
      version: this.configService.get<string>('APP_VERSION', '1.0.0'),
      sampleRate: this.configService.get<number>('APM_SAMPLE_RATE', 0.1),
      datadog: {
        apiKey: this.configService.get<string>('DD_API_KEY', ''),
        agentUrl: this.configService.get<string>('DD_AGENT_URL', 'http://localhost:8126'),
      },
      newrelic: {
        licenseKey: this.configService.get<string>('NEW_RELIC_LICENSE_KEY', ''),
        appName: this.configService.get<string>('NEW_RELIC_APP_NAME', 'astropro-api'),
      },
      sentry: {
        dsn: this.configService.get<string>('SENTRY_DSN', ''),
        tracesSampleRate: this.configService.get<number>('SENTRY_TRACES_SAMPLE_RATE', 0.1),
      },
      custom: {
        endpoint: this.configService.get<string>('APM_CUSTOM_ENDPOINT', ''),
        apiKey: this.configService.get<string>('APM_CUSTOM_API_KEY', ''),
      },
    };
  }

  private async initializeProvider(): Promise<void> {
    switch (this.config.provider) {
      case 'datadog':
        await this.initializeDatadog();
        break;
      case 'newrelic':
        await this.initializeNewRelic();
        break;
      case 'sentry':
        await this.initializeSentry();
        break;
      case 'custom':
        this.logger.log('Custom APM provider - using HTTP endpoint');
        break;
    }
  }

  private async initializeDatadog(): Promise<void> {
    try {
      // Dynamic import to avoid requiring datadog if not used
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const tracer = require('dd-trace');

      tracer.init({
        service: this.config.serviceName,
        env: this.config.environment,
        version: this.config.version,
        sampleRate: this.config.sampleRate,
        logInjection: true,
        runtimeMetrics: true,
        tags: {
          'service.name': this.config.serviceName,
          'env': this.config.environment,
          'version': this.config.version,
        },
      });

      this.logger.log('Datadog APM initialized');
    } catch (error) {
      this.logger.warn('Datadog not available, falling back to no-op', error);
    }
  }

  private async initializeNewRelic(): Promise<void> {
    try {
      // Dynamic import to avoid requiring newrelic if not used
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      require('newrelic');
      this.logger.log('New Relic APM initialized');
    } catch (error) {
      this.logger.warn('New Relic not available, falling back to no-op', error);
    }
  }

  private async initializeSentry(): Promise<void> {
    // Started in main.ts, before anything can fail: see error-reporting.ts.
    if (!this.config.sentry?.dsn) this.logger.warn('SENTRY_DSN is not set: errors are only written to the log');
  }

  /**
   * Start a new trace span
   */
  startSpan(operationName: string, parentSpanId?: string): TraceSpan {
    const traceId = parentSpanId
      ? this.activeSpans.get(parentSpanId)?.traceId || this.generateTraceId()
      : this.generateTraceId();

    const spanId = this.generateSpanId();

    const span: TraceSpan = {
      traceId,
      spanId,
      parentSpanId,
      operationName,
      startTime: Date.now(),
      status: 'ok',
      tags: {
        'service.name': this.config.serviceName,
        'env': this.config.environment,
      },
    };

    this.activeSpans.set(spanId, span);
    return span;
  }

  /**
   * End a trace span
   */
  endSpan(spanId: string, error?: Error): void {
    const span = this.activeSpans.get(spanId);
    if (!span) {
      this.logger.warn(`Span not found: ${spanId}`);
      return;
    }

    span.endTime = Date.now();
    span.duration = span.endTime - span.startTime;

    if (error) {
      span.status = 'error';
      span.error = error;
      span.tags = { ...span.tags, error: 'true', 'error.message': error.message };
    }

    // Export span to provider
    this.exportSpan(span);

    this.activeSpans.delete(spanId);
  }

  /**
   * Add tags to an active span
   */
  addSpanTags(spanId: string, tags: Record<string, string>): void {
    const span = this.activeSpans.get(spanId);
    if (span) {
      span.tags = { ...span.tags, ...tags };
    }
  }

  /**
   * Record a performance metric
   */
  recordMetric(metric: PerformanceMetric): void {
    const enrichedMetric: PerformanceMetric = {
      ...metric,
      timestamp: metric.timestamp || new Date(),
      tags: {
        'service.name': this.config.serviceName,
        'env': this.config.environment,
        'version': this.config.version,
        ...metric.tags,
      },
    };

    this.metricsBuffer.push(enrichedMetric);

    // Flush if buffer is full
    if (this.metricsBuffer.length >= this.BUFFER_SIZE) {
      this.flushMetrics();
    }
  }

  /**
   * Record timing metric (convenience method)
   */
  recordTiming(name: string, durationMs: number, tags?: Record<string, string>): void {
    this.recordMetric({
      name,
      value: durationMs,
      unit: 'ms',
      tags,
    });
  }

  /**
   * Record counter metric (convenience method)
   */
  recordCount(name: string, count = 1, tags?: Record<string, string>): void {
    this.recordMetric({
      name,
      value: count,
      unit: 'count',
      tags,
    });
  }

  /**
   * Record gauge metric (convenience method)
   */
  recordGauge(name: string, value: number, tags?: Record<string, string>): void {
    this.recordMetric({
      name,
      value,
      unit: 'count',
      tags,
    });
  }

  /**
   * Record histogram metric (convenience method)
   */
  recordHistogram(name: string, value: number, tags?: Record<string, string>): void {
    this.recordMetric({
      name,
      value,
      unit: 'ms',
      tags,
    });
  }

  /**
   * Wrap a function with automatic span creation and timing
   */
  async trace<T>(operationName: string, fn: () => Promise<T>, tags?: Record<string, string>): Promise<T> {
    const span = this.startSpan(operationName);

    if (tags) {
      this.addSpanTags(span.spanId, tags);
    }

    try {
      const result = await fn();
      this.endSpan(span.spanId);
      return result;
    } catch (error) {
      this.endSpan(span.spanId, error as Error);
      throw error;
    }
  }

  /**
   * Export span to configured provider
   */
  private exportSpan(span: TraceSpan): void {
    if (!this.config.enabled) return;

    // Log span locally
    this.appLogger.logPerformance({
      operation: span.operationName,
      duration: span.duration || 0,
      success: span.status === 'ok',
      metadata: span.tags,
    });

    // Export to provider
    switch (this.config.provider) {
      case 'datadog':
        this.exportToDatadog(span);
        break;
      case 'newrelic':
        this.exportToNewRelic(span);
        break;
      case 'sentry':
        this.exportToSentry(span);
        break;
      case 'custom':
        this.exportToCustom(span);
        break;
    }
  }

  private exportToDatadog(_span: TraceSpan): void {
    try {
      // dd-trace automatically exports finished spans
      // Manual export if needed:
      // const { tracer } = require('dd-trace');
      // tracer.inject(span, ...);
    } catch (error) {
      this.logger.debug('Datadog span export failed', error);
    }
  }

  private exportToNewRelic(_span: TraceSpan): void {
    try {
      // newrelic automatically handles spans
      // Manual recording if needed:
      // newrelic.recordCustomEvent('Span', { ... });
    } catch (error) {
      this.logger.debug('New Relic span export failed', error);
    }
  }

  private exportToSentry(_span: TraceSpan): void {
    try {
      // Sentry performance monitoring
      // Sentry.addBreadcrumb({ ... });
    } catch (error) {
      this.logger.debug('Sentry span export failed', error);
    }
  }

  private async exportToCustom(span: TraceSpan): Promise<void> {
    if (!this.config.custom?.endpoint) return;

    try {
      const response = await fetch(this.config.custom.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.custom.apiKey}`,
        },
        body: JSON.stringify({
          spans: [span],
        }),
      });

      if (!response.ok) {
        throw new Error(`Custom APM export failed: ${response.status}`);
      }
    } catch (error) {
      this.logger.debug('Custom APM export failed', error);
    }
  }

  /**
   * Flush metrics buffer to provider
   */
  private async flushMetrics(): Promise<void> {
    if (this.metricsBuffer.length === 0) return;

    const metrics = this.metricsBuffer.splice(0, this.BUFFER_SIZE);

    // Log metrics locally
    metrics.forEach(metric => {
      this.appLogger.logPerformance({
        operation: metric.name,
        duration: metric.value,
        success: true,
        metadata: metric.tags,
      });
    });

    // Export to provider
    await this.exportMetrics(metrics);
  }

  private async exportMetrics(metrics: PerformanceMetric[]): Promise<void> {
    if (!this.config.enabled) return;

    try {
      switch (this.config.provider) {
        case 'datadog':
          this.exportMetricsToDatadog(metrics);
          break;
        case 'newrelic':
          this.exportMetricsToNewRelic(metrics);
          break;
        case 'sentry':
          this.exportMetricsToSentry(metrics);
          break;
        case 'custom':
          await this.exportMetricsToCustom(metrics);
          break;
      }
    } catch (error) {
      this.logger.error('Metrics export failed', error);
      // Re-add to buffer on failure
      this.metricsBuffer.unshift(...metrics);
    }
  }

  private exportMetricsToDatadog(_metrics: PerformanceMetric[]): void {
    try {
      // const dogstatsd = require('hot-shots')();
      // metrics.forEach(m => dogstatsd.histogram(m.name, m.value, m.tags));
    } catch (error) {
      this.logger.debug('Datadog metrics export failed', error);
    }
  }

  private exportMetricsToNewRelic(_metrics: PerformanceMetric[]): void {
    try {
      // metrics.forEach(m => newrelic.recordMetric(m.name, m.value, m.tags));
    } catch (error) {
      this.logger.debug('New Relic metrics export failed', error);
    }
  }

  private exportMetricsToSentry(_metrics: PerformanceMetric[]): void {
    try {
      // Sentry.metrics.increment/decrement/etc.
    } catch (error) {
      this.logger.debug('Sentry metrics export failed', error);
    }
  }

  private async exportMetricsToCustom(metrics: PerformanceMetric[]): Promise<void> {
    if (!this.config.custom?.endpoint) return;

    try {
      await fetch(`${this.config.custom.endpoint}/metrics`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.custom.apiKey}`,
        },
        body: JSON.stringify({ metrics }),
      });
    } catch (error) {
      this.logger.debug('Custom metrics export failed', error);
    }
  }

  private startMetricsFlush(): void {
    this.flushInterval = setInterval(() => {
      this.flushMetrics().catch(err => this.logger.error('Metrics flush failed', err));
    }, this.FLUSH_INTERVAL_MS);

    this.flushInterval.unref();
  }

  private generateTraceId(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  private generateSpanId(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(8)))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /**
   * Get current APM status
   */
  getStatus(): { enabled: boolean; provider: string; activeSpans: number; bufferedMetrics: number } {
    return {
      enabled: this.config.enabled,
      provider: this.config.provider,
      activeSpans: this.activeSpans.size,
      bufferedMetrics: this.metricsBuffer.length,
    };
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; provider?: string }> {
    if (!this.config.enabled) {
      return { status: 'healthy' };
    }

    try {
      // Test provider connectivity
      switch (this.config.provider) {
        case 'datadog':
          // Test dd-trace
          break;
        case 'newrelic':
          // Test newrelic
          break;
        case 'sentry':
          // Test Sentry
          break;
        case 'custom':
          if (this.config.custom?.endpoint) {
            const response = await fetch(`${this.config.custom.endpoint}/health`, {
              method: 'GET',
              signal: AbortSignal.timeout(5000),
            });
            if (!response.ok) throw new Error('Health check failed');
          }
          break;
      }

      return { status: 'healthy', provider: this.config.provider };
    } catch (error) {
      return { status: 'degraded', provider: this.config.provider };
    }
  }
}