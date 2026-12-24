import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SearchResultsView } from '@/components/search/search-results-view';
import { Skeleton } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Buscar canchas',
  description:
    'Encontrá canchas de pádel y fútbol cerca tuyo en Argentina con filtros por deporte, superficie, techo, iluminación y precio.',
};

function SearchFallback() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8"
    >
      <Skeleton className="h-10 w-64" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(400px,45%)]">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
        <Skeleton className="hidden h-[560px] w-full rounded-2xl lg:block" />
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<SearchFallback />}>
      <SearchResultsView />
    </Suspense>
  );
}
