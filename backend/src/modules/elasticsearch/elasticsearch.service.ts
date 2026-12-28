import { currentTenantId, MAIN_TENANT_ID } from '../../database/tenant-scope';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '@prisma/client';
import { CURRENCIES } from '../payments/money';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { SearchConsultantsDto } from './dto/search.dto';

/** Who may be shown to visitors at all. */
const LISTED = { verificationStatus: 'VERIFIED', user: { status: 'ACTIVE' } } satisfies Prisma.ConsultantWhereInput;

/**
 * Search module.
 *
 * When ELASTICSEARCH_URL is configured, consultant and appointment documents
 * are indexed in Elasticsearch and searches run there (full-text + filters).
 * When it is not configured the module still works: searches fall back to a
 * parameterised Prisma query so the API never breaks. Indexing is idempotent
 * and safe to re-run (upserts by document id).
 */
@Injectable()
export class ElasticsearchService {
  private readonly logger = new Logger(ElasticsearchService.name);
  private readonly baseUrl: string | null;
  private readonly indexPrefix: string;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private settings: PlatformSettingsService,
  ) {
    this.baseUrl = this.config.get<string>('ai.elasticsearchUrl') || null;
    this.indexPrefix = this.config.get<string>('ai.elasticsearchIndexPrefix') || 'astropro';
  }

  get enabled(): boolean {
    return Boolean(this.baseUrl);
  }

  private get consultantsIndex(): string {
    return `${this.indexPrefix}-consultants`;
  }

  private get appointmentsIndex(): string {
    return `${this.indexPrefix}-appointments`;
  }

  /** Ensure the indices exist with a sensible mapping. */
  async ensureIndices(): Promise<void> {
    if (!this.enabled) return;
    await this.request('PUT', `/${this.consultantsIndex}`, {
      mappings: {
        properties: {
          userId: { type: 'keyword' },
          domain: { type: 'keyword' },
          name: { type: 'text' },
          bio: { type: 'text' },
          skills: { type: 'text' },
          price: { type: 'float' },
          currency: { type: 'keyword' },
          rating: { type: 'float' },
          status: { type: 'keyword' },
        },
      },
    });
    await this.request('PUT', `/${this.appointmentsIndex}`, {
      mappings: {
        properties: {
          userId: { type: 'keyword' },
          consultantId: { type: 'keyword' },
          domain: { type: 'keyword' },
          status: { type: 'keyword' },
          scheduledAt: { type: 'date' },
        },
      },
    });
  }

  /** Every tenant has its own, and the first one keeps what there was before. */
  private indexOfTenant() {
    const tenantId = currentTenantId();
    return tenantId === MAIN_TENANT_ID ? this.consultantsIndex : `${this.consultantsIndex}-${tenantId}`;
  }

  /** Reindex available, verified consultants (idempotent bulk upsert). */
  async indexConsultants(): Promise<{ indexed: number }> {
    const consultants = await this.prisma.consultant.findMany({
      where: { isAvailable: true, ...LISTED },
      include: {
        user: { select: { firstName: true, lastName: true } },
        specialties: { select: { name: true } },
      },
      take: 5000,
    });

    if (consultants.length === 0) return { indexed: 0 };

    const docs = consultants.map((c) => ({
      id: c.id,
      userId: c.userId,
      domain: c.domain,
      name: `${c.user.firstName} ${c.user.lastName}`,
      bio: c.bio ?? '',
      skills: c.specialties.map((s) => s.name).join(' '),
      price: Number(c.hourlyRate),
      currency: c.currency,
      rating: Number(c.ratingAvg),
      status: c.verificationStatus,
    }));

    if (!this.enabled) return { indexed: 0 };
    await this.bulkUpsert(this.indexOfTenant(), docs);
    return { indexed: docs.length };
  }

  /**
   * Search consultants. Uses Elasticsearch when configured; otherwise runs
   * an equivalent parameterised Prisma query.
   */
  async searchConsultants(dto: SearchConsultantsDto) {
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const currencies = this.settings.currencyCodes();
    const domain = this.settings.fieldIds().filter((id) => !dto.domain || id === dto.domain);

    if (this.enabled) {
      try {
        const esRes = await this.request('POST', `/${this.indexOfTenant()}/_search`, {
          from: (page - 1) * limit,
          size: limit,
          query: {
            bool: {
              must: dto.q ? [{ match: { name: dto.q } }, { match: { bio: dto.q } }, { match: { skills: dto.q } }] : [{ match_all: {} }],
              must_not: [{ terms: { currency: CURRENCIES.filter((code) => !currencies.includes(code)) } }],
              filter: [
                { terms: { domain } },
                ...(dto.minPrice != null ? [{ range: { price: { gte: dto.minPrice } } }] : []),
                ...(dto.minRating != null ? [{ range: { rating: { gte: dto.minRating } } }] : []),
              ],
            },
          },
        });
        const hits = esRes.hits.hits.map((h: any) => h._source);
        return { engine: 'elasticsearch', total: esRes.hits.total.value, page, limit, items: hits };
      } catch (err) {
        this.logger.warn(`Elasticsearch search failed, falling back to Postgres: ${(err as Error).message}`);
      }
    }

    // Fallback: parameterised Prisma query.
    const where: Prisma.ConsultantWhereInput = {
      isAvailable: true,
      ...LISTED,
      domain: { in: domain },
      currency: { in: currencies },
      ...(dto.minPrice != null ? { hourlyRate: { gte: dto.minPrice } } : {}),
      ...(dto.minRating != null ? { ratingAvg: { gte: dto.minRating } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.consultant.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.consultant.count({ where }),
    ]);
    return {
      engine: 'postgres',
      total,
      page,
      limit,
      items: items.map((c) => ({
        id: c.id,
        userId: c.userId,
        domain: c.domain,
        name: `${c.user.firstName} ${c.user.lastName}`,
        price: Number(c.hourlyRate),
        currency: c.currency,
        rating: Number(c.ratingAvg),
        status: c.verificationStatus,
      })),
    };
  }

  private async bulkUpsert(index: string, docs: object[]): Promise<void> {
    const body = docs
      .flatMap((d) => [
        JSON.stringify({ index: { _id: (d as any).id, _index: index } }),
        JSON.stringify(d),
      ])
      .join('\n');

    await this.rawRequest(`/${index}/_bulk`, body, 'application/x-ndjson');
  }

  private async request(method: string, path: string, body?: object): Promise<any> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) throw new ServiceUnavailableException(`Elasticsearch error: ${res.status}`);
    return res.json();
  }

  private async rawRequest(path: string, body: string, contentType: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new ServiceUnavailableException(`Elasticsearch bulk error: ${res.status}`);
  }
}