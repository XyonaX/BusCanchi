import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/login-form';

export const metadata: Metadata = {
  title: 'Iniciar sesión',
  description: 'Ingresá a tu cuenta de Canchi para reservar canchas o gestionar tu complejo.',
};

interface LoginPageProps {
  searchParams: Promise<{ returnUrl?: string | string[] }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const rawReturnUrl = Array.isArray(params.returnUrl) ? params.returnUrl[0] : params.returnUrl;

  return <LoginForm returnUrl={rawReturnUrl ?? null} />;
}
