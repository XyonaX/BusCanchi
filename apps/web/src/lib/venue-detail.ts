import {
  ARGENTINA_TIMEZONE,
  AvailabilitySlotStatus,
  calculateDepositCents,
  SportType,
  SurfaceType,
  type AvailabilitySlotDto,
  type PublicVenueDetailDto,
  type VenueAvailabilityDto,
} from '@canchi/shared';

export interface ArgentinaDateOption {
  isoDate: string;
  dayLabel: string;
  shortDate: string;
  isToday: boolean;
  isTomorrow: boolean;
}

const WEEKDAY_LABELS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;

const arDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ARGENTINA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const arTimeFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function toArgentinaIsoDate(date: Date): string {
  return arDateFormatter.format(date);
}

export function formatArgentinaSlotTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '--:--';
  return arTimeFormatter.format(parsed);
}

/**
 * Generates today + next (days - 1) calendar dates in America/Argentina/Buenos_Aires (UTC-3).
 */
export function getArgentinaDateList(
  days = 15,
  baseDate: Date = new Date(),
): ArgentinaDateOption[] {
  const todayIso = toArgentinaIsoDate(baseDate);
  const todayNoonUtc = new Date(`${todayIso}T12:00:00-03:00`).getTime();
  const options: ArgentinaDateOption[] = [];

  for (let offset = 0; offset < days; offset += 1) {
    const current = new Date(todayNoonUtc + offset * 86_400_000);
    const isoDate = toArgentinaIsoDate(current);
    const [, monthStr, dayStr] = isoDate.split('-');
    const dayOfWeek = current.getUTCDay();
    const isToday = offset === 0;
    const isTomorrow = offset === 1;

    options.push({
      isoDate,
      dayLabel: isToday ? 'Hoy' : isTomorrow ? 'Mañana' : (WEEKDAY_LABELS[dayOfWeek] ?? ''),
      shortDate: `${dayStr}/${monthStr}`,
      isToday,
      isTomorrow,
    });
  }

  return options;
}

export const DAY_OF_WEEK_NAMES: readonly string[] = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export const DEMO_VENUE_DETAILS: Readonly<Record<string, PublicVenueDetailDto>> = {
  'el-galpon-palermo': {
    id: 'demo-galpon-palermo',
    slug: 'el-galpon-palermo',
    name: 'El Galpón Pádel Club',
    description:
      'Complejo con 6 canchas panorámicas de blindex y cristal techadas con iluminación LED profesional, vestuarios completos y buffet.',
    province: 'CABA',
    city: 'Palermo',
    neighborhood: 'Palermo Hollywood',
    address: 'Honduras 4850',
    whatsappPhone: '+5491155551010',
    latitude: -34.5889,
    longitude: -58.4265,
    amenities: [
      'Estacionamiento',
      'Vestuarios',
      'Buffet',
      'Iluminación LED',
      'Alquiler de paletas',
    ],
    depositPercent: 30,
    cancelNoticeHours: 6,
    photos: [],
    operatingHours: [1, 2, 3, 4, 5, 6, 0].map((dayOfWeek) => ({
      dayOfWeek,
      openTime: '08:00',
      closeTime: dayOfWeek === 5 || dayOfWeek === 6 ? '01:00' : '23:00',
      closesNextDay: dayOfWeek === 5 || dayOfWeek === 6,
      isClosed: false,
    })),
    courts: [
      {
        id: 'demo-court-palermo-1',
        name: 'Cancha 1 — Panorámica Blindex',
        sport: SportType.PADEL,
        surface: SurfaceType.BLINDEX,
        isIndoor: true,
        hasLighting: true,
        slotDurationMin: 60,
        basePriceCents: 2_800_000,
      },
      {
        id: 'demo-court-palermo-2',
        name: 'Cancha 2 — Cristal Techada',
        sport: SportType.PADEL,
        surface: SurfaceType.CRISTAL,
        isIndoor: true,
        hasLighting: true,
        slotDurationMin: 60,
        basePriceCents: 3_200_000,
      },
    ],
    sports: [SportType.PADEL],
    minPriceCents: 2_800_000,
    maxPriceCents: 3_200_000,
  },
  'la-bombonerita-caballito': {
    id: 'demo-bombonerita-caballito',
    slug: 'la-bombonerita-caballito',
    name: 'La Bombonerita Fútbol 5',
    description:
      'Canchas de césped sintético de última generación para Fútbol 5 y Fútbol 7, parrilla para tercer tiempo y vestuarios con agua caliente.',
    province: 'CABA',
    city: 'Caballito',
    neighborhood: 'Caballito Norte',
    address: 'Av. Rivadavia 5120',
    whatsappPhone: '+5491155552020',
    latitude: -34.6188,
    longitude: -58.4368,
    amenities: ['Vestuarios', 'Parrilla', 'Buffet', 'Iluminación LED'],
    depositPercent: 30,
    cancelNoticeHours: 6,
    photos: [],
    operatingHours: [1, 2, 3, 4, 5, 6, 0].map((dayOfWeek) => ({
      dayOfWeek,
      openTime: '09:00',
      closeTime: '23:00',
      closesNextDay: false,
      isClosed: false,
    })),
    courts: [
      {
        id: 'demo-court-caballito-1',
        name: 'Cancha 1 — Fútbol 5',
        sport: SportType.FUTBOL_5,
        surface: SurfaceType.SINTETICO,
        isIndoor: false,
        hasLighting: true,
        slotDurationMin: 60,
        basePriceCents: 2_600_000,
      },
      {
        id: 'demo-court-caballito-2',
        name: 'Cancha 2 — Fútbol 7',
        sport: SportType.FUTBOL_7,
        surface: SurfaceType.SINTETICO,
        isIndoor: false,
        hasLighting: true,
        slotDurationMin: 60,
        basePriceCents: 3_900_000,
      },
    ],
    sports: [SportType.FUTBOL_5, SportType.FUTBOL_7],
    minPriceCents: 2_600_000,
    maxPriceCents: 3_900_000,
  },
  'belgrano-padel-arena': {
    id: 'demo-belgrano-athletic',
    slug: 'belgrano-padel-arena',
    name: 'Belgrano Pádel Arena',
    description:
      'Arena climatizada con canchas de cristal indoor, estacionamiento cubierto y tienda deportiva.',
    province: 'CABA',
    city: 'Belgrano',
    neighborhood: 'Bajo Belgrano',
    address: 'Juramento 2180',
    whatsappPhone: '+5491155553030',
    latitude: -34.5621,
    longitude: -58.4563,
    amenities: ['Estacionamiento', 'Vestuarios', 'Climatización', 'Iluminación LED'],
    depositPercent: 30,
    cancelNoticeHours: 8,
    photos: [],
    operatingHours: [1, 2, 3, 4, 5, 6, 0].map((dayOfWeek) => ({
      dayOfWeek,
      openTime: '08:00',
      closeTime: '23:00',
      closesNextDay: false,
      isClosed: false,
    })),
    courts: [
      {
        id: 'demo-court-belgrano-1',
        name: 'Cancha Central — Cristal',
        sport: SportType.PADEL,
        surface: SurfaceType.CRISTAL,
        isIndoor: true,
        hasLighting: true,
        slotDurationMin: 60,
        basePriceCents: 3_100_000,
      },
    ],
    sports: [SportType.PADEL],
    minPriceCents: 3_100_000,
    maxPriceCents: 3_100_000,
  },
};

export function buildDemoAvailability(
  venue: PublicVenueDetailDto,
  date: string,
  sport?: SportType,
  now: Date = new Date(),
): VenueAvailabilityDto {
  const courts = sport ? venue.courts.filter((c) => c.sport === sport) : venue.courts;
  const midnightMs = new Date(`${date}T00:00:00-03:00`).getTime();
  const nowMs = now.getTime();
  const slots: AvailabilitySlotDto[] = [];

  for (const [courtIdx, court] of courts.entries()) {
    for (let hour = 14; hour < 23; hour += 1) {
      const startsAtMs = midnightMs + hour * 3_600_000;
      const endsAtMs = startsAtMs + court.slotDurationMin * 60_000;
      const isPrime = hour >= 18;
      const priceCents = isPrime ? Math.round(court.basePriceCents * 1.2) : court.basePriceCents;
      const depositCents = calculateDepositCents(priceCents, venue.depositPercent);
      const isPast = startsAtMs <= nowMs;
      const isDemoOccupied = (hour + courtIdx) % 4 === 1;

      slots.push({
        courtId: court.id,
        startsAt: new Date(startsAtMs).toISOString(),
        endsAt: new Date(endsAtMs).toISOString(),
        status:
          isPast || isDemoOccupied
            ? AvailabilitySlotStatus.UNAVAILABLE
            : AvailabilitySlotStatus.AVAILABLE,
        priceCents,
        depositCents,
      });
    }
  }

  return {
    venueId: venue.id,
    date,
    timezone: ARGENTINA_TIMEZONE,
    sport: sport ?? null,
    courts,
    slots,
  };
}
