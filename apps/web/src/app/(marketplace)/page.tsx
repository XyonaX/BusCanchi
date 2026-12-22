import {
  ArrowRight,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  MapPin,
  QrCode,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import {
  FEATURED_VENUES,
  FeaturedVenueCard,
  HeroSearchCard,
  POPULAR_ZONES,
} from '@/components/home';
import { Badge, Card } from '@/components/ui';

const TRUST_PILLARS = [
  {
    id: 'booking',
    step: '01',
    title: 'Reservá en 30 segundos',
    description:
      'Elegí deporte, horario libre y confirmá el turno al instante sin esperar respuestas por WhatsApp.',
    icon: Zap,
    tone: 'emerald' as const,
  },
  {
    id: 'payment',
    step: '02',
    title: 'Seña protegida online',
    description:
      'Abonás solo la seña con Mercado Pago y el resto lo pagás en el club. Transparencia total en ARS.',
    icon: ShieldCheck,
    tone: 'blue' as const,
  },
  {
    id: 'ticket',
    step: '03',
    title: 'Comprobante QR offline',
    description:
      'Tu entrada queda guardada en tu celular para mostrarla en recepción aunque no tengas señal.',
    icon: QrCode,
    tone: 'emerald' as const,
  },
] as const;

const METRICS = [
  { id: 'clubs', value: '+120', label: 'Clubes verificados' },
  { id: 'courts', value: '+480', label: 'Canchas activas' },
  { id: 'time', value: '30 s', label: 'Reserva promedio' },
  { id: 'rating', value: '4.9/5', label: 'Calificación jugadores' },
] as const;

export default function HomePage() {
  return (
    <div className="flex flex-col">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-border-default bg-surface-canvas">
        <Image
          src="/images/canchi-hero.webp"
          alt="Canchas de pádel y fútbol listas para reservar en Canchi"
          fill
          priority
          sizes="100vw"
          className="pointer-events-none object-cover object-center opacity-20 dark:opacity-25"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-surface-canvas/90 via-surface-canvas/80 to-surface-canvas"
        />
        <div
          aria-hidden="true"
          className="bg-court-grid pointer-events-none absolute inset-0 opacity-60"
        />
        <div
          aria-hidden="true"
          className="animate-float-slow pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-brand-primary/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -bottom-24 h-80 w-80 rounded-full bg-brand-secondary/10 blur-3xl"
        />

        <div className="relative mx-auto flex max-w-6xl flex-col gap-8 px-4 pt-10 pb-12 sm:px-6 sm:pt-14 sm:pb-16 lg:px-8">
          <div className="animate-fade-up flex flex-col items-start gap-4">
            <Badge variant="success" icon={<Sparkles className="h-3.5 w-3.5" />}>
              Disponibilidad en tiempo real en toda Argentina
            </Badge>

            <h1 className="font-display max-w-3xl text-3xl font-extrabold tracking-tight text-text-primary sm:text-5xl sm:leading-[1.1]">
              Reservá tu cancha de <span className="text-brand-primary">pádel o fútbol</span> al
              instante
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-text-secondary sm:text-lg">
              Encontrá complejos verificados cerca de tu zona, mirá horarios libres reales y asegurá
              tu turno con seña online. Sin llamadas ni esperas.
            </p>
          </div>

          <HeroSearchCard />

          {/* Compact stats bar */}
          <dl className="animate-fade-up animate-delay-300 grid grid-cols-2 gap-4 border-t border-border-default pt-6 sm:grid-cols-4">
            {METRICS.map((metric) => (
              <div key={metric.id} className="flex flex-col gap-0.5">
                <dt className="text-xs font-medium text-text-secondary sm:text-sm">
                  {metric.label}
                </dt>
                <dd className="font-display text-2xl font-bold tracking-tight text-text-primary tabular-nums sm:text-3xl">
                  {metric.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Featured Venues */}
      <section
        aria-labelledby="featured-venues-heading"
        className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
      >
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wider text-brand-primary uppercase">
              Selección destacada
            </p>
            <h2
              id="featured-venues-heading"
              className="font-display mt-1 text-2xl font-bold tracking-tight text-text-primary sm:text-3xl"
            >
              Complejos con turnos libres hoy
            </h2>
            <p className="mt-1 text-sm text-text-secondary sm:text-base">
              Elegí un horario y reservá directo con confirmación inmediata.
            </p>
          </div>

          <Link
            href="/buscar"
            className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-3 text-sm font-semibold text-brand-secondary transition-colors hover:bg-brand-secondary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary sm:self-auto"
          >
            <span>Ver todos los complejos</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {FEATURED_VENUES.map((venue) => (
            <FeaturedVenueCard key={venue.id} venue={venue} />
          ))}
        </div>
      </section>

      {/* Value Proposition / How it works */}
      <section
        aria-labelledby="how-it-works-heading"
        className="border-y border-border-default bg-surface-card"
      >
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="mb-10 max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-brand-primary uppercase">
              Cómo funciona
            </p>
            <h2
              id="how-it-works-heading"
              className="font-display mt-1 text-2xl font-bold tracking-tight text-text-primary sm:text-3xl"
            >
              De buscar turno a entrar a la cancha en tres pasos
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {TRUST_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <Card
                  key={pillar.id}
                  className="flex flex-col gap-4 border-border-default bg-surface-canvas p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--shadow-card-hover)]"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={
                        pillar.tone === 'blue'
                          ? 'inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-secondary-soft text-brand-secondary'
                          : 'inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-primary-soft text-brand-primary'
                      }
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="font-display text-sm font-bold text-text-muted tabular-nums">
                      {pillar.step}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <h3 className="font-display text-lg font-bold text-text-primary">
                      {pillar.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-text-secondary">
                      {pillar.description}
                    </p>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Popular Zones */}
      <section
        aria-labelledby="popular-zones-heading"
        className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
      >
        <div className="mb-8 flex flex-col gap-2">
          <p className="text-xs font-semibold tracking-wider text-brand-primary uppercase">
            Explorá por barrio
          </p>
          <h2
            id="popular-zones-heading"
            className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl"
          >
            Zonas más buscadas
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {POPULAR_ZONES.map((zone) => (
            <Link
              key={zone.id}
              href={`/buscar?q=${encodeURIComponent(zone.query)}`}
              className="group flex min-h-16 items-center justify-between rounded-xl border border-border-default bg-surface-card p-4 transition-all duration-150 hover:border-brand-primary hover:bg-brand-primary-soft/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-canvas text-brand-primary transition-colors group-hover:bg-brand-primary group-hover:text-text-inverse">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-display text-base font-bold text-text-primary">{zone.title}</p>
                  <p className="text-xs text-text-secondary tabular-nums">
                    {zone.province} · {zone.venuesCount} complejos
                  </p>
                </div>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand-primary"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      </section>

      {/* B2B Club Owner CTA Banner */}
      <section
        aria-labelledby="b2b-cta-heading"
        className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6 lg:px-8"
      >
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0f172a] via-[#064e3b] to-[#047857] p-6 text-text-inverse shadow-[var(--shadow-overlay)] sm:p-10 lg:p-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-20 h-64 w-64 rounded-full bg-white/10 blur-3xl"
          />

          <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="flex flex-col gap-4 lg:col-span-8">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-text-inverse backdrop-blur-xs">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Para dueños y encargados de complejos</span>
              </span>

              <h2
                id="b2b-cta-heading"
                className="font-display text-2xl font-bold tracking-tight sm:text-3xl lg:text-4xl text-white"
              >
                Llená tu agenda y cobrá señas sin perder tiempo
              </h2>

              <p className="max-w-2xl text-sm leading-relaxed text-white/85 sm:text-base">
                Gestioná todas tus canchas desde una sola grilla en tiempo real, evitá cancelaciones
                con señas automáticas por Mercado Pago y accedé a métricas claras de ocupación.
              </p>

              <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-white/90 sm:text-sm">
                <li className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  <span>Agenda multi-cancha</span>
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <CalendarCheck2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  <span>Señas y liquidaciones</span>
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  <span>Alta en 5 minutos</span>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row lg:col-span-4 lg:flex-col lg:items-stretch">
              <Link
                href="/gestion/onboarding"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-bold text-[#065f46] shadow-xs transition-all duration-150 hover:bg-emerald-50 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span>Sumá tu club gratis</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              <Link
                href="/gestion"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-xs transition-all duration-150 hover:bg-white/20 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span>Ver panel de gestión</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
