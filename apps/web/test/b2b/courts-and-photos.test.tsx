// @vitest-environment jsdom

import {
  SportType,
  SurfaceType,
  VENUE_PHOTO_MAX_BYTES,
  VenueRole,
  VenueStatus,
  type CourtDto,
  type MyVenueDto,
  type VenuePhotoDto,
} from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CourtsAndPhotosView } from '@/components/b2b/courts-and-photos-view';
import { VenuePhotosManager } from '@/components/b2b/venue-photos-manager';
import { b2bApi } from '@/lib/b2b-api';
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

const COURT_1: CourtDto = {
  id: 'court-1',
  venueId: 'venue-1',
  name: 'Cancha 1 Blindex',
  sport: SportType.PADEL,
  surface: SurfaceType.BLINDEX,
  isIndoor: true,
  hasLighting: true,
  slotDurationMin: 60,
  basePriceCents: 3_000_000,
  isActive: true,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const PHOTO_1: VenuePhotoDto = {
  id: 'photo-1',
  venueId: 'venue-1',
  thumbUrl: 'https://cdn.example.com/1/thumb.webp',
  cardUrl: 'https://cdn.example.com/1/card.webp',
  fullUrl: 'https://cdn.example.com/1/full.webp',
  altText: 'Cancha principal',
  sortOrder: 0,
  isPrimary: true,
  createdAt: '2026-12-20T10:00:00.000Z',
};

const PHOTO_2: VenuePhotoDto = {
  id: 'photo-2',
  venueId: 'venue-1',
  thumbUrl: 'https://cdn.example.com/2/thumb.webp',
  cardUrl: 'https://cdn.example.com/2/card.webp',
  fullUrl: 'https://cdn.example.com/2/full.webp',
  altText: 'Cancha techada',
  sortOrder: 1,
  isPrimary: false,
  createdAt: '2026-12-20T10:05:00.000Z',
};

beforeEach(() => {
  vi.restoreAllMocks();
  useDashboardVenueStore.setState({ activeVenueId: 'venue-1' });

  const createObj = vi.fn().mockReturnValue('blob:mock-preview');
  const revokeObj = vi.fn();
  if (typeof URL.createObjectURL === 'function') {
    vi.spyOn(URL, 'createObjectURL').mockImplementation(createObj);
  } else {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObj });
  }
  if (typeof URL.revokeObjectURL === 'function') {
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revokeObj);
  } else {
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObj });
  }
});

describe('CourtsAndPhotosView (FE-024)', () => {
  it('lists courts, creates a new court, edits it, and toggles isActive with quick switch', async () => {
    const user = userEvent.setup();

    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValueOnce([VENUE]);
    vi.spyOn(b2bApi, 'listVenueCourts').mockResolvedValueOnce([COURT_1]);
    vi.spyOn(b2bApi, 'listVenuePhotos').mockResolvedValueOnce([PHOTO_1]);

    const createdCourt: CourtDto = {
      ...COURT_1,
      id: 'court-2',
      name: 'Cancha 2 Fútbol',
      sport: SportType.FUTBOL_5,
      surface: SurfaceType.SINTETICO,
      basePriceCents: 4_000_000,
    };
    const createCourtSpy = vi.spyOn(b2bApi, 'createCourt').mockResolvedValueOnce(createdCourt);
    const updateCourtSpy = vi
      .spyOn(b2bApi, 'updateCourt')
      .mockResolvedValueOnce({ ...COURT_1, isActive: false })
      .mockResolvedValueOnce({ ...createdCourt, name: 'Cancha 2 Sintético Pro' });

    render(<CourtsAndPhotosView />);

    expect(await screen.findByText('Cancha 1 Blindex')).toBeInTheDocument();

    // Quick toggle switch
    const toggleBtn = screen.getByRole('switch', {
      name: /activar o desactivar cancha 1 blindex/i,
    });
    expect(toggleBtn).toHaveAttribute('aria-checked', 'true');
    await user.click(toggleBtn);

    await waitFor(() => {
      expect(updateCourtSpy).toHaveBeenCalledWith('court-1', { isActive: false });
      expect(toggleBtn).toHaveAttribute('aria-checked', 'false');
    });

    // Create court modal
    await user.click(screen.getByRole('button', { name: /nueva cancha/i }));
    await user.type(screen.getByLabelText(/nombre de la cancha/i), 'Cancha 2 Fútbol');
    await user.selectOptions(screen.getByLabelText(/deporte/i), SportType.FUTBOL_5);
    await user.selectOptions(screen.getByLabelText(/superficie/i), SurfaceType.SINTETICO);
    const priceInput = screen.getByLabelText(/tarifa base/i);
    await user.clear(priceInput);
    await user.type(priceInput, '40000');
    await user.click(screen.getByRole('button', { name: /crear cancha/i }));

    await waitFor(() => {
      expect(createCourtSpy).toHaveBeenCalledWith(
        'venue-1',
        expect.objectContaining({
          name: 'Cancha 2 Fútbol',
          sport: SportType.FUTBOL_5,
          surface: SurfaceType.SINTETICO,
          basePriceCents: 4_000_000,
        }),
      );
    });
    expect(await screen.findByText('Cancha 2 Fútbol')).toBeInTheDocument();

    // Edit newly created court
    const editButtons = screen.getAllByRole('button', { name: /editar/i });
    await user.click(editButtons[1]!);
    const editName = screen.getByLabelText(/nombre de la cancha/i);
    await user.clear(editName);
    await user.type(editName, 'Cancha 2 Sintético Pro');
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));

    await waitFor(() => {
      expect(updateCourtSpy).toHaveBeenCalledWith(
        'court-2',
        expect.objectContaining({ name: 'Cancha 2 Sintético Pro' }),
      );
    });
    expect(await screen.findByText('Cancha 2 Sintético Pro')).toBeInTheDocument();
  });
});

describe('VenuePhotosManager (FE-024)', () => {
  it('rejects invalid file format and oversized files before calling upload endpoint', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const uploadSpy = vi.spyOn(b2bApi, 'uploadVenuePhoto');

    render(<VenuePhotosManager venueId="venue-1" canEdit initialPhotos={[PHOTO_1]} />);

    const input = screen.getByLabelText(/seleccionar fotos para subir/i);

    const invalidPdf = new File(['pdf'], 'contrato.pdf', { type: 'application/pdf' });
    await user.upload(input, invalidPdf);
    expect(await screen.findByRole('alert')).toHaveTextContent(/formato válido/i);
    expect(uploadSpy).not.toHaveBeenCalled();

    const oversized = new File([new Uint8Array(VENUE_PHOTO_MAX_BYTES + 1)], 'huge.png', {
      type: 'image/png',
    });
    await user.upload(input, oversized);
    expect(await screen.findByRole('alert')).toHaveTextContent(/5 mb/i);
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it('shows upload progress bar, reorders photos, and deletes a photo', async () => {
    const user = userEvent.setup();
    let resolveUpload!: (photo: VenuePhotoDto) => void;
    let triggerProgress!: (percent: number) => void;

    const uploadSpy = vi.spyOn(b2bApi, 'uploadVenuePhoto').mockImplementationOnce(
      (_venueId, _file, opts) =>
        new Promise<VenuePhotoDto>((resolve) => {
          triggerProgress = opts?.onProgress ?? (() => {});
          resolveUpload = resolve;
        }),
    );

    const reorderSpy = vi.spyOn(b2bApi, 'reorderVenuePhotos').mockResolvedValueOnce([
      { ...PHOTO_2, sortOrder: 0, isPrimary: true },
      { ...PHOTO_1, sortOrder: 1, isPrimary: false },
    ]);
    const deleteSpy = vi.spyOn(b2bApi, 'deleteVenuePhoto').mockResolvedValueOnce({ deleted: true });

    render(<VenuePhotosManager venueId="venue-1" canEdit initialPhotos={[PHOTO_1]} />);

    const input = screen.getByLabelText(/seleccionar fotos para subir/i);
    const validPng = new File(['png-bytes'], 'cancha-2.png', { type: 'image/png' });
    await user.upload(input, validPng);

    // Optimistic preview + progressbar visible before promise settles
    const progressbar = await screen.findByRole('progressbar', {
      name: /progreso de subida de cancha-2\.png/i,
    });
    triggerProgress(65);
    await waitFor(() => {
      expect(progressbar).toHaveAttribute('aria-valuenow', '65');
    });

    resolveUpload(PHOTO_2);
    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
      expect(screen.getByText('2 / 10 fotos')).toBeInTheDocument();
    });

    // Reorder photo 2 to primary ("Usar foto 2 como portada")
    await user.click(screen.getByRole('button', { name: /usar foto 2 como portada/i }));
    await waitFor(() => {
      expect(reorderSpy).toHaveBeenCalledWith('venue-1', ['photo-2', 'photo-1']);
    });

    // Delete photo 2
    await user.click(screen.getByRole('button', { name: /eliminar foto 1/i }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('venue-1', 'photo-2');
      expect(screen.getByText('1 / 10 fotos')).toBeInTheDocument();
    });
  });
});
