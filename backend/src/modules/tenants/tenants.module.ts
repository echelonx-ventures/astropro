import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SitesController } from './sites.controller';
import { TenantAccessService } from './tenant-access.service';
import { TenantInvitationsController, TenantsController } from './tenants.controller';
import { TenantServicesService } from './tenant-services.service';
import { TenantsService } from './tenants.service';

@Module({
  imports: [NotificationsModule, DocumentsModule],
  controllers: [TenantsController, TenantInvitationsController, SitesController],
  providers: [TenantsService, TenantAccessService, TenantServicesService],
  exports: [TenantAccessService],
})
export class TenantsModule {}
