import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { VenueDetailView } from '@/components/venue/venue-detail-view';
import { buildVenueJsonLd, resolveSiteUrl, serializeJsonLdSafely } from '@/lib/seo.server';
import { fetchPublicVenueBySlug } from '@/lib/venue-detail.server';

interface VenuePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: VenuePageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await fetchPublicVenueBySlug(slug);

  if (!result) {
    return {
      title: 'Complejo no encontrado',
      description: 'El complejo solicitado no existe o no está publicado en Canchi.',
    };
  }

  const { venue } = result;
  const locationText = [venue.neighborhood, venue.city, venue.province].filter(Boolean).join(', ');
  const description =
    venue.description ??
    `Reservá canchas en ${venue.name} (${locationText}). Consultá horarios en vivo, tarifas y seña online.`;
  const primaryImage = venue.photos[0]?.fullUrl ?? venue.photos[0]?.cardUrl;

  return {
    title: `${venue.name} — ${venue.city}`,
    description,
    alternates: {
      canonical: `/canchas/${venue.slug}`,
    },
    openGraph: {
      title: `${venue.name} | Canchi`,
      description,
      type: 'website',
      ...(primaryImage ? { images: [{ url: primaryImage, alt: venue.name }] } : {}),
    },
    twitter: {
      card: primaryImage ? 'summary_large_image' : 'summary',
      title: `${venue.name} | Canchi`,
      description,
      ...(primaryImage ? { images: [primaryImage] } : {}),
    },
  };
}

export default async function VenueDetailPage({ params }: VenuePageProps) {
  const { slug } = await params;
  const result = await fetchPublicVenueBySlug(slug);

  if (!result) {
    notFound();
  }

  const jsonLd = buildVenueJsonLd(result.venue, resolveSiteUrl());

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLdSafely(jsonLd) }}
      />
      <VenueDetailView venue={result.venue} isDemoFallback={result.isDemoFallback} />
    </>
  );
}
