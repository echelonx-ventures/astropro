import { ProviderCredentials, ProviderTestResult, ProviderHealthCheck, ProviderMetadata } from '../interfaces/provider.interface';
import { AiProviderSubType } from '../enums/provider.enums';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'function' | 'tool';
  content: string;
  name?: string;
  functionCall?: { name: string; arguments: string };
  toolCalls?: ToolCall[];
  toolCallId?: string;
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface ChatCompletionOptions {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  presencePenalty?: number;
  frequencyPenalty?: number;
  stop?: string | string[];
  stream?: boolean;
  tools?: Tool[];
  toolChoice?: 'auto' | 'none' | { type: 'function'; function: { name: string } };
  responseFormat?: { type: 'text' | 'json_object' };
  seed?: number;
  user?: string;
}

export interface Tool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, any>;
  };
}

export interface ChatCompletionResult {
  success: boolean;
  content?: string;
  finishReason?: 'stop' | 'length' | 'tool_calls' | 'content_filter' | 'function_call';
  toolCalls?: ToolCall[];
  usage?: TokenUsage;
  model?: string;
  error?: string;
  providerResponse?: Record<string, any>;
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface EmbeddingOptions {
  input: string | string[];
  model?: string;
  encodingFormat?: 'float' | 'base64';
  dimensions?: number;
  user?: string;
}

export interface EmbeddingResult {
  success: boolean;
  embeddings?: number[][];
  usage?: TokenUsage;
  model?: string;
  error?: string;
}

export interface ImageGenerationOptions {
  prompt: string;
  model?: string;
  n?: number;
  size?: '256x256' | '512x512' | '1024x1024' | '1792x1024' | '1024x1792';
  quality?: 'standard' | 'hd';
  style?: 'vivid' | 'natural';
  responseFormat?: 'url' | 'b64_json';
  user?: string;
}

export interface ImageGenerationResult {
  success: boolean;
  images?: { url?: string; b64Json?: string; revisedPrompt?: string }[];
  error?: string;
}

export interface AudioTranscriptionOptions {
  file: Buffer;
  model?: string;
  language?: string;
  prompt?: string;
  responseFormat?: 'json' | 'text' | 'srt' | 'vtt';
  temperature?: number;
}

export interface AudioTranscriptionResult {
  success: boolean;
  text?: string;
  language?: string;
  duration?: number;
  error?: string;
}

export interface AudioTranslationOptions {
  file: Buffer;
  model?: string;
  prompt?: string;
  responseFormat?: 'json' | 'text';
  temperature?: number;
}

export interface ModerationOptions {
  input: string | string[];
  model?: string;
}

export interface ModerationResult {
  success: boolean;
  flagged?: boolean;
  categories?: Record<string, boolean>;
  categoryScores?: Record<string, number>;
  error?: string;
}

export interface ModelInfo {
  id: string;
  name: string;
  type: 'chat' | 'embedding' | 'image' | 'audio' | 'moderation' | 'custom';
  contextWindow?: number;
  maxOutputTokens?: number;
  pricing?: { input: number; output: number; unit: string };
  capabilities?: string[];
  deprecated?: boolean;
}

export interface AiProvider extends BaseAiProvider {
  readonly subType: AiProviderSubType;

  /**
   * Chat completion
   */
  chatComplete(options: ChatCompletionOptions): Promise<ChatCompletionResult>;

  /**
   * Streaming chat completion
   */
  chatCompleteStream(options: ChatCompletionOptions): AsyncIterable<ChatCompletionResult>;

  /**
   * Generate embeddings
   */
  generateEmbeddings(options: EmbeddingOptions): Promise<EmbeddingResult>;

  /**
   * Generate images
   */
  generateImages(options: ImageGenerationOptions): Promise<ImageGenerationResult>;

  /**
   * Transcribe audio
   */
  transcribeAudio(options: AudioTranscriptionOptions): Promise<AudioTranscriptionResult>;

  /**
   * Translate audio
   */
  translateAudio(options: AudioTranslationOptions): Promise<AudioTranscriptionResult>;

  /**
   * Content moderation
   */
  moderateContent(options: ModerationOptions): Promise<ModerationResult>;

  /**
   * List available models
   */
  listModels(): Promise<ModelInfo[]>;

  /**
   * Get model info
   */
  getModelInfo(modelId: string): Promise<ModelInfo | null>;

  /**
   * Estimate tokens
   */
  estimateTokens(text: string, model?: string): Promise<number>;

  /**
   * Fine-tuning (if supported)
   */
  createFineTune?(options: FineTuneOptions): Promise<FineTuneResult>;
  getFineTuneStatus?(fineTuneId: string): Promise<FineTuneStatus>;
  listFineTunes?(): Promise<FineTuneStatus[]>;
}

export interface FineTuneOptions {
  model: string;
  trainingFile: string;
  validationFile?: string;
  hyperparameters?: {
    nEpochs?: number;
    batchSize?: number;
    learningRateMultiplier?: number;
  };
  suffix?: string;
}

export interface FineTuneResult {
  success: boolean;
  fineTuneId?: string;
  status?: string;
  error?: string;
}

export interface FineTuneStatus {
  id: string;
  model: string;
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  createdAt: Date;
  finishedAt?: Date;
  trainedTokens?: number;
  error?: string;
}

export interface BaseAiProvider {
  readonly id: string;
  readonly type: 'ai';
  readonly displayName: string;

  initialize(credentials: ProviderCredentials, config?: Record<string, any>): Promise<void>;
  test(): Promise<ProviderTestResult>;
  healthCheck(): Promise<ProviderHealthCheck>;
  getMetadata(): ProviderMetadata;
  shutdown(): Promise<void>;
  validateCredentials(credentials: ProviderCredentials): { valid: boolean; errors: string[] };
}