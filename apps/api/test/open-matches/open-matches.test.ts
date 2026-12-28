import { randomUUID } from 'node:crypto';
import {
  BookingStatus,
  OpenMatchStatus,
  PlatformRole,
  SkillLevel,
  SportType,
  VenueStatus,
} from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/modules/auth/jwt';
import { InMemoryOpenMatchesRepository } from '../../src/modules/open-matches/open-matches.repository';
import { OpenMatchesService } from '../../src/modules/open-matches/open-matches.service';

function bearerFor(userId: string, email: string) {
  const { token } = signAccessToken({ sub: userId, email, role: PlatformRole.PLAYER });
  return `Bearer ${token}`;
}

function setupOpenMatchesHarness() {
  const now = new Date('2026-12-27T12:00:00.000Z');
  const repo = new InMemoryOpenMatchesRepository();
  const hostId = randomUUID();
  const otherId = randomUUID();
  const padelBookingId = randomUUID();
  const futbolBookingId = randomUUID();
  const pendingBookingId = randomUUID();

  repo.registerUser(hostId, 'Martín Host');
  repo.registerUser(otherId, 'Otro Jugador');

  repo.seedBooking({
    id: padelBookingId,
    code: 'CNH-PADEL1',
    playerId: hostId,
    playerFullName: 'Martín Host',
    status: BookingStatus.CONFIRMED,
    startsAt: new Date('2026-12-29T20:00:00-03:00'),
    endsAt: new Date('2026-12-29T21:00:00-03:00'),
    totalPriceCents: 3_200_000,
    venueId: randomUUID(),
    venueName: 'El Galpón Palermo',
    venueSlug: 'el-galpon-palermo',
    venueAddress: 'Honduras 4850',
    venueCity: 'Buenos Aires',
    venueProvince: 'CABA',
    venueStatus: VenueStatus.APPROVED,
    courtId: randomUUID(),
    courtName: 'Cancha 1 Blindex',
    sport: SportType.PADEL,
    existingOpenMatchId: null,
  });

  repo.seedBooking({
    id: futbolBookingId,
    code: 'CNH-FUT001',
    playerId: hostId,
    playerFullName: 'Martín Host',
    status: BookingStatus.CONFIRMED,
    startsAt: new Date('2026-12-30T21:00:00-03:00'),
    endsAt: new Date('2026-12-30T22:00:00-03:00'),
    totalPriceCents: 5_000_000,
    venueId: randomUUID(),
    venueName: 'Norte Fútbol Córdoba',
    venueSlug: 'norte-futbol-cordoba',
    venueAddress: 'Av. Colón 1200',
    venueCity: 'Córdoba',
    venueProvince: 'Córdoba',
    venueStatus: VenueStatus.APPROVED,
    courtId: randomUUID(),
    courtName: 'Cancha 2 Sintético',
    sport: SportType.FUTBOL_5,
    existingOpenMatchId: null,
  });

  repo.seedBooking({
    id: pendingBookingId,
    code: 'CNH-PEND01',
    playerId: hostId,
    playerFullName: 'Martín Host',
    status: BookingStatus.PENDING_PAYMENT,
    startsAt: new Date('2026-12-31T20:00:00-03:00'),
    endsAt: new Date('2026-12-31T21:00:00-03:00'),
    totalPriceCents: 3_200_000,
    venueId: randomUUID(),
    venueName: 'El Galpón Palermo',
    venueSlug: 'el-galpon-palermo',
    venueAddress: 'Honduras 4850',
    venueCity: 'Buenos Aires',
    venueProvince: 'CABA',
    venueStatus: VenueStatus.APPROVED,
    courtId: randomUUID(),
    courtName: 'Cancha 1 Blindex',
    sport: SportType.PADEL,
    existingOpenMatchId: null,
  });

  const service = new OpenMatchesService(repo, () => now);
  const app = createApp({
    openMatchesService: service,
    rateLimitStore: false,
  });

  return { app, repo, hostId, otherId, padelBookingId, futbolBookingId, pendingBookingId };
}

describe('Open matches API & atomic capacity control (BE-041)', () => {
  it('publishes an open match with default sport capacity, rejects non-owner, duplicate, and pending bookings', async () => {
    const h = setupOpenMatchesHarness();

    const forbidden = await request(h.app)
      .post(`/v1/bookings/${h.padelBookingId}/open-match`)
      .set('Authorization', bearerFor(h.otherId, 'other@canchi.com.ar'))
      .send({ skillLevel: SkillLevel.INTERMEDIATE });
    expect(forbidden.status).toBe(403);

    const pendingRes = await request(h.app)
      .post(`/v1/bookings/${h.pendingBookingId}/open-match`)
      .set('Authorization', bearerFor(h.hostId, 'host@canchi.com.ar'))
      .send({ skillLevel: SkillLevel.OPEN });
    expect(pendingRes.status).toBe(409);
    expect(pendingRes.body.error.code).toBe('booking_not_confirmed');

    const created = await request(h.app)
      .post(`/v1/bookings/${h.padelBookingId}/open-match`)
      .set('Authorization', bearerFor(h.hostId, 'host@canchi.com.ar'))
      .send({ skillLevel: SkillLevel.INTERMEDIATE, title: 'Pádel intermedio martes' });

    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      sport: SportType.PADEL,
      skillLevel: SkillLevel.INTERMEDIATE,
      maxPlayers: 4,
      currentPlayersCount: 1,
      spotsRemaining: 3,
      totalBookingPriceCents: 3_200_000,
      pricePerPlayerCents: 800_000,
      status: OpenMatchStatus.OPEN,
    });

    const duplicate = await request(h.app)
      .post(`/v1/bookings/${h.padelBookingId}/open-match`)
      .set('Authorization', bearerFor(h.hostId, 'host@canchi.com.ar'))
      .send({ skillLevel: SkillLevel.OPEN });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('open_match_already_exists');
  });

  it('enforces atomic maxPlayers capacity under concurrent joins and supports leaving to reopen FULL match', async () => {
    const h = setupOpenMatchesHarness();
    const createRes = await request(h.app)
      .post(`/v1/bookings/${h.padelBookingId}/open-match`)
      .set('Authorization', bearerFor(h.hostId, 'host@canchi.com.ar'))
      .send({ skillLevel: SkillLevel.ADVANCED });
    const matchId = createRes.body.data.id as string;

    const competitors = Array.from({ length: 5 }, (_, idx) => {
      const id = randomUUID();
      h.repo.registerUser(id, `Jugador ${idx + 1}`);
      return { id, email: `j${idx + 1}@canchi.com.ar` };
    });

    // 5 users race simultaneously for 3 remaining spots (1/4 occupied by host)
    const results = await Promise.all(
      competitors.map((c) =>
        request(h.app)
          .post(`/v1/open-matches/${matchId}/join`)
          .set('Authorization', bearerFor(c.id, c.email))
          .send({ payShareNow: true }),
      ),
    );

    const successes = results.filter((r) => r.status === 200);
    const fullErrors = results.filter(
      (r) => r.status === 409 && r.body.error.code === 'match_full',
    );
    expect(successes).toHaveLength(3);
    expect(fullErrors).toHaveLength(2);
    expect(successes[0]!.body.data.proportionalShareCents).toBe(800_000);

    // Duplicate join by an already-joined player returns 409 already_joined
    const winnerToken = competitors.find((c) =>
      successes.some((s) => s.body.data.participant.userId === c.id),
    )!;
    const dupJoin = await request(h.app)
      .post(`/v1/open-matches/${matchId}/join`)
      .set('Authorization', bearerFor(winnerToken.id, winnerToken.email))
      .send({ payShareNow: true });
    expect(dupJoin.status).toBe(409);
    expect(dupJoin.body.error.code).toBe('already_joined');

    // Public list with onlyAvailable=true excludes the FULL match
    const listAvail = await request(h.app).get('/v1/open-matches?onlyAvailable=true');
    expect(listAvail.status).toBe(200);
    expect(listAvail.body.data).toHaveLength(0);

    // Leaving reopens FULL -> OPEN
    const leaveRes = await request(h.app)
      .delete(`/v1/open-matches/${matchId}/leave`)
      .set('Authorization', bearerFor(winnerToken.id, winnerToken.email));
    expect(leaveRes.status).toBe(200);
    expect(leaveRes.body.data).toMatchObject({
      matchId,
      status: OpenMatchStatus.OPEN,
      spotsRemaining: 1,
      left: true,
    });
  });

  it('filters public discovery safely without leaking emails or phones', async () => {
    const h = setupOpenMatchesHarness();
    await request(h.app)
      .post(`/v1/bookings/${h.padelBookingId}/open-match`)
      .set('Authorization', bearerFor(h.hostId, 'host@canchi.com.ar'))
      .send({ skillLevel: SkillLevel.BEGINNER });

    const futbolRes = await request(h.app)
      .post(`/v1/bookings/${h.futbolBookingId}/open-match`)
      .set('Authorization', bearerFor(h.hostId, 'host@canchi.com.ar'))
      .send({ skillLevel: SkillLevel.OPEN });
    expect(futbolRes.body.data.maxPlayers).toBe(10);
    expect(futbolRes.body.data.pricePerPlayerCents).toBe(500_000);

    const filtered = await request(h.app).get(
      '/v1/open-matches?sport=FUTBOL_5&city=C%C3%B3rdoba&date=2026-12-30',
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].sport).toBe(SportType.FUTBOL_5);
    const serialized = JSON.stringify(filtered.body.data[0]);
    expect(serialized).not.toContain('host@canchi.com.ar');
    expect(serialized).not.toContain('phone');
  });
});
