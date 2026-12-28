'use client';

import { SportType } from '@canchi/shared';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { HeroSearchCard } from './hero-search-card';

const HERO_PILLS = [
  {
    id: 'blindex',
    label: 'Pádel Blindex',
    href: `/buscar?sport=${SportType.PADEL}&surface=BLINDEX`,
  },
  { id: 'futbol5', label: 'Fútbol 5', href: `/buscar?sport=${SportType.FUTBOL_5}` },
  { id: 'futbol7', label: 'Fútbol 7', href: `/buscar?sport=${SportType.FUTBOL_7}` },
  { id: 'techadas', label: 'Techadas · LED', filterKey: 'techada' },
] as const;

export function HomeHero() {
  const [selectedFilters, setSelectedFilters] = useState<string[]>([]);

  function toggleFilter(filterKey: string) {
    setSelectedFilters((prev) =>
      prev.includes(filterKey) ? prev.filter((id) => id !== filterKey) : [...prev, filterKey],
    );
  }

  return (
    <section className="relative overflow-hidden bg-[#041812]">
      {/* Full-bleed background photography */}
      <Image
        src="/images/canchi-hero.webp"
        alt="Jugador en cancha de pádel iluminada por la noche en Buenos Aires"
        fill
        priority
        fetchPriority="high"
        quality={80}
        sizes="100vw"
        className="pointer-events-none object-cover object-[72%_center] md:object-center"
      />

      {/* Directional dark-emerald overlay for high contrast across all viewports */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-linear-to-r from-[#03130f]/95 via-[#051d16]/72 to-[#041812]/20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-linear-to-t from-[#03130f]/90 via-transparent to-[#03130f]/35"
      />

      <div className="relative z-10 mx-auto flex min-h-120 max-w-6xl flex-col justify-between gap-10 px-4 pt-12 pb-8 sm:min-h-130 sm:px-6 sm:pt-16 sm:pb-10 lg:px-8 lg:pt-20 lg:pb-12">
        <div className="animate-fade-up flex max-w-2xl flex-col items-start gap-5">
          {/* Eyebrow location pill */}
          <span className="inline-flex items-center gap-2 rounded-full border border-[#a3e635]/30 bg-[#08241b]/80 px-3.5 py-1.5 text-[11px] font-bold tracking-[0.08em] text-[#d9f99d] uppercase backdrop-blur-xs">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-[#b5f23d] shadow-[0_0_8px_rgba(181,242,50,0.85)]"
            />
            <span>Argentina</span>
          </span>

          {/* Display Headline */}
          <h1 className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-6xl sm:leading-[1.03]">
            Tu próximo partido
            <br />
            <span className="text-[#b5f23d]">empieza acá.</span>
          </h1>

          {/* Concise value proposition */}
          <p className="max-w-lg text-base leading-relaxed text-white/85 sm:text-lg">
            Encontrá canchas de pádel y fútbol cerca tuyo. Elegí tu horario y reservá con una seña
            online.
          </p>

          {/* Translucent dark quick-filter pills */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {HERO_PILLS.map((pill) => {
              if ('href' in pill) {
                return (
                  <Link
                    key={pill.id}
                    href={pill.href}
                    className="inline-flex min-h-9 items-center rounded-full border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white/95 backdrop-blur-xs transition-colors duration-150 hover:border-[#b5f23d]/60 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b5f23d]"
                  >
                    {pill.label}
                  </Link>
                );
              }

              const active = selectedFilters.includes(pill.filterKey);
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleFilter(pill.filterKey)}
                  className={cn(
                    'inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3.5 text-xs font-semibold backdrop-blur-xs transition-colors duration-150',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b5f23d]',
                    active
                      ? 'border-[#b5f23d] bg-[#b5f23d]/20 text-[#d9f99d]'
                      : 'border-white/20 bg-white/10 text-white/95 hover:border-[#b5f23d]/60 hover:bg-white/20',
                  )}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Floating search card anchored at bottom of hero */}
        <HeroSearchCard selectedFilters={selectedFilters} />
      </div>
    </section>
  );
}
