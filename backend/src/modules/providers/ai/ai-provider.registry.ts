import { Injectable, Logger } from '@nestjs/common';
import { AiProvider, BaseAiProvider } from './ai-provider.interface';
import { AiProviderSubType } from '../enums/provider.enums';
import { ProviderCredentials, ProviderDefinition } from '../interfaces/provider.interface';

@Injectable()
export class AiProviderRegistry {
  private readonly logger = new Logger(AiProviderRegistry.name);
  private providers = new Map<string, BaseAiProvider>();
  private definitions = new Map<AiProviderSubType, ProviderDefinition>();

  constructor() {
    this.registerBuiltInProviders();
  }

  private registerBuiltInProviders(): void {
    this.registerDefinition({
      type: 'ai' as const,
      subType: AiProviderSubType.OPENAI,
      name: 'openai',
      displayName: 'OpenAI',
      description: 'OpenAI GPT models, embeddings, DALL-E, Whisper',
      icon: 'openai',
      documentationUrl: 'https://platform.openai.com/docs/api-reference',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'organizationId', label: 'Organization ID', type: 'string', required: false, encrypted: true, sensitive: true },
        { key: 'baseUrl', label: 'Base URL (for Azure/custom)', type: 'string', required: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['chat', 'embeddings', 'images', 'audio', 'moderation', 'fine_tuning', 'functions', 'streaming', 'json_mode', 'vision'],
        limitations: ['Rate limits vary by tier', 'No local inference'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '2024-04-01',
        rateLimits: { requestsPerSecond: 500, dailyLimit: 1000000 },
      },
    });

    this.registerDefinition({
      type: 'ai' as const,
      subType: AiProviderSubType.ANTHROPIC,
      name: 'anthropic',
      displayName: 'Anthropic',
      description: 'Anthropic Claude models',
      icon: 'anthropic',
      documentationUrl: 'https://docs.anthropic.com/claude/reference',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'baseUrl', label: 'Base URL', type: 'string', required: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['chat', 'streaming', 'tools', 'vision', 'long_context'],
        limitations: ['No embeddings', 'No image generation', 'No audio'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '2023-06-01',
        rateLimits: { requestsPerSecond: 50 },
      },
    });

    this.registerDefinition({
      type: 'ai' as const,
      subType: AiProviderSubType.GOOGLE,
      name: 'google',
      displayName: 'Google AI (Gemini)',
      description: 'Google Gemini models',
      icon: 'google',
      documentationUrl: 'https://ai.google.dev/docs',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'projectId', label: 'Project ID (for Vertex AI)', type: 'string', required: false, encrypted: false, sensitive: false },
        { key: 'location', label: 'Location (for Vertex AI)', type: 'string', required: false, defaultValue: 'us-central1', encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['chat', 'embeddings', 'images', 'audio', 'vision', 'function_calling', 'grounding', 'long_context'],
        limitations: ['Vertex AI requires GCP project'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: 'v1',
        rateLimits: { requestsPerSecond: 60 },
      },
    });

    this.registerDefinition({
      type: 'ai' as const,
      subType: AiProviderSubType.AZURE_OPENAI,
      name: 'azure-openai',
      displayName: 'Azure OpenAI',
      description: 'Azure OpenAI Service (enterprise)',
      icon: 'azure',
      documentationUrl: 'https://learn.microsoft.com/en-us/azure/ai-services/openai/reference',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'endpoint', label: 'Endpoint URL', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'deploymentName', label: 'Deployment Name', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'apiVersion', label: 'API Version', type: 'string', required: false, defaultValue: '2024-02-15-preview', encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['chat', 'embeddings', 'images', 'fine_tuning', 'functions', 'streaming', 'content_filter', 'private_link', 'managed_identity'],
        limitations: ['Requires Azure subscription', 'Deployment-based'],
        supportedRegions: ['us-east', 'east-us-2', 'south-central-us', 'west-us', 'west-us-2', 'west-us-3', 'france-central', 'germany-west-central', 'uk-south', 'sweden-central', 'switzerland-north', 'japan-east', 'australia-east', 'canada-east'],
      },
      metadata: {
        version: '2024-02-15-preview',
        rateLimits: { requestsPerSecond: 200 },
      },
    });

    this.registerDefinition({
      type: 'ai' as const,
      subType: AiProviderSubType.OLLAMA,
      name: 'ollama',
      displayName: 'Ollama (Local)',
      description: 'Local LLM inference with Ollama',
      icon: 'ollama',
      documentationUrl: 'https://github.com/ollama/ollama/blob/main/docs/api.md',
      credentialsSchema: [
        { key: 'baseUrl', label: 'Base URL', type: 'string', required: true, defaultValue: 'http://localhost:11434', encrypted: false, sensitive: false },
        { key: 'model', label: 'Default Model', type: 'string', required: true, defaultValue: 'llama3', encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['chat', 'embeddings', 'local_inference', 'no_api_key', 'privacy', 'offline', 'custom_models'],
        limitations: ['Hardware dependent', 'No image generation', 'No audio', 'Limited model selection'],
        supportedRegions: ['local'],
      },
      metadata: {
        version: '0.1',
        rateLimits: { requestsPerSecond: 10 },
      },
    });

    this.registerDefinition({
      type: 'ai' as const,
      subType: AiProviderSubType.HUGGINGFACE,
      name: 'huggingface',
      displayName: 'Hugging Face',
      description: 'Hugging Face Inference API',
      icon: 'huggingface',
      documentationUrl: 'https://huggingface.co/docs/api-inference/index',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'model', label: 'Model ID', type: 'string', required: true, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['chat', 'embeddings', 'text_generation', 'classification', 'translation', 'summarization', 'question_answering', 'image_classification', 'object_detection'],
        limitations: ['Rate limited on free tier', 'Cold starts on free tier'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: 'v1',
        rateLimits: { requestsPerSecond: 30 },
      },
    });

    this.registerDefinition({
      type: 'ai' as const,
      subType: AiProviderSubType.LOCAL,
      name: 'local',
      displayName: 'Custom Local Model',
      description: 'Custom local inference endpoint',
      icon: 'local',
      credentialsSchema: [
        { key: 'baseUrl', label: 'Base URL', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'apiKey', label: 'API Key (if required)', type: 'password', required: false, encrypted: true, sensitive: true },
        { key: 'model', label: 'Model Name', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'format', label: 'API Format', type: 'select', required: true, options: [
          { value: 'openai', label: 'OpenAI Compatible' },
          { value: 'custom', label: 'Custom' },
        ], encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['chat', 'embeddings', 'custom', 'privacy', 'offline'],
        limitations: ['Maintenance required', 'Hardware dependent'],
        supportedRegions: ['local'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 100 },
      },
    });
  }

  registerDefinition(definition: ProviderDefinition): void {
    this.definitions.set(definition.subType as AiProviderSubType, definition);
  }

  getDefinition(subType: AiProviderSubType): ProviderDefinition | undefined {
    return this.definitions.get(subType);
  }

  getAllDefinitions(): ProviderDefinition[] {
    return Array.from(this.definitions.values());
  }

  registerProvider(id: string, provider: BaseAiProvider): void {
    this.providers.set(id, provider);
    this.logger.log(`Registered AI provider: ${id}`);
  }

  getProvider(id: string): BaseAiProvider | undefined {
    return this.providers.get(id);
  }

  getAllProviders(): BaseAiProvider[] {
    return Array.from(this.providers.values());
  }

  removeProvider(id: string): boolean {
    return this.providers.delete(id);
  }

  async createProvider(
    subType: AiProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<AiProvider> {
    const definition = this.definitions.get(subType);
    if (!definition) {
      throw new Error(`AI provider type ${subType} not registered`);
    }
    return this.createProviderInstance(subType, credentials, config);
  }

  private async createProviderInstance(
    subType: AiProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<AiProvider> {
    const definition = this.definitions.get(subType);
    return {
      id: `${subType}-${Date.now()}`,
      type: 'ai',
      subType,
      displayName: definition?.displayName || subType,
      initialize: async () => {},
      test: async () => ({ success: true, testedAt: new Date() }),
      healthCheck: async () => ({ healthy: true, lastCheck: new Date() }),
      getMetadata: () => definition?.metadata || { version: '1.0', rateLimits: { requestsPerSecond: 10 } },
      shutdown: async () => {},
      validateCredentials: () => ({ valid: true, errors: [] }),
      chatComplete: async () => ({ success: true, content: 'mock response', usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 } }),
      chatCompleteStream: async function* () { yield { success: true, content: 'mock' }; },
      generateEmbeddings: async () => ({ success: true, embeddings: [[0.1, 0.2, 0.3]], usage: { promptTokens: 5, completionTokens: 0, totalTokens: 5 } }),
      generateImages: async () => ({ success: true, images: [{ url: 'mock' }] }),
      transcribeAudio: async () => ({ success: true, text: 'mock transcription' }),
      translateAudio: async () => ({ success: true, text: 'mock translation' }),
      moderateContent: async () => ({ success: true, flagged: false }),
      listModels: async () => [{ id: 'mock', name: 'Mock Model', type: 'chat' }],
      getModelInfo: async () => ({ id: 'mock', name: 'Mock Model', type: 'chat' }),
      estimateTokens: async () => 10,
    };
  }
}