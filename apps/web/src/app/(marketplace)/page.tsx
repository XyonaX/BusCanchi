import { SportType, formatArsFromCents, sportTypeSchema } from '@canchi/shared';
import { CheckCircle2, MapPin, Search } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui';

const FEATURED_SPORTS = [
  { code: sportTypeSchema.parse(SportType.PADEL), label: 'Pádel' },
  { code: sportTypeSchema.parse(SportType.FUTBOL_5), label: 'Fútbol 5' },
  { code: sportTypeSchema.parse(SportType.FUTBOL_7), label: 'Fútbol 7' },
  { code: sportTypeSchema.parse(SportType.FUTBOL_11), label: 'Fútbol 11' },
] as const;

export default function HomePage() {
  const sampleDeposit = formatArsFromCents(1200000);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Badge variant="success" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
            Disponibilidad en tiempo real
          </Badge>
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
          Reservá tu cancha al instante, sin llamadas
        </h1>
        <p className="max-w-2xl text-base text-text-secondary">
          Plataforma nacional de búsqueda y reserva de canchas deportivas (ejemplo de seña online:{' '}
          <strong className="font-semibold text-text-primary tabular-nums">{sampleDeposit}</strong>
          ).
        </p>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Deportes disponibles</CardTitle>
          <CardDescription>
            Elegí tu deporte y encontrá turnos libres cerca de tu ubicación.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {FEATURED_SPORTS.map((sport) => (
              <Badge key={sport.code} variant="info">
                {sport.label}
              </Badge>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <Button leftIcon={<Search className="h-4 w-4" />}>Buscar canchas</Button>
            <Button variant="secondary" leftIcon={<MapPin className="h-4 w-4" />}>
              Cerca mío
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
