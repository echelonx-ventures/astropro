import { currentTenantId, MAIN_TENANT_ID } from '../../database/tenant-scope';
import {
  BadRequestException, Body, CanActivate, Controller, Delete, ExecutionContext, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  AddDomainDto, ChangeServicesDto, CreateTenantDto, DecideDto, InviteDto, MoveTenantDto, PreviewMessageDto, SetMainAddressDto, SetMemberPermissionDto, SetPermissionDto, SetSlugDto, SetStatusDto, UpdateTenantDto, VisitDto,
} from './dto';
import { PRESETS } from '../platform-settings/starter-data';
import { MAX_AVATAR_BYTES } from '../users/users.controller';
import type { Actor } from './tenant-access.service';
import { TenantServicesService } from './tenant-services.service';
import { TenantsService } from './tenants.service';

/** Tenants are managed at the platform's own address, with an account from there. */
@Injectable()
export class MainSiteGuard implements CanActivate {
  canActivate(): boolean {
    if (currentTenantId() === MAIN_TENANT_ID) return true;
    throw new NotFoundException();
  }
}

/** Whoever manages a platform can do harm with a stolen password alone. */
@Injectable()
export class TwoFactorGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.switchToHttp().getRequest().user?.twoFactorEnabled) return true;
    throw new ForbiddenException('Turn on two-factor authentication in your settings to manage a platform');
  }
}

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

/** Answering an invitation comes before two-factor is needed. */
@ApiTags('tenants')
@ApiBearerAuth()
@UseGuards(MainSiteGuard)
@Controller('tenant-invitations')
export class TenantInvitationsController {
  constructor(private readonly tenants: TenantsService) {}

  @Get()
  @ApiOperation({ summary: 'Invitations for my email address' })
  list(@CurrentUser() user: Actor) {
    return this.tenants.myInvitations(user);
  }

  @Post(':id/answer')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept or decline an invitation' })
  async answer(@CurrentUser() user: Actor, @Id() id: string, @Body() { approve }: DecideDto) {
    await this.tenants.answerInvitation(user, id, approve);
    return { ok: true };
  }
}

/** What each person may see and do here is decided in TenantAccessService. */
@ApiTags('tenants')
@ApiBearerAuth()
@UseGuards(MainSiteGuard, TwoFactorGuard)
@Controller('tenants')
export class TenantsController {
  constructor(
    private readonly tenants: TenantsService,
    private readonly services: TenantServicesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Tenants I can see' })
  list(@CurrentUser() user: Actor) {
    return this.tenants.list(user);
  }

  @Post()
  @ApiOperation({ summary: 'Create a tenant, at the top or below another one' })
  create(@CurrentUser() user: Actor, @Body() dto: CreateTenantDto) {
    return this.tenants.create(user, dto);
  }

  @Get('presets')
  @ApiOperation({ summary: 'What a new tenant can start with' })
  presets() {
    return PRESETS.map(({ name }) => name);
  }

  @Get(':id')
  @ApiOperation({ summary: 'A tenant, as far as I may see it' })
  get(@CurrentUser() user: Actor, @Id() id: string) {
    return this.tenants.get(user, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change details, or propose the change' })
  update(@CurrentUser() user: Actor, @Id() id: string, @Body() dto: UpdateTenantDto) {
    return this.tenants.update(user, id, dto);
  }

  @Get(':id/history')
  @ApiOperation({ summary: 'Who changed what' })
  history(@CurrentUser() user: Actor, @Id() id: string, @Query('page') page?: string) {
    return this.tenants.history(user, id, Math.min(Math.max(Math.trunc(Number(page)) || 1, 1), 10_000));
  }

  @Get(':id/totals')
  @ApiOperation({ summary: 'Totals of a tenant and the ones below it' })
  totals(@CurrentUser() user: Actor, @Id() id: string) {
    return this.tenants.totals(user, id);
  }

  @Post(':id/visits')
  @HttpCode(200)
  @ApiOperation({ summary: 'Open the data of a tenant, with a reason (Super Admin)' })
  async visit(@CurrentUser() user: Actor, @Id() id: string, @Body() { reason }: VisitDto) {
    await this.tenants.visit(user, id, reason);
    return { ok: true };
  }

  @Put(':id/status')
  @ApiOperation({ summary: 'Go live, pause or close, with everything below' })
  async setStatus(@CurrentUser() user: Actor, @Id() id: string, @Body() { status }: SetStatusDto) {
    await this.tenants.setStatus(user, id, status);
    return { ok: true };
  }

  @Put(':id/parent')
  @ApiOperation({ summary: 'Move a branch (Super Admin)' })
  async move(@CurrentUser() user: Actor, @Id() id: string, @Body() { parentId }: MoveTenantDto) {
    await this.tenants.move(user, id, parentId ?? null);
    return { ok: true };
  }

  @Put(':id/permissions/:area')
  @ApiOperation({ summary: 'What the tenant may do in one area' })
  async setPermission(@CurrentUser() user: Actor, @Id() id: string, @Param('area') area: string, @Body() dto: SetPermissionDto) {
    await this.tenants.setPermission(user, id, area, dto);
    return { ok: true };
  }

  @Post(':id/proposals/:proposalId')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve or reject a proposed change' })
  async decide(@CurrentUser() user: Actor, @Id() id: string, @Id('proposalId') proposalId: string, @Body() { approve }: DecideDto) {
    await this.tenants.decide(user, id, proposalId, approve);
    return { ok: true };
  }

  @Post(':id/invitations')
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Invite an Owner or Admin' })
  invite(@CurrentUser() user: Actor, @Id() id: string, @Body() dto: InviteDto) {
    return this.tenants.invite(user, id, dto);
  }

  @Delete(':id/invitations/:invitationId')
  @ApiOperation({ summary: 'Withdraw an invitation' })
  async withdraw(@CurrentUser() user: Actor, @Id() id: string, @Id('invitationId') invitationId: string) {
    await this.tenants.withdrawInvitation(user, id, invitationId);
    return { ok: true };
  }

  @Delete(':id/members/:memberId')
  @ApiOperation({ summary: 'Remove somebody from the tenant' })
  async removeMember(@CurrentUser() user: Actor, @Id() id: string, @Id('memberId') memberId: string) {
    await this.tenants.removeMember(user, id, memberId);
    return { ok: true };
  }

  @Put(':id/members/:memberId/permissions/:area')
  @ApiOperation({ summary: 'What an Admin of the tenant may do in one area' })
  async setMemberPermission(
    @CurrentUser() user: Actor, @Id() id: string, @Id('memberId') memberId: string, @Param('area') area: string, @Body() { level }: SetMemberPermissionDto,
  ) {
    await this.tenants.setMemberPermission(user, id, memberId, area, level);
    return { ok: true };
  }

  @Put(':id/slug')
  @ApiOperation({ summary: 'Change the sub-domain' })
  async setSlug(@CurrentUser() user: Actor, @Id() id: string, @Body() { slug }: SetSlugDto) {
    await this.tenants.setSlug(user, id, slug);
    return { ok: true };
  }

  @Put(':id/main-address')
  @ApiOperation({ summary: 'Choose the address that links in messages use' })
  async setMainAddress(@CurrentUser() user: Actor, @Id() id: string, @Body() { domainId }: SetMainAddressDto) {
    await this.tenants.setMainAddress(user, id, domainId ?? null);
    return { ok: true };
  }

  @Get(':id/settings')
  @ApiOperation({ summary: 'Its brand, legal texts and rules; PATCH the tenant with "settings" to change them' })
  settings(@CurrentUser() user: Actor, @Id() id: string) {
    return this.tenants.listSettings(user, id);
  }

  @Get(':id/texts/:language')
  @ApiOperation({ summary: 'Its own texts in one language; PATCH the tenant with "texts" to change them' })
  texts(@CurrentUser() user: Actor, @Id() id: string, @Param('language') language: string) {
    return this.tenants.listTexts(user, id, language);
  }

  @Get(':id/consents')
  @ApiOperation({ summary: 'How many people have accepted the terms and the privacy policy of now' })
  consents(@CurrentUser() user: Actor, @Id() id: string) {
    return this.tenants.listConsents(user, id);
  }

  @Post(':id/consents/:page/ask')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ask everybody who has not accepted the text of now' })
  async askForConsent(@CurrentUser() user: Actor, @Id() id: string, @Param('page') page: string) {
    await this.tenants.askForConsent(user, id, page, true);
    return this.tenants.listConsents(user, id);
  }

  @Post(':id/consents/:page/stop')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stop asking' })
  async stopAskingForConsent(@CurrentUser() user: Actor, @Id() id: string, @Param('page') page: string) {
    await this.tenants.askForConsent(user, id, page, false);
    return this.tenants.listConsents(user, id);
  }

  @Get(':id/messages/:language')
  @ApiOperation({ summary: 'Its messages in one language; PATCH the tenant with "texts" and "settings" to change them' })
  messages(@CurrentUser() user: Actor, @Id() id: string, @Param('language') language: string) {
    return this.tenants.listMessages(user, id, language);
  }

  @Post(':id/messages/:message/preview')
  @HttpCode(200)
  @ApiOperation({ summary: 'How a message looks, also with texts that are not saved yet' })
  previewMessage(@CurrentUser() user: Actor, @Id() id: string, @Param('message') message: string, @Body() dto: PreviewMessageDto) {
    return this.tenants.previewMessage(user, id, message, dto);
  }

  @Post(':id/messages/:message/test')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Send an example to my own email address' })
  testMessage(@CurrentUser() user: Actor, @Id() id: string, @Param('message') message: string, @Body() dto: PreviewMessageDto) {
    return this.tenants.testMessage(user, id, message, dto);
  }

  @Post(':id/pictures')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_AVATAR_BYTES, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a picture for its pages (JPEG or PNG, up to 2 MB)' })
  addPicture(@CurrentUser() user: Actor, @Id() id: string, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw new BadRequestException('Choose a picture');
    return this.tenants.addPicture(user, id, file.buffer);
  }

  @Get(':id/services')
  @ApiOperation({ summary: 'Its accounts at other services; secrets are never included' })
  listServices(@CurrentUser() user: Actor, @Id() id: string) {
    return this.services.list(user, id);
  }

  @Patch(':id/services')
  @ApiOperation({ summary: 'Change service keys' })
  updateServices(@CurrentUser() user: Actor, @Id() id: string, @Body() { changes }: ChangeServicesDto) {
    return this.services.update(user, id, changes);
  }

  @Post(':id/services/test/:service')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Try out whether a service accepts the saved keys' })
  testService(@CurrentUser() user: Actor, @Id() id: string, @Param('service') service: string) {
    return this.services.test(user, id, service);
  }

  @Post(':id/domains')
  @ApiOperation({ summary: 'Add an own domain' })
  async addDomain(@CurrentUser() user: Actor, @Id() id: string, @Body() { host }: AddDomainDto) {
    await this.tenants.addDomain(user, id, host);
    return { ok: true };
  }

  @Post(':id/domains/:domainId/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Look for the DNS entry that proves the domain' })
  async verifyDomain(@CurrentUser() user: Actor, @Id() id: string, @Id('domainId') domainId: string) {
    await this.tenants.verifyDomain(user, id, domainId);
    return { ok: true };
  }

  @Delete(':id/domains/:domainId')
  @ApiOperation({ summary: 'Remove a domain' })
  async removeDomain(@CurrentUser() user: Actor, @Id() id: string, @Id('domainId') domainId: string) {
    await this.tenants.removeDomain(user, id, domainId);
    return { ok: true };
  }
}
