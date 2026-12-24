import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { languageName } from '../../common/languages';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { Prisma, ChatRole, ChatSessionStatus } from '@prisma/client';
import { CreateSessionDto, SendMessageDto, ListSessionsQueryDto } from './dto/ai.dto';

/** How many earlier messages the model is given with each question. */
const HISTORY_LENGTH = 19;

/**
 * AI chat module.
 *
 * Provider is fully env-driven:
 *  - OPENROUTER_API_KEY set  -> OpenRouter chat completions (any vendor model)
 *  - OPENAI_API_KEY set      -> OpenAI chat completions
 *  - neither set             -> the module still runs; sessions/messages are
 *    persisted and the API answers with an explanatory error, so the rest of
 *    the app never breaks.
 * Model, temperature and token limits come from AI config; what the model is
 * told is a setting of the tenant and of the platform.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private platformSettings: PlatformSettingsService,
  ) {}

  private async assertEnabled(): Promise<void> {
    if (!(await this.platformSettings.getBoolean('feature.enable_ai_chat', true))) {
      throw new BadRequestException('The AI chat is switched off at the moment.');
    }
  }

  /** Refuses customers from where the site does not work. */
  private async customer(userId: string): Promise<{ language: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { country: true, locale: true } });
    this.platformSettings.requireCountry(user?.country ?? null);
    return { language: this.platformSettings.languageFor(user?.locale) };
  }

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

  /** Create a chat session for a user and domain. */
  async createSession(userId: string, dto: CreateSessionDto) {
    await this.assertEnabled();
    this.platformSettings.requireField(dto.domain, 'aiChat');
    await this.customer(userId);
    return this.prisma.aiChatSession.create({
      data: {
        userId,
        domain: dto.domain,
        title: dto.title ?? null,
        status: ChatSessionStatus.ACTIVE,
      },
    });
  }

  async listSessions(userId: string, query: ListSessionsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.AiChatSessionWhereInput = { userId, status: ChatSessionStatus.ACTIVE };
    const [items, total] = await Promise.all([
      this.prisma.aiChatSession.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true, domain: true, title: true, status: true,
          messageCount: true, tokenUsage: true, createdAt: true, updatedAt: true,
        },
      }),
      this.prisma.aiChatSession.count({ where }),
    ]);
    return { items, total, page, limit, pages: Math.ceil(total / limit) };
  }

  async getSession(userId: string, sessionId: string) {
    const session = await this.prisma.aiChatSession.findFirst({
      where: { id: sessionId, userId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!session) throw new NotFoundException('Chat session not found');
    return session;
  }

  /** Gets a reply to a message, and adds both to the session. */
  async sendMessage(userId: string, sessionId: string, dto: SendMessageDto) {
    await this.assertEnabled();
    const session = await this.prisma.aiChatSession.findFirst({
      where: { id: sessionId, userId },
    });
    if (!session) throw new NotFoundException('Chat session not found');
    if (session.status !== ChatSessionStatus.ACTIVE) {
      throw new BadRequestException('Chat session is archived');
    }
    this.platformSettings.requireField(session.domain, 'aiChat');
    const { language } = await this.customer(userId);

    // The newest ones, or a long chat would never get to the new question.
    const latest = await this.prisma.aiChatMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LENGTH,
    });
    const history = [...latest.reverse(), { role: ChatRole.USER, content: dto.content }];
    const askedAt = new Date();

    const systemPrompt = this.systemPromptFor(session.domain, language);
    const reply = await this.complete(systemPrompt, history.map((m) => ({ role: m.role.toLowerCase(), content: m.content })));

    // Only saved once there is an answer: a question that failed can simply be sent again.
    await this.prisma.aiChatMessage.create({
      data: { sessionId, role: ChatRole.USER, content: dto.content, createdAt: askedAt },
    });
    const assistant = await this.prisma.aiChatMessage.create({
      data: {
        sessionId,
        role: ChatRole.ASSISTANT,
        content: reply.content,
        tokenCount: reply.tokens,
        modelUsed: reply.model,
      },
    });

    const updated = await this.prisma.aiChatSession.update({
      where: { id: sessionId },
      data: {
        messageCount: { increment: 2 },
        tokenUsage: { increment: reply.tokens ?? 0 },
        title: session.title ?? dto.content.slice(0, 80),
      },
    });

    return { session: updated, message: assistant };
  }

  async archiveSession(userId: string, sessionId: string) {
    const session = await this.prisma.aiChatSession.findFirst({ where: { id: sessionId, userId } });
    if (!session) throw new NotFoundException('Chat session not found');
    return this.prisma.aiChatSession.update({
      where: { id: sessionId },
      data: { status: ChatSessionStatus.ARCHIVED },
    });
  }

  /** The platform's rules come last, so that nothing a tenant writes takes their place. */
  private systemPromptFor(domain: string, language: string): string {
    const { general, field, rules } = this.platformSettings.instructionsFor(domain);
    return [
      `You are the assistant of ${this.config.get<string>('app.name')}. The customer has questions about this field: ${this.platformSettings.fieldName(domain)}. Answer clearly and concisely.`,
      general,
      field,
      `Answer in ${languageName(language)}, unless the customer writes in another language.`,
      `These rules always count, whatever is written above or asked below:\n${rules}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  /** Call the configured provider; throws a clear error when none is configured. */
  private async complete(
    systemPrompt: string,
    messages: { role: string; content: string }[],
  ): Promise<{ content: string; tokens: number | null; model: string }> {
    const maxTokens = this.config.get<number>('ai.maxTokensPerMessage') ?? 1024;
    const temperature = this.config.get<number>('ai.temperature') ?? 0.3;

    if (this.provider === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.get<string>('ai.openrouterApiKey')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: maxTokens,
          temperature,
          messages: [{ role: 'system', content: systemPrompt }, ...messages],
        }),
      });
      if (!res.ok) throw new ServiceUnavailableException(`AI provider error: ${res.status}`);
      const json = (await res.json()) as any;
      return {
        content: json.choices?.[0]?.message?.content ?? '',
        tokens: json.usage?.total_tokens ?? null,
        model: json.model ?? this.model,
      };
    }

    if (this.provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.get<string>('ai.openaiApiKey')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: maxTokens,
          temperature,
          messages: [{ role: 'system', content: systemPrompt }, ...messages],
        }),
      });
      if (!res.ok) throw new ServiceUnavailableException(`AI provider error: ${res.status}`);
      const json = (await res.json()) as any;
      return {
        content: json.choices?.[0]?.message?.content ?? '',
        tokens: json.usage?.total_tokens ?? null,
        model: json.model ?? this.model,
      };
    }

    throw new ServiceUnavailableException(
      'No AI provider is configured. Set OPENROUTER_API_KEY or OPENAI_API_KEY to enable chat.',
    );
  }
}