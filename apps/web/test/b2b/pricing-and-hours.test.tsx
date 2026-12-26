// @vitest-environment jsdom

import {
  SportType,
  SurfaceType,
  VenueRole,
  VenueStatus,
  type CourtDto,
  type MyVenueDto,
  type PricingRuleDto,
} from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PricingAndHoursView } from '@/components/b2b/pricing-and-hours-view';
import { b2bApi } from '@/lib/b2b-api';
import {
  buildHourlyPricePreview,
  detectPricingRuleOverlaps,
  validateOperatingHourRow,
} from '@/lib/pricing-preview';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';

const VENUE: MyVenueDto = {
  id: 'venue-1',
  organizationId: 'org-1',
  organizationName: 'Club Palermo',
  slug: 'club-palermo',
  name: 'Club Palermo Sede Central',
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
  rejectionReason: null,
  approvedAt: '2026-12-20T10:00:00.000Z',
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  role: VenueRole.OWNER,
};

const COURT: CourtDto = {
  id: 'court-1',
  venueId: 'venue-1',
  name: 'Cancha 1 Blindex',
  sport: SportType.PADEL,
  surface: SurfaceType.BLINDEX,
  isIndoor: true,
  hasLighting: true,
  slotDurationMin: 60,
  basePriceCents: 2_800_000,
  isActive: true,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const EXISTING_RULE: PricingRuleDto = {
  id: 'rule-1',
  courtId: 'court-1',
  name: 'Pico Nocturno',
  dayOfWeek: 1,
  startTime: '18:00',
  endTime: '22:00',
  priceCents: 3_600_000,
  priority: 10,
  isActive: true,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

beforeEach(() => {
  vi.restoreAllMocks();
  useDashboardVenueStore.setState({ activeVenueId: 'venue-1' });
});

describe('pricing-preview helpers (FE-025)', () => {
  it('validates normal and overnight operating hours', () => {
    expect(
      validateOperatingHourRow({
        dayOfWeek: 1,
        openTime: '22:00',
        closeTime: '08:00',
        closesNextDay: false,
        isClosed: false,
      }),
    ).toMatch(/posterior/i);

    expect(
      validateOperatingHourRow({
        dayOfWeek: 5,
        openTime: '18:00',
        closeTime: '01:00',
        closesNextDay: true,
        isClosed: false,
      }),
    ).toBeNull();

    expect(
      validateOperatingHourRow({
        dayOfWeek: 1,
        openTime: '99:00',
        closeTime: '23:00',
        closesNextDay: false,
        isClosed: false,
      }),
    ).toMatch(/HH:mm/);
  });

  it('detects overlapping pricing rules and builds hourly preview with priority & prorating', () => {
    const overlap = detectPricingRuleOverlaps(
      { dayOfWeek: 1, startTime: '20:00', endTime: '23:00', priority: 10 },
      [EXISTING_RULE],
    );
    expect(overlap.overlaps).toHaveLength(1);
    expect(overlap.hasSamePriorityOverlap).toBe(true);
    expect(overlap.message).toMatch(/Pico Nocturno/);

    const higherPriorityRule: PricingRuleDto = {
      ...EXISTING_RULE,
      id: 'rule-2',
      name: 'Super Pico',
      startTime: '19:30',
      endTime: '20:30',
      priceCents: 4_000_000,
      priority: 20,
    };

    const preview = buildHourlyPricePreview({
      operatingHour: {
        dayOfWeek: 1,
        openTime: '17:00',
        closeTime: '22:00',
        closesNextDay: false,
        isClosed: false,
      },
      court: COURT,
      rules: [EXISTING_RULE, higherPriorityRule],
      dayOfWeek: 1,
    });

    expect(preview).toHaveLength(5);
    expect(preview[0]).toMatchObject({
      startLabel: '17:00',
      priceCents: 2_800_000,
      source: 'BASE_PRICE',
    });
    expect(preview[1]).toMatchObject({
      startLabel: '18:00',
      priceCents: 3_600_000,
      source: 'RULE',
      ruleName: 'Pico Nocturno',
    });
    // 19:00-20:00 crosses rule-1 (36000) and rule-2 (40000) -> prorated 38000
    expect(preview[2]).toMatchObject({
      startLabel: '19:00',
      priceCents: 3_800_000,
      source: 'PRORATED',
    });
  });
});

describe('PricingAndHoursView (FE-025)', () => {
  it('blocks invalid operating hours and saves valid hours', async () => {
    const user = userEvent.setup();
    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValueOnce([VENUE]);
    vi.spyOn(b2bApi, 'getVenueHours').mockResolvedValueOnce([]);
    vi.spyOn(b2bApi, 'listVenueCourts').mockResolvedValueOnce([COURT]);
    vi.spyOn(b2bApi, 'listCourtPricingRules').mockResolvedValueOnce([]);
    const putHoursSpy = vi
      .spyOn(b2bApi, 'putVenueHours')
      .mockImplementationOnce(async (_venueId, input) =>
        input.hours.map((h) => ({ ...h, id: `h-${h.dayOfWeek}`, venueId: 'venue-1' })),
      );

    render(<PricingAndHoursView />);

    const mondayClose = await screen.findByLabelText('Cierre Lunes');
    await user.clear(mondayClose);
    await user.type(mondayClose, '06:00');
    await user.click(screen.getByRole('button', { name: /guardar horarios/i }));

    expect(await screen.findByText(/corregí los horarios marcados en rojo/i)).toBeInTheDocument();
    expect(putHoursSpy).not.toHaveBeenCalled();

    await user.clear(mondayClose);
    await user.type(mondayClose, '23:00');
    await user.click(screen.getByRole('button', { name: /guardar horarios/i }));

    await waitFor(() => {
      expect(putHoursSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/horarios operativos guardados/i)).toBeInTheDocument();
  });

  it('warns about overlapping rules, creates a new rule, updates hourly preview, and deletes it', async () => {
    const user = userEvent.setup();
    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValueOnce([VENUE]);
    vi.spyOn(b2bApi, 'getVenueHours').mockResolvedValueOnce([]);
    vi.spyOn(b2bApi, 'listVenueCourts').mockResolvedValueOnce([COURT]);
    vi.spyOn(b2bApi, 'listCourtPricingRules').mockResolvedValueOnce([EXISTING_RULE]);

    const newRule: PricingRuleDto = {
      id: 'rule-2',
      courtId: 'court-1',
      name: 'Noche Premium',
      dayOfWeek: 1,
      startTime: '20:00',
      endTime: '23:00',
      priceCents: 4_200_000,
      priority: 20,
      isActive: true,
      createdAt: '2026-12-26T10:00:00.000Z',
      updatedAt: '2026-12-26T10:00:00.000Z',
    };

    const createRuleSpy = vi.spyOn(b2bApi, 'createCourtPricingRule').mockResolvedValueOnce(newRule);
    const deleteRuleSpy = vi
      .spyOn(b2bApi, 'deletePricingRule')
      .mockResolvedValueOnce({ deleted: true, ruleId: 'rule-2' });

    render(<PricingAndHoursView />);

    expect((await screen.findAllByText('Pico Nocturno')).length).toBeGreaterThanOrEqual(1);
    // Default draft (18:00-23:00, Lunes) overlaps Pico Nocturno (18:00-22:00) -> warning shown before submit
    expect(screen.getByTestId('pricing-overlap-warning')).toHaveTextContent(/Pico Nocturno/);

    await user.type(screen.getByLabelText(/nombre \(opcional\)/i), 'Noche Premium');
    const startInput = screen.getByLabelText(/desde \(hh:mm\)/i);
    await user.clear(startInput);
    await user.type(startInput, '20:00');
    const priceInput = screen.getByLabelText(/tarifa \(ars\)/i);
    await user.clear(priceInput);
    await user.type(priceInput, '42000');
    const priorityInput = screen.getByLabelText(/prioridad/i);
    await user.clear(priorityInput);
    await user.type(priorityInput, '20');

    await user.click(screen.getByRole('button', { name: /agregar regla/i }));

    await waitFor(() => {
      expect(createRuleSpy).toHaveBeenCalledWith(
        'court-1',
        expect.objectContaining({
          name: 'Noche Premium',
          dayOfWeek: 1,
          startTime: '20:00',
          endTime: '23:00',
          priceCents: 4_200_000,
          priority: 20,
        }),
      );
    });

    expect((await screen.findAllByText('Noche Premium')).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('button', { name: /eliminar regla noche premium/i }));
    await waitFor(() => {
      expect(deleteRuleSpy).toHaveBeenCalledWith('rule-2');
    });
  });
});
