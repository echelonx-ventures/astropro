import { Injectable, Logger } from '@nestjs/common';
import { MonitoringProvider, BaseMonitoringProvider } from './monitoring-provider.interface';
import { MonitoringProviderSubType } from '../enums/provider.enums';
import { ProviderCredentials, ProviderDefinition } from '../interfaces/provider.interface';

@Injectable()
export class MonitoringProviderRegistry {
  private readonly logger = new Logger(MonitoringProviderRegistry.name);
  private providers = new Map<string, BaseMonitoringProvider>();
  private definitions = new Map<MonitoringProviderSubType, ProviderDefinition>();

  constructor() {
    this.registerBuiltInProviders();
  }

  private registerBuiltInProviders(): void {
    this.registerDefinition({
      type: 'monitoring' as const,
      subType: MonitoringProviderSubType.SENTRY,
      name: 'sentry',
      displayName: 'Sentry',
      description: 'Sentry error tracking and performance monitoring',
      icon: 'sentry',
      documentationUrl: 'https://docs.sentry.io/api/',
      credentialsSchema: [
        { key: 'dsn', label: 'DSN', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'authToken', label: 'Auth Token (for API)', type: 'password', required: false, encrypted: true, sensitive: true },
        { key: 'orgSlug', label: 'Organization Slug', type: 'string', required: false, encrypted: false, sensitive: false },
        { key: 'projectSlug', label: 'Project Slug', type: 'string', required: false, encrypted: false, sensitive: false },
        { key: 'tracesSampleRate', label: 'Traces Sample Rate', type: 'number', required: false, defaultValue: 0.1, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['errors', 'transactions', 'metrics', 'profiling', 'replay', 'cron', 'user_feedback', 'alerts', 'dashboards', 'releases'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '2024-01-01',
        rateLimits: { requestsPerSecond: 200 },
      },
    });

    this.registerDefinition({
      type: 'monitoring' as const,
      subType: MonitoringProviderSubType.DATADOG,
      name: 'datadog',
      displayName: 'Datadog',
      description: 'Datadog APM and infrastructure monitoring',
      icon: 'datadog',
      documentationUrl: 'https://docs.datadoghq.com/api/',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'appKey', label: 'Application Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'site', label: 'Site', type: 'select', required: true, options: [
          { value: 'datadoghq.com', label: 'US1' },
          { value: 'datadoghq.eu', label: 'EU1' },
          { value: 'us3.datadoghq.com', label: 'US3' },
          { value: 'us5.datadoghq.com', label: 'US5' },
          { value: 'ap1.datadoghq.com', label: 'AP1' },
        ], encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['apm', 'logs', 'metrics', 'synthetics', 'rum', 'security', 'alerts', 'dashboards', 'service_map', 'database_monitoring'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: 'v1',
        rateLimits: { requestsPerSecond: 100 },
      },
    });

    this.registerDefinition({
      type: 'monitoring' as const,
      subType: MonitoringProviderSubType.NEW_RELIC,
      name: 'newrelic',
      displayName: 'New Relic',
      description: 'New Relic observability platform',
      icon: 'newrelic',
      documentationUrl: 'https://docs.newrelic.com/docs/apis/',
      credentialsSchema: [
        { key: 'licenseKey', label: 'License Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'apiKey', label: 'User API Key (for NerdGraph)', type: 'password', required: false, encrypted: true, sensitive: true },
        { key: 'accountId', label: 'Account ID', type: 'string', required: false, encrypted: false, sensitive: false },
        { key: 'region', label: 'Region', type: 'select', required: true, options: [
          { value: 'us', label: 'US' },
          { value: 'eu', label: 'EU' },
        ], encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['apm', 'logs', 'metrics', 'browser', 'mobile', 'infrastructure', 'alerts', 'dashboards', 'nrql', 'workloads'],
        supportedRegions: ['us', 'eu'],
      },
      metadata: {
        version: 'v1',
        rateLimits: { requestsPerSecond: 100 },
      },
    });

    this.registerDefinition({
      type: 'monitoring' as const,
      subType: MonitoringProviderSubType.GRAFANA,
      name: 'grafana',
      displayName: 'Grafana Cloud',
      description: 'Grafana Cloud (Loki, Tempo, Prometheus)',
      icon: 'grafana',
      documentationUrl: 'https://grafana.com/docs/grafana-cloud/',
      credentialsSchema: [
        { key: 'url', label: 'Grafana URL', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'lokiUrl', label: 'Loki URL', type: 'string', required: false, encrypted: false, sensitive: false },
        { key: 'tempoUrl', label: 'Tempo URL', type: 'string', required: false, encrypted: false, sensitive: false },
        { key: 'prometheusUrl', label: 'Prometheus URL', type: 'string', required: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['logs', 'traces', 'metrics', 'alerts', 'dashboards', 'plugins'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: 'v1',
        rateLimits: { requestsPerSecond: 100 },
      },
    });

    this.registerDefinition({
      type: 'monitoring' as const,
      subType: MonitoringProviderSubType.PROMETHEUS,
      name: 'prometheus',
      displayName: 'Prometheus',
      description: 'Prometheus metrics collection',
      icon: 'prometheus',
      documentationUrl: 'https://prometheus.io/docs/prometheus/latest/querying/api/',
      credentialsSchema: [
        { key: 'url', label: 'Prometheus URL', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'username', label: 'Username (if auth)', type: 'string', required: false, encrypted: true, sensitive: true },
        { key: 'password', label: 'Password (if auth)', type: 'password', required: false, encrypted: true, sensitive: true },
        { key: 'bearerToken', label: 'Bearer Token', type: 'password', required: false, encrypted: true, sensitive: true },
      ],
      capabilities: {
        features: ['metrics', 'alerting', 'querying', 'service_discovery'],
        limitations: ['No built-in dashboards', 'No log aggregation'],
        supportedRegions: ['self_hosted'],
      },
      metadata: {
        version: 'v1',
        rateLimits: { requestsPerSecond: 1000 },
      },
    });

    this.registerDefinition({
      type: 'monitoring' as const,
      subType: MonitoringProviderSubType.ELASTIC_APM,
      name: 'elastic-apm',
      displayName: 'Elastic APM',
      description: 'Elastic APM and Observability',
      icon: 'elastic',
      documentationUrl: 'https://www.elastic.co/guide/en/apm/server/current/intro.html',
      credentialsSchema: [
        { key: 'serverUrl', label: 'APM Server URL', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'secretToken', label: 'Secret Token', type: 'password', required: false, encrypted: true, sensitive: true },
        { key: 'apiKey', label: 'API Key', type: 'password', required: false, encrypted: true, sensitive: true },
      ],
      capabilities: {
        features: ['apm', 'logs', 'metrics', 'uptime', 'alerts', 'dashboards', 'service_map', 'machine_learning'],
        supportedRegions: ['global', 'self_hosted'],
      },
      metadata: {
        version: 'v1',
        rateLimits: { requestsPerSecond: 100 },
      },
    });
  }

  registerDefinition(definition: ProviderDefinition): void {
    this.definitions.set(definition.subType as MonitoringProviderSubType, definition);
  }

  getDefinition(subType: MonitoringProviderSubType): ProviderDefinition | undefined {
    return this.definitions.get(subType);
  }

  getAllDefinitions(): ProviderDefinition[] {
    return Array.from(this.definitions.values());
  }

  registerProvider(id: string, provider: BaseMonitoringProvider): void {
    this.providers.set(id, provider);
    this.logger.log(`Registered monitoring provider: ${id}`);
  }

  getProvider(id: string): BaseMonitoringProvider | undefined {
    return this.providers.get(id);
  }

  getAllProviders(): BaseMonitoringProvider[] {
    return Array.from(this.providers.values());
  }

  removeProvider(id: string): boolean {
    return this.providers.delete(id);
  }

  async createProvider(
    subType: MonitoringProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<MonitoringProvider> {
    const definition = this.definitions.get(subType);
    if (!definition) {
      throw new Error(`Monitoring provider type ${subType} not registered`);
    }
    return this.createProviderInstance(subType, credentials, config);
  }

  private async createProviderInstance(
    subType: MonitoringProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<MonitoringProvider> {
    const definition = this.definitions.get(subType);
    return {
      id: `${subType}-${Date.now()}`,
      type: 'monitoring',
      subType,
      displayName: definition?.displayName || subType,
      initialize: async () => {},
      test: async () => ({ success: true, testedAt: new Date() }),
      healthCheck: async () => ({ healthy: true, lastCheck: new Date() }),
      getMetadata: () => definition?.metadata || { version: '1.0', rateLimits: { requestsPerSecond: 10 } },
      shutdown: async () => {},
      validateCredentials: () => ({ valid: true, errors: [] }),
      captureError: async () => ({ success: true, eventId: 'mock' }),
      captureTransaction: async () => ({ success: true }),
      sendMetrics: async () => ({ success: true }),
      setUserContext: () => {},
      clearUserContext: () => {},
      addBreadcrumb: () => {},
      startTransaction: (name: string) => ({
        finish: (status?: 'ok' | 'error' | 'cancelled') => {},
        setTag: (key: string, value: string) => {},
        setData: (key: string, value: any) => {},
        startChild: (operation: string, description?: string) => ({
          finish: (status?: 'ok' | 'error' | 'cancelled') => {},
          setTag: (key: string, value: string) => {},
          setData: (key: string, value: any) => {},
          startChild: (operation: string, description?: string) => ({
            finish: (status?: 'ok' | 'error' | 'cancelled') => {},
            setTag: (key: string, value: string) => {},
            setData: (key: string, value: any) => {},
            startChild: (operation: string, description?: string) => ({} as any),
          }),
        }),
      }),
      createAlertRule: async (rule: any) => rule,
      updateAlertRule: async (id: string, rule: any) => ({ ...rule, id: id || '', name: rule.name || '', severity: rule.severity || 'info', enabled: rule.enabled ?? true }),
      deleteAlertRule: async () => {},
      listAlertRules: async () => [],
      getAlerts: async () => [],
      createDashboard: async (panels: any) => ({ id: 'mock', title: 'Mock', panels, createdAt: new Date(), updatedAt: new Date() }),
      getDashboard: async () => null,
      listDashboards: async () => [],
      queryLogs: async () => ({ logs: [], total: 0 }),
      queryMetrics: async () => ({ points: [] }),
      setRelease: () => {},
      trackReleaseHealth: async () => {},
    };
  }
}