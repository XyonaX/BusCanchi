import type { Metadata } from 'next';
import { RouteGuard } from '@/components/auth/route-guard';
import { PlayerProfileView } from '@/components/profile/player-profile-view';

export const metadata: Metadata = {
  title: 'Mi perfil',
  description: 'Editá tus datos personales y gestioná tus preferencias de notificación.',
};

export default function ProfilePage() {
  return (
    <RouteGuard>
      <PlayerProfileView />
    </RouteGuard>
  );
}
