export const CHENNAI_BBOX = [80.12, 12.88, 80.33, 13.23]; // [west, south, east, north] Chennai City operational bounds
export const CHENNAI_CENTER = [80.2528, 13.0585]; // Anna Salai / Thousand Lights focal center

export const CHENNAI_DEMO_HUBS = [
  {
    id: 'anna-salai',
    name: 'Anna Salai',
    subtitle: 'Mount Road — Gemini Circle to Saidapet Corridor',
    lat: 13.0569,
    lng: 80.2522,
    radiusMetres: 1100,
    cacheKey: 'chennai_anna_salai',
    isPriorityCorridor: true,
    priorityReason:
      'Flagship Chennai arterial with dense OSM speed-limit/lane coverage, multi-junction traffic signals, hospitals, schools, and strong TomTom Flow probe coverage.'
  },
  {
    id: 'guindy',
    name: 'Guindy',
    subtitle: 'Kathipara Flyover, Sardar Patel Rd & SIDCO',
    lat: 13.0067,
    lng: 80.2206,
    radiusMetres: 1000,
    cacheKey: 'chennai_guindy',
    isPriorityCorridor: false
  },
  {
    id: 't-nagar',
    name: 'T. Nagar',
    subtitle: 'Usman Rd, Panagal Park & Pondy Bazaar',
    lat: 13.0418,
    lng: 80.2341,
    radiusMetres: 950,
    cacheKey: 'chennai_t_nagar',
    isPriorityCorridor: false
  },
  {
    id: 'anna-nagar',
    name: 'Anna Nagar',
    subtitle: 'Anna Nagar Roundtana & 2nd Avenue',
    lat: 13.0850,
    lng: 80.2101,
    radiusMetres: 1000,
    cacheKey: 'chennai_anna_nagar',
    isPriorityCorridor: false
  },
  {
    id: 'koyambedu',
    name: 'Koyambedu',
    subtitle: 'CMBT / Jawaharlal Nehru 100ft Inner Ring Rd',
    lat: 13.0694,
    lng: 80.1948,
    radiusMetres: 1000,
    cacheKey: 'chennai_koyambedu',
    isPriorityCorridor: false
  },
  {
    id: 'ambattur',
    name: 'Ambattur',
    subtitle: 'CTH Road & Ambattur Industrial Estate',
    lat: 13.1143,
    lng: 80.1548,
    radiusMetres: 1000,
    cacheKey: 'chennai_ambattur',
    isPriorityCorridor: false
  },
  {
    id: 'velachery',
    name: 'Velachery',
    subtitle: 'Velachery Bypass Rd & Vijayanagar Junction',
    lat: 12.9815,
    lng: 80.2180,
    radiusMetres: 1000,
    cacheKey: 'chennai_velachery',
    isPriorityCorridor: false
  },
  {
    id: 'porur',
    name: 'Porur',
    subtitle: 'Mount–Poonamallee High Rd & Arcot Rd Jn',
    lat: 13.0382,
    lng: 80.1565,
    radiusMetres: 1000,
    cacheKey: 'chennai_porur',
    isPriorityCorridor: false
  }
];

export function isPointInsideChennaiBounds(lat, lng) {
  const [west, south, east, north] = CHENNAI_BBOX;
  return Number(lng) >= west && Number(lng) <= east && Number(lat) >= south && Number(lat) <= north;
}
