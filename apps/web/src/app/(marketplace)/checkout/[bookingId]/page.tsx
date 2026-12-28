import type { Metadata } from 'next';
import { RouteGuard } from '@/components/auth/route-guard';
import { CheckoutView } from '@/components/checkout/checkout-view';

export const metadata: Metadata = {
  title: 'Confirmar reserva',
  description: 'Revisá el detalle de tu turno y pagá de forma segura con Mercado Pago.',
};

interface CheckoutPageProps {
  params: Promise<{ bookingId: string }>;
}

export default async function CheckoutPage({ params }: CheckoutPageProps) {
  const { bookingId } = await params;

  return (
    <RouteGuard>
      <CheckoutView bookingId={bookingId} />
    </RouteGuard>
  );
}
