import type { Metadata } from 'next';
import { VerifyEmailCard } from '@/components/auth/verify-email-card';

export const metadata: Metadata = {
  title: 'Verificar correo',
  description: 'Confirmá tu correo electrónico para activar tu cuenta de Canchi.',
};

interface VerifyEmailPageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

export default async function VerifyEmailPage({ searchParams }: VerifyEmailPageProps) {
  const params = await searchParams;
  const rawToken = Array.isArray(params.token) ? params.token[0] : params.token;

  return <VerifyEmailCard token={rawToken ?? null} />;
}
