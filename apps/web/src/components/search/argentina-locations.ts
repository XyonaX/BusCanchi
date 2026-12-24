export type ArgentinaLocationKind = 'barrio' | 'localidad' | 'provincia';

export interface ArgentinaLocationOption {
  id: string;
  label: string;
  query: string;
  province: string;
  kind: ArgentinaLocationKind;
  lat: number;
  lng: number;
}

/**
 * Curated catalog of major Argentine provinces, cities, and high-demand
 * neighborhoods with WGS84 coordinates for instant offline autocomplete.
 */
export const ARGENTINA_LOCATIONS: readonly ArgentinaLocationOption[] = [
  // CABA - Barrios principales
  {
    id: 'caba-palermo',
    label: 'Palermo',
    query: 'Palermo',
    province: 'CABA',
    kind: 'barrio',
    lat: -34.5889,
    lng: -58.4265,
  },
  {
    id: 'caba-belgrano',
    label: 'Belgrano',
    query: 'Belgrano',
    province: 'CABA',
    kind: 'barrio',
    lat: -34.5621,
    lng: -58.4563,
  },
  {
    id: 'caba-caballito',
    label: 'Caballito',
    query: 'Caballito',
    province: 'CABA',
    kind: 'barrio',
    lat: -34.6188,
    lng: -58.4368,
  },
  {
    id: 'caba-recoleta',
    label: 'Recoleta',
    query: 'Recoleta',
    province: 'CABA',
    kind: 'barrio',
    lat: -34.5875,
    lng: -58.3936,
  },
  {
    id: 'caba-nunez',
    label: 'Núñez',
    query: 'Núñez',
    province: 'CABA',
    kind: 'barrio',
    lat: -34.5444,
    lng: -58.4622,
  },
  {
    id: 'caba-villa-urquiza',
    label: 'Villa Urquiza',
    query: 'Villa Urquiza',
    province: 'CABA',
    kind: 'barrio',
    lat: -34.5736,
    lng: -58.4864,
  },
  {
    id: 'caba-almagro',
    label: 'Almagro',
    query: 'Almagro',
    province: 'CABA',
    kind: 'barrio',
    lat: -34.6096,
    lng: -58.4209,
  },
  {
    id: 'caba-villa-devoto',
    label: 'Villa Devoto',
    query: 'Villa Devoto',
    province: 'CABA',
    kind: 'barrio',
    lat: -34.6001,
    lng: -58.5126,
  },
  {
    id: 'caba-san-telmo',
    label: 'San Telmo',
    query: 'San Telmo',
    province: 'CABA',
    kind: 'barrio',
    lat: -34.6212,
    lng: -58.3731,
  },
  {
    id: 'caba-colegiales',
    label: 'Colegiales',
    query: 'Colegiales',
    province: 'CABA',
    kind: 'barrio',
    lat: -34.5748,
    lng: -58.4494,
  },
  {
    id: 'caba-flores',
    label: 'Flores',
    query: 'Flores',
    province: 'CABA',
    kind: 'barrio',
    lat: -34.6281,
    lng: -58.4614,
  },
  {
    id: 'caba-capital',
    label: 'Ciudad Autónoma de Buenos Aires',
    query: '',
    province: 'CABA',
    kind: 'provincia',
    lat: -34.6037,
    lng: -58.3816,
  },

  // Provincia de Buenos Aires / GBA
  {
    id: 'ba-vicente-lopez',
    label: 'Vicente López',
    query: 'Vicente López',
    province: 'Buenos Aires',
    kind: 'localidad',
    lat: -34.5256,
    lng: -58.4785,
  },
  {
    id: 'ba-san-isidro',
    label: 'San Isidro',
    query: 'San Isidro',
    province: 'Buenos Aires',
    kind: 'localidad',
    lat: -34.4708,
    lng: -58.5284,
  },
  {
    id: 'ba-tigre',
    label: 'Tigre',
    query: 'Tigre',
    province: 'Buenos Aires',
    kind: 'localidad',
    lat: -34.426,
    lng: -58.5796,
  },
  {
    id: 'ba-pilar',
    label: 'Pilar',
    query: 'Pilar',
    province: 'Buenos Aires',
    kind: 'localidad',
    lat: -34.4587,
    lng: -58.9142,
  },
  {
    id: 'ba-la-plata',
    label: 'La Plata',
    query: 'La Plata',
    province: 'Buenos Aires',
    kind: 'localidad',
    lat: -34.9205,
    lng: -57.9536,
  },
  {
    id: 'ba-mar-del-plata',
    label: 'Mar del Plata',
    query: 'Mar del Plata',
    province: 'Buenos Aires',
    kind: 'localidad',
    lat: -38.0055,
    lng: -57.5426,
  },
  {
    id: 'ba-quilmes',
    label: 'Quilmes',
    query: 'Quilmes',
    province: 'Buenos Aires',
    kind: 'localidad',
    lat: -34.7206,
    lng: -58.2546,
  },
  {
    id: 'ba-lomas-de-zamora',
    label: 'Lomas de Zamora',
    query: 'Lomas de Zamora',
    province: 'Buenos Aires',
    kind: 'localidad',
    lat: -34.7609,
    lng: -58.4063,
  },
  {
    id: 'ba-moron',
    label: 'Morón',
    query: 'Morón',
    province: 'Buenos Aires',
    kind: 'localidad',
    lat: -34.6534,
    lng: -58.6198,
  },
  {
    id: 'ba-bahia-blanca',
    label: 'Bahía Blanca',
    query: 'Bahía Blanca',
    province: 'Buenos Aires',
    kind: 'localidad',
    lat: -38.7183,
    lng: -62.2663,
  },
  {
    id: 'ba-provincia',
    label: 'Buenos Aires (Provincia)',
    query: '',
    province: 'Buenos Aires',
    kind: 'provincia',
    lat: -34.9205,
    lng: -57.9536,
  },

  // Córdoba
  {
    id: 'cba-capital',
    label: 'Córdoba Capital',
    query: 'Córdoba',
    province: 'Córdoba',
    kind: 'localidad',
    lat: -31.4201,
    lng: -64.1888,
  },
  {
    id: 'cba-nueva-cordoba',
    label: 'Nueva Córdoba',
    query: 'Nueva Córdoba',
    province: 'Córdoba',
    kind: 'barrio',
    lat: -31.4256,
    lng: -64.1869,
  },
  {
    id: 'cba-carlos-paz',
    label: 'Villa Carlos Paz',
    query: 'Villa Carlos Paz',
    province: 'Córdoba',
    kind: 'localidad',
    lat: -31.4241,
    lng: -64.4978,
  },
  {
    id: 'cba-rio-cuarto',
    label: 'Río Cuarto',
    query: 'Río Cuarto',
    province: 'Córdoba',
    kind: 'localidad',
    lat: -33.1232,
    lng: -64.3493,
  },

  // Santa Fe
  {
    id: 'sf-rosario',
    label: 'Rosario',
    query: 'Rosario',
    province: 'Santa Fe',
    kind: 'localidad',
    lat: -32.9442,
    lng: -60.6505,
  },
  {
    id: 'sf-capital',
    label: 'Santa Fe Capital',
    query: 'Santa Fe',
    province: 'Santa Fe',
    kind: 'localidad',
    lat: -31.6107,
    lng: -60.6973,
  },

  // Mendoza
  {
    id: 'mza-capital',
    label: 'Mendoza',
    query: 'Mendoza',
    province: 'Mendoza',
    kind: 'localidad',
    lat: -32.8908,
    lng: -68.8442,
  },
  {
    id: 'mza-godoy-cruz',
    label: 'Godoy Cruz',
    query: 'Godoy Cruz',
    province: 'Mendoza',
    kind: 'localidad',
    lat: -32.9277,
    lng: -68.8439,
  },
  {
    id: 'mza-lujan-de-cuyo',
    label: 'Luján de Cuyo',
    query: 'Luján de Cuyo',
    province: 'Mendoza',
    kind: 'localidad',
    lat: -33.0357,
    lng: -68.8781,
  },

  // Interior / Otras provincias
  {
    id: 'tuc-capital',
    label: 'San Miguel de Tucumán',
    query: 'Tucumán',
    province: 'Tucumán',
    kind: 'localidad',
    lat: -26.8083,
    lng: -65.2176,
  },
  {
    id: 'sal-capital',
    label: 'Salta Capital',
    query: 'Salta',
    province: 'Salta',
    kind: 'localidad',
    lat: -24.7821,
    lng: -65.4232,
  },
  {
    id: 'nqn-capital',
    label: 'Neuquén Capital',
    query: 'Neuquén',
    province: 'Neuquén',
    kind: 'localidad',
    lat: -38.9516,
    lng: -68.0591,
  },
  {
    id: 'rn-bariloche',
    label: 'San Carlos de Bariloche',
    query: 'Bariloche',
    province: 'Río Negro',
    kind: 'localidad',
    lat: -41.1335,
    lng: -71.3103,
  },
  {
    id: 'er-parana',
    label: 'Paraná',
    query: 'Paraná',
    province: 'Entre Ríos',
    kind: 'localidad',
    lat: -31.7333,
    lng: -60.5297,
  },
  {
    id: 'mis-posadas',
    label: 'Posadas',
    query: 'Posadas',
    province: 'Misiones',
    kind: 'localidad',
    lat: -27.3621,
    lng: -55.9009,
  },
  {
    id: 'cor-capital',
    label: 'Corrientes Capital',
    query: 'Corrientes',
    province: 'Corrientes',
    kind: 'localidad',
    lat: -27.4692,
    lng: -58.8306,
  },
  {
    id: 'cha-resistencia',
    label: 'Resistencia',
    query: 'Resistencia',
    province: 'Chaco',
    kind: 'localidad',
    lat: -27.4514,
    lng: -58.9867,
  },
  {
    id: 'sj-capital',
    label: 'San Juan Capital',
    query: 'San Juan',
    province: 'San Juan',
    kind: 'localidad',
    lat: -31.5375,
    lng: -68.5364,
  },
  {
    id: 'sl-capital',
    label: 'San Luis Capital',
    query: 'San Luis',
    province: 'San Luis',
    kind: 'localidad',
    lat: -33.3017,
    lng: -66.3378,
  },
  {
    id: 'tdf-ushuaia',
    label: 'Ushuaia',
    query: 'Ushuaia',
    province: 'Tierra del Fuego',
    kind: 'localidad',
    lat: -54.8019,
    lng: -68.303,
  },
];

const POPULAR_LOCATION_IDS = [
  'caba-palermo',
  'caba-belgrano',
  'caba-caballito',
  'cba-capital',
  'sf-rosario',
  'mza-capital',
  'ba-la-plata',
  'ba-mar-del-plata',
] as const;

export const LOCATION_KIND_LABELS: Record<ArgentinaLocationKind, string> = {
  barrio: 'Barrio',
  localidad: 'Localidad',
  provincia: 'Provincia',
};

/**
 * Normalizes text for accent- and case-insensitive prefix/substring search.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Filters Argentine locations matching a free-text query across label and province.
 * Returns popular destinations when the query is empty.
 */
export function filterArgentinaLocations(
  query: string,
  limit = 8,
): readonly ArgentinaLocationOption[] {
  const normalized = normalizeSearchText(query);

  if (!normalized) {
    return POPULAR_LOCATION_IDS.map((id) => ARGENTINA_LOCATIONS.find((loc) => loc.id === id))
      .filter((loc): loc is ArgentinaLocationOption => Boolean(loc))
      .slice(0, limit);
  }

  const startsWithMatches: ArgentinaLocationOption[] = [];
  const containsMatches: ArgentinaLocationOption[] = [];

  for (const location of ARGENTINA_LOCATIONS) {
    const labelNorm = normalizeSearchText(location.label);
    const provinceNorm = normalizeSearchText(location.province);

    if (labelNorm.startsWith(normalized)) {
      startsWithMatches.push(location);
    } else if (labelNorm.includes(normalized) || provinceNorm.includes(normalized)) {
      containsMatches.push(location);
    }
  }

  return [...startsWithMatches, ...containsMatches].slice(0, limit);
}
