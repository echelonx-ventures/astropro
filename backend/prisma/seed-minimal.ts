import { PrismaClient, UserRole } from '@prisma/client';
import { hashSeedPassword } from './password-hash';

const prisma = new PrismaClient();

async function main() {
  // Creates accounts with well-known passwords: local development only.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('seed-minimal is for local development only. Use prisma/seed.ts in production.');
  }

  console.log('🌱 Starting minimal seed...');

  const { id: tenantId } = await prisma.tenant.findUniqueOrThrow({ where: { slug: 'main' } });

  // Create admin user
  const adminPasswordHash = hashSeedPassword(process.env.SEED_ADMIN_PASSWORD || 'DevAdmin2024!');
  
  const admin = await prisma.user.upsert({
    where: { tenantId_email: { tenantId, email: process.env.SEED_ADMIN_EMAIL || 'admin@example.com' } },
    update: {},
    create: {
      tenantId,
      email: process.env.SEED_ADMIN_EMAIL || 'admin@example.com',
      passwordHash: adminPasswordHash,
      emailVerifiedAt: new Date(),
      firstName: 'Admin',
      lastName: 'User',
      role: UserRole.SUPER_ADMIN,
      phone: '+1234567890',
    },
  });

  console.log('✅ Admin user created:', admin.email);

  // Create demo user
  const demoPasswordHash = hashSeedPassword('DemoUser123!');
  
  const demoUser = await prisma.user.upsert({
    where: { tenantId_email: { tenantId, email: 'demo@astropro.com' } },
    update: {},
    create: {
      tenantId,
      email: 'demo@astropro.com',
      passwordHash: demoPasswordHash,
      emailVerifiedAt: new Date(),
      firstName: 'Demo',
      lastName: 'User',
      role: UserRole.USER,
      phone: '+1987654321',
    },
  });

  console.log('✅ Demo user created:', demoUser.email);
  console.log('\n📝 Login credentials:');
  console.log('   Admin: admin@example.com / DevAdmin2024!');
  console.log('   User:  demo@astropro.com / DemoUser123!');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
