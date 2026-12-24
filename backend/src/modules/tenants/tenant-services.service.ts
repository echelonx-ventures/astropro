import { BadRequestException, Injectable } from '@nestjs/common';
import { MAIN_TENANT_ID } from '../../database/tenant-scope';
import { PrismaService } from '../../database/prisma.service';
import { TenantSites } from '../../database/tenant-sites.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { ServiceCheck } from '../platform-settings/service-check';
import { TENANT_GROUPS } from '../platform-settings/settings-catalog';
import { Access, Actor, permissionOf, TenantAccessService } from './tenant-access.service';
import { AreaId, platformServiceArea } from './permissions';
import { TenantsService } from './tenants.service';

/** The accounts of a tenant at payment gateways, SendGrid, Twilio and so on. */
@Injectable()
export class TenantServicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: TenantAccessService,
    private readonly tenants: TenantsService,
    private readonly settings: PlatformSettingsService,
    private readonly serviceCheck: ServiceCheck,
    private readonly sites: TenantSites,
  ) {}

  async list(actor: Actor, tenantId: string) {
    const access = await this.open(actor, tenantId, 'VIEW');
    const addresses = await this.sites.addressesOf(tenantId);
    return this.settings.describeTenant(tenantId).map(({ address, forTenants, ...group }) => ({
      ...group,
      mayUsePlatform: forTenants === 'shared' && permissionOf(access.chain, platformServiceArea(group.id) as AreaId).level === 'CHANGE',
      // A payment service reports to one address; people sign in with Google at every one.
      address: address && {
        label: address.label,
        urls: (group.id === 'google' ? addresses : addresses.slice(0, 1)).map((site) => `${site}/api/v1${address.path}`),
      },
    }));
  }

  async update(actor: Actor, tenantId: string, input: Record<string, unknown>) {
    const changes = this.settings.check(input, TENANT_GROUPS);
    await this.tenants.change(async (db) => {
      this.check(await this.access.open(actor, tenantId, db), 'CHANGE');
      await this.settings.saveTenant(db, tenantId, changes);
      for (const { setting, value } of changes) {
        const { title } = TENANT_GROUPS.find(({ settings }) => settings.includes(setting))!;
        await this.tenants.log(db, actor, tenantId, 'TENANT_SERVICE', null, { service: title, setting: setting.label, value: this.settings.toLog(setting, value) });
      }
    });
    await this.settings.changed();
    return this.list(actor, tenantId);
  }

  async test(actor: Actor, tenantId: string, service: string) {
    await this.open(actor, tenantId, 'CHANGE');
    return this.sites.run(tenantId, () => this.serviceCheck.run(service));
  }

  private async open(actor: Actor, tenantId: string, level: 'VIEW' | 'CHANGE') {
    const access = await this.access.open(actor, tenantId);
    this.check(access, level);
    return access;
  }

  private check(access: Access, level: 'VIEW' | 'CHANGE') {
    access.require('services', level);
    if (access.tenant.id === MAIN_TENANT_ID) throw new BadRequestException('The keys of the main platform are under Admin > Settings');
  }
}
