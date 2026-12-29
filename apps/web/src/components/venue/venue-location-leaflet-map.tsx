'use client';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed } from 'lucide-react';
import { useEffect, useRef } from 'react';

export interface VenueLocationLeafletMapProps {
  latitude: number;
  longitude: number;
  venueName: string;
  address: string;
}

function createVenueMarkerIcon(): L.DivIcon {
  return L.divIcon({
    className: 'canchi-venue-location-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:9999px;background:#047857;border:3px solid #ffffff;box-shadow:0 6px 16px rgba(15,23,42,0.35);"><div style="width:10px;height:10px;border-radius:9999px;background:#BEF264;"></div></div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function VenueLocationLeafletMap({
  latitude,
  longitude,
  venueName,
  address,
}: VenueLocationLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const initialCoordsRef = useRef<[number, number]>([latitude, longitude]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const initialCoords = initialCoordsRef.current;
    const map = L.map(container, {
      center: initialCoords,
      zoom: 15,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker(initialCoords, {
      icon: createVenueMarkerIcon(),
      title: venueName,
    }).addTo(map);

    marker.bindPopup(
      `<div style="font-family:Inter,system-ui,sans-serif;font-size:12px;line-height:1.4;"><strong>${escapeHtml(venueName)}</strong><br/><span>${escapeHtml(address)}</span></div>`,
    );

    mapRef.current = map;
    markerRef.current = marker;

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
      markerRef.current = null;
    };
    // Initialize map once; prop updates are synced in the effect below.
  }, [venueName, address]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;

    const current = marker.getLatLng();
    if (
      Math.abs(current.lat - latitude) < 0.000001 &&
      Math.abs(current.lng - longitude) < 0.000001
    ) {
      return;
    }

    marker.setLatLng([latitude, longitude]);
    map.setView([latitude, longitude], map.getZoom(), { animate: true });
  }, [latitude, longitude]);

  function handleRecenter() {
    const map = mapRef.current;
    if (!map) return;
    map.setView([latitude, longitude], 15, { animate: true });
  }

  return (
    <div
      title={`Mapa de ubicación de ${venueName}`}
      aria-label={`Mapa de ubicación de ${venueName}`}
      className="relative h-56 w-full"
    >
      <div ref={containerRef} className="h-full w-full" />
      <button
        type="button"
        onClick={handleRecenter}
        aria-label="Centrar mapa en la ubicación del club"
        className="absolute right-2.5 bottom-2.5 z-[400] inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border-default bg-surface-card/95 px-3 text-xs font-semibold text-text-primary shadow-sm backdrop-blur-sm transition-colors hover:border-brand-primary hover:text-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
      >
        <LocateFixed className="h-3.5 w-3.5 text-brand-primary" aria-hidden="true" />
        <span>Centrar</span>
      </button>
    </div>
  );
}
