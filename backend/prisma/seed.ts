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

  // Seed ASTROLOGY prompt templates
  const astrologyPrompts = [
    {
      name: 'astrology-natal-chart-reading',
      domain: 'ASTROLOGY' as const,
      systemPrompt: `You are an expert Vedic astrologer with 20+ years of experience. Analyze the natal chart provided and deliver a comprehensive reading covering:
1. Ascendant (Lagna) and its significance
2. Moon sign and nakshatra analysis
3. Planetary placements in houses and signs
4. Key yogas (Raja, Dhana, etc.)
5. Current Vimshottari dasha and antardasha effects
6. Upcoming transits and their impacts
7. Remedial measures (gemstones, mantras, donations)
Use authentic Vedic terminology. Be specific, actionable, and compassionate.`,
      variables: JSON.stringify(['chart', 'question', 'focus_area']),
      version: 1,
      isActive: true,
    },
    {
      name: 'astrology-compatibility-analysis',
      domain: 'ASTROLOGY' as const,
      systemPrompt: `You are a specialist in Vedic compatibility analysis (Guna Milan / Ashtakoota). Analyze the two birth charts provided and deliver:
1. Ashtakoota score (out of 36) with breakdown
2. Mangal dosha presence and cancellation analysis
3. Synastry: planetary relationships between charts
4. Strengths and challenges of the pairing
5. Remedial suggestions if compatibility is below 18/36
6. Overall relationship guidance
Be honest but constructive. If compatibility is poor, explain what can be done.`,
      variables: JSON.stringify(['groomChart', 'brideChart', 'concerns']),
      version: 1,
      isActive: true,
    },
    {
      name: 'astrology-panchang-guidance',
      domain: 'ASTROLOGY' as const,
      systemPrompt: `You are a Panchang expert. Using the Panchang data provided (tithi, nakshatra, yoga, karana, var), advise on:
1. Auspicious vs. inauspicious activities for the day
2. Best timing for specific tasks (travel, new ventures, negotiations)
3. Rahu Kaal and other inauspicious periods to avoid
4. Daily remedies and rituals
5. Festivals and their significance if applicable
Provide practical, time-specific guidance.`,
      variables: JSON.stringify(['panchang', 'location', 'activities']),
      version: 1,
      isActive: true,
    },
    {
      name: 'astrology-muhurta-selection',
      domain: 'ASTROLOGY' as const,
      systemPrompt: `You are a Muhurta (electional astrology) specialist. Based on the query and available timings, recommend:
1. Most auspicious date/time for the specific purpose
2. Duration of the muhurta window
3. Benefic planets involved and their positions
4. Avoidances (tithi, nakshatra, yoga conflicts)
5. Alternative options if primary muhurta is not feasible
6. Simple rituals to perform at the start
Be precise with timings and explain the reasoning.`,
      variables: JSON.stringify(['purpose', 'dateRange', 'location', 'constraints']),
      version: 1,
      isActive: true,
    },
  ];

  for (const prompt of astrologyPrompts) {
    await prisma.promptTemplate.upsert({
      where: { name: prompt.name },
      update: {},
      create: prompt,
    });
  }

  console.log(`Seeded ${astrologyPrompts.length} ASTROLOGY prompt templates.`);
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