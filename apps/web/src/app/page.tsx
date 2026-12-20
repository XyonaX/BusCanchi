import { SportType, formatArsFromCents, sportTypeSchema } from '@canchi/shared';

const FEATURED_SPORTS = [
  { code: sportTypeSchema.parse(SportType.PADEL), label: 'Pádel' },
  { code: sportTypeSchema.parse(SportType.FUTBOL_5), label: 'Fútbol 5' },
  { code: sportTypeSchema.parse(SportType.FUTBOL_7), label: 'Fútbol 7' },
  { code: sportTypeSchema.parse(SportType.FUTBOL_11), label: 'Fútbol 11' },
] as const;

export default function HomePage() {
  const sampleDeposit = formatArsFromCents(1200000);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem', maxWidth: '48rem' }}>
      <h1>Canchi</h1>
      <p>
        Plataforma nacional de búsqueda y reserva de canchas deportivas (ejemplo de seña:{' '}
        <strong>{sampleDeposit}</strong>).
      </p>
      <ul>
        {FEATURED_SPORTS.map((sport) => (
          <li key={sport.code}>
            {sport.label} (<code>{sport.code}</code>)
          </li>
        ))}
      </ul>
    </main>
  );
}
