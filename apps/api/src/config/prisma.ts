import { PrismaClient } from '@prisma/client';
import { env } from './env';

let prismaClient: PrismaClient | null = null;

export function getPrismaClient(): PrismaClient {
  if (!prismaClient) {
    prismaClient = new PrismaClient({
      datasources: {
        db: {
          url: env.DATABASE_URL,
        },
      },
      log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  }
  return prismaClient;
}

export async function closePrismaClient(): Promise<void> {
  if (prismaClient) {
    const current = prismaClient;
    prismaClient = null;
    await current.$disconnect();
  }
}
