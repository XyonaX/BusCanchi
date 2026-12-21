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
      className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8"
    >
      <Skeleton className="h-10 w-64" />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-72 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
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
