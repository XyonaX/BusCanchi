import { randomUUID } from 'node:crypto';
import {
  OrganizationStatus,
  PlatformRole,
  Prisma,
  PrismaClient,
  SportType,
  SurfaceType,
  VenueRole,
  VenueStatus,
} from '@prisma/client';

// Placeholder Argon2id hash string for local seed users (BE-006 replaces with real argon2 hashing)
const DEV_PLACEHOLDER_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$Y2FuY2hpZGV2c2FsdA$K8p9vR2mN4qL7xW1zB5cF8hJ3kP6sT0uV9yA2dE4gH8';

export interface SeedSummary {
  usersCount: number;
  organizationsCount: number;
  venuesCount: number;
  courtsCount: number;
}

interface VenueSeedInput {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  description: string;
  province: string;
  city: string;
  neighborhood: string;
  address: string;
  whatsappPhone: string;
  latitude: number;
  longitude: number;
  amenities: string[];
  depositPercent: number;
  cancelNoticeHours: number;
  status: VenueStatus;
}

async function upsertVenueWithPostgis(prisma: PrismaClient, v: VenueSeedInput): Promise<string> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    INSERT INTO "Venue" (
      "id",
      "organizationId",
      "slug",
      "name",
      "description",
      "province",
      "city",
      "neighborhood",
      "address",
      "whatsappPhone",
      "latitude",
      "longitude",
      "location",
      "amenities",
      "depositPercent",
      "cancelNoticeHours",
      "status",
      "approvedAt",
      "createdAt",
      "updatedAt"
    ) VALUES (
      ${v.id}::uuid,
      ${v.organizationId}::uuid,
      ${v.slug},
      ${v.name},
      ${v.description},
      ${v.province},
      ${v.city},
      ${v.neighborhood},
      ${v.address},
      ${v.whatsappPhone},
      ${v.latitude},
      ${v.longitude},
      ST_SetSRID(ST_MakePoint(${v.longitude}, ${v.latitude}), 4326)::geography,
      ${v.amenities}::text[],
      ${v.depositPercent},
      ${v.cancelNoticeHours},
      ${v.status}::"VenueStatus",
      NOW(),
      NOW(),
      NOW()
    )
    ON CONFLICT ("slug") DO UPDATE SET
      "name" = EXCLUDED."name",
      "description" = EXCLUDED."description",
      "province" = EXCLUDED."province",
      "city" = EXCLUDED."city",
      "neighborhood" = EXCLUDED."neighborhood",
      "address" = EXCLUDED."address",
      "whatsappPhone" = EXCLUDED."whatsappPhone",
      "latitude" = EXCLUDED."latitude",
      "longitude" = EXCLUDED."longitude",
      "location" = EXCLUDED."location",
      "amenities" = EXCLUDED."amenities",
      "depositPercent" = EXCLUDED."depositPercent",
      "cancelNoticeHours" = EXCLUDED."cancelNoticeHours",
      "status" = EXCLUDED."status",
      "updatedAt" = NOW()
    RETURNING "id";
  `);

  const row = rows[0];
  if (!row) {
    throw new Error(`Failed to upsert venue ${v.slug}`);
  }
  return row.id;
}

export async function seedDatabase(prisma: PrismaClient): Promise<SeedSummary> {
  // 1. Seed users covering every platform and venue role
  const platformAdmin = await prisma.user.upsert({
    where: { email: 'admin@canchi.com.ar' },
    update: { fullName: 'Admin Plataforma Canchi', platformRole: PlatformRole.PLATFORM_ADMIN },
    create: {
      email: 'admin@canchi.com.ar',
      passwordHash: DEV_PLACEHOLDER_PASSWORD_HASH,
      fullName: 'Admin Plataforma Canchi',
      phone: '+5491140000001',
      platformRole: PlatformRole.PLATFORM_ADMIN,
      emailVerified: true,
    },
  });

  const ownerCaba = await prisma.user.upsert({
    where: { email: 'dueno@elgalponpadel.com.ar' },
    update: { fullName: 'Santiago Morales' },
    create: {
      email: 'dueno@elgalponpadel.com.ar',
      passwordHash: DEV_PLACEHOLDER_PASSWORD_HASH,
      fullName: 'Santiago Morales',
      phone: '+5491151112233',
      platformRole: PlatformRole.PLAYER,
      emailVerified: true,
    },
  });

  const managerPalermo = await prisma.user.upsert({
    where: { email: 'encargado.palermo@elgalponpadel.com.ar' },
    update: { fullName: 'Lucía Fernández' },
    create: {
      email: 'encargado.palermo@elgalponpadel.com.ar',
      passwordHash: DEV_PLACEHOLDER_PASSWORD_HASH,
      fullName: 'Lucía Fernández',
      phone: '+5491152223344',
      platformRole: PlatformRole.PLAYER,
      emailVerified: true,
    },
  });

  const receptionistPalermo = await prisma.user.upsert({
    where: { email: 'recepcion.palermo@elgalponpadel.com.ar' },
    update: { fullName: 'Tomás Pereyra' },
    create: {
      email: 'recepcion.palermo@elgalponpadel.com.ar',
      passwordHash: DEV_PLACEHOLDER_PASSWORD_HASH,
      fullName: 'Tomás Pereyra',
      phone: '+5491153334455',
      platformRole: PlatformRole.PLAYER,
      emailVerified: true,
    },
  });

  const ownerCordoba = await prisma.user.upsert({
    where: { email: 'dueno@cordobapadel.com.ar' },
    update: { fullName: 'Valentina Quiroga' },
    create: {
      email: 'dueno@cordobapadel.com.ar',
      passwordHash: DEV_PLACEHOLDER_PASSWORD_HASH,
      fullName: 'Valentina Quiroga',
      phone: '+5493516112233',
      platformRole: PlatformRole.PLAYER,
      emailVerified: true,
    },
  });

  const playerUser = await prisma.user.upsert({
    where: { email: 'martin.gomez@email.com' },
    update: { fullName: 'Martín Gómez' },
    create: {
      email: 'martin.gomez@email.com',
      passwordHash: DEV_PLACEHOLDER_PASSWORD_HASH,
      fullName: 'Martín Gómez',
      phone: '+5491158429310',
      platformRole: PlatformRole.PLAYER,
      emailVerified: true,
    },
  });

  // 2. Seed Organizations (2 organizations across CABA & Córdoba)
  const orgGalpon = await prisma.organization.upsert({
    where: { cuit: '30-71642819-4' },
    update: { name: 'El Galpón Deportes', ownerId: ownerCaba.id },
    create: {
      name: 'El Galpón Deportes',
      legalName: 'Grupo Deportivo El Galpón S.R.L.',
      cuit: '30-71642819-4',
      ownerId: ownerCaba.id,
      status: OrganizationStatus.APPROVED,
    },
  });

  const orgCordoba = await prisma.organization.upsert({
    where: { cuit: '30-71890432-1' },
    update: { name: 'Córdoba Pádel & Fútbol', ownerId: ownerCordoba.id },
    create: {
      name: 'Córdoba Pádel & Fútbol',
      legalName: 'Córdoba Deportes S.A.S.',
      cuit: '30-71890432-1',
      ownerId: ownerCordoba.id,
      status: OrganizationStatus.APPROVED,
    },
  });

  // 3. Seed 3 Venues across 2 provinces with PostGIS Point(4326) geography
  const venuePalermoId = await upsertVenueWithPostgis(prisma, {
    id: randomUUID(),
    organizationId: orgGalpon.id,
    slug: 'el-galpon-palermo',
    name: 'El Galpón Pádel & Fútbol - Sede Palermo',
    description: 'Complejo de pádel blindex techado y fútbol 5 sintético en Palermo Hollywood.',
    province: 'Ciudad Autónoma de Buenos Aires',
    city: 'CABA',
    neighborhood: 'Palermo',
    address: 'Honduras 4850',
    whatsappPhone: '+5491151112233',
    latitude: -34.5889,
    longitude: -58.4305,
    amenities: ['Vestuarios', 'Duchas', 'Buffet', 'Iluminación LED', 'Wi-Fi'],
    depositPercent: 30,
    cancelNoticeHours: 6,
    status: VenueStatus.APPROVED,
  });

  const venueCaballitoId = await upsertVenueWithPostgis(prisma, {
    id: randomUUID(),
    organizationId: orgGalpon.id,
    slug: 'el-galpon-caballito',
    name: 'El Galpón Pádel & Fútbol - Sede Caballito',
    description: 'Sede Caballito con canchas de pádel y fútbol 7 con estacionamiento propio.',
    province: 'Ciudad Autónoma de Buenos Aires',
    city: 'CABA',
    neighborhood: 'Caballito',
    address: 'Av. Rivadavia 5120',
    whatsappPhone: '+5491151112299',
    latitude: -34.6186,
    longitude: -58.4378,
    amenities: ['Vestuarios', 'Estacionamiento', 'Parrilla', 'Iluminación LED'],
    depositPercent: 30,
    cancelNoticeHours: 6,
    status: VenueStatus.APPROVED,
  });

  const venueCordobaId = await upsertVenueWithPostgis(prisma, {
    id: randomUUID(),
    organizationId: orgCordoba.id,
    slug: 'cordoba-padel-center',
    name: 'Córdoba Pádel & Fútbol Center',
    description: 'Complejo deportivo en Nueva Córdoba con pádel cristal panorámico y fútbol 5.',
    province: 'Córdoba',
    city: 'Córdoba Capital',
    neighborhood: 'Nueva Córdoba',
    address: 'Av. Hipólito Yrigoyen 420',
    whatsappPhone: '+5493516112233',
    latitude: -31.4256,
    longitude: -64.1868,
    amenities: ['Vestuarios', 'Buffet', 'Tienda deportiva', 'Iluminación LED'],
    depositPercent: 25,
    cancelNoticeHours: 12,
    status: VenueStatus.APPROVED,
  });

  // 4. Seed VenueMembers (OWNER, MANAGER, RECEPTIONIST)
  const memberships = [
    {
      organizationId: orgGalpon.id,
      venueId: venuePalermoId,
      userId: ownerCaba.id,
      role: VenueRole.OWNER,
    },
    {
      organizationId: orgGalpon.id,
      venueId: venueCaballitoId,
      userId: ownerCaba.id,
      role: VenueRole.OWNER,
    },
    {
      organizationId: orgGalpon.id,
      venueId: venuePalermoId,
      userId: managerPalermo.id,
      role: VenueRole.MANAGER,
      invitedById: ownerCaba.id,
    },
    {
      organizationId: orgGalpon.id,
      venueId: venuePalermoId,
      userId: receptionistPalermo.id,
      role: VenueRole.RECEPTIONIST,
      invitedById: ownerCaba.id,
    },
    {
      organizationId: orgCordoba.id,
      venueId: venueCordobaId,
      userId: ownerCordoba.id,
      role: VenueRole.OWNER,
    },
  ];

  for (const m of memberships) {
    await prisma.venueMember.upsert({
      where: {
        userId_venueId: {
          userId: m.userId,
          venueId: m.venueId,
        },
      },
      update: { role: m.role },
      create: m,
    });
  }

  // 5. Seed OperatingHours (Sun..Sat 09:00 - 23:30) for all 3 venues
  for (const venueId of [venuePalermoId, venueCaballitoId, venueCordobaId]) {
    for (let dayOfWeek = 0; dayOfWeek <= 6; dayOfWeek++) {
      await prisma.operatingHours.upsert({
        where: {
          venueId_dayOfWeek: {
            venueId,
            dayOfWeek,
          },
        },
        update: { openTime: '09:00', closeTime: '23:30', isClosed: false },
        create: {
          venueId,
          dayOfWeek,
          openTime: '09:00',
          closeTime: '23:30',
          closesNextDay: false,
          isClosed: false,
        },
      });
    }
  }

  // 6. Seed Courts (Padel & Fútbol across the 3 venues) if not already seeded
  const courtsByVenue: Array<{
    venueId: string;
    courts: Array<{
      name: string;
      sport: SportType;
      surface: SurfaceType;
      isIndoor: boolean;
      hasLighting: boolean;
      slotDurationMin: number;
      basePriceCents: number;
      peakPriceCents: number;
    }>;
  }> = [
    {
      venueId: venuePalermoId,
      courts: [
        {
          name: 'Cancha 1 · Pádel Blindex Techada',
          sport: SportType.PADEL,
          surface: SurfaceType.BLINDEX,
          isIndoor: true,
          hasLighting: true,
          slotDurationMin: 90,
          basePriceCents: 2800000,
          peakPriceCents: 3600000,
        },
        {
          name: 'Cancha 2 · Pádel Cristal Panorámica',
          sport: SportType.PADEL,
          surface: SurfaceType.CRISTAL,
          isIndoor: true,
          hasLighting: true,
          slotDurationMin: 90,
          basePriceCents: 3000000,
          peakPriceCents: 3800000,
        },
        {
          name: 'Cancha 3 · Fútbol 5 Sintético',
          sport: SportType.FUTBOL_5,
          surface: SurfaceType.SINTETICO,
          isIndoor: false,
          hasLighting: true,
          slotDurationMin: 60,
          basePriceCents: 3200000,
          peakPriceCents: 4000000,
        },
      ],
    },
    {
      venueId: venueCaballitoId,
      courts: [
        {
          name: 'Cancha 1 · Pádel Blindex Caballito',
          sport: SportType.PADEL,
          surface: SurfaceType.BLINDEX,
          isIndoor: true,
          hasLighting: true,
          slotDurationMin: 90,
          basePriceCents: 2600000,
          peakPriceCents: 3300000,
        },
        {
          name: 'Cancha 2 · Fútbol 7 Sintético',
          sport: SportType.FUTBOL_7,
          surface: SurfaceType.SINTETICO,
          isIndoor: false,
          hasLighting: true,
          slotDurationMin: 60,
          basePriceCents: 4200000,
          peakPriceCents: 5200000,
        },
      ],
    },
    {
      venueId: venueCordobaId,
      courts: [
        {
          name: 'Cancha 1 · Pádel Panorámica Nueva Córdoba',
          sport: SportType.PADEL,
          surface: SurfaceType.CRISTAL,
          isIndoor: true,
          hasLighting: true,
          slotDurationMin: 90,
          basePriceCents: 2500000,
          peakPriceCents: 3100000,
        },
        {
          name: 'Cancha 2 · Fútbol 5 Techado',
          sport: SportType.FUTBOL_5,
          surface: SurfaceType.SINTETICO,
          isIndoor: true,
          hasLighting: true,
          slotDurationMin: 60,
          basePriceCents: 2700000,
          peakPriceCents: 3400000,
        },
      ],
    },
  ];

  let totalCourts = 0;
  for (const group of courtsByVenue) {
    for (const c of group.courts) {
      let existing = await prisma.court.findFirst({
        where: { venueId: group.venueId, name: c.name },
      });

      if (!existing) {
        existing = await prisma.court.create({
          data: {
            venueId: group.venueId,
            name: c.name,
            sport: c.sport,
            surface: c.surface,
            isIndoor: c.isIndoor,
            hasLighting: c.hasLighting,
            slotDurationMin: c.slotDurationMin,
            basePriceCents: c.basePriceCents,
          },
        });

        // Weekday evening peak rule (Mon..Fri 18:30 - 23:30)
        for (let day = 1; day <= 5; day++) {
          await prisma.pricingRule.create({
            data: {
              courtId: existing.id,
              name: 'Tarifa Nocturna Hora Pico',
              dayOfWeek: day,
              startTime: '18:30',
              endTime: '23:30',
              priceCents: c.peakPriceCents,
              priority: 10,
            },
          });
        }
      }
      totalCourts += 1;
    }
  }

  // Record initial audit log entry for platform bootstrap
  const existingAudit = await prisma.auditLog.findFirst({
    where: { action: 'SEED_INITIALIZED' },
  });
  if (!existingAudit) {
    await prisma.auditLog.create({
      data: {
        actorId: platformAdmin.id,
        entityType: 'SYSTEM',
        entityId: playerUser.id,
        action: 'SEED_INITIALIZED',
        reason: 'Initial realistic development dataset seeded',
      },
    });
  }

  return {
    usersCount: 6,
    organizationsCount: 2,
    venuesCount: 3,
    courtsCount: totalCourts,
  };
}

async function runCliSeed(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const summary = await seedDatabase(prisma);
    console.info('Seed completed successfully:', summary);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  runCliSeed().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
