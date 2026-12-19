import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting minimal seed...');

  // Create admin user
  const adminPasswordHash = await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD || 'DevAdmin2024!', 10);
  
  const admin = await prisma.user.upsert({
    where: { email: process.env.SEED_ADMIN_EMAIL || 'admin@example.com' },
    update: {},
    create: {
      email: process.env.SEED_ADMIN_EMAIL || 'admin@example.com',
      passwordHash: adminPasswordHash,
      firstName: 'Admin',
      lastName: 'User',
      role: UserRole.SUPER_ADMIN,
      phone: '+1234567890',
    },
  });

  console.log('✅ Admin user created:', admin.email);

  // Create demo user
  const demoPasswordHash = await bcrypt.hash('DemoUser123!', 10);
  
  const demoUser = await prisma.user.upsert({
    where: { email: 'demo@astropro.com' },
    update: {},
    create: {
      email: 'demo@astropro.com',
      passwordHash: demoPasswordHash,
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
