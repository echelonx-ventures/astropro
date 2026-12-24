import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { TenantAccessService } from './tenant-access.service';
import { TenantInvitationsController, TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';

@Module({
  imports: [NotificationsModule],
  controllers: [TenantsController, TenantInvitationsController],
  providers: [TenantsService, TenantAccessService],
  exports: [TenantAccessService],
})
export class TenantsModule {}
