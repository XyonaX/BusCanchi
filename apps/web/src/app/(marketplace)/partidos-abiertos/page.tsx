import type { Metadata } from 'next';
import { OpenMatchesView } from '@/components/open-matches/open-matches-view';

export const metadata: Metadata = {
  title: 'Partidos abiertos',
  description:
    'Sumate a partidos de pádel y fútbol con cupos disponibles cerca tuyo y dividí el costo de la cancha.',
};

export default function OpenMatchesPage() {
  return <OpenMatchesView />;
}
