'use client';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';
import { useEffect, useRef } from 'react';

export interface VenuePinMapProps {
  latitude: number;
  longitude: number;
  onChange: (coords: { latitude: number; longitude: number }) => void;
}

function createPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'canchi-venue-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:9999px;background:#047857;border:3px solid #ffffff;box-shadow:0 6px 16px rgba(15,23,42,0.35);cursor:grab;"><div style="width:10px;height:10px;border-radius:9999px;background:#BEF264;"></div></div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
}

function roundCoord(value: number): number {
  return Number(value.toFixed(6));
}

export function VenuePinMap({ latitude, longitude, onChange }: VenuePinMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const initialCenterRef = useRef<[number, number]>([latitude, longitude]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const initialCenter = initialCenterRef.current;
    const map = L.map(container, {
      center: initialCenter,
      zoom: 15,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker(initialCenter, {
      icon: createPinIcon(),
      draggable: true,
      title: 'Arrastrá el pin para ajustar la ubicación exacta de la sede',
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onChangeRef.current({
        latitude: roundCoord(pos.lat),
        longitude: roundCoord(pos.lng),
      });
    });

    map.on('click', (event: L.LeafletMouseEvent) => {
      const nextLat = roundCoord(event.latlng.lat);
      const nextLng = roundCoord(event.latlng.lng);
      marker.setLatLng([nextLat, nextLng]);
      onChangeRef.current({ latitude: nextLat, longitude: nextLng });
    });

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
    // Initialize map once with starting coordinates; prop updates are handled below.
  }, []);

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

  return (
    <div className="overflow-hidden rounded-xl border border-border-default bg-surface-muted">
      <div
        ref={containerRef}
        className="h-72 w-full"
        aria-label="Mapa para ubicar la sede con pin arrastrable"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-default bg-surface-card px-4 py-2.5 text-xs text-text-secondary">
        <span className="inline-flex items-center gap-1.5 font-medium text-text-primary">
          <MapPin className="h-3.5 w-3.5 text-brand-primary-text" aria-hidden="true" />
          Arrastrá el pin o hacé click en el mapa para ajustar la precisión PostGIS
        </span>
        <span className="font-mono font-semibold text-text-primary tabular-nums">
          {latitude.toFixed(6)}, {longitude.toFixed(6)}
        </span>
      </div>
    </div>
  );
}
