'use client';

import {
  formatArsFromCents,
  isValidArgentineCuit,
  normalizeArgentineCuit,
  type MyVenueDto,
  type OrganizationDto,
  type VenueDto,
} from '@canchi/shared';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { ArgentinaLocationOption } from '@/components/search/argentina-locations';
import { LocationCombobox } from '@/components/search/location-combobox';
import { Badge, Button, Card, Input, PhoneInputField, Skeleton } from '@/components/ui';
import { ApiError } from '@/lib/api-client';
import { useOptionalAuth } from '@/lib/auth-context';
import { b2bApi } from '@/lib/b2b-api';
import { VENUE_AMENITY_OPTIONS } from '@/lib/b2b-validation';
import { cn } from '@/lib/cn';
import { validateOptionalPhone } from '@/lib/form-input-guards';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';

const VenuePinMap = dynamic(
  () => import('./venue-pin-map').then((mod) => ({ default: mod.VenuePinMap })),
  {
    ssr: false,
    loading: () => <Skeleton className="h-72 w-full rounded-xl" />,
  },
);

const DEFAULT_LATITUDE = -34.5889;
const DEFAULT_LONGITUDE = -58.4265;
const DEPOSIT_PRESETS = [20, 30, 50, 100] as const;
const CANCEL_NOTICE_PRESETS = [3, 6, 12, 24] as const;
const EXAMPLE_PRICE_CENTS = 3_000_000;

const STEPS = [
  { id: 1, title: 'Organización', icon: Building2 },
  { id: 2, title: 'Sede y Ubicación', icon: MapPin },
  { id: 3, title: 'Políticas', icon: ShieldCheck },
] as const;

type WizardStep = 1 | 2 | 3;

export function OnboardingWizardView() {
  const auth = useOptionalAuth();
  const setActiveVenueId = useDashboardVenueStore((s) => s.setActiveVenueId);

  const [step, setStep] = useState<WizardStep>(1);
  const [organizations, setOrganizations] = useState<OrganizationDto[]>([]);
  const [existingVenues, setExistingVenues] = useState<MyVenueDto[]>([]);
  const [isLoadingOrgs, setIsLoadingOrgs] = useState(true);

  // Step 1: Organization
  const [orgMode, setOrgMode] = useState<'existing' | 'new'>('new');
  const [selectedOrgId, setSelectedOrgId] = useState<string>('');
  const [orgName, setOrgName] = useState('');
  const [orgLegalName, setOrgLegalName] = useState('');
  const [orgCuit, setOrgCuit] = useState('');

  // Step 2: Venue & Location
  const [venueName, setVenueName] = useState('');
  const [venueDescription, setVenueDescription] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [locationQuery, setLocationQuery] = useState('');
  const [province, setProvince] = useState('CABA');
  const [city, setCity] = useState('Buenos Aires');
  const [neighborhood, setNeighborhood] = useState('');
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState<number>(DEFAULT_LATITUDE);
  const [longitude, setLongitude] = useState<number>(DEFAULT_LONGITUDE);
  const [amenities, setAmenities] = useState<string[]>(['Estacionamiento', 'Vestuarios']);

  // Step 3: Policies
  const [depositPercent, setDepositPercent] = useState(30);
  const [cancelNoticeHours, setCancelNoticeHours] = useState(6);

  // Feedback & Result
  const [stepErrors, setStepErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdVenue, setCreatedVenue] = useState<VenueDto | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadExisting() {
      setIsLoadingOrgs(true);
      try {
        const [orgs, venues] = await Promise.all([
          b2bApi.listMyOrganizations(controller.signal),
          b2bApi.listMyVenues(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setOrganizations(orgs);
        setExistingVenues(venues);
        if (orgs.length > 0) {
          setOrgMode('existing');
          setSelectedOrgId(orgs[0]!.id);
        }
      } catch {
        // Leave user in "new organization" mode if preloading fails
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingOrgs(false);
        }
      }
    }

    void loadExisting();
    return () => controller.abort();
  }, []);

  const selectedOrganization = useMemo(
    () => organizations.find((o) => o.id === selectedOrgId) ?? null,
    [organizations, selectedOrgId],
  );

  const exampleDepositCents = Math.round((EXAMPLE_PRICE_CENTS * depositPercent) / 100);
  const exampleBalanceCents = Math.max(0, EXAMPLE_PRICE_CENTS - exampleDepositCents);

  function handleSelectLocation(option: ArgentinaLocationOption) {
    setLocationQuery(option.label);
    setProvince(option.province);
    if (option.kind === 'barrio') {
      setCity(option.province === 'CABA' ? 'Buenos Aires' : option.label);
      setNeighborhood(option.label);
    } else if (option.kind === 'localidad') {
      setCity(option.label);
      setNeighborhood('');
    } else {
      setCity(option.label);
      setNeighborhood('');
    }
    setLatitude(Number(option.lat.toFixed(6)));
    setLongitude(Number(option.lng.toFixed(6)));
    setStepErrors((prev) => ({ ...prev, province: '', city: '', coordinates: '' }));
  }

  function handleGeolocate(coords: { lat: number; lng: number }) {
    setLatitude(Number(coords.lat.toFixed(6)));
    setLongitude(Number(coords.lng.toFixed(6)));
    setStepErrors((prev) => ({ ...prev, coordinates: '' }));
  }

  function toggleAmenity(amenity: string) {
    setAmenities((prev) =>
      prev.includes(amenity) ? prev.filter((item) => item !== amenity) : [...prev, amenity],
    );
  }

  function validateStep1(): boolean {
    const errors: Record<string, string> = {};
    if (orgMode === 'existing') {
      if (!selectedOrgId) {
        errors.organization = 'Seleccioná una organización existente o creá una nueva.';
      }
    } else {
      if (orgName.trim().length < 2) {
        errors.orgName = 'Ingresá el nombre comercial de la organización (mínimo 2 caracteres).';
      }
      if (!isValidArgentineCuit(orgCuit)) {
        errors.orgCuit =
          'Ingresá un CUIT argentino válido (11 dígitos con dígito verificador AFIP correcto).';
      }
    }
    setStepErrors(errors);
    return Object.keys(errors).length === 0;
  }

  function validateStep2(): boolean {
    const errors: Record<string, string> = {};
    if (venueName.trim().length < 2) {
      errors.venueName = 'Ingresá el nombre de la sede (mínimo 2 caracteres).';
    }
    if (province.trim().length < 2) {
      errors.province = 'Indicá la provincia.';
    }
    if (city.trim().length < 2) {
      errors.city = 'Indicá la ciudad o localidad.';
    }
    if (address.trim().length < 4) {
      errors.address = 'Ingresá la dirección completa (mínimo 4 caracteres).';
    }
    const phoneError = validateOptionalPhone(whatsappPhone);
    if (phoneError) {
      errors.whatsappPhone = phoneError;
    }
    if (
      !Number.isFinite(latitude) ||
      latitude < -90 ||
      latitude > 90 ||
      !Number.isFinite(longitude) ||
      longitude < -180 ||
      longitude > 180
    ) {
      errors.coordinates = 'Indicá coordenadas válidas (latitud -90 a 90, longitud -180 a 180).';
    }
    setStepErrors(errors);
    return Object.keys(errors).length === 0;
  }

  function validateStep3(): boolean {
    const errors: Record<string, string> = {};
    if (!Number.isInteger(depositPercent) || depositPercent < 0 || depositPercent > 100) {
      errors.depositPercent = 'La seña debe ser un número entero entre 0% y 100%.';
    }
    if (!Number.isInteger(cancelNoticeHours) || cancelNoticeHours < 0 || cancelNoticeHours > 168) {
      errors.cancelNoticeHours = 'El aviso de cancelación debe estar entre 0 y 168 horas.';
    }
    setStepErrors(errors);
    return Object.keys(errors).length === 0;
  }

  function handleNext() {
    setSubmitError(null);
    if (step === 1 && validateStep1()) {
      if (orgMode === 'new' && isValidArgentineCuit(orgCuit)) {
        setOrgCuit(normalizeArgentineCuit(orgCuit));
      }
      setStep(2);
    } else if (step === 2 && validateStep2()) {
      setStep(3);
    }
  }

  async function handleSubmit() {
    setSubmitError(null);
    if (!validateStep3()) return;

    setIsSubmitting(true);
    try {
      let targetOrganizationId = selectedOrgId;

      if (orgMode === 'new') {
        const normalizedCuit = normalizeArgentineCuit(orgCuit);
        const createdOrg = await b2bApi.createOrganization({
          name: orgName.trim(),
          legalName: orgLegalName.trim() || undefined,
          cuit: normalizedCuit,
        });
        targetOrganizationId = createdOrg.id;
        setOrganizations((prev) => [...prev, createdOrg]);
        setSelectedOrgId(createdOrg.id);
        setOrgMode('existing');
      }

      const venue = await b2bApi.createVenue({
        organizationId: targetOrganizationId,
        name: venueName.trim(),
        description: venueDescription.trim() || null,
        province: province.trim(),
        city: city.trim(),
        neighborhood: neighborhood.trim() || null,
        address: address.trim(),
        whatsappPhone: whatsappPhone.trim() || null,
        latitude,
        longitude,
        amenities,
        depositPercent,
        cancelNoticeHours,
      });

      setCreatedVenue(venue);
      setActiveVenueId(venue.id);
      if (auth) {
        await auth.refreshVenues();
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setSubmitError(
          'Ya existe una organización registrada con ese CUIT. Si ya es tuya, seleccionala en el Paso 1 para agregar una nueva sede.',
        );
      } else {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'No pudimos completar el alta de la sede. Revisá los datos e intentá nuevamente.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleResetForAnotherVenue() {
    setCreatedVenue(null);
    setVenueName('');
    setVenueDescription('');
    setWhatsappPhone('');
    setLocationQuery('');
    setNeighborhood('');
    setAddress('');
    setSubmitError(null);
    setStepErrors({});
    setStep(organizations.length > 0 ? 2 : 1);
  }

  if (createdVenue) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <Card className="overflow-hidden border-border-default">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#071A14] px-6 py-5 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#BEF264]/15 text-[#BEF264]">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="font-display text-lg font-bold tracking-tight text-[#BEF264]">
                  canchi. gestión
                </p>
                <p className="text-xs text-slate-300">Sede enviada a moderación</p>
              </div>
            </div>
            <Badge variant="warning">Pendiente de revisión</Badge>
          </div>

          <div className="space-y-5 p-6">
            <div>
              <h1 className="font-display text-2xl font-bold text-text-primary">
                ¡Recibimos el alta de {createdVenue.name}!
              </h1>
              <p className="mt-2 text-sm text-text-secondary">
                Tu sede quedó registrada con estado{' '}
                <strong className="text-text-primary">Pendiente de revisión</strong>. Nuestro equipo
                de moderación verificará los datos antes de publicarla en el marketplace. Mientras
                tanto, ya podés cargar tus canchas y fotos.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-border-default bg-surface-canvas p-4 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs text-text-secondary">Dirección</p>
                <p className="font-semibold text-text-primary">{createdVenue.address}</p>
                <p className="text-xs text-text-secondary">
                  {[createdVenue.neighborhood, createdVenue.city, createdVenue.province]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-secondary">Políticas</p>
                <p className="font-semibold text-text-primary tabular-nums">
                  Seña {createdVenue.depositPercent}% · Aviso cancelación{' '}
                  {createdVenue.cancelNoticeHours}h
                </p>
                <p className="font-mono text-xs text-text-secondary tabular-nums">
                  {createdVenue.latitude.toFixed(6)}, {createdVenue.longitude.toFixed(6)}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href="/gestion/canchas" className="flex-1">
                <Button type="button" variant="primary" fullWidth className="min-h-12">
                  Configurar canchas y fotos
                </Button>
              </Link>
              <Link href="/gestion/sedes" className="flex-1">
                <Button type="button" variant="secondary" fullWidth className="min-h-12">
                  Ver mis sedes
                </Button>
              </Link>
            </div>

            <div className="flex justify-center pt-1">
              <Button
                type="button"
                variant="ghost"
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={handleResetForAnotherVenue}
                className="min-h-12"
              >
                Agregar otra sede
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Onboarding de Club / Nueva Sede
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Completá los 3 pasos para publicar tu complejo en Canchi y empezar a recibir reservas
            online.
          </p>
        </div>
        {existingVenues.length > 0 && (
          <Link
            href="/gestion/sedes"
            className="inline-flex min-h-12 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-brand-secondary transition-colors hover:bg-surface-muted"
          >
            Ver mis {existingVenues.length} sede{existingVenues.length === 1 ? '' : 's'}
          </Link>
        )}
      </div>

      {/* Stepper */}
      <nav
        aria-label="Pasos del onboarding"
        className="rounded-2xl border border-border-default bg-surface-card p-4"
      >
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {STEPS.map((item) => {
            const Icon = item.icon;
            const isActive = step === item.id;
            const isCompleted = step > item.id;
            return (
              <li
                key={item.id}
                aria-current={isActive ? 'step' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors',
                  isActive
                    ? 'border-brand-primary bg-brand-primary-soft/60'
                    : isCompleted
                      ? 'border-status-success-border bg-status-success-bg/50'
                      : 'border-border-default bg-surface-canvas',
                )}
              >
                <span
                  className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums',
                    isActive
                      ? 'bg-brand-primary text-text-inverse'
                      : isCompleted
                        ? 'bg-status-success-text text-white'
                        : 'border border-border-strong bg-surface-card text-text-secondary',
                  )}
                >
                  {isCompleted ? <Check className="h-4 w-4" aria-hidden="true" /> : item.id}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-text-secondary">Paso {item.id} de 3</p>
                  <p className="flex items-center gap-1.5 truncate text-sm font-bold text-text-primary">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.title}</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </nav>

      {submitError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      {/* Step Content */}
      <Card className="p-5 sm:p-6">
        {step === 1 && (
          <div className="flex flex-col gap-5">
            <div>
              <h2 className="font-display text-xl font-bold text-text-primary">
                Datos de la Organización
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                Una organización puede administrar múltiples sedes bajo el mismo CUIT.
              </p>
            </div>

            {isLoadingOrgs ? (
              <div role="status" aria-busy="true" className="space-y-3">
                <Skeleton className="h-16 w-full rounded-xl" />
                <Skeleton className="h-16 w-full rounded-xl" />
              </div>
            ) : (
              <>
                {organizations.length > 0 && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      aria-pressed={orgMode === 'existing'}
                      onClick={() => {
                        setOrgMode('existing');
                        setStepErrors({});
                      }}
                      className={cn(
                        'min-h-12 cursor-pointer rounded-xl border p-4 text-left transition-colors',
                        orgMode === 'existing'
                          ? 'border-brand-primary bg-brand-primary-soft/60'
                          : 'border-border-default bg-surface-canvas hover:border-border-strong',
                      )}
                    >
                      <p className="text-sm font-bold text-text-primary">
                        Usar organización existente
                      </p>
                      <p className="mt-0.5 text-xs text-text-secondary">
                        Agregá una nueva sucursal a tu cuenta multi-sede.
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-pressed={orgMode === 'new'}
                      onClick={() => {
                        setOrgMode('new');
                        setStepErrors({});
                      }}
                      className={cn(
                        'min-h-12 cursor-pointer rounded-xl border p-4 text-left transition-colors',
                        orgMode === 'new'
                          ? 'border-brand-primary bg-brand-primary-soft/60'
                          : 'border-border-default bg-surface-canvas hover:border-border-strong',
                      )}
                    >
                      <p className="text-sm font-bold text-text-primary">
                        Crear nueva organización
                      </p>
                      <p className="mt-0.5 text-xs text-text-secondary">
                        Registrá una razón social / CUIT diferente.
                      </p>
                    </button>
                  </div>
                )}

                {orgMode === 'existing' && organizations.length > 0 ? (
                  <fieldset className="space-y-2.5">
                    <legend className="text-sm font-semibold text-text-primary">
                      Seleccioná la organización
                    </legend>
                    <div className="grid grid-cols-1 gap-2.5">
                      {organizations.map((org) => {
                        const selected = org.id === selectedOrgId;
                        return (
                          <label
                            key={org.id}
                            className={cn(
                              'flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors',
                              selected
                                ? 'border-brand-primary bg-brand-primary-soft/50'
                                : 'border-border-default bg-surface-card hover:border-border-strong',
                            )}
                          >
                            <span className="flex items-center gap-3">
                              <input
                                type="radio"
                                name="existingOrganization"
                                value={org.id}
                                checked={selected}
                                onChange={() => setSelectedOrgId(org.id)}
                                className="h-4 w-4 accent-brand-primary"
                              />
                              <span>
                                <span className="block text-sm font-bold text-text-primary">
                                  {org.name}
                                </span>
                                {org.legalName && (
                                  <span className="block text-xs text-text-secondary">
                                    {org.legalName}
                                  </span>
                                )}
                              </span>
                            </span>
                            <Badge variant="neutral" className="tabular-nums">
                              {org.cuit}
                            </Badge>
                          </label>
                        );
                      })}
                    </div>
                    {stepErrors.organization && (
                      <p role="alert" className="text-sm text-status-danger-text">
                        {stepErrors.organization}
                      </p>
                    )}
                  </fieldset>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <Input
                        label="Nombre comercial del club"
                        required
                        placeholder="Ej: El Galpón Deportes"
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                        error={stepErrors.orgName}
                      />
                    </div>
                    <Input
                      label="Razón social (opcional)"
                      placeholder="Ej: El Galpón S.R.L."
                      value={orgLegalName}
                      onChange={(e) => setOrgLegalName(e.target.value)}
                    />
                    <Input
                      label="CUIT"
                      required
                      placeholder="30-71512345-9"
                      helperText="Validamos el dígito verificador AFIP (módulo 11)."
                      value={orgCuit}
                      onChange={(e) => setOrgCuit(e.target.value)}
                      onBlur={() => {
                        if (isValidArgentineCuit(orgCuit)) {
                          setOrgCuit(normalizeArgentineCuit(orgCuit));
                        }
                      }}
                      error={stepErrors.orgCuit}
                      className="tabular-nums"
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="flex flex-col gap-5">
            <div>
              <h2 className="font-display text-xl font-bold text-text-primary">
                Datos de la Sede y Ubicación
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                Ajustá el pin en el mapa para garantizar búsquedas precisas por distancia (PostGIS).
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Input
                  label="Nombre de la sede"
                  required
                  placeholder="Ej: El Galpón - Sede Palermo"
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  error={stepErrors.venueName}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-text-primary">
                  <span>Descripción (opcional)</span>
                  <textarea
                    rows={3}
                    value={venueDescription}
                    onChange={(e) => setVenueDescription(e.target.value)}
                    placeholder="Contale a los jugadores qué hace especial a tu complejo..."
                    className="w-full rounded-md border border-border-default bg-surface-card px-3.5 py-2.5 text-base font-normal text-text-primary placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand-primary"
                  />
                </label>
              </div>

              <div className="sm:col-span-2">
                <LocationCombobox
                  label="Autocompletar localidad y centrar mapa"
                  value={locationQuery}
                  onValueChange={setLocationQuery}
                  onSelectLocation={handleSelectLocation}
                  onGeolocate={handleGeolocate}
                />
              </div>

              <Input
                label="Provincia"
                required
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                error={stepErrors.province}
              />
              <Input
                label="Ciudad / Localidad"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                error={stepErrors.city}
              />
              <Input
                label="Barrio (opcional)"
                placeholder="Ej: Palermo Hollywood"
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
              />
              <PhoneInputField
                label="WhatsApp de recepción (opcional)"
                placeholder="11 5555-8421"
                value={whatsappPhone}
                onChange={(nextValue) => {
                  setWhatsappPhone(nextValue);
                  if (stepErrors.whatsappPhone) {
                    setStepErrors((prev) => ({ ...prev, whatsappPhone: '' }));
                  }
                }}
                error={stepErrors.whatsappPhone}
              />
              <div className="sm:col-span-2">
                <Input
                  label="Dirección"
                  required
                  placeholder="Ej: Honduras 4850"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  error={stepErrors.address}
                />
              </div>
            </div>

            <div className="space-y-3">
              <VenuePinMap
                latitude={latitude}
                longitude={longitude}
                onChange={({ latitude: nextLat, longitude: nextLng }) => {
                  setLatitude(nextLat);
                  setLongitude(nextLng);
                  setStepErrors((prev) => ({ ...prev, coordinates: '' }));
                }}
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Latitud"
                  type="number"
                  step="0.000001"
                  required
                  value={String(latitude)}
                  onChange={(e) => setLatitude(Number(e.target.value))}
                  error={stepErrors.coordinates}
                  className="font-mono tabular-nums"
                />
                <Input
                  label="Longitud"
                  type="number"
                  step="0.000001"
                  required
                  value={String(longitude)}
                  onChange={(e) => setLongitude(Number(e.target.value))}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <fieldset className="space-y-2.5">
              <legend className="text-sm font-semibold text-text-primary">
                Servicios y amenities
              </legend>
              <div className="flex flex-wrap gap-2">
                {VENUE_AMENITY_OPTIONS.map((amenity) => {
                  const active = amenities.includes(amenity);
                  return (
                    <button
                      key={amenity}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleAmenity(amenity)}
                      className={cn(
                        'min-h-12 cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors',
                        active
                          ? 'border-brand-primary bg-brand-primary text-text-inverse'
                          : 'border-border-default bg-surface-canvas text-text-primary hover:border-border-strong',
                      )}
                    >
                      {amenity}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-6">
            <div>
              <h2 className="font-display text-xl font-bold text-text-primary">
                Políticas de Seña y Cancelación
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                Definí cuánto paga el jugador al reservar online y con cuántas horas de anticipación
                puede cancelar sin retención.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Deposit */}
              <div className="space-y-3 rounded-xl border border-border-default bg-surface-canvas p-4">
                <Input
                  label="Seña online (%)"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={String(depositPercent)}
                  onChange={(e) => setDepositPercent(Number(e.target.value))}
                  error={stepErrors.depositPercent}
                  className="tabular-nums"
                />
                <div className="flex flex-wrap gap-2">
                  {DEPOSIT_PRESETS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      aria-pressed={depositPercent === pct}
                      onClick={() => setDepositPercent(pct)}
                      className={cn(
                        'min-h-12 cursor-pointer rounded-full border px-4 text-sm font-semibold tabular-nums transition-colors',
                        depositPercent === pct
                          ? 'border-brand-primary bg-brand-primary text-text-inverse'
                          : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong',
                      )}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
                <div className="space-y-1.5 border-t border-border-default pt-3 text-xs">
                  <p className="font-semibold text-text-primary">
                    Ejemplo sobre un turno de {formatArsFromCents(EXAMPLE_PRICE_CENTS)}
                  </p>
                  <div className="flex items-center justify-between text-text-secondary">
                    <span>Seña online hoy ({depositPercent}%)</span>
                    <span className="font-bold text-brand-primary-text tabular-nums">
                      {formatArsFromCents(exampleDepositCents)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-text-secondary">
                    <span>Saldo restante en sede</span>
                    <span className="font-bold text-text-primary tabular-nums">
                      {formatArsFromCents(exampleBalanceCents)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Cancel notice */}
              <div className="space-y-3 rounded-xl border border-border-default bg-surface-canvas p-4">
                <Input
                  label="Aviso mínimo de cancelación (horas)"
                  type="number"
                  min={0}
                  max={168}
                  step={1}
                  value={String(cancelNoticeHours)}
                  onChange={(e) => setCancelNoticeHours(Number(e.target.value))}
                  error={stepErrors.cancelNoticeHours}
                  className="tabular-nums"
                />
                <div className="flex flex-wrap gap-2">
                  {CANCEL_NOTICE_PRESETS.map((hrs) => (
                    <button
                      key={hrs}
                      type="button"
                      aria-pressed={cancelNoticeHours === hrs}
                      onClick={() => setCancelNoticeHours(hrs)}
                      className={cn(
                        'min-h-12 cursor-pointer rounded-full border px-4 text-sm font-semibold tabular-nums transition-colors',
                        cancelNoticeHours === hrs
                          ? 'border-brand-primary bg-brand-primary text-text-inverse'
                          : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong',
                      )}
                    >
                      {hrs}h
                    </button>
                  ))}
                </div>
                <p className="flex items-start gap-2 border-t border-border-default pt-3 text-xs text-text-secondary">
                  <Clock
                    className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary-text"
                    aria-hidden="true"
                  />
                  <span>
                    Si un jugador cancela con menos de{' '}
                    <strong className="text-text-primary tabular-nums">
                      {cancelNoticeHours} horas
                    </strong>{' '}
                    de anticipación, la seña queda retenida según la política del club.
                  </span>
                </p>
              </div>
            </div>

            {/* Summary */}
            <div className="rounded-xl border border-border-default bg-surface-canvas p-4 text-sm">
              <p className="font-display text-base font-bold text-text-primary">Resumen del alta</p>
              <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-text-secondary">Organización</dt>
                  <dd className="font-semibold text-text-primary">
                    {orgMode === 'existing'
                      ? (selectedOrganization?.name ?? 'Organización seleccionada')
                      : orgName}
                  </dd>
                  <dd className="text-xs text-text-secondary tabular-nums">
                    {orgMode === 'existing' ? selectedOrganization?.cuit : orgCuit}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-text-secondary">Sede y dirección</dt>
                  <dd className="font-semibold text-text-primary">{venueName}</dd>
                  <dd className="text-xs text-text-secondary">
                    {address}, {city}, {province}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-text-secondary">Coordenadas PostGIS</dt>
                  <dd className="font-mono text-xs font-semibold text-text-primary tabular-nums">
                    {latitude.toFixed(6)}, {longitude.toFixed(6)}
                  </dd>
                  <dd className="mt-1 text-xs text-text-secondary">
                    Estado inicial: <strong>Pendiente de revisión</strong>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        )}

        {/* Footer navigation */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border-default pt-5">
          {step > 1 ? (
            <Button
              type="button"
              variant="secondary"
              leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setStepErrors({});
                setStep((prev) => (prev === 3 ? 2 : 1));
              }}
              className="min-h-12"
            >
              Paso anterior
            </Button>
          ) : (
            <span />
          )}

          {step < 3 ? (
            <Button
              type="button"
              variant="primary"
              rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
              onClick={handleNext}
              className="min-h-12"
            >
              Continuar
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              isLoading={isSubmitting}
              leftIcon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void handleSubmit()}
              className="min-h-12"
            >
              Enviar sede a revisión
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
