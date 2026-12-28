import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/cn';

export interface BrandLogoProps {
  href?: string;
  subtitle?: string;
  compact?: boolean;
  className?: string;
}

export function BrandLogo({ href = '/', subtitle, compact = false, className }: BrandLogoProps) {
  return (
    <Link
      href={href}
      className={cn(
        'inline-flex min-h-11 items-center gap-2.5 rounded-md px-1',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
        className,
      )}
    >
      <Image
        src="/images/logo.svg"
        alt=""
        width={36}
        height={36}
        priority
        aria-hidden="true"
        className="h-9 w-9 shrink-0 rounded-lg object-cover"
      />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-display text-lg font-bold tracking-tight text-text-primary">
            Canchi
          </span>
          {subtitle && (
            <span className="text-[11px] font-semibold tracking-wide text-text-secondary">
              {subtitle}
            </span>
          )}
        </span>
      )}
      {compact && <span className="sr-only">Canchi{subtitle ? ` ${subtitle}` : ''}</span>}
    </Link>
  );
}
