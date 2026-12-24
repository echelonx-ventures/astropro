import { ConflictException, Injectable } from '@nestjs/common';
import { ConsentType, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { PlatformSettingsService } from './platform-settings.service';

/** The legal texts that people accept. */
export const CONSENTS = { terms: ConsentType.TERMS_OF_SERVICE, privacy: ConsentType.PRIVACY_POLICY };
export type ConsentPage = keyof typeof CONSENTS;
export const CONSENT_PAGES = Object.keys(CONSENTS) as ConsentPage[];

/** Asks again for consent, where the tenant of the moment wants that after a change. */
@Injectable()
export class ConsentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: PlatformSettingsService,
  ) {}

  /** What this person still has to accept, with the version that counts now. */
  async pending({ id: userId, role }: { id: string; role: string }): Promise<Array<{ page: ConsentPage; version: string }>> {
    // Staff works for the site, and is no customer of it.
    if (role === 'ADMIN' || role === 'SUPER_ADMIN') return [];
    const asked = CONSENT_PAGES.filter((page) => this.settings.consentRequest(page));
    const isMissing = await Promise.all(asked.map(async (page) => !(await this.prisma.consent.findFirst({ where: { userId, ...this.accepted(page) }, select: { id: true } }))));
    return asked.filter((_, index) => isMissing[index]).map((page) => ({ page, version: this.settings.legalText(page).version }));
  }

  /** Records that somebody accepted exactly the versions they were shown. */
  async accept(userId: string, versions: Partial<Record<ConsentPage, string>>, ipAddress?: string, userAgent?: string): Promise<void> {
    const pages = CONSENT_PAGES.filter((page) => versions[page] !== undefined);
    if (pages.some((page) => versions[page] !== this.settings.legalText(page).version)) {
      throw new ConflictException('The text has changed in the meantime. Please read it again');
    }
    await this.prisma.consent.createMany({
      data: pages.map((page) => ({ userId, consentType: CONSENTS[page], version: versions[page]!, ipAddress: ipAddress ?? null, userAgent: userAgent ?? null })),
    });
  }

  /** The version that was asked for, or anything accepted since then. Without a request, the version of now. */
  accepted(page: ConsentPage): Prisma.ConsentWhereInput {
    const request = this.settings.consentRequest(page);
    return {
      consentType: CONSENTS[page],
      status: 'GRANTED',
      OR: [{ version: request?.version ?? this.settings.legalText(page).version }, ...(request ? [{ grantedAt: { gte: request.createdAt } }] : [])],
    };
  }
}
