import type { ReactNode } from 'react';
import { MarketplaceShell } from '@/components/layout';

export default function MarketplaceLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <MarketplaceShell>{children}</MarketplaceShell>;
}
