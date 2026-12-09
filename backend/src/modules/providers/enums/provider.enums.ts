export enum ProviderType {
  AUTH = 'auth',
  EMAIL = 'email',
  SMS = 'sms',
  PAYMENT = 'payment',
  STORAGE = 'storage',
  AI = 'ai',
  VIDEO = 'video',
  MONITORING = 'monitoring',
}

export enum ProviderStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  TESTING = 'testing',
  ERROR = 'error',
  DEPRECATED = 'deprecated',
}

export enum AuthProviderSubType {
  OAUTH2 = 'oauth2',
  OIDC = 'oidc',
  SAML = 'saml',
  LDAP = 'ldap',
  GOOGLE = 'google',
  GITHUB = 'github',
  MICROSOFT = 'microsoft',
  APPLE = 'apple',
  CUSTOM = 'custom',
}

export enum EmailProviderSubType {
  SMTP = 'smtp',
  API = 'api',
  SENDGRID = 'sendgrid',
  MAILGUN = 'mailgun',
  POSTMARK = 'postmark',
  SES = 'ses',
  CUSTOM = 'custom',
}

export enum SmsProviderSubType {
  TWILIO = 'twilio',
  VONAGE = 'vonage',
  PLIVO = 'plivo',
  TELNYX = 'telnyx',
  CUSTOM = 'custom',
}

export enum PaymentProviderSubType {
  STRIPE = 'stripe',
  RAZORPAY = 'razorpay',
  PAYPAL = 'paypal',
  PAYTM = 'paytm',
  PHONEPE = 'phonepe',
  CASHREE = 'cashree',
  CUSTOM = 'custom',
}

export enum StorageProviderSubType {
  S3 = 's3',
  GCS = 'gcs',
  AZURE_BLOB = 'azure_blob',
  LOCAL = 'local',
  MINIO = 'minio',
  CUSTOM = 'custom',
}

export enum AiProviderSubType {
  OPENAI = 'openai',
  ANTHROPIC = 'anthropic',
  GOOGLE = 'google',
  AZURE_OPENAI = 'azure_openai',
  OLLAMA = 'ollama',
  HUGGINGFACE = 'huggingface',
  LOCAL = 'local',
  CUSTOM = 'custom',
}

export enum VideoProviderSubType {
  DAILY = 'daily',
  AGORA = 'agora',
  TWILIO_VIDEO = 'twilio_video',
  ZOOM = 'zoom',
  WHEREBY = 'whereby',
  CUSTOM = 'custom',
}

export enum MonitoringProviderSubType {
  SENTRY = 'sentry',
  DATADOG = 'datadog',
  NEW_RELIC = 'new_relic',
  GRAFANA = 'grafana',
  PROMETHEUS = 'prometheus',
  ELASTIC_APM = 'elastic_apm',
  CUSTOM = 'custom',
}