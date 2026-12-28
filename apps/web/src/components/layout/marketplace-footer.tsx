import { MapPin, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { BrandLogo } from './brand-logo';

interface FooterLinkGroup {
  title: string;
  links: readonly { label: string; href: string }[];
}

const FOOTER_GROUPS: readonly FooterLinkGroup[] = [
  {
    title: 'Explorar',
    links: [
      { label: 'Buscar canchas', href: '/buscar' },
      { label: 'Pádel', href: '/buscar?sport=PADEL' },
      { label: 'Fútbol 5', href: '/buscar?sport=FUTBOL_5' },
      { label: 'Partidos abiertos', href: '/partidos-abiertos' },
    ],
  },
  {
    title: 'Tu cuenta',
    links: [
      { label: 'Mis reservas', href: '/mis-reservas' },
      { label: 'Mi perfil', href: '/perfil' },
      { label: 'Ingresar', href: '/login' },
      { label: 'Crear cuenta', href: '/registro' },
    ],
  },
  {
    title: 'Para complejos',
    links: [
      { label: 'Publicá tu complejo', href: '/gestion/onboarding' },
      { label: 'Panel de gestión', href: '/gestion/agenda' },
      { label: 'KPIs y reportes', href: '/gestion/kpis' },
    ],
  },
] as const;

/**
 * Site-wide footer displayed on tablet and desktop (`>= md`).
 * Intentionally hidden on mobile (`< md`) where the fixed bottom navigation bar lives.
 */
export function MarketplaceFooter() {
  const currentYear = new Date().getFullYear();

  return (
    <footer
      aria-label="Pie de página"
      className="hidden border-t border-border-default bg-surface-card text-text-secondary md:block"
    >
      <div className="mx-auto w-full max-w-7xl px-6 py-10 lg:px-8 lg:py-12">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
          {/* Brand column */}
          <div className="flex flex-col gap-3">
            <BrandLogo href="/" subtitle="Pádel y fútbol" />
            <p className="max-w-xs text-sm leading-relaxed text-text-secondary">
              Buscá disponibilidad real, reservá tu cancha con seña online y gestioná tu complejo
              deportivo desde un solo lugar.
            </p>
            <div className="mt-1 inline-flex items-center gap-2 text-xs font-medium text-brand-primary-text">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Pagos protegidos con Mercado Pago</span>
            </div>
          </div>

          {/* Navigation groups */}
          {FOOTER_GROUPS.map((group) => (
            <nav key={group.title} aria-label={group.title} className="flex flex-col gap-3">
              <h2 className="font-display text-sm font-bold tracking-tight text-text-primary">
                {group.title}
              </h2>
              <ul className="flex flex-col gap-2">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="inline-flex rounded-sm text-sm text-text-secondary transition-colors duration-150 hover:text-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        {/* Bottom bar */}
        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-border-default pt-6 text-xs text-text-muted sm:flex-row sm:items-center">
          <p className="tabular-nums">© {currentYear} Canchi. Todos los derechos reservados.</p>
          <p className="inline-flex items-center gap-1.5 font-medium text-text-secondary">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-primary" aria-hidden="true" />
            <span>Hecho para jugadores y clubes de Argentina</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
