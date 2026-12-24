import { asPlatform } from '../../database/prisma.service';
import { currentTenantId, MAIN_TENANT_ID } from '../../database/tenant-scope';
import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/** For an account that is being closed. A platform in use may not lose its last Owner. */
export const leaveTenants = (db: Prisma.TransactionClient, userId: string, email: string) => asPlatform(db, () => leave(db, userId, email));

async function leave(db: Prisma.TransactionClient, userId: string, email: string) {
  const owned = await db.tenantMember.findMany({
    where: { userId, role: 'OWNER', tenant: { status: { in: ['LIVE', 'PAUSED'] } } },
    select: { tenantId: true, tenant: { select: { name: true } } },
  });
  for (const { tenantId, tenant } of owned) {
    const others = await db.tenantMember.count({
      where: { tenantId, role: 'OWNER', userId: { not: userId }, user: { status: 'ACTIVE' } },
    });
    if (!others) throw new BadRequestException(`"${tenant.name}" needs another Owner first`);
  }
  await db.tenantMember.deleteMany({ where: { userId } });
  // Invitations are for accounts of the main site; the same address elsewhere is another account.
  if (currentTenantId() === MAIN_TENANT_ID) await db.tenantInvitation.deleteMany({ where: { email: email.toLowerCase() } });
}
