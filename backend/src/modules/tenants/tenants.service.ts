import { randomBytes, randomUUID } from 'crypto';
import { Resolver } from 'dns/promises';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, Tenant, TenantRole, TenantStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EmailProvider } from '../notifications/providers/channel.providers';
import { CreateTenantDto, InviteDto, PreviewMessageDto, SetPermissionDto, UpdateTenantDto } from './dto';
import { Area, AreaId, AREAS, findArea, isAtLeast, Limits, NOTHING, readLimits, reasonAgainst } from './permissions';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { LANGUAGES } from '../../common/languages';
import { type Currency, Field, type Language, PRESETS } from '../platform-settings/starter-data';
import { isOn } from '../platform-settings/lists';
import { CONSENT_PAGES, ConsentPage, ConsentsService } from '../platform-settings/consents.service';
import { COMMON_VALUES, describeMessageKey, isMessage, isMessageKey, messageOf } from '../messages/catalog';
import { MessageWriter } from '../messages/message-writer.service';
import { isCountry } from '../../common/countries';
import { AREA_GROUPS, groupOf, SETTINGS } from '../platform-settings/settings-catalog';
import { DocumentsService } from '../documents/documents.service';
import { idsInPath, RESERVED_SLUGS, statusOf, TenantSites } from '../../database/tenant-sites.service';
import { MAIN_TENANT_ID } from '../../database/tenant-scope';
import { Access, Actor, permissionOf, TenantAccessService, VISIT, VISIT_HOURS } from './tenant-access.service';

type Db = Prisma.TransactionClient;
type Changes = Pick<UpdateTenantDto, 'name' | 'company' | 'countries' | 'settings' | 'texts'>;

/** Any fixed number: everything that changes the tree or a permission waits for its turn. */
const TREE_LOCK = 7_310_001;
const INVITATION_DAYS = 14;
const DNS_NAME = '_tenant-proof';

/** The history is kept for good, so it does not hold whole addresses. */
const maskEmail = (email: string) => email.replace(/^(.).*(?=@)/, '$1***');

/** Areas whose settings can have a picture. */
const PICTURE_AREAS: AreaId[] = ['brand', 'pages'];

@Injectable()
export class TenantsService {
  private readonly logger = new Logger(TenantsService.name);
  private readonly mailer: EmailProvider;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: TenantAccessService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly settings: PlatformSettingsService,
    private readonly sites: TenantSites,
    private readonly documents: DocumentsService,
    private readonly messages: MessageWriter,
    private readonly consents: ConsentsService,
  ) {
    this.mailer = new EmailProvider(config);
  }

  // ---------------------------------------------------------------- reading

  /** Every tenant they can see, parents before children. */
  async list(actor: Actor) {
    const branches = await this.access.branches(actor);
    const tenants = await this.prisma.platform.tenant.findMany({
      where: branches
        ? { OR: [{ id: { in: branches.ids } }, ...branches.paths.map((path) => ({ path: { startsWith: path } }))] }
        : undefined,
      select: { id: true, parentId: true, path: true, name: true, slug: true, status: true, countries: true, createdAt: true, _count: { select: { members: true } } },
    });
    // A pause above counts here as well, also when the tenant above is not visible.
    const aboveIds = [...new Set(tenants.flatMap(({ path }) => idsInPath(path)))];
    const statuses = new Map(
      (await this.prisma.platform.tenant.findMany({ where: { id: { in: aboveIds } }, select: { id: true, status: true } })).map((t) => [t.id, t.status]),
    );
    const visible = new Set(tenants.map(({ id }) => id));
    const items = tenants.map(({ path, _count, parentId, ...tenant }) => ({
      ...tenant,
      // Nobody learns about a tenant above their own.
      parentId: parentId && visible.has(parentId) ? parentId : null,
      people: _count.members,
      effectiveStatus: statusOf(idsInPath(path).map((id) => ({ status: statuses.get(id)! }))),
    }));
    return { items, canCreateAtTop: actor.role === 'SUPER_ADMIN' };
  }

  async get(actor: Actor, tenantId: string) {
    const access = await this.access.open(actor, tenantId);
    const { tenant, chain } = access;
    const sees = (area: AreaId) => access.can(area).level !== 'HIDDEN';
    const full = await this.prisma.platform.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      include: {
        members: { include: { permissions: true, user: { select: { firstName: true, lastName: true, email: true, status: true, twoFactorEnabled: true } } }, orderBy: { createdAt: 'asc' } },
        invitations: { where: { expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'asc' } },
        domains: { orderBy: { createdAt: 'asc' } },
        proposals: { where: { status: 'WAITING' }, orderBy: { createdAt: 'asc' } },
      },
    });
    return {
      id: tenant.id,
      name: tenant.name,
      status: tenant.status,
      effectiveStatus: statusOf(chain),
      createdAt: tenant.createdAt,
      isMain: tenantId === MAIN_TENANT_ID,
      isSuperAdmin: access.isSuperAdmin,
      managesFromAbove: access.managesFromAbove,
      areas: AREAS,
      seesTotals: access.seesTotals || sees('tenants'),
      /** The Super Admin has to say why first. */
      needsReason: access.isSuperAdmin && tenantId !== MAIN_TENANT_ID && !(await this.access.hasOpenVisit(actor.id, tenantId)),
      can: access.describe(),
      company: sees('company') ? tenant.company : null,
      countries: sees('countries') ? tenant.countries : null,
      addresses: sees('addresses')
        ? {
            slug: tenant.slug,
            host: this.sites.hostOf(tenant.slug),
            /** An own domain has to point here. */
            target: this.sites.mainHost,
            domains: full.domains.map(({ id, host, proof, verifiedAt, isMain }) => ({ id, host, verifiedAt, isMain, record: { name: `${DNS_NAME}.${host}`, type: 'TXT', value: proof } })),
          }
        : null,
      people: sees('staff')
        ? {
            members: full.members.map(({ id, role, user, permissions }) => ({
              id,
              role,
              ...user,
              permissions: role === 'ADMIN' ? Object.fromEntries(permissions.map(({ area, level }) => [area, level])) : null,
            })),
            invitations: full.invitations.map(({ id, email, role, expiresAt }) => ({ id, email, role, expiresAt })),
            mayGive: Object.fromEntries(AREAS.map(({ id }) => [id, access.mayGiveToAdmins(id)])),
          }
        : null,
      // What the tenant may do is for those who decide it.
      permissions: access.managesFromAbove
        ? AREAS.map(({ id }) => {
            const set = chain[chain.length - 1].permissions.find(({ area }) => area === id);
            return {
              area: id,
              level: set?.level ?? 'HIDDEN',
              limits: (set?.limits ?? {}) as Limits,
              canDelegate: set?.canDelegate ?? false,
              isLocked: set?.isLocked ?? false,
              effective: permissionOf(chain, id),
              mayGive: access.mayGive(id),
            };
          })
        : null,
      proposals: full.proposals
        .filter(({ proposedBy }) => access.managesFromAbove || proposedBy === actor.id)
        .map(({ id, changes, createdAt }) => {
          const { settings = {}, texts = {}, ...others } = changes as Changes;
          const readable = Object.entries(settings).map(([key, value]) => ({ label: SETTINGS.get(key)?.label ?? key, type: SETTINGS.get(key)?.type ?? 'text', value }));
          return { id, changes: others, settings: readable, texts: this.readableTexts(texts), createdAt };
        }),
      missing: this.missingToGoLive(full),
    };
  }

  /** Numbers of a tenant and the ones below it, without anybody's name. */
  async totals(actor: Actor, tenantId: string) {
    const access = await this.access.open(actor, tenantId);
    const seesBelow = access.can('tenants').level !== 'HIDDEN';
    if (!access.seesTotals && !seesBelow) access.require('reports', 'VIEW');
    const tenants = await this.prisma.platform.tenant.findMany({
      where: { path: { startsWith: access.tenant.path }, ...(!seesBelow && { id: tenantId }), ...(!access.seesTotals && { id: { not: tenantId } }) },
      select: { id: true, name: true },
      orderBy: { path: 'asc' },
    });
    const where = { tenantId: { in: tenants.map(({ id }) => id) } };
    const by = ['tenantId'] as ['tenantId'];
    const db = this.prisma.platform;
    const [accounts, consultants, bookings, payments] = await Promise.all([
      db.user.groupBy({ by, where: { ...where, deletedAt: null }, _count: { _all: true } }),
      db.consultant.groupBy({ by, where: { ...where, verificationStatus: 'VERIFIED' }, _count: { _all: true } }),
      db.appointment.groupBy({ by, where, _count: { _all: true } }),
      db.payment.groupBy({ by: ['tenantId', 'currency'], where: { ...where, status: 'SUCCEEDED' }, _sum: { amount: true } }),
    ]);
    const count = (rows: Array<{ tenantId: string; _count: { _all: number } }>, id: string) => rows.find((row) => row.tenantId === id)?._count._all ?? 0;
    return {
      items: tenants.map(({ id, name }) => ({
        id,
        name,
        accounts: count(accounts, id),
        consultants: count(consultants, id),
        bookings: count(bookings, id),
        received: payments.filter((row) => row.tenantId === id).map(({ currency, _sum }) => ({ currency, amount: Number(_sum.amount) })),
      })),
    };
  }

  async history(actor: Actor, tenantId: string, page: number) {
    const access = await this.access.open(actor, tenantId);
    access.require('history', 'VIEW');
    const where = { entityType: 'Tenant', entityId: tenantId };
    const size = 50;
    const [entries, total] = await Promise.all([
      this.prisma.platform.auditLog.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (page - 1) * size,
        take: size,
        include: { user: { select: { firstName: true, lastName: true } } },
      }),
      this.prisma.platform.auditLog.count({ where }),
    ]);
    const members = await this.prisma.platform.tenantMember.findMany({ where: { tenantId }, select: { userId: true } });
    const isKnown = (userId: string | null) => access.managesFromAbove || members.some((member) => member.userId === userId);
    const readable = await this.withNames(entries.flatMap(({ oldValues, newValues }) => [oldValues, newValues]), access, isKnown);
    return {
      items: entries.map(({ id, action, oldValues, newValues, createdAt, user, userId }) => ({
        id,
        action,
        oldValues: readable(oldValues),
        newValues: readable(newValues),
        createdAt,
        // A tenant does not learn who works for the ones above it.
        by: isKnown(userId) && user ? `${user.firstName} ${user.lastName}` : null,
      })),
      total,
      pages: Math.max(1, Math.ceil(total / size)),
    };
  }

  /** The history holds ids; people read names. Who or what is above a tenant is left out for the tenant itself. */
  private async withNames(all: Prisma.JsonValue[], access: Access, isKnown: (userId: string) => boolean) {
    const idsOf = (...keys: string[]) =>
      all.flatMap((values) => keys.map((key) => (values as Prisma.JsonObject | null)?.[key])).filter((id): id is string => typeof id === 'string');
    const [users, tenants] = await Promise.all([
      this.prisma.platform.user.findMany({ where: { id: { in: idsOf('userId', 'proposedBy') } }, select: { id: true, firstName: true, lastName: true } }),
      this.prisma.platform.tenant.findMany({ where: { id: { in: idsOf('parentId') } }, select: { id: true, name: true } }),
    ]);
    const nameOf = (id: string) => {
      const user = isKnown(id) && users.find((item) => item.id === id);
      return user ? `${user.firstName} ${user.lastName}` : 'somebody who left';
    };
    return (values: Prisma.JsonValue): Record<string, unknown> | null => {
      if (!values) return null;
      const { userId, proposedBy, parentId, ...rest } = values as Prisma.JsonObject;
      return {
        ...rest,
        ...(typeof userId === 'string' && { person: nameOf(userId) }),
        ...(typeof proposedBy === 'string' && { proposedBy: nameOf(proposedBy) }),
        ...(access.isSuperAdmin && parentId !== undefined && { below: tenants.find(({ id }) => id === parentId)?.name ?? null }),
      };
    };
  }

  /** Opens the data of a tenant for the Super Admin, for some hours. */
  async visit(actor: Actor, tenantId: string, reason: string) {
    if (actor.role !== 'SUPER_ADMIN') throw new ForbiddenException('Only the Super Admin can do that');
    await this.access.open(actor, tenantId);
    await this.log(this.prisma.platform, actor, tenantId, VISIT, null, { reason, hours: VISIT_HOURS });
  }

  // ---------------------------------------------------------------- the tree

  async create(actor: Actor, dto: CreateTenantDto) {
    this.checkSlug(dto.slug);
    const preset = PRESETS.find(({ name }) => name === dto.preset);
    if (dto.preset && !preset) throw new BadRequestException('There is no such preset');
    const created = await this.change(async (db) => {
      let parentPath = '/';
      if (dto.parentId) {
        const access = await this.access.open(actor, dto.parentId, db);
        access.require('tenants', 'CHANGE');
        if (statusOf(access.chain) === 'CLOSED') throw new BadRequestException('The tenant above is closed');
        if (!access.isSuperAdmin) await this.checkRoom(access, db);
        parentPath = access.tenant.path;
      } else if (actor.role !== 'SUPER_ADMIN') {
        throw new ForbiddenException('Only the Super Admin can create a tenant at the top');
      }
      const id = randomUUID();
      const tenant = await this.unique('This sub-domain is already taken', () =>
        db.tenant.create({
          data: { id, parentId: dto.parentId ?? null, path: `${parentPath}${id}/`, name: dto.name, slug: dto.slug, createdBy: actor.id },
        }),
      );
      if (preset) await this.settings.saveTenant(db, id, this.settings.check(preset.values, AREA_GROUPS));
      await this.log(db, actor, id, 'TENANT_CREATED', null, { name: dto.name, slug: dto.slug, parentId: dto.parentId ?? null, ...(preset && { preset: preset.name }) });
      return { id: tenant.id };
    });
    await this.settings.changed();
    return created;
  }

  /** Every tenant above has its own limits for the whole branch below it. */
  private async checkRoom(access: Access, db: Db) {
    for (const [index, above] of access.chain.entries()) {
      const { maxTenants, maxLevels } = permissionOf(access.chain.slice(0, index + 1), 'tenants').limits;
      if (typeof maxLevels === 'number' && access.chain.length - index > maxLevels) {
        throw new ForbiddenException(`No more levels are allowed here (limit: ${maxLevels})`);
      }
      if (typeof maxTenants === 'number') {
        const below = await db.tenant.count({ where: { path: { startsWith: above.path }, id: { not: above.id } } });
        if (below >= maxTenants) throw new ForbiddenException(`No more tenants are allowed here (limit: ${maxTenants})`);
      }
    }
  }

  /** Moves a tenant with everything below it. What it may do then follows from its new place. */
  async move(actor: Actor, tenantId: string, parentId: string | null) {
    if (actor.role !== 'SUPER_ADMIN') throw new ForbiddenException('Only the Super Admin can move a tenant');
    await this.change(async (db) => {
      this.checkNotMain(tenantId);
      const { tenant } = await this.access.open(actor, tenantId, db);
      const parent = parentId ? (await this.access.open(actor, parentId, db)).tenant : null;
      if (parent?.path.startsWith(tenant.path)) throw new BadRequestException('A tenant cannot be moved below itself');
      const path = `${parent?.path ?? '/'}${tenant.id}/`;
      await db.$executeRaw`
        UPDATE tenants SET path = ${path} || substr(path, ${tenant.path.length + 1}::int)
        WHERE left(path, ${tenant.path.length}::int) = ${tenant.path}`;
      await db.tenant.update({ where: { id: tenant.id }, data: { parentId } });
      await this.log(db, actor, tenant.id, 'TENANT_MOVED', { parentId: tenant.parentId }, { parentId });
    });
    await this.settings.changed();
  }

  async setStatus(actor: Actor, tenantId: string, status: TenantStatus) {
    await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      access.requireFromAbove();
      const { tenant } = access;
      if (tenant.status === status) return;
      this.checkNotMain(tenantId);
      if (status === 'PREPARING') throw new BadRequestException('A tenant cannot go back to being prepared; pause it instead');
      if (tenant.status === 'CLOSED' && !access.isSuperAdmin) throw new ForbiddenException('Only the Super Admin can open a closed tenant again');
      if (status === 'LIVE') {
        const missing = this.missingToGoLive(
          await db.tenant.findUniqueOrThrow({ where: { id: tenantId }, include: { members: { include: { user: { select: { status: true } } } } } }),
        );
        if (missing.length) throw new BadRequestException(`Still missing: ${missing.join(', ')}`);
      }
      await db.tenant.update({ where: { id: tenantId }, data: { status } });
      await this.log(db, actor, tenantId, 'TENANT_STATUS', { status: tenant.status }, { status });
    });
  }

  private missingToGoLive(tenant: Tenant & { members: Array<{ role: TenantRole; user: { status: string } }> }): string[] {
    const company = tenant.company as Record<string, unknown>;
    return [
      !tenant.members.some(({ role, user }) => role === 'OWNER' && user.status === 'ACTIVE') && 'an Owner',
      !company.legalName && 'the legal name',
      !company.address && 'the address of the company',
      !company.contactEmail && 'a contact email',
      !company.law && 'whose law applies',
      tenant.countries.length === 0 && 'a country',
    ].filter((item): item is string => Boolean(item));
  }

  // ---------------------------------------------------------------- details

  /** Changes at once, or leaves a proposal where only that is allowed. */
  async update(actor: Actor, tenantId: string, dto: Changes) {
    const result = await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      const changes = this.readChanges(access, dto);
      const areas = this.areasOf(changes);
      if (!areas.length) throw new BadRequestException('Nothing to change');
      for (const area of areas) access.require(area, 'PROPOSE');

      if (areas.every((area) => access.can(area).level === 'CHANGE')) {
        await this.apply(db, actor, access.tenant, changes);
        return { proposed: false };
      }
      await db.tenantProposal.create({ data: { tenantId, changes: changes as Prisma.InputJsonValue, proposedBy: actor.id } });
      await this.log(db, actor, tenantId, 'TENANT_CHANGE_PROPOSED', null, this.forLog(changes));
      return { proposed: true };
    });
    if (!result.proposed) await this.settings.changed();
    return result;
  }

  /** The brand, legal texts and rules that this person may see. */
  async listSettings(actor: Actor, tenantId: string) {
    const access = await this.access.open(actor, tenantId);
    return this.settings.describeAreas(tenantId, AREA_GROUPS.filter(({ area }) => access.can(area!).level !== 'HIDDEN'));
  }

  /** Its own words in one language, and those of the platform that count without them. */
  async listTexts(actor: Actor, tenantId: string, language: string) {
    const access = await this.access.open(actor, tenantId);
    access.require('languages', 'VIEW');
    this.requireLanguage(language);
    return this.settings.textsOf(tenantId, language);
  }

  /** Which version of the terms and the privacy policy counts, and how many people have accepted it. */
  async listConsents(actor: Actor, tenantId: string) {
    const access = await this.access.open(actor, tenantId);
    access.require('legal', 'VIEW');
    return this.sites.run(tenantId, async () => {
      const people: Prisma.UserWhereInput = { role: { in: ['USER', 'CONSULTANT'] }, status: 'ACTIVE', deletedAt: null };
      const total = await this.prisma.user.count({ where: people });
      return Promise.all(
        CONSENT_PAGES.map(async (page) => ({
          page,
          version: this.settings.legalText(page).version,
          askedAt: this.settings.consentRequest(page)?.createdAt ?? null,
          people: total,
          accepted: await this.prisma.user.count({ where: { ...people, consents: { some: this.consents.accepted(page) } } }),
        })),
      );
    });
  }

  /** From now on, whoever has not accepted the text of now has to do that before they start something new. */
  async askForConsent(actor: Actor, tenantId: string, page: string, isAsking: boolean) {
    if (!CONSENT_PAGES.includes(page as ConsentPage)) throw new NotFoundException('There is no such text to accept');
    const version = isAsking ? await this.sites.run(tenantId, async () => this.settings.legalText(page as ConsentPage).version) : null;
    await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      access.require('legal', 'CHANGE');
      await db.tenantConsentRequest.create({ data: { tenantId, page, version } });
      await this.log(db, actor, tenantId, isAsking ? 'TENANT_CONSENT_ASKED' : 'TENANT_CONSENT_STOPPED', null, { page, ...(version && { version }) });
    });
    await this.settings.changed();
  }

  /** Every message, with its words in one language: its own, the platform's and those of the code. */
  async listMessages(actor: Actor, tenantId: string, language: string) {
    const access = await this.access.open(actor, tenantId);
    access.require('messages', 'VIEW');
    this.requireLanguage(language);
    return { ...this.messages.describe(language), ...(await this.settings.textsOf(tenantId, language, true)) };
  }

  /** How a message looks with texts that may not be saved yet. */
  async previewMessage(actor: Actor, tenantId: string, id: string, { language, texts = {} }: PreviewMessageDto) {
    const access = await this.access.open(actor, tenantId);
    access.require('messages', 'VIEW');
    return this.exampleOf(tenantId, id, language, texts);
  }

  /** Only to the own address, so that nobody else can be written to like this. */
  async testMessage(actor: Actor, tenantId: string, id: string, { language, texts = {} }: PreviewMessageDto) {
    const access = await this.access.open(actor, tenantId);
    access.require('messages', 'PROPOSE');
    const message = await this.exampleOf(tenantId, id, language, texts);
    const { email } = await this.prisma.platform.user.findUniqueOrThrow({ where: { id: actor.id }, select: { email: true } });
    const result = await this.sites.run(tenantId, async () => {
      if (!this.mailer.isConfigured()) throw new BadRequestException('No email service is set up for this tenant yet');
      return this.mailer.send(email, message.subject, message.plain, {}, { html: message.html });
    });
    if (!result.ok) throw new BadRequestException('The email service did not take the message. Check its key and the sender address');
    return { sentTo: email };
  }

  private async exampleOf(tenantId: string, id: string, language: string, texts: Record<string, string>) {
    if (!isMessage(id)) throw new NotFoundException('There is no such message');
    this.requireLanguage(language);
    if (!Object.keys(texts).every(isMessageKey)) throw new BadRequestException('Only the words of messages can be tried out');
    this.settings.checkTexts({ [language]: texts });
    const reader = { firstName: COMMON_VALUES.firstName, language, timeZone: 'UTC' };
    const values = { ...messageOf(id).values, appointmentId: 'example' };
    const link = messageOf(id).button?.opens === '{link}';
    const message = await this.sites.run(tenantId, () => this.messages.write(id, { ...values, ...(link && { link: '/' }) }, reader, texts));
    return { ...message, plain: MessageWriter.plain(message) };
  }

  private requireLanguage(language: string) {
    if (!LANGUAGES.includes(language)) throw new NotFoundException('There is no such language');
  }

  /** Checked for viruses and stored like a profile picture. It is shown once a setting with it is saved. */
  async addPicture(actor: Actor, tenantId: string, file: Buffer) {
    const access = await this.access.open(actor, tenantId);
    if (!PICTURE_AREAS.some((area) => isAtLeast(access.can(area).level, 'PROPOSE'))) throw new ForbiddenException('You may not change pictures here');
    return { path: await this.documents.storeAvatar(actor.id, file) };
  }

  async decide(actor: Actor, tenantId: string, proposalId: string, approve: boolean) {
    await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      access.requireFromAbove();
      const proposal = await db.tenantProposal.findFirst({ where: { id: proposalId, tenantId, status: 'WAITING' } });
      if (!proposal) throw new NotFoundException('This proposal is no longer waiting');
      if (proposal.proposedBy === actor.id) throw new ForbiddenException('Somebody else has to approve your proposal');
      const changes = proposal.changes as Changes;
      await db.tenantProposal.update({
        where: { id: proposal.id },
        data: { status: approve ? 'APPROVED' : 'REJECTED', decidedBy: actor.id, decidedAt: new Date() },
      });
      // Checked again: the limits may have changed while it waited.
      if (approve) await this.apply(db, actor, access.tenant, this.readChanges(access, changes), proposal.proposedBy);
      else await this.log(db, actor, tenantId, 'TENANT_CHANGE_REJECTED', null, this.forLog(changes));
    });
    if (approve) await this.settings.changed();
  }

  private settingChanges({ settings }: Changes) {
    return this.settings.check(settings ?? {}, AREA_GROUPS);
  }

  /** The words of a message are not those of the website. */
  private areasOfTexts(texts: Changes['texts']): AreaId[] {
    if (!texts) return [];
    const keys = Object.values(this.settings.checkTexts(texts)).flatMap((changes) => Object.keys(changes));
    const areas: AreaId[] = [...(keys.some(isMessageKey) ? (['messages'] as const) : []), ...(keys.some((key) => !isMessageKey(key)) ? (['languages'] as const) : [])];
    return areas.length ? areas : ['languages'];
  }

  /** For whoever approves them. */
  private readableTexts(texts: NonNullable<Changes['texts']>) {
    const name = (key: string) => (isMessageKey(key) ? describeMessageKey(key) : key);
    return Object.fromEntries(Object.entries(texts).map(([language, lines]) => [language, Object.fromEntries(Object.entries(lines).map(([key, text]) => [name(key), text]))]));
  }

  private areasOf(changes: Changes): AreaId[] {
    const { name, company, countries, texts } = changes;
    const areas = this.settingChanges(changes).map(({ setting }) => groupOf(setting).area!);
    return [...new Set([...(name !== undefined || company ? (['company'] as const) : []), ...(countries ? (['countries'] as const) : []), ...this.areasOfTexts(texts), ...areas])];
  }

  /** As the history shows it: with labels, and without long texts. */
  private forLog(changes: Changes) {
    const { settings: _settings, texts, ...rest } = changes;
    return { ...rest, ...(texts && this.settings.textsToLog(texts)), ...Object.fromEntries(this.settingChanges(changes).map(({ setting, value }) => [setting.label, this.settings.toLog(setting, value)])) };
  }

  private readChanges(access: Access, { name, company, countries, settings, texts }: Changes): Changes {
    if (countries) {
      const wrong = countries.filter((code) => !isCountry(code));
      if (wrong.length) throw new BadRequestException(`Not a country code: ${wrong.join(', ')}`);
      // Binding for everybody: a site never works outside its limit, so a Super Admin changes the limit first.
      const { allowed } = permissionOf(access.chain, 'countries').limits;
      const outside = Array.isArray(allowed) ? countries.filter((code) => !allowed.includes(code)) : [];
      if (outside.length) throw new ForbiddenException(`Not allowed for this tenant: ${outside.join(', ')}`);
    }
    const checked = this.settingChanges({ settings });
    this.settings.checkSignIn(access.tenant.id, checked);
    const { maxCommission } = access.isSuperAdmin ? ({} as Limits) : permissionOf(access.chain, 'rules').limits;
    const commission = checked.find(({ setting }) => setting.key === 'payment.platform_fee_percentage')?.value;
    if (typeof maxCommission === 'number' && typeof commission === 'number' && commission > maxCommission) {
      throw new ForbiddenException(`The commission can be at most ${maxCommission} percent here`);
    }
    const { maxFields } = access.isSuperAdmin ? ({} as Limits) : permissionOf(access.chain, 'fields').limits;
    const fields = checked.find(({ setting }) => setting.key === 'fields.list')?.value as Field[] | null | undefined;
    if (typeof maxFields === 'number' && fields && fields.filter(isOn).length > maxFields) {
      throw new ForbiddenException(`At most ${maxFields} fields can be switched on here`);
    }
    const { allowed: allowedCurrencies } = permissionOf(access.chain, 'currencies').limits;
    const currencies = checked.find(({ setting }) => setting.key === 'currencies.list')?.value as Currency[] | null | undefined;
    if (Array.isArray(allowedCurrencies) && currencies) {
      const outside = currencies.filter((currency) => isOn(currency) && !allowedCurrencies.includes(currency.code)).map(({ code }) => code);
      if (outside.length) throw new ForbiddenException(`Not allowed for this tenant: ${outside.join(', ')}`);
    }
    const { allowed: allowedLanguages } = permissionOf(access.chain, 'languages').limits;
    const languages = checked.find(({ setting }) => setting.key === 'languages.list')?.value as Language[] | null | undefined;
    if (Array.isArray(allowedLanguages) && languages) {
      const outside = languages.filter((language) => isOn(language) && !allowedLanguages.includes(language.code)).map(({ code }) => code);
      if (outside.length) throw new ForbiddenException(`Not allowed for this tenant: ${outside.join(', ')}`);
    }
    const given = company && Object.fromEntries(Object.entries(company).filter(([, value]) => value !== undefined));
    return {
      ...(name !== undefined && { name }),
      ...(given && Object.keys(given).length && { company: given }),
      ...(countries && { countries: [...new Set(countries)].sort() }),
      ...(checked.length && { settings: Object.fromEntries(checked.map(({ setting, value }) => [setting.key, value])) }),
      ...(texts && Object.keys(texts).length && { texts: this.settings.checkTexts(texts) }),
    };
  }

  private async apply(db: Db, actor: Actor, tenant: Tenant, changes: Changes, proposedBy?: string) {
    const before = tenant.company as Record<string, unknown>;
    const { settings: _settings, texts, ...details } = changes;
    const settings = this.settingChanges(changes);
    const saved = settings.length ? await this.settings.savedForLog(db, tenant.id, settings) : new Map<string, unknown>();
    const old = {
      ...(texts && (await this.settings.savedTextsForLog(db, tenant.id, texts))),
      ...Object.fromEntries(settings.map(({ setting: { key, label } }) => [label, saved.get(key) ?? null])),
      ...(changes.name !== undefined && { name: tenant.name }),
      ...(changes.company && { company: Object.fromEntries(Object.keys(changes.company).map((key) => [key, before[key] ?? null])) }),
      ...(changes.countries && { countries: tenant.countries }),
    };
    await db.tenant.update({
      where: { id: tenant.id },
      data: { ...details, ...(changes.company && { company: { ...before, ...changes.company } as Prisma.InputJsonValue }) } as Prisma.TenantUpdateInput,
    });
    await this.settings.saveTenant(db, tenant.id, settings);
    if (texts) await this.settings.saveTexts(db, tenant.id, texts);
    await this.log(db, actor, tenant.id, 'TENANT_CHANGED', old, { ...this.forLog(changes), ...(proposedBy && { proposedBy }) });
  }

  // ---------------------------------------------------------------- permissions

  async setPermission(actor: Actor, tenantId: string, areaId: string, dto: SetPermissionDto) {
    const area = this.areaOrFail(areaId, dto.level);
    const read = readLimits(area, dto.limits ?? {});
    if ('error' in read) throw new BadRequestException(read.error);

    await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      access.requireFromAbove();
      const where = { tenantId_area: { tenantId, area: areaId } };
      const old = await db.tenantPermission.findUnique({ where });
      const wanted = { level: dto.level, limits: read.limits, canDelegate: dto.canDelegate ?? false };
      if (!access.isSuperAdmin) {
        if (old?.isLocked) throw new ForbiddenException('The Super Admin has locked this permission');
        if (dto.isLocked) throw new ForbiddenException('Only the Super Admin can lock a permission');
        const reason = reasonAgainst(area, wanted, access.mayGive(areaId as AreaId));
        if (reason) throw new ForbiddenException(reason);
      }
      const data = { ...wanted, isLocked: dto.isLocked ?? false };
      await db.tenantPermission.upsert({ where, create: { tenantId, area: areaId, ...data }, update: data });
      await this.log(
        db,
        actor,
        tenantId,
        'TENANT_PERMISSION',
        { area: areaId, level: old?.level ?? 'HIDDEN', limits: old?.limits ?? {}, canDelegate: old?.canDelegate ?? false, isLocked: old?.isLocked ?? false },
        { area: areaId, ...data },
      );
    });
    // It may have been about the platform's service keys.
    await this.settings.changed();
  }

  async setMemberPermission(actor: Actor, tenantId: string, memberId: string, areaId: string, level: SetPermissionDto['level']) {
    const area = this.areaOrFail(areaId, level);
    await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      const member = await db.tenantMember.findFirst({ where: { id: memberId, tenantId } });
      if (!member) throw new NotFoundException('This person does not belong to the tenant');
      if (member.role === 'OWNER') throw new BadRequestException('An Owner always has everything the tenant may do');
      if (member.userId === actor.id) throw new ForbiddenException('You cannot change your own permissions');
      const reason = reasonAgainst(area, { ...NOTHING, level }, access.mayGiveToAdmins(areaId as AreaId));
      if (reason) throw new ForbiddenException(reason);
      const where = { memberId_area: { memberId, area: areaId } };
      const old = await db.tenantMemberPermission.findUnique({ where });
      await db.tenantMemberPermission.upsert({ where, create: { memberId, area: areaId, level }, update: { level } });
      await this.log(db, actor, tenantId, 'TENANT_ADMIN_PERMISSION', { area: areaId, level: old?.level ?? 'HIDDEN' }, { area: areaId, level, userId: member.userId });
    });
  }

  private areaOrFail(id: string, level: SetPermissionDto['level']): Area {
    const area = findArea(id);
    if (!area) throw new BadRequestException(`There is no area "${id}"`);
    if (!area.levels.includes(level)) throw new BadRequestException(`"${area.label}" cannot be set to ${level}`);
    return area;
  }

  // ---------------------------------------------------------------- people

  /** Answers the same whether or not the address has an account here. */
  async invite(actor: Actor, tenantId: string, { email, role }: InviteDto) {
    const tenant = await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      this.requirePeople(access, role);
      const isMember = await db.tenantMember.findFirst({ where: { tenantId, user: { email } } });
      if (isMember) throw new ConflictException('This person already belongs to the tenant');
      const data = { role, invitedBy: actor.id, expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000) };
      const where = { tenantId_email: { tenantId, email } };
      const old = await db.tenantInvitation.findUnique({ where });
      if (old?.role === 'OWNER') this.requirePeople(access, 'OWNER');
      await db.tenantInvitation.upsert({ where, create: { tenantId, email, ...data }, update: data });
      await this.log(db, actor, tenantId, 'TENANT_INVITED', null, { email: maskEmail(email), role });
      return access.tenant;
    });

    const user = await this.prisma.platform.user.findFirst({ where: { email, tenantId: MAIN_TENANT_ID }, select: { id: true } });
    if (user) {
      const text = `You are invited to manage "${tenant.name}". Open Tenants to answer.`;
      this.notifications
        .queueNotification(user.id, 'TENANT_INVITATION', 'Invitation', text, { link: '/tenants' }, ['in_app'])
        .catch((error: Error) => this.logger.error(`An invitation notice could not be queued: ${error.message}`));
    }
    if (!this.mailer.isConfigured()) return { emailed: false };
    const site = this.config.get<string>('app.frontendUrl') || 'http://localhost:3000';
    const result = await this.mailer.send(
      email,
      `Invitation to manage ${tenant.name}`,
      `You are invited to manage "${tenant.name}" as ${role === 'OWNER' ? 'an Owner' : 'an Admin'}.\n\n` +
        `Sign in or register with this email address, then accept the invitation here:\n${site}/tenants\n\n` +
        `It is valid for ${INVITATION_DAYS} days. If you did not expect this, you can ignore it.`,
      {},
    );
    if (!result.ok) this.logger.error(`An invitation could not be emailed: ${result.error}`);
    return { emailed: result.ok };
  }

  async withdrawInvitation(actor: Actor, tenantId: string, invitationId: string) {
    await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      const invitation = await db.tenantInvitation.findFirst({ where: { id: invitationId, tenantId } });
      if (!invitation) throw new NotFoundException('Invitation not found');
      this.requirePeople(access, invitation.role);
      await db.tenantInvitation.delete({ where: { id: invitation.id } });
      await this.log(db, actor, tenantId, 'TENANT_INVITATION_WITHDRAWN', { email: maskEmail(invitation.email), role: invitation.role }, null);
    });
  }

  async myInvitations(actor: Actor) {
    const invitations = await this.prisma.platform.tenantInvitation.findMany({
      where: { email: actor.email.toLowerCase(), expiresAt: { gt: new Date() } },
      include: { tenant: { select: { name: true } } },
    });
    return { items: invitations.map(({ id, role, expiresAt, tenant }) => ({ id, role, expiresAt, tenant: tenant.name })) };
  }

  /** The email address must be confirmed: it is the only proof that the invitation is theirs. */
  async answerInvitation(actor: Actor, invitationId: string, accept: boolean) {
    await this.change(async (db) => {
      const user = await db.user.findUniqueOrThrow({ where: { id: actor.id }, select: { email: true, emailVerifiedAt: true } });
      const invitation = await db.tenantInvitation.findFirst({
        where: { id: invitationId, email: user.email.toLowerCase(), expiresAt: { gt: new Date() } },
      });
      if (!invitation) throw new NotFoundException('This invitation is no longer valid');
      if (!user.emailVerifiedAt) throw new ForbiddenException('Confirm your email address first');
      const { tenantId, role } = invitation;
      if (accept) {
        await db.tenantMember.upsert({
          where: { tenantId_userId: { tenantId, userId: actor.id } },
          create: { tenantId, userId: actor.id, role },
          update: { role },
        });
      }
      await db.tenantInvitation.delete({ where: { id: invitation.id } });
      await this.log(db, actor, tenantId, accept ? 'TENANT_JOINED' : 'TENANT_INVITATION_DECLINED', null, { role });
    });
  }

  async removeMember(actor: Actor, tenantId: string, memberId: string) {
    await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      const member = await db.tenantMember.findFirst({ where: { id: memberId, tenantId } });
      if (!member) throw new NotFoundException('This person does not belong to the tenant');
      this.requirePeople(access, member.role);
      if (member.role === 'OWNER' && !['PREPARING', 'CLOSED'].includes(access.tenant.status)) {
        const others = await db.tenantMember.count({ where: { tenantId, role: 'OWNER', id: { not: memberId }, user: { status: 'ACTIVE' } } });
        if (!others) throw new BadRequestException('A tenant needs an Owner. Add another one first');
      }
      await db.tenantMember.delete({ where: { id: memberId } });
      await this.log(db, actor, tenantId, 'TENANT_MEMBER_REMOVED', { userId: member.userId, role: member.role }, null);
    });
  }

  /** Owners are chosen from above; the tenant itself looks after its Admins. */
  private requirePeople(access: Access, role: TenantRole) {
    if (role === 'OWNER') access.requireFromAbove();
    else access.require('staff', 'CHANGE');
  }

  // ---------------------------------------------------------------- addresses

  async setSlug(actor: Actor, tenantId: string, slug: string) {
    this.checkNotMain(tenantId);
    this.checkSlug(slug);
    await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      access.require('addresses', 'CHANGE');
      await this.unique('This sub-domain is already taken', () => db.tenant.update({ where: { id: tenantId }, data: { slug } }));
      await this.log(db, actor, tenantId, 'TENANT_ADDRESS', { slug: access.tenant.slug }, { slug });
    });
  }

  async addDomain(actor: Actor, tenantId: string, host: string) {
    await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      access.require('addresses', 'CHANGE');
      const { maxDomains } = access.can('addresses').limits;
      if (typeof maxDomains === 'number' && (await db.tenantDomain.count({ where: { tenantId } })) >= maxDomains) {
        throw new ForbiddenException(`No more domains are allowed here (limit: ${maxDomains})`);
      }
      await this.unique('This domain is already on the list', () =>
        db.tenantDomain.create({ data: { tenantId, host, proof: randomBytes(24).toString('hex') } }),
      );
      await this.log(db, actor, tenantId, 'TENANT_DOMAIN_ADDED', null, { host });
    });
  }

  async verifyDomain(actor: Actor, tenantId: string, domainId: string) {
    const access = await this.access.open(actor, tenantId);
    access.require('addresses', 'CHANGE');
    const domain = await this.prisma.platform.tenantDomain.findFirst({ where: { id: domainId, tenantId } });
    if (!domain) throw new NotFoundException('Domain not found');
    if (domain.verifiedAt) return;

    const records = await this.readTxt(`${DNS_NAME}.${domain.host}`);
    if (!records.includes(domain.proof)) {
      throw new BadRequestException('The DNS entry was not found yet. New entries can take up to a day to appear');
    }
    await this.change(async (db) => {
      await this.unique('This domain already belongs to another tenant', () =>
        db.tenantDomain.update({ where: { id: domain.id }, data: { verifiedHost: domain.host, verifiedAt: new Date() } }),
      );
      await this.log(db, actor, tenantId, 'TENANT_DOMAIN_VERIFIED', null, { host: domain.host });
    });
  }

  /** null: the sub-domain. */
  async setMainAddress(actor: Actor, tenantId: string, domainId: string | null) {
    this.checkNotMain(tenantId);
    await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      access.require('addresses', 'CHANGE');
      const domain = domainId ? await db.tenantDomain.findFirst({ where: { id: domainId, tenantId } }) : null;
      if (domainId && !domain) throw new NotFoundException('Domain not found');
      if (domain && !domain.verifiedAt) throw new BadRequestException('Confirm the domain first');
      await db.tenantDomain.updateMany({ where: { tenantId }, data: { isMain: false } });
      if (domain) await db.tenantDomain.update({ where: { id: domain.id }, data: { isMain: true } });
      await this.log(db, actor, tenantId, 'TENANT_MAIN_ADDRESS', null, { host: domain ? domain.host : this.sites.hostOf(access.tenant.slug) });
    });
  }

  async removeDomain(actor: Actor, tenantId: string, domainId: string) {
    await this.change(async (db) => {
      const access = await this.access.open(actor, tenantId, db);
      access.require('addresses', 'CHANGE');
      const domain = await db.tenantDomain.findFirst({ where: { id: domainId, tenantId } });
      if (!domain) throw new NotFoundException('Domain not found');
      await db.tenantDomain.delete({ where: { id: domain.id } });
      await this.log(db, actor, tenantId, 'TENANT_DOMAIN_REMOVED', { host: domain.host }, null);
    });
  }

  /** On its own, so that tests need no DNS. */
  protected async readTxt(name: string): Promise<string[]> {
    try {
      const resolver = new Resolver({ timeout: 3000, tries: 2 });
      return (await resolver.resolveTxt(name)).map((parts) => parts.join(''));
    } catch {
      return [];
    }
  }

  private checkSlug(slug: string) {
    if (RESERVED_SLUGS.has(slug)) throw new BadRequestException('This sub-domain is reserved');
  }

  // ---------------------------------------------------------------- shared

  private checkNotMain(tenantId: string) {
    if (tenantId === MAIN_TENANT_ID) throw new BadRequestException('The main platform always stays open, at the top and at its address');
  }

  /** One change at a time, with its rights read and its history written in the same step. */
  change<T>(run: (db: Db) => Promise<T>): Promise<T> {
    return this.prisma.platform.$transaction(async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(${TREE_LOCK}::bigint)`;
      return run(db);
    });
  }

  private async unique<T>(message: string, write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException(message);
      throw error;
    }
  }

  log(db: Db, actor: Actor, tenantId: string, action: string, oldValues: object | null, newValues: object | null) {
    return db.auditLog.create({
      data: {
        userId: actor.id,
        action,
        entityType: 'Tenant',
        entityId: tenantId,
        oldValues: (oldValues ?? undefined) as Prisma.InputJsonValue | undefined,
        newValues: (newValues ?? undefined) as Prisma.InputJsonValue | undefined,
        // For the platform, not for the tenant's own activity log: it names people above.
        tenantId: null,
      },
    });
  }
}
