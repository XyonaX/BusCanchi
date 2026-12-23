import type { Metadata } from 'next';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';

export const metadata: Metadata = {
  title: 'Recuperar contraseña',
  description: 'Solicitá un enlace temporal para restablecer tu contraseña en Canchi.',
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
