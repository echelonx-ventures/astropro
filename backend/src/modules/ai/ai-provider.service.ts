import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PhysiognomyInput } from '../astrology/physiognomy.service';
import type { PalmistryInput } from '../astrology/palmistry.service';

import { AiAllowance } from './ai-allowance.service';
import { AI_TIMEOUT_MS } from './ai.service';

/**
 * AiProviderService — vision analysis for facial features.
 *
 * Takes a base64 photo and asks the configured AI provider (OpenAI or
 * OpenRouter, same keys as the chat module) to extract the eight facial
 * features the PhysiognomyService consumes:
 *
 *   faceShape, foreheadHeight, eyeShape, noseShape,
 *   lipShape, chinShape, earSize, skinTone
 *
 * The model is instructed to answer with strict JSON only; the response is
 * parsed, validated against the same allowed sets the PhysiognomyService
 * uses, and any deviation throws BadRequestException.
 *
 * Fully env-driven: with no provider key configured the endpoint still
 * answers (with a clear error) so the rest of the app never breaks.
 */
@Injectable()
export class AiProviderService {
  private readonly logger = new Logger(AiProviderService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly allowance: AiAllowance,
  ) {}

  private get provider(): 'openrouter' | 'openai' | null {
    if (this.config.get<string>('ai.openrouterApiKey')) return 'openrouter';
    if (this.config.get<string>('ai.openaiApiKey')) return 'openai';
    return null;
  }

  private get model(): string {
    return this.provider === 'openrouter'
      ? this.config.get<string>('ai.openrouterModel')!
      : this.config.get<string>('ai.openaiModel')!;
  }

  /** Allowed values must stay in sync with PhysiognomyService. */
  private static readonly ALLOWED = {
    faceShape: ['oval', 'round', 'square', 'oblong', 'heart', 'diamond'],
    foreheadHeight: ['low', 'medium', 'high', 'very-high'],
    eyeShape: ['almond', 'round', 'deep-set', 'prominent', 'upturned', 'downturned'],
    noseShape: ['straight', 'snub', 'aquiline', 'bulbous', 'broad', 'thin'],
    lipShape: ['full', 'thin', 'medium', 'wide', 'downward', 'upward'],
    chinShape: ['pointed', 'rounded', 'square', 'weak', 'double', 'prominent'],
    earSize: ['small', 'medium', 'large'],
    skinTone: ['fair', 'golden', 'wheatish', 'brown', 'dark'],
  };

  /** Allowed values must stay in sync with PalmistryService. */
  private static readonly PALM_ALLOWED = {
    handShape: ['earth', 'air', 'water', 'fire', 'square', 'long'],
    palmThickness: ['thin', 'medium', 'thick'],
    fingerLength: ['short', 'medium', 'long', 'very-long'],
    thumbFlexibility: ['weak', 'medium', 'strong'],
    lifeLine: ['long-deep', 'short-shallow', 'curved', 'straight', 'chained', 'broken'],
    headLine: ['long-deep', 'short-shallow', 'curved', 'straight', 'chained', 'broken'],
    heartLine: ['long-deep', 'short-shallow', 'curved', 'straight', 'chained', 'broken'],
    fateLine: ['clear', 'faint', 'broken', 'absent', 'branching'],
  };

  /**
   * Extract facial features from a base64-encoded photo.
   * @param base64Image image content, base64 (jpeg, png, webp or gif)
   * @param mime        image mime type used in the data URL
   */
  async analyzeFacePhoto(base64Image: string, mime = 'image/jpeg'): Promise<PhysiognomyInput> {
    if (!base64Image || base64Image.trim().length === 0) {
      throw new BadRequestException('Image is required');
    }

    const features = await this.requestFeatures(base64Image, mime);
    return this.validate(features);
  }

  /**
   * Extract palm features from a base64 photo.
   * @param base64Image image content, base64 (jpeg, png, webp or gif)
   * @param mime        image mime type used in the data URL
   */
  async analyzePalmPhoto(base64Image: string, mime = 'image/jpeg'): Promise<PalmistryInput> {
    if (!base64Image || base64Image.trim().length === 0) {
      throw new BadRequestException('Image is required');
    }

    const systemPrompt = [
      'You are a palm-reading assistant used for Hast Rekha Shastra (Vedic palmistry).',
      'Look at the photo and classify the palm features. Answer with STRICT JSON only,',
      'no markdown fences, no commentary, using exactly these keys and allowed values:',
      JSON.stringify(AiProviderService.PALM_ALLOWED),
    ].join(' ');

    const userContent = [
      {
        type: 'text',
        text: 'Classify the palm features of this photo. If no hand or palm is clearly visible, answer with {"error":"no_palm"}.',
      },
      {
        type: 'image_url',
        image_url: { url: `data:${mime};base64,${base64Image}` },
      },
    ];

    const record = await this.requestJson(userContent, systemPrompt);
    if (record.error) {
      throw new BadRequestException(
        'No palm could be detected in the image. Use a clear, open-palm photo.',
      );
    }
    return this.validatePalm(record);
  }

  private async requestFeatures(base64Image: string, mime = 'image/jpeg'): Promise<Record<string, unknown>> {
    const systemPrompt = [
      'You are a face-reading assistant used for Samudrika Shaastra (Vedic physiognomy).',
      'Look at the photo and classify the facial features. Answer with STRICT JSON only,',
      'no markdown fences, no commentary, using exactly these keys and allowed values:',
      JSON.stringify(AiProviderService.ALLOWED),
    ].join(' ');

    const userContent = [
      {
        type: 'text',
        text: 'Classify the facial features of this photo. If no face is clearly visible, answer with {"error":"no_face"}.',
      },
      {
        type: 'image_url',
        image_url: { url: `data:${mime};base64,${base64Image}` },
      },
    ];

    const record = await this.requestJson(userContent, systemPrompt);
    if (record.error) {
      throw new BadRequestException(
        'No face could be detected in the image. Use a clear, front-facing photo.',
      );
    }
    return record;
  }

  private async requestJson(userContent: unknown[], systemPrompt: string): Promise<Record<string, unknown>> {
    const temperature = this.config.get<number>('ai.temperature') ?? 0.1;

    const provider = this.provider;
    if (provider) await this.allowance.usePhoto();
    if (provider === 'openrouter') {
      return this.callProvider(
        'https://openrouter.ai/api/v1/chat/completions',
        this.config.get<string>('ai.openrouterApiKey')!,
        userContent,
        systemPrompt,
        temperature,
      );
    }
    if (provider === 'openai') {
      return this.callProvider(
        'https://api.openai.com/v1/chat/completions',
        this.config.get<string>('ai.openaiApiKey')!,
        userContent,
        systemPrompt,
        temperature,
      );
    }

    throw new ServiceUnavailableException(
      'No AI provider is configured. Set OPENROUTER_API_KEY or OPENAI_API_KEY to enable photo analysis.',
    );
  }

  private async callProvider(
    url: string,
    apiKey: string,
    userContent: unknown[],
    systemPrompt: string,
    temperature: number,
  ): Promise<Record<string, unknown>> {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        temperature,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
      }),
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    }).catch((error: Error) => {
      this.logger.error(`The AI provider did not answer: ${error.message}`);
      throw new ServiceUnavailableException('The AI does not answer at the moment. Please try again');
    });

    if (!res.ok) {
      this.logger.error(`AI provider error: ${res.status}`);
      throw new ServiceUnavailableException('The AI does not answer at the moment. Please try again');
    }

    const json = (await res.json()) as any;
    const content: string = json.choices?.[0]?.message?.content ?? '';

    // Strip markdown fences if the model wrapped the JSON anyway.
    const stripped = content.replace(/```(?:json)?/gi, '').trim();

    let parsed: unknown;
    try {
      parsed = JSON.parse(stripped);
    } catch {
      throw new BadRequestException(
        'The AI model did not return valid feature JSON. Try a clearer, front-facing photo.',
      );
    }

    if (typeof parsed !== 'object' || parsed === null) {
      throw new BadRequestException('Invalid AI response: expected a JSON object');
    }

    const record = parsed as Record<string, unknown>;
    return record;
  }

  /** Validate extracted features against the same sets PhysiognomyService uses. */
  private validate(features: Record<string, unknown>): PhysiognomyInput {
    const keys = Object.keys(AiProviderService.ALLOWED) as (keyof typeof AiProviderService.ALLOWED)[];
    const out = {} as Record<string, string>;

    for (const key of keys) {
      const value = features[key];
      const allowed = AiProviderService.ALLOWED[key] as readonly string[];
      if (typeof value !== 'string' || !allowed.includes(value)) {
        this.logger.warn(
          `AI returned an out-of-set value for ${key}: ${JSON.stringify(value)}`,
        );
        throw new BadRequestException(
          `The AI model returned an invalid value for ${key}. Try a clearer, front-facing photo.`,
        );
      }
      out[key] = value;
    }

    return out as unknown as PhysiognomyInput;
  }

  /** Validate extracted palm features against the same sets PalmistryService uses. */
  private validatePalm(features: Record<string, unknown>): PalmistryInput {
    const keys = Object.keys(AiProviderService.PALM_ALLOWED) as (keyof typeof AiProviderService.PALM_ALLOWED)[];
    const out = {} as Record<string, string>;

    for (const key of keys) {
      const value = features[key];
      const allowed = AiProviderService.PALM_ALLOWED[key] as readonly string[];
      if (typeof value !== 'string' || !allowed.includes(value)) {
        this.logger.warn(
          `AI returned an out-of-set palm value for ${key}: ${JSON.stringify(value)}`,
        );
        throw new BadRequestException(
          `The AI model returned an invalid value for ${key}. Try a clearer, open-palm photo.`,
        );
      }
      out[key] = value;
    }

    return out as unknown as PalmistryInput;
  }
}