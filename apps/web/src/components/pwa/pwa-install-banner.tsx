'use client';

import { Download, PlusSquare, Share, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Modal } from '@/components/ui';
import {
  dismissInstallBanner,
  isInstallBannerDismissed,
  isIosSafari,
  isStandaloneDisplayMode,
  type BeforeInstallPromptEvent,
} from '@/lib/pwa';

export function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosBanner, setShowIosBanner] = useState(false);
  const [iosModalOpen, setIosModalOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    if (isStandaloneDisplayMode() || isInstallBannerDismissed()) {
      return;
    }

    if (isIosSafari()) {
      setShowIosBanner(true);
    }

    function handleBeforeInstallPrompt(event: Event) {
      event.preventDefault();
      if (isInstallBannerDismissed() || isStandaloneDisplayMode()) {
        return;
      }
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setShowIosBanner(false);
    }

    function handleAppInstalled() {
      setDeferredPrompt(null);
      setShowIosBanner(false);
      setIosModalOpen(false);
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  function handleDismiss() {
    dismissInstallBanner();
    setDismissed(true);
    setDeferredPrompt(null);
    setShowIosBanner(false);
    setIosModalOpen(false);
  }

  async function handleInstallClick() {
    if (!deferredPrompt) return;
    setIsInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
      } else {
        dismissInstallBanner();
        setDismissed(true);
      }
    } finally {
      setIsInstalling(false);
      setDeferredPrompt(null);
    }
  }

  const shouldRender = !dismissed && (deferredPrompt !== null || showIosBanner);
  if (!shouldRender) {
    return null;
  }

  return (
    <>
      <aside
        aria-label="Instalar Canchi"
        className="fixed inset-x-4 bottom-20 z-30 mx-auto max-w-md rounded-2xl border border-border-default bg-surface-elevated p-4 shadow-[var(--shadow-overlay)] md:right-5 md:bottom-5 md:left-auto"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary-soft text-brand-primary-text">
            <Download className="h-5 w-5" aria-hidden="true" />
          </div>

          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-bold text-text-primary">Instalá Canchi</p>
            <p className="mt-0.5 text-xs text-text-secondary">
              Accedé rápido a tus reservas y mostrálas con código QR incluso sin conexión.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {deferredPrompt ? (
                <Button
                  type="button"
                  variant="primary"
                  isLoading={isInstalling}
                  onClick={() => void handleInstallClick()}
                  className="min-h-12"
                >
                  Instalar
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => setIosModalOpen(true)}
                  className="min-h-12"
                >
                  Cómo instalar
                </Button>
              )}

              <Button type="button" variant="ghost" onClick={handleDismiss} className="min-h-12">
                Ahora no
              </Button>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Cerrar aviso de instalación"
            className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-secondary hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </aside>

      <Modal
        open={iosModalOpen}
        onClose={() => setIosModalOpen(false)}
        title="Instalar Canchi en iPhone o iPad"
        description="Seguí estos dos pasos en Safari para agregar el acceso directo a tu pantalla de inicio."
        footer={
          <Button
            type="button"
            variant="primary"
            onClick={() => setIosModalOpen(false)}
            className="min-h-12"
          >
            Entendido
          </Button>
        }
      >
        <ol className="flex flex-col gap-3">
          <li className="flex items-start gap-3 rounded-xl border border-border-default bg-surface-canvas p-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-primary-soft text-brand-primary-text">
              <Share className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-text-primary">
                1. Tocá el botón Compartir en Safari
              </p>
              <p className="mt-0.5 text-xs text-text-secondary">
                Está en la barra inferior (o superior en iPad) con el ícono de una flecha hacia
                arriba.
              </p>
            </div>
          </li>
          <li className="flex items-start gap-3 rounded-xl border border-border-default bg-surface-canvas p-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-primary-soft text-brand-primary-text">
              <PlusSquare className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-text-primary">
                2. Seleccioná &ldquo;Agregar a inicio&rdquo;
              </p>
              <p className="mt-0.5 text-xs text-text-secondary">
                Confirmá con &ldquo;Agregar&rdquo; y vas a abrir Canchi como app nativa, con tus
                pases QR disponibles sin conexión.
              </p>
            </div>
          </li>
        </ol>
      </Modal>
    </>
  );
}
