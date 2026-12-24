import { TenantSites } from './tenant-sites.service';
import { Module, Global } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService, TenantSites],
  exports: [PrismaService, TenantSites],
})
export class DatabaseModule {}
