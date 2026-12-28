import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/modules/auth/password';
import { seedDatabase } from './seed';

const E2E_DEFAULT_PASSWORD = process.env.E2E_USER_PASSWORD ?? 'CanchiE2E!2026';

export async function seedE2eDatabase(prisma: PrismaClient): Promise<void> {
  await seedDatabase(prisma);

  const passwordHash = await hashPassword(E2E_DEFAULT_PASSWORD);

  await prisma.user.update({
    where: { email: 'martin.gomez@email.com' },
    data: { passwordHash, emailVerified: true },
  });

  await prisma.user.update({
    where: { email: 'dueno@elgalponpadel.com.ar' },
    data: { passwordHash, emailVerified: true },
  });

  // Reset mutable transactional state so repeated E2E runs start deterministically.
  await prisma.payment.deleteMany({});
  await prisma.booking.deleteMany({});
  await prisma.refreshToken.deleteMany({});
}

async function runCliSeedE2e(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await seedE2eDatabase(prisma);
    console.info('E2E seed completed successfully.');
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  runCliSeedE2e().catch((err) => {
    console.error('E2E seed failed:', err);
    process.exit(1);
  });
}
