import { ProviderCredentials, ProviderTestResult, ProviderHealthCheck, ProviderMetadata } from '../interfaces/provider.interface';
import { MonitoringProviderSubType } from '../enums/provider.enums';

export interface ErrorEvent {
  id?: string;
  message: string;
  level: 'fatal' | 'error' | 'warning' | 'info' | 'debug';
  timestamp: Date;
  environment: string;
  release?: string;
  tags?: Record<string, string>;
  extra?: Record<string, any>;
  user?: {
    id: string;
    email?: string;
    username?: string;
    ip?: string;
  };
  request?: {
    url: string;
    method: string;
    headers?: Record<string, string>;
    query?: Record<string, any>;
    body?: any;
  };
  transaction?: string;
  fingerprint?: string[];
  exception?: {
    type: string;
    value: string;
    stacktrace?: StackFrame[];
    mechanism?: { type: string; handled: boolean };
  };
}

export interface StackFrame {
  filename?: string;
  lineno?: number;
  colno?: number;
  function?: string;
  inApp?: boolean;
  module?: string;
  preContext?: string[];
  contextLine?: string;
  postContext?: string[];
}

export interface TransactionEvent {
  id: string;
  name: string;
  operation?: string;
  status: 'ok' | 'error' | 'cancelled' | 'deadline_exceeded';
  timestamp: Date;
  durationMs: number;
  tags?: Record<string, string>;
  data?: Record<string, any>;
  spans?: SpanData[];
}

export interface SpanData {
  id: string;
  parentId?: string;
  operation: string;
  description?: string;
  startTime: Date;
  endTime: Date;
  durationMs: number;
  tags?: Record<string, string>;
  data?: Record<string, any>;
  status: 'ok' | 'error';
}

export interface MetricData {
  name: string;
  value: number;
  unit: 'ms' | 'bytes' | 'count' | 'percent' | 'ratio' | 'throughput';
  timestamp: Date;
  tags?: Record<string, string>;
  type: 'counter' | 'gauge' | 'histogram' | 'summary';
}

export interface AlertRule {
  id: string;
  name: string;
  condition: AlertCondition;
  severity: 'critical' | 'warning' | 'info';
  enabled: boolean;
  notificationChannels: string[];
  cooldownMinutes: number;
}

export interface AlertCondition {
  metric: string;
  operator: 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq';
  threshold: number;
  windowMinutes: number;
  aggregation: 'avg' | 'sum' | 'min' | 'max' | 'count' | 'p50' | 'p90' | 'p95' | 'p99';
}

export interface Alert {
  id: string;
  ruleId: string;
  ruleName: string;
  severity: 'critical' | 'warning' | 'info';
  message: string;
  value: number;
  threshold: number;
  triggeredAt: Date;
  resolvedAt?: Date;
  status: 'firing' | 'resolved' | 'acknowledged';
  tags?: Record<string, string>;
}

export interface DashboardPanel {
  id: string;
  title: string;
  type: 'graph' | 'stat' | 'table' | 'logs' | 'heatmap';
  metrics: string[];
  timeRange: { from: Date; to: Date };
  refreshIntervalSeconds?: number;
  options?: Record<string, any>;
}

export interface MonitoringProvider extends BaseMonitoringProvider {
  readonly subType: MonitoringProviderSubType;

  /**
   * Capture error/event
   */
  captureError(event: ErrorEvent): Promise<{ success: boolean; eventId?: string; error?: string }>;

  /**
   * Capture transaction/performance data
   */
  captureTransaction(transaction: TransactionEvent): Promise<{ success: boolean; error?: string }>;

  /**
   * Send metrics
   */
  sendMetrics(metrics: MetricData[]): Promise<{ success: boolean; error?: string }>;

  /**
   * Set user context for error tracking
   */
  setUserContext(user: ErrorEvent['user']): void;

  /**
   * Clear user context
   */
  clearUserContext(): void;

  /**
   * Add breadcrumb
   */
  addBreadcrumb(breadcrumb: Breadcrumb): void;

  /**
   * Start transaction
   */
  startTransaction(name: string, operation?: string): TransactionContext;

  /**
   * Alert management
   */
  createAlertRule(rule: AlertRule): Promise<AlertRule>;
  updateAlertRule(id: string, rule: Partial<AlertRule>): Promise<AlertRule>;
  deleteAlertRule(id: string): Promise<void>;
  listAlertRules(): Promise<AlertRule[]>;
  getAlerts(filters?: AlertFilters): Promise<Alert[]>;

  /**
   * Dashboard management
   */
  createDashboard(panels: DashboardPanel[]): Promise<Dashboard>;
  getDashboard(id: string): Promise<Dashboard | null>;
  listDashboards(): Promise<Dashboard[]>;

  /**
   * Query/logs
   */
  queryLogs(query: LogQuery): Promise<LogResult>;
  queryMetrics(query: MetricQuery): Promise<MetricQueryResult>;

  /**
   * Release/version tracking
   */
  setRelease(release: string): void;
  trackReleaseHealth(release: string, stats: ReleaseHealth): Promise<void>;
}

export interface Breadcrumb {
  type: 'navigation' | 'http' | 'user' | 'debug' | 'error' | 'info';
  category?: string;
  message: string;
  level: 'info' | 'warning' | 'error';
  timestamp: Date;
  data?: Record<string, any>;
}

export interface TransactionContext {
  finish(status?: 'ok' | 'error' | 'cancelled'): void;
  setTag(key: string, value: string): void;
  setData(key: string, value: any): void;
  startChild(operation: string, description?: string): TransactionContext;
}

export interface AlertFilters {
  status?: ('firing' | 'resolved' | 'acknowledged')[];
  severity?: ('critical' | 'warning' | 'info')[];
  dateRange?: { from: Date; to: Date };
  limit?: number;
  offset?: number;
}

export interface Dashboard {
  id: string;
  title: string;
  panels: DashboardPanel[];
  createdAt: Date;
  updatedAt: Date;
}

export interface LogQuery {
  query: string;
  timeRange: { from: Date; to: Date };
  limit?: number;
  offset?: number;
}

export interface LogResult {
  logs: LogEntry[];
  total: number;
}

export interface LogEntry {
  timestamp: Date;
  level: string;
  message: string;
  fields?: Record<string, any>;
}

export interface MetricQuery {
  metric: string;
  aggregation: 'avg' | 'sum' | 'min' | 'max' | 'count' | 'p50' | 'p90' | 'p95' | 'p99';
  timeRange: { from: Date; to: Date };
  interval?: string;
  filters?: Record<string, string>;
}

export interface MetricQueryResult {
  points: { timestamp: Date; value: number }[];
  series?: Record<string, { timestamp: Date; value: number }[]>;
}

export interface ReleaseHealth {
  version: string;
  sessions: number;
  crashFreeUsers: number;
  crashFreeSessions: number;
  errors: number;
}

export interface BaseMonitoringProvider {
  readonly id: string;
  readonly type: 'monitoring';
  readonly displayName: string;

  initialize(credentials: ProviderCredentials, config?: Record<string, any>): Promise<void>;
  test(): Promise<ProviderTestResult>;
  healthCheck(): Promise<ProviderHealthCheck>;
  getMetadata(): ProviderMetadata;
  shutdown(): Promise<void>;
  validateCredentials(credentials: ProviderCredentials): { valid: boolean; errors: string[] };
}