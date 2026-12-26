import type { Metadata } from 'next';
import { RouteGuard } from '@/components/auth/route-guard';
import { PaymentReturnView } from '@/components/checkout/payment-return-view';
import { parseMercadoPagoReturnParams } from '@/lib/payment-return';

export const metadata: Metadata = {
  title: 'Estado de tu pago',
  description: 'Verificación en tiempo real del estado de tu pago con Mercado Pago.',
  robots: { index: false, follow: false },
};

interface PaymentReturnPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PaymentReturnPage({ searchParams }: PaymentReturnPageProps) {
  const params = parseMercadoPagoReturnParams(await searchParams);

  return (
    <RouteGuard>
      <PaymentReturnView
        bookingId={params.bookingId}
        hint={params.hint}
        paymentId={params.paymentId}
      />
    </RouteGuard>
  );
}
