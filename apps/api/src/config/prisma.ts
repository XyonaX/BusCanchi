import { PrismaClient } from '@prisma/client';
import { env } from './env';

export interface DisconnectableClient {
  $disconnect(): Promise<void>;
}

export interface ReadReplicaRouter<T extends DisconnectableClient> {
  getPrimary(): T;
  getReadClient(): T;
  getReplicaCount(): number;
  hasReadReplicas(): boolean;
  closeAll(): Promise<void>;
}

export function createReadReplicaRouter<T extends DisconnectableClient>(
  primary: T,
  replicas: readonly T[] = [],
): ReadReplicaRouter<T> {
  const uniqueReplicas = replicas.filter((replica) => replica !== primary);
  let nextReplicaIndex = 0;

  return {
    getPrimary(): T {
      return primary;
    },

    getReadClient(): T {
      if (uniqueReplicas.length === 0) {
        return primary;
      }
      const selected = uniqueReplicas[nextReplicaIndex % uniqueReplicas.length]!;
      nextReplicaIndex = (nextReplicaIndex + 1) % uniqueReplicas.length;
      return selected;
    },

    getReplicaCount(): number {
      return uniqueReplicas.length;
    },

    hasReadReplicas(): boolean {
      return uniqueReplicas.length > 0;
    },

    async closeAll(): Promise<void> {
      const uniqueClients = new Set<T>([primary, ...uniqueReplicas]);
      await Promise.allSettled([...uniqueClients].map((client) => client.$disconnect()));
    },
  };
}

let prismaRouter: ReadReplicaRouter<PrismaClient> | null = null;

function createPrismaInstance(url: string): PrismaClient {
  return new PrismaClient({
    datasources: {
      db: { url },
    },
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}

function getOrCreateRouter(): ReadReplicaRouter<PrismaClient> {
  if (!prismaRouter) {
    const primary = createPrismaInstance(env.DATABASE_URL);
    const replicaUrls = env.DATABASE_READ_REPLICA_URLS.filter((url) => url !== env.DATABASE_URL);
    const replicas = replicaUrls.map((url) => createPrismaInstance(url));
    prismaRouter = createReadReplicaRouter(primary, replicas);
  }
  return prismaRouter;
}

export function getPrismaClient(): PrismaClient {
  return getOrCreateRouter().getPrimary();
}

export function getPrismaReadClient(): PrismaClient {
  return getOrCreateRouter().getReadClient();
}

export function getPrismaReplicaCount(): number {
  return prismaRouter ? prismaRouter.getReplicaCount() : env.DATABASE_READ_REPLICA_URLS.length;
}

export function isReadReplicaConfigured(): boolean {
  return env.DATABASE_READ_REPLICA_URLS.length > 0;
}

export async function closePrismaClient(): Promise<void> {
  if (prismaRouter) {
    const current = prismaRouter;
    prismaRouter = null;
    await current.closeAll();
  }
}
