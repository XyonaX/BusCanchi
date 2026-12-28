'use client';

import { useEffect } from 'react';
import { registerServiceWorker } from '@/lib/pwa';
import { PwaInstallBanner } from './pwa-install-banner';

export function PwaProvider() {
  useEffect(() => {
    void registerServiceWorker();
  }, []);

  return <PwaInstallBanner />;
}
