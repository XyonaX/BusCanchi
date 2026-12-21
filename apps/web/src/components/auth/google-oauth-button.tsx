'use client';

import { Info } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { sanitizeReturnUrl } from '@/lib/return-url';

export interface GoogleOAuthButtonProps {
  returnUrl?: string | null;
  disabled?: boolean;
  label?: string;
}

function GoogleBrandMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-5 w-5 shrink-0"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function GoogleOAuthButton({
  returnUrl,
  disabled = false,
  label = 'Continuar con Google',
}: GoogleOAuthButtonProps) {
  const [showUnavailableNotice, setShowUnavailableNotice] = useState(false);

  const isEnabled = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === 'true';

  function handleClick() {
    if (isEnabled) {
      const safe = sanitizeReturnUrl(returnUrl, '/');
      window.location.assign(`/api/v1/auth/google?returnUrl=${encodeURIComponent(safe)}`);
      return;
    }

    setShowUnavailableNotice(true);
  }

  return (
    <div className="flex flex-col gap-2.5">
      <button
        type="button"
        disabled={disabled}
        onClick={handleClick}
        className={cn(
          'inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-md border border-border-default bg-surface-card px-4 text-sm font-semibold text-text-primary',
          'transition-colors duration-150 hover:border-border-strong hover:bg-surface-canvas',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
          'disabled:cursor-not-allowed disabled:opacity-60',
        )}
      >
        <GoogleBrandMark />
        <span>{label}</span>
      </button>

      {showUnavailableNotice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-status-info-border bg-status-info-bg px-3.5 py-2.5 text-sm text-status-info-text"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            El inicio de sesión con Google estará disponible próximamente. Ingresá con tu email y
            contraseña.
          </span>
        </div>
      )}
    </div>
  );
}
