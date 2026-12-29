'use client';

import { formatArsFromCents, type SearchVenueCardDto } from '@canchi/shared';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, RefreshCw, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef } from 'react';
import { useSearchMapStore } from '@/stores/search-map-store';
import { computeRadiusKmFromBounds } from './map-geometry';

const DEFAULT_BUENOS_AIRES_CENTER: [number, number] = [-34.6037, -58.3816];

export interface SearchResultsMapProps {
  venues: SearchVenueCardDto[];
  centerLat?: number;
  centerLng?: number;
  onSearchThisArea: (lat: number, lng: number, radiusKm: number) => void;
}

function createPricePinIcon(priceCents: number, isActive: boolean): L.DivIcon {
  const formatted = formatArsFromCents(priceCents);
  const bg = isActive ? '#047857' : '#ffffff';
  const color = isActive ? '#ffffff' : '#0f172a';
  const border = isActive ? '#065f46' : '#cbd5e1';
  const scale = isActive ? 'transform:scale(1.08);z-index:500;' : '';

  return L.divIcon({
    className: 'canchi-price-pin',
    html: `<div style="${scale}display:inline-flex;align-items:center;justify-content:center;padding:5px 10px;border-radius:9999px;background:${bg};color:${color};border:1.5px solid ${border};font-family:Inter,system-ui,sans-serif;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;box-shadow:0 4px 10px rgba(15,23,42,0.18);transition:transform 150ms ease;">${formatted}</div>`,
    iconSize: [0, 0],
    iconAnchor: [38, 16],
  });
}

export function SearchResultsMap({
  venues,
  centerLat,
  centerLng,
  onSearchThisArea,
}: SearchResultsMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const isFirstFitRef = useRef(true);
  const lastCenterKeyRef = useRef<string | null>(
    centerLat !== undefined && centerLng !== undefined ? `${centerLat},${centerLng}` : null,
  );
  const initialCenterRef = useRef<[number, number]>(
    centerLat !== undefined && centerLng !== undefined
      ? [centerLat, centerLng]
      : venues[0]
        ? [venues[0].latitude, venues[0].longitude]
        : DEFAULT_BUENOS_AIRES_CENTER,
  );

  const hoveredVenueId = useSearchMapStore((s) => s.hoveredVenueId);
  const selectedVenueId = useSearchMapStore((s) => s.selectedVenueId);
  const pendingBounds = useSearchMapStore((s) => s.pendingBounds);
  const setHoveredVenueId = useSearchMapStore((s) => s.setHoveredVenueId);
  const setSelectedVenueId = useSearchMapStore((s) => s.setSelectedVenueId);
  const setPendingBounds = useSearchMapStore((s) => s.setPendingBounds);

  const selectedVenue = useMemo(
    () => venues.find((v) => v.id === selectedVenueId) ?? null,
    [venues, selectedVenueId],
  );

  // Initialize Leaflet map once
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: initialCenterRef.current,
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);

    map.on('moveend', () => {
      if (isFirstFitRef.current) {
        isFirstFitRef.current = false;
        return;
      }
      const center = map.getCenter();
      const bounds = map.getBounds();
      const radiusKm = computeRadiusKmFromBounds(
        { lat: center.lat, lng: center.lng },
        { lat: bounds.getNorthEast().lat, lng: bounds.getNorthEast().lng },
      );
      setPendingBounds({
        lat: Number(center.lat.toFixed(5)),
        lng: Number(center.lng.toFixed(5)),
        radiusKm,
      });
    });

    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    const frameId = requestAnimationFrame(() => {
      map.invalidateSize();
    });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    resizeObserver?.observe(container);

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      isFirstFitRef.current = true;
    };
  }, [setPendingBounds]);

  // Recenter map when search coordinates change via location combobox / GPS
  useEffect(() => {
    const map = mapRef.current;
    if (!map || centerLat === undefined || centerLng === undefined) return;
    const nextKey = `${centerLat},${centerLng}`;
    if (lastCenterKeyRef.current === nextKey) return;
    lastCenterKeyRef.current = nextKey;
    map.setView([centerLat, centerLng], Math.max(map.getZoom(), 12), { animate: true });
  }, [centerLat, centerLng]);

  // Sync markers with venues, hover & selected states
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    if (venues.length === 0) return;

    const bounds = L.latLngBounds([]);
    for (const venue of venues) {
      const isActive = venue.id === hoveredVenueId || venue.id === selectedVenueId;
      const marker = L.marker([venue.latitude, venue.longitude], {
        icon: createPricePinIcon(venue.minPriceCents, isActive),
        title: venue.name,
        zIndexOffset: isActive ? 600 : 0,
      });

      marker.on('mouseover', () => setHoveredVenueId(venue.id));
      marker.on('mouseout', () => setHoveredVenueId(null));
      marker.on('click', () => setSelectedVenueId(venue.id));

      marker.addTo(layer);
      bounds.extend([venue.latitude, venue.longitude]);
    }

    if (isFirstFitRef.current && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14 });
    }
  }, [venues, hoveredVenueId, selectedVenueId, setHoveredVenueId, setSelectedVenueId]);

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="relative h-[calc(100dvh-14rem)] min-h-[440px] w-full overflow-hidden rounded-2xl border border-border-default bg-surface-muted shadow-xs lg:sticky lg:top-20 lg:h-[calc(100vh-6.5rem)] lg:min-h-[540px]"
        aria-label="Mapa interactivo de complejos"
      >
        <div ref={mapContainerRef} className="h-full w-full" />

        {/* "Buscar en esta zona" floating action button */}
        <AnimatePresence>
          {pendingBounds && (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.2 }}
              onClick={() => {
                onSearchThisArea(pendingBounds.lat, pendingBounds.lng, pendingBounds.radiusKm);
                setPendingBounds(null);
              }}
              className="absolute top-4 left-1/2 z-[1000] inline-flex min-h-11 -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full border border-border-default bg-surface-card px-4 text-sm font-semibold whitespace-nowrap text-text-primary shadow-md transition-colors hover:border-brand-primary hover:text-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <RefreshCw className="h-4 w-4 text-brand-primary" aria-hidden="true" />
              <span>Buscar en esta zona</span>
            </motion.button>
          )}
        </AnimatePresence>

        {/* Animated preview card when a pin is selected */}
        <AnimatePresence>
          {selectedVenue && (
            <motion.div
              key={selectedVenue.id}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 18 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="absolute right-3 bottom-3 left-3 z-[1000] rounded-2xl border border-border-default bg-surface-card p-4 shadow-xl sm:right-auto sm:w-80"
            >
              <button
                type="button"
                aria-label="Cerrar vista previa"
                onClick={() => setSelectedVenueId(null)}
                className="absolute top-2.5 right-2.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              <p className="pr-8 font-display text-base font-bold text-text-primary">
                {selectedVenue.name}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-text-secondary">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-primary" aria-hidden="true" />
                <span className="truncate">
                  {[selectedVenue.neighborhood, selectedVenue.city].filter(Boolean).join(' · ')}
                </span>
              </p>

              <div className="mt-3 flex items-center justify-between border-t border-border-default pt-3">
                <p className="font-display text-base font-bold text-text-primary tabular-nums">
                  {formatArsFromCents(selectedVenue.minPriceCents)}
                  <span className="font-sans text-xs font-normal text-text-muted"> / h</span>
                </p>
                <Link
                  href={`/canchas/${selectedVenue.slug}`}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg bg-brand-primary px-3.5 text-xs font-semibold text-text-inverse transition-colors hover:bg-brand-primary-hover"
                >
                  Ver horarios
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
