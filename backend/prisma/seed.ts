import { PrismaClient, UserRole } from '@prisma/client';
import { hashSeedPassword } from './password-hash';

const prisma = new PrismaClient();

const SUPER_ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@example.com';
const SUPER_ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD;

async function main() {
  // Production: never create the well-known example admin or a
  // password-less admin. Both values must be given explicitly.
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.SEED_ADMIN_EMAIL || !SUPER_ADMIN_PASSWORD) {
      throw new Error('In production, set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create the first super admin.');
    }
    if (SUPER_ADMIN_PASSWORD.length < 12) {
      throw new Error('SEED_ADMIN_PASSWORD must be at least 12 characters in production.');
    }
  }

  // Create super admin
  const passwordHash = SUPER_ADMIN_PASSWORD ? hashSeedPassword(SUPER_ADMIN_PASSWORD) : null;

  // Re-running the seed must not reset a working password, but it does set one
  // when the admin has none, or still has a hash login can no longer verify.
  // The migrations create the first tenant, the only one with staff of the platform.
  const { id: tenantId } = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'main' } });
  const where = { tenantId_email: { tenantId, email: SUPER_ADMIN_EMAIL } };
  const existing = await prisma.user.findUnique({ where });
  const needsPassword = !existing?.passwordHash?.startsWith('{salt:');

  const admin = await prisma.user.upsert({
    where,
    update: passwordHash && needsPassword ? { passwordHash } : {},
    create: {
      tenantId,
      email: SUPER_ADMIN_EMAIL,
      firstName: 'Platform',
      lastName: 'Admin',
      role: UserRole.SUPER_ADMIN,
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
      passwordHash,
    },
  });

  if (!admin.passwordHash) {
    console.warn(
      'SEED_ADMIN_PASSWORD not set: admin user created WITHOUT a password. ' +
        'Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD and re-run to enable login.',
    );
  }

  console.log('Seed completed: super admin ensured.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });