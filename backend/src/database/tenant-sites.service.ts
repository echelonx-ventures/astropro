import { HttpException, HttpStatus, Injectable, NestMiddleware, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Tenant, TenantStatus } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { isIP } from 'net';
import { PrismaService } from './prisma.service';
import { MAIN_TENANT_ID, runInTenant, type TenantScope } from './tenant-scope';

/** Addresses that the platform needs itself, or that could deceive people. */
export const RESERVED_SLUGS = new Set([
  'main', 'www', 'api', 'app', 'admin', 'mail', 'smtp', 'ftp', 'login', 'support', 'help', 'status', 'static', 'cdn', 'billing', 'root',
]);

/** From the top of the tree down to a tenant: "/a/b/c/" is [a, b, c]. */
export const idsInPath = (path: string) => path.split('/').filter(Boolean);

/** Closed or paused somewhere above counts for the whole branch. */
export function statusOf(chain: Pick<Tenant, 'status'>[]): TenantStatus {
  const statuses = chain.map((tenant) => tenant.status);
  if (statuses.includes('CLOSED')) return 'CLOSED';
  if (statuses.includes('PAUSED')) return 'PAUSED';
  return statuses[statuses.length - 1];
}

/** Which tenant a web address belongs to, and the other way round. */
@Injectable()
export class TenantSites {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private get mainUrl() {
    return new URL(this.config.get<string>('app.frontendUrl') || 'http://localhost:3000');
  }

  private get baseHost() {
    return this.mainUrl.hostname.replace(/^www\./, '');
  }

  /** The tenant that visitors of this host see. Fails unless it is open for them. */
  async find(host: string): Promise<TenantScope> {
    const name = host.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
    const main = { tenantId: MAIN_TENANT_ID };
    // Without a dot or as a number it is this server itself, or a neighbour in its own network.
    if (!name.includes('.') || isIP(name.replace(/^\[|\]$/g, '')) || name === this.baseHost) return main;

    const below = name.endsWith(`.${this.baseHost}`) ? name.slice(0, -this.baseHost.length - 1) : null;
    if (below && RESERVED_SLUGS.has(below)) return main;

    const tenant = await this.prisma.platform.tenant.findFirst({
      where: below ? { slug: below } : { domains: { some: { verifiedHost: name } } },
      select: { id: true, path: true },
    });
    if (!tenant) throw new NotFoundException('There is no site at this address');
    const chain = await this.prisma.platform.tenant.findMany({
      where: { id: { in: idsInPath(tenant.path) } },
      select: { id: true, status: true, path: true },
    });
    const status = statusOf(chain.sort((a, b) => a.path.length - b.path.length));
    if (status === 'PAUSED') throw new HttpException('This site is closed for the moment', HttpStatus.SERVICE_UNAVAILABLE);
    if (status !== 'LIVE') throw new NotFoundException('There is no site at this address');
    return { tenantId: tenant.id, siteUrl: this.urlOf(name) };
  }

  /** For work that no visitor started: events from outside, scheduled jobs, somebody managing a tenant. */
  async scopeOf(tenantId: string): Promise<TenantScope> {
    if (tenantId === MAIN_TENANT_ID) return { tenantId };
    const { slug, domains } = await this.prisma.platform.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { slug: true, domains: { where: { verifiedHost: { not: null }, isMain: true } } },
    });
    return { tenantId, siteUrl: this.urlOf(domains[0]?.host ?? this.hostOf(slug)) };
  }

  /** Every address of a tenant that visitors can use, the one for links first. */
  async addressesOf(tenantId: string): Promise<string[]> {
    const { siteUrl } = await this.scopeOf(tenantId);
    const { slug, domains } = await this.prisma.platform.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { slug: true, domains: { where: { verifiedHost: { not: null } }, orderBy: { verifiedAt: 'asc' } } },
    });
    return [...new Set([siteUrl!, this.urlOf(this.hostOf(slug)), ...domains.map(({ host }) => this.urlOf(host))])];
  }

  get mainHost() {
    return this.mainUrl.hostname;
  }

  hostOf(slug: string) {
    return `${slug}.${this.baseHost}`;
  }

  /** Whether a certificate may be fetched for this name: anybody can point a domain to this server. */
  async mayHaveCertificate(host: string): Promise<boolean> {
    try {
      const { tenantId } = await this.find(host);
      return tenantId !== MAIN_TENANT_ID || host.toLowerCase() === this.mainHost;
    } catch (error) {
      // While it is paused, visitors should be able to read that.
      if (error instanceof HttpException) return error.getStatus() === HttpStatus.SERVICE_UNAVAILABLE;
      throw error;
    }
  }

  async run<T>(tenantId: string, work: () => Promise<T>): Promise<T> {
    return runInTenant(await this.scopeOf(tenantId), work);
  }

  private urlOf(host: string) {
    const { protocol, port } = this.mainUrl;
    return `${protocol}//${host}${port && `:${port}`}`;
  }
}

/** Gives every request the tenant of the address it came to. */
@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(private readonly sites: TenantSites) {}

  use(req: Request, _res: Response, next: NextFunction) {
    // The checks of the server's health ask by any name.
    const scope = /^\/api\/v1\/health(\/|\?|$)/.test(req.originalUrl) ? Promise.resolve({ tenantId: MAIN_TENANT_ID }) : this.sites.find(req.headers.host ?? '');
    scope.then((found) => runInTenant(found, next), next);
  }
}
