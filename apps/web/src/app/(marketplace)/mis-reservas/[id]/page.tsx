import type { Metadata } from 'next';
import { RouteGuard } from '@/components/auth/route-guard';
import { BookingTicketView } from '@/components/bookings/booking-ticket-view';

export const metadata: Metadata = {
  title: 'Ticket de reserva',
  description: 'Comprobante digital con código QR, descarga PDF y contacto directo con el club.',
};

interface BookingTicketPageProps {
  params: Promise<{ id: string }>;
}

export default async function BookingTicketPage({ params }: BookingTicketPageProps) {
  const { id } = await params;

  return (
    <RouteGuard allowOfflineCachedAccess>
      <BookingTicketView bookingId={id} />
    </RouteGuard>
  );
}
