import fs from 'node:fs';
import path from 'node:path';
import { VenueStatus } from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { InMemoryAvailabilityRepository } from '../../src/modules/availability/availability.repository';
import { AvailabilityService } from '../../src/modules/availability/availability.service';
import { InMemoryAvailabilityCache } from '../../src/shared/cache/availability-cache';

const REPO_ROOT = path.resolve(__dirname, '../../../..');

describe('GET /v1/venues/sitemap (FE-035 support)', () => {
  it('returns only APPROVED venue slugs ordered by updatedAt without being shadowed by /:slug', async () => {
    const repo = new InMemoryAvailabilityRepository();
    const olderDate = new Date('2026-12-20T10:00:00.000Z');
    const newerDate = new Date('2026-12-26T15:30:00.000Z');

    repo.seedVenue({
      id: 'v-1',
      slug: 'el-galpon-palermo',
      name: 'El Galpón Palermo',
      description: null,
      province: 'CABA',
      city: 'Buenos Aires',
      neighborhood: 'Palermo',
      address: 'Honduras 4850',
      whatsappPhone: null,
      latitude: -34.5889,
      longitude: -58.4265,
      amenities: [],
      depositPercent: 30,
      cancelNoticeHours: 6,
      status: VenueStatus.APPROVED,
      updatedAt: olderDate,
      photos: [],
      operatingHours: [],
      courts: [],
    });

    repo.seedVenue({
      id: 'v-2',
      slug: 'norte-padel-belgrano',
      name: 'Norte Pádel Belgrano',
      description: null,
      province: 'CABA',
      city: 'Buenos Aires',
      neighborhood: 'Belgrano',
      address: 'Cabildo 2100',
      whatsappPhone: null,
      latitude: -34.561,
      longitude: -58.456,
      amenities: [],
      depositPercent: 30,
      cancelNoticeHours: 6,
      status: VenueStatus.APPROVED,
      updatedAt: newerDate,
      photos: [],
      operatingHours: [],
      courts: [],
    });

    repo.seedVenue({
      id: 'v-3',
      slug: 'pendiente-club',
      name: 'Pendiente Club',
      description: null,
      province: 'CABA',
      city: 'Buenos Aires',
      neighborhood: null,
      address: 'Av. Rivadavia 5000',
      whatsappPhone: null,
      latitude: -34.618,
      longitude: -58.436,
      amenities: [],
      depositPercent: 30,
      cancelNoticeHours: 6,
      status: VenueStatus.PENDING_REVIEW,
      updatedAt: newerDate,
      photos: [],
      operatingHours: [],
      courts: [],
    });

    const service = new AvailabilityService(repo, new InMemoryAvailabilityCache());
    const app = createApp({
      availabilityService: service,
      rateLimitStore: false,
    });

    const res = await request(app).get('/v1/venues/sitemap');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      { slug: 'norte-padel-belgrano', updatedAt: newerDate.toISOString() },
      { slug: 'el-galpon-palermo', updatedAt: olderDate.toISOString() },
    ]);
  });
});

describe('Production Dockerfiles & Prisma Alpine contract (BE-039)', () => {
  it('configures prisma binaryTargets for Node 22 Alpine (linux-musl-openssl-3.0.x)', () => {
    const schema = fs.readFileSync(path.join(REPO_ROOT, 'apps/api/prisma/schema.prisma'), 'utf8');
    expect(schema).toContain('linux-musl-openssl-3.0.x');
    expect(schema).toContain('"native"');
  });

  it('defines hardened multi-stage api.Dockerfile and worker.Dockerfile with non-root user and healthchecks', () => {
    const apiDockerfile = fs.readFileSync(path.join(REPO_ROOT, 'docker/api.Dockerfile'), 'utf8');
    const workerDockerfile = fs.readFileSync(
      path.join(REPO_ROOT, 'docker/worker.Dockerfile'),
      'utf8',
    );
    const apiEntrypoint = fs.readFileSync(path.join(REPO_ROOT, 'docker/api-entrypoint.sh'), 'utf8');
    const workerEntrypoint = fs.readFileSync(
      path.join(REPO_ROOT, 'docker/worker-entrypoint.sh'),
      'utf8',
    );
    const dockerignore = fs.readFileSync(path.join(REPO_ROOT, '.dockerignore'), 'utf8');

    for (const dockerfile of [apiDockerfile, workerDockerfile]) {
      expect(dockerfile).toContain('FROM node:22-alpine AS base');
      expect(dockerfile).toContain('turbo prune api --docker');
      expect(dockerfile).toContain('pnpm --filter api deploy --prod --legacy');
      expect(dockerfile).toContain('USER canchi');
      expect(dockerfile).toContain('HEALTHCHECK');
      expect(dockerfile).toContain('/sbin/tini');
      expect(dockerfile).toContain("sed -i 's/\\r$//' /app/entrypoint.sh");
    }

    expect(apiDockerfile).toContain('EXPOSE 4000');
    expect(apiDockerfile).toContain('/v1/health');
    expect(apiDockerfile).toContain('/opt/prisma');
    expect(apiEntrypoint).toContain('migrate deploy');
    expect(apiEntrypoint).toContain('exec node /app/dist/server.js');

    expect(workerDockerfile).toContain('WORKER_HEARTBEAT_FILE');
    expect(workerEntrypoint).toContain('exec node /app/dist/worker.js');

    for (const excluded of ['.env', '.env.*', 'GEMINI.md', 'DESIGN.md', 'node_modules', '.git']) {
      expect(dockerignore).toContain(excluded);
    }
  });
});
