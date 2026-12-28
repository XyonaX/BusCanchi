import { ArrowLeft, SearchX } from 'lucide-react';
import Link from 'next/link';

export default function VenueNotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-card text-text-secondary">
        <SearchX className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="font-display text-2xl font-bold text-text-primary">Complejo no encontrado</h1>
      <p className="mt-2 text-sm text-text-secondary">
        Esta sede no existe, todavía no fue aprobada o cambió su enlace.
      </p>
      <Link
        href="/buscar"
        className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-lg bg-brand-primary px-5 text-sm font-semibold text-text-inverse transition-colors hover:bg-brand-primary-hover"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Explorar canchas disponibles
      </Link>
    </div>
  );
}
