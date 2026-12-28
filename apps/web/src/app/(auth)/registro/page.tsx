import type { Metadata } from 'next';
import { RegisterForm } from '@/components/auth/register-form';

export const metadata: Metadata = {
  title: 'Crear cuenta',
  description: 'Registrate en Canchi para reservar canchas de pádel y fútbol en Argentina.',
};

interface RegisterPageProps {
  searchParams: Promise<{ returnUrl?: string | string[] }>;
}

export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const params = await searchParams;
  const rawReturnUrl = Array.isArray(params.returnUrl) ? params.returnUrl[0] : params.returnUrl;

  return <RegisterForm returnUrl={rawReturnUrl ?? null} />;
}
