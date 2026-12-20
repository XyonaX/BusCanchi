export function SkipLink({ targetId = 'main-content' }: { targetId?: string }) {
  return (
    <a
      href={`#${targetId}`}
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-md focus:bg-brand-primary focus:px-4 focus:text-sm focus:font-semibold focus:text-text-inverse focus:shadow-[var(--shadow-overlay)]"
    >
      Saltar al contenido principal
    </a>
  );
}
