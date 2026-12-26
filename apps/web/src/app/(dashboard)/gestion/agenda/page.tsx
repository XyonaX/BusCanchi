import type { Metadata } from 'next';
import { AgendaView } from '@/components/b2b/agenda-view';

export const metadata: Metadata = {
  title: 'Agenda Operativa — Canchi',
  description:
    'Grilla diaria y semanal por cancha para gestionar turnos online, mostrador (WALK_IN), bloqueos, check-in y cobros en sede.',
};

export default function AgendaPage() {
  return <AgendaView />;
}
