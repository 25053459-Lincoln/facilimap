/**
 * FaciliMap T53 — 3D Static Facility Node Map, Live Status Linking & Path Routing
 * Zero DOM/WebGL dependencies so both 3d-floorplan.html and Node tests can import it directly.
 */

export const NON_EVACUATION_DISCLAIMER = Object.freeze({
  shortLabel: 'Wayfinding Only — Not for Emergency Evacuation',
  message:
    '3D routes are for general campus facility wayfinding only and MUST NOT be used for fire or emergency evacuation. Follow official FCSIT / UM emergency exit signs and muster procedures.',
});

export const FACILITY_CATEGORIES_3D = Object.freeze({
  water_dispenser: Object.freeze({
    key: 'water_dispenser',
    label: 'Water Dispenser',
    shortLabel: 'Water',
    colorHex: '#0ea5e9',
    colorInt: 0x0ea5e9,
    defaultHours: '07:00 – 22:00',
  }),
  motorcycle_parking: Object.freeze({
    key: 'motorcycle_parking',
    label: 'Motorcycle Parking',
    shortLabel: 'Moto',
    colorHex: '#f97316',
    colorInt: 0xf97316,
    defaultHours: '24 Hours',
  }),
  toilet: Object.freeze({
    key: 'toilet',
    label: 'Toilet',
    shortLabel: 'Toilet',
    colorHex: '#14b8a6',
    colorInt: 0x14b8a6,
    defaultHours: '07:00 – 22:00',
  }),
});

export const FACILITY_STATUS_META = Object.freeze({
  operational: Object.freeze({
    key: 'operational',
    label: 'Operational',
    ringHex: '#16a34a',
    ringInt: 0x16a34a,
    pinInt: null, // Use category color when operational
  }),
  maintenance: Object.freeze({
    key: 'maintenance',
    label: 'Maintenance',
    ringHex: '#d97706',
    ringInt: 0xd97706,
    pinInt: 0xf59e0b,
  }),
  inactive: Object.freeze({
    key: 'inactive',
    label: 'Inactive',
    ringHex: '#475569',
    ringInt: 0x475569,
    pinInt: 0x64748b,
  }),
});

/**
 * Normalize backend or display facility status into 'operational' | 'maintenance' | 'inactive'.
 * @param {string | null | undefined} raw
 * @returns {'operational' | 'maintenance' | 'inactive'}
 */
export function normalizeFacilityStatus(raw) {
  const value = String(raw ?? '').trim().toLowerCase();
  if (value === 'maintenance') return 'maintenance';
  if (value === 'inactive') return 'inactive';
  return 'operational';
}

/**
 * Complete static 3D node map matching database/seed_facilities.json and database/seed.cjs SQL IDs (1001..1014).
 */
export const STATIC_3D_FACILITY_NODES = Object.freeze([
  Object.freeze({
    facility_id: 1001,
    seedId: 't-a1',
    name: 'Block A L1 Toilet',
    category: 'toilet',
    building: 'Block A',
    floorKey: 'A1',
    floor: 'Level 1',
    x: 7.71,
    y: 39.17,
    localY: 0.35,
    latitude: 3.1281277,
    longitude: 101.6505407,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'a1-toilet',
  }),
  Object.freeze({
    facility_id: 1002,
    seedId: 't-a2',
    name: "Block A L2 Women's Toilet",
    category: 'toilet',
    building: 'Block A',
    floorKey: 'A2',
    floor: 'Level 2',
    x: 5.63,
    y: 37.54,
    localY: 0.35,
    latitude: 3.128504,
    longitude: 101.650699,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'a2-toilet',
  }),
  Object.freeze({
    facility_id: 1003,
    seedId: 't-a3',
    name: "Block A L3 Men's Toilet",
    category: 'toilet',
    building: 'Block A',
    floorKey: 'A3',
    floor: 'Level 3',
    x: 5.94,
    y: 38.02,
    localY: 0.35,
    latitude: 3.128498,
    longitude: 101.650636,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'a3-toilet',
  }),
  Object.freeze({
    facility_id: 1004,
    seedId: 't-b1',
    name: 'Block B L1 Northwest Toilet',
    category: 'toilet',
    building: 'Block B',
    floorKey: 'B1',
    floor: 'Level 1',
    x: -18.92,
    y: 15.9,
    localY: 0.35,
    latitude: 3.1285771,
    longitude: 101.6501276,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'b1-nw-toilet',
  }),
  Object.freeze({
    facility_id: 1005,
    seedId: 't-b1-central',
    name: 'Block B L1 Central Toilet',
    category: 'toilet',
    building: 'Block B',
    floorKey: 'B1',
    floor: 'Level 1',
    x: -19.9,
    y: 19.88,
    localY: 0.35,
    latitude: 3.128403,
    longitude: 101.650117,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'b1-central-toilet',
  }),
  Object.freeze({
    facility_id: 1006,
    seedId: 't-b2',
    name: 'Block B L2 Toilet',
    category: 'toilet',
    building: 'Block B',
    floorKey: 'B2',
    floor: 'Level 2',
    x: -27.08,
    y: 17.73,
    localY: 0.35,
    latitude: 3.128609,
    longitude: 101.650334,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'b2-toilet',
  }),
  Object.freeze({
    facility_id: 1007,
    seedId: 't-b3',
    name: 'Block B L3 Toilet',
    category: 'toilet',
    building: 'Block B',
    floorKey: 'B3',
    floor: 'Level 3',
    x: -23.75,
    y: 15.96,
    localY: 0.35,
    latitude: 3.128581,
    longitude: 101.650327,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'b3-toilet',
  }),
  Object.freeze({
    facility_id: 1008,
    seedId: 'w-a1',
    name: 'Block A L1 Water Dispenser',
    category: 'water_dispenser',
    building: 'Block A',
    floorKey: 'A1',
    floor: 'Level 1',
    x: 13.13,
    y: 37.5,
    localY: 0.35,
    latitude: 3.1281614,
    longitude: 101.6504877,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'a1-water',
  }),
  Object.freeze({
    facility_id: 1009,
    seedId: 'mp-a-back',
    name: 'Block A Back Motorcycle Parking',
    category: 'motorcycle_parking',
    building: 'Block A (Back)',
    floorKey: 'OUTDOOR',
    floor: 'Outdoor',
    x: 15.0,
    y: 5.0,
    localY: 0.2,
    latitude: 3.128698,
    longitude: 101.650472,
    opening_hours: '24 Hours',
    status: 'operational',
    waypointId: 'out-moto-back',
  }),
  Object.freeze({
    facility_id: 1010,
    seedId: 'w-a2',
    name: 'Block A L2 Water Dispenser',
    category: 'water_dispenser',
    building: 'Block A',
    floorKey: 'A2',
    floor: 'Level 2',
    x: 10.83,
    y: 37.92,
    localY: 0.35,
    latitude: 3.128438,
    longitude: 101.650658,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'a2-water',
  }),
  Object.freeze({
    facility_id: 1011,
    seedId: 'w-a3',
    name: 'Block A L3 Water Dispenser',
    category: 'water_dispenser',
    building: 'Block A',
    floorKey: 'A3',
    floor: 'Level 3',
    x: 11.46,
    y: 38.13,
    localY: 0.35,
    latitude: 3.128433,
    longitude: 101.650608,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'a3-water',
  }),
  Object.freeze({
    facility_id: 1012,
    seedId: 'w-b1',
    name: 'Block B L1 Water Dispenser',
    category: 'water_dispenser',
    building: 'Block B',
    floorKey: 'B1',
    floor: 'Level 1',
    x: -17.29,
    y: 24.92,
    localY: 0.35,
    latitude: 3.12835,
    longitude: 101.650219,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'b1-water',
  }),
  Object.freeze({
    facility_id: 1013,
    seedId: 'w-b2',
    name: 'Block B L2 Water Dispenser',
    category: 'water_dispenser',
    building: 'Block B',
    floorKey: 'B2',
    floor: 'Level 2',
    x: -30.0,
    y: 20.33,
    localY: 0.35,
    latitude: 3.128439,
    longitude: 101.650132,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'b2-water',
  }),
  Object.freeze({
    facility_id: 1014,
    seedId: 'w-b3',
    name: 'Block B L3 Water Dispenser',
    category: 'water_dispenser',
    building: 'Block B',
    floorKey: 'B3',
    floor: 'Level 3',
    x: -26.88,
    y: 18.04,
    localY: 0.35,
    latitude: 3.128581,
    longitude: 101.65028,
    opening_hours: '07:00 – 22:00',
    status: 'operational',
    waypointId: 'b3-water',
  }),
]);

function normalizeText(value) {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function getApiCategoryKey(apiFacility) {
  return String(apiFacility?.icon_key ?? apiFacility?.category ?? '').trim().toLowerCase();
}

/**
 * Link static 3D nodes against live /api/facilities records using facility_id primary match
 * with normalized name + category fallback. Preserves static 3D floor/x/y/localY/waypointId geometry.
 *
 * @param {Array<object>} staticNodes
 * @param {Array<object>} apiFacilities
 * @param {{ authoritative?: boolean }} options Treat a successful public API response as the visible set.
 * @returns {{ nodes: Array<object>, linkedCount: number, totalStatic: number }}
 */
export function mergeLiveFacilityStatuses(staticNodes = STATIC_3D_FACILITY_NODES, apiFacilities = [], { authoritative = false } = {}) {
  const apiList = Array.isArray(apiFacilities) ? apiFacilities : [];
  const byFacilityId = new Map();
  const bySeedId = new Map();
  const byNameCategory = new Map();

  for (const row of apiList) {
    if (!row || typeof row !== 'object') continue;
    const numericId = Number(row.facility_id);
    if (Number.isFinite(numericId) && numericId > 0) {
      byFacilityId.set(numericId, row);
    }
    if (typeof row.id === 'string' && row.id.trim()) {
      bySeedId.set(row.id.trim(), row);
    }
    const nameKey = normalizeText(row.name);
    const catKey = getApiCategoryKey(row);
    if (nameKey && catKey) {
      byNameCategory.set(`${catKey}::${nameKey}`, row);
    }
  }

  let linkedCount = 0;
  const staticList = Array.isArray(staticNodes) ? staticNodes : [];
  const nodes = staticList.map((node) => {
    const numId = Number(node.facility_id);
    const matchById = Number.isFinite(numId) ? byFacilityId.get(numId) : null;
    const matchBySeed = node.seedId ? bySeedId.get(node.seedId) : null;
    const fallbackKey = `${node.category}::${normalizeText(node.name)}`;
    const matched = matchById || matchBySeed || byNameCategory.get(fallbackKey) || null;

    if (!matched) {
      if (authoritative) return null;
      return {
        ...node,
        id: node.seedId ?? `f-${node.facility_id}`,
        status: normalizeFacilityStatus(node.status),
        statusSource: 'static',
        liveFacilityId: node.facility_id ?? null,
        last_verified_at: node.last_verified_at ?? null,
        sample: true,
      };
    }

    linkedCount += 1;
    const matchedId = Number(matched.facility_id);
    return {
      ...node,
      id: node.seedId ?? `f-${node.facility_id}`,
      name: typeof matched.name === 'string' && matched.name.trim() ? matched.name.trim() : node.name,
      opening_hours: matched.opening_hours || node.opening_hours,
      status: normalizeFacilityStatus(matched.status),
      statusSource: 'live',
      liveFacilityId: Number.isFinite(matchedId) && matchedId > 0 ? matchedId : node.facility_id,
      last_verified_at: matched.last_verified_at ?? null,
      sample: true,
    };
  }).filter(Boolean);

  return {
    nodes,
    linkedCount,
    totalStatic: staticList.length,
  };
}

export const ROUTE_START_POINTS = Object.freeze([
  Object.freeze({
    id: 'start-a1',
    label: 'Block A Main Entrance (L1)',
    floorKey: 'A1',
  }),
  Object.freeze({
    id: 'start-b1',
    label: 'Block B Main Entrance (L1)',
    floorKey: 'B1',
  }),
  Object.freeze({
    id: 'start-bus',
    label: 'Bus Stop KL2346 (Outdoor)',
    floorKey: 'OUTDOOR',
  }),
  Object.freeze({
    id: 'start-kk8',
    label: 'Block B KK8 Entrance (L1)',
    floorKey: 'B1',
  }),
  Object.freeze({
    id: 'start-bridge',
    label: 'Skybridge B3 <-> A2',
    floorKey: 'A2',
  }),
]);

export const CAMPUS_3D_WAYPOINTS = Object.freeze({
  // Outdoor approaches (exact 1:1 FCSIT world coordinates, scale = 1/24)
  'start-bus': Object.freeze({ id: 'start-bus', label: 'Bus Stop KL2346', floorKey: 'OUTDOOR', x: 0.0, y: 50.0, localY: 0.6 }),
  'out-plaza': Object.freeze({ id: 'out-plaza', label: 'Front Walkway Junction', floorKey: 'OUTDOOR', x: 0.0, y: 44.0, localY: 0.5 }),
  'out-a-front': Object.freeze({ id: 'out-a-front', label: 'Block A Front Approach', floorKey: 'OUTDOOR', x: 18.33, y: 44.0, localY: 0.5 }),
  'out-b-front': Object.freeze({ id: 'out-b-front', label: 'Block B South Approach', floorKey: 'OUTDOOR', x: -12.29, y: 34.0, localY: 0.5 }),
  'out-north-courtyard': Object.freeze({ id: 'out-north-courtyard', label: 'North Courtyard Walkway', floorKey: 'OUTDOOR', x: 18.25, y: 8.5, localY: 0.5 }),
  'out-moto-back': Object.freeze({ id: 'out-moto-back', label: 'Block A Back Motorcycle Parking', floorKey: 'OUTDOOR', x: 15.0, y: 5.0, localY: 0.5 }),

  // Block B Level 1 (origin [-1040, 128] / 24)
  'start-b1': Object.freeze({ id: 'start-b1', label: 'Block B Main Entrance', floorKey: 'B1', x: -12.29, y: 28.08, localY: 0.75 }),
  'b1-lobby': Object.freeze({ id: 'b1-lobby', label: 'Block B L1 Foyer', floorKey: 'B1', x: -16.46, y: 26.58, localY: 0.75 }),
  'b1-core': Object.freeze({ id: 'b1-core', label: 'Block B L1 Core Stairs/Lift', floorKey: 'B1', x: -19.38, y: 26.46, localY: 0.75, kind: 'transition' }),
  'b1-water': Object.freeze({ id: 'b1-water', label: 'Block B L1 Water Dispenser', floorKey: 'B1', x: -17.29, y: 24.92, localY: 0.75 }),
  'b1-central-toilet': Object.freeze({ id: 'b1-central-toilet', label: 'Block B L1 Central Toilet', floorKey: 'B1', x: -19.9, y: 19.88, localY: 0.75 }),
  'b1-north': Object.freeze({ id: 'b1-north', label: 'Block B L1 North Hallway', floorKey: 'B1', x: -22.71, y: 15.75, localY: 0.75 }),
  'start-kk8': Object.freeze({ id: 'start-kk8', label: 'Block B KK8 Entrance', floorKey: 'B1', x: -22.71, y: 11.88, localY: 0.75 }),
  'b1-nw-toilet': Object.freeze({ id: 'b1-nw-toilet', label: 'Block B L1 Northwest Toilet', floorKey: 'B1', x: -18.92, y: 15.9, localY: 0.75 }),
  'b1-link': Object.freeze({ id: 'b1-link', label: 'Ground Ramp (B1 Side)', floorKey: 'B1', x: -2.5, y: 18.38, localY: 0.75, kind: 'link' }),

  // Block B Level 2
  'b2-core': Object.freeze({ id: 'b2-core', label: 'Block B L2 Core Stairs/Lift', floorKey: 'B2', x: -28.54, y: 30.96, localY: 0.75, kind: 'transition' }),
  'b2-water': Object.freeze({ id: 'b2-water', label: 'Block B L2 Water Dispenser', floorKey: 'B2', x: -30.0, y: 20.33, localY: 0.75 }),
  'b2-hall': Object.freeze({ id: 'b2-hall', label: 'Block B L2 Corridor', floorKey: 'B2', x: -30.0, y: 17.71, localY: 0.75 }),
  'b2-toilet': Object.freeze({ id: 'b2-toilet', label: 'Block B L2 Toilet', floorKey: 'B2', x: -27.08, y: 17.73, localY: 0.75 }),

  // Block B Level 3
  'b3-core': Object.freeze({ id: 'b3-core', label: 'Block B L3 Core Stairs/Lift', floorKey: 'B3', x: -28.08, y: 33.75, localY: 0.75, kind: 'transition' }),
  'b3-hall': Object.freeze({ id: 'b3-hall', label: 'Block B L3 Corridor', floorKey: 'B3', x: -26.88, y: 23.92, localY: 0.75 }),
  'b3-water': Object.freeze({ id: 'b3-water', label: 'Block B L3 Water Dispenser', floorKey: 'B3', x: -26.88, y: 18.04, localY: 0.75 }),
  'b3-toilet': Object.freeze({ id: 'b3-toilet', label: 'Block B L3 Toilet', floorKey: 'B3', x: -23.75, y: 15.96, localY: 0.75 }),
  'b3-bridge': Object.freeze({ id: 'b3-bridge', label: 'Skybridge Landing (Block B L3)', floorKey: 'B3', x: -7.5, y: 23.92, localY: 0.75, kind: 'bridge' }),

  // Block A Level 1 (origin [0, 0] / 24)
  'start-a1': Object.freeze({ id: 'start-a1', label: 'Block A Main Entrance', floorKey: 'A1', x: 18.33, y: 39.17, localY: 0.75 }),
  'a1-front-hall': Object.freeze({ id: 'a1-front-hall', label: 'Block A L1 Front Corridor', floorKey: 'A1', x: 13.33, y: 36.46, localY: 0.75 }),
  'a1-toilet': Object.freeze({ id: 'a1-toilet', label: 'Block A L1 Toilet', floorKey: 'A1', x: 7.71, y: 39.17, localY: 0.75 }),
  'a1-water': Object.freeze({ id: 'a1-water', label: 'Block A L1 Water Dispenser', floorKey: 'A1', x: 13.13, y: 37.5, localY: 0.75 }),
  'a1-core': Object.freeze({ id: 'a1-core', label: 'Block A L1 Core Stairs/Lift', floorKey: 'A1', x: 18.33, y: 33.42, localY: 0.75, kind: 'transition' }),
  'a1-link': Object.freeze({ id: 'a1-link', label: 'Ground Ramp (A1 Side)', floorKey: 'A1', x: 3.75, y: 24.25, localY: 0.75, kind: 'link' }),
  'a1-lobby': Object.freeze({ id: 'a1-lobby', label: 'Block A L1 Central Lobby', floorKey: 'A1', x: 18.25, y: 24.63, localY: 0.75 }),
  'a1-back-door': Object.freeze({ id: 'a1-back-door', label: 'Block A Rear Courtyard Exit', floorKey: 'A1', x: 18.25, y: 11.46, localY: 0.75 }),

  // Block A Level 2 + Skybridge
  'start-bridge': Object.freeze({ id: 'start-bridge', label: 'Skybridge B3 <-> A2', floorKey: 'A2', x: -1.67, y: 23.92, localY: 0.75, kind: 'bridge' }),
  'a2-bridge': Object.freeze({ id: 'a2-bridge', label: 'Skybridge Landing (Block A L2)', floorKey: 'A2', x: 4.17, y: 23.96, localY: 0.75, kind: 'bridge' }),
  'a2-hall': Object.freeze({ id: 'a2-hall', label: 'Block A L2 Corridor', floorKey: 'A2', x: 13.33, y: 34.38, localY: 0.75 }),
  'a2-core': Object.freeze({ id: 'a2-core', label: 'Block A L2 Core Stairs/Lift', floorKey: 'A2', x: 18.96, y: 34.54, localY: 0.75, kind: 'transition' }),
  'a2-water': Object.freeze({ id: 'a2-water', label: 'Block A L2 Water Dispenser', floorKey: 'A2', x: 10.83, y: 37.92, localY: 0.75 }),
  'a2-toilet': Object.freeze({ id: 'a2-toilet', label: "Block A L2 Women's Toilet", floorKey: 'A2', x: 5.63, y: 37.54, localY: 0.75 }),

  // Block A Level 3
  'a3-core': Object.freeze({ id: 'a3-core', label: 'Block A L3 Core Stairs/Lift', floorKey: 'A3', x: 19.04, y: 34.79, localY: 0.75, kind: 'transition' }),
  'a3-hall': Object.freeze({ id: 'a3-hall', label: 'Block A L3 Corridor', floorKey: 'A3', x: 13.33, y: 36.67, localY: 0.75 }),
  'a3-water': Object.freeze({ id: 'a3-water', label: 'Block A L3 Water Dispenser', floorKey: 'A3', x: 11.46, y: 38.13, localY: 0.75 }),
  'a3-toilet': Object.freeze({ id: 'a3-toilet', label: "Block A L3 Men's Toilet", floorKey: 'A3', x: 5.94, y: 38.02, localY: 0.75 }),
});

export const CAMPUS_3D_EDGES = Object.freeze([
  // Outdoor pedestrian links
  ['start-bus', 'out-plaza'],
  ['out-plaza', 'out-a-front'],
  ['out-a-front', 'start-a1'],
  ['out-plaza', 'out-b-front'],
  ['out-b-front', 'start-b1'],
  ['a1-back-door', 'out-north-courtyard'],
  ['out-north-courtyard', 'out-moto-back'],

  // Block B Level 1
  ['start-b1', 'b1-lobby'],
  ['b1-lobby', 'b1-core'],
  ['b1-lobby', 'b1-water'],
  ['b1-lobby', 'b1-link'],
  ['b1-core', 'b1-central-toilet'],
  ['b1-central-toilet', 'b1-north'],
  ['b1-water', 'b1-north'],
  ['b1-north', 'start-kk8'],
  ['b1-north', 'b1-nw-toilet'],

  // Covered ground link between Block B L1 and Block A L1
  ['b1-link', 'a1-link'],

  // Block B vertical core (L1 <-> L2 <-> L3)
  ['b1-core', 'b2-core'],
  ['b2-core', 'b3-core'],

  // Block B Level 2
  ['b2-core', 'b2-water'],
  ['b2-core', 'b2-hall'],
  ['b2-hall', 'b2-toilet'],

  // Block B Level 3
  ['b3-core', 'b3-hall'],
  ['b3-hall', 'b3-water'],
  ['b3-hall', 'b3-toilet'],
  ['b3-hall', 'b3-bridge'],

  // Skybridge B3 <-> A2
  ['b3-bridge', 'start-bridge'],
  ['start-bridge', 'a2-bridge'],

  // Block A Level 1
  ['start-a1', 'a1-front-hall'],
  ['a1-front-hall', 'a1-water'],
  ['a1-front-hall', 'a1-toilet'],
  ['a1-front-hall', 'a1-core'],
  ['a1-front-hall', 'a1-link'],
  ['a1-core', 'a1-lobby'],
  ['a1-link', 'a1-lobby'],
  ['a1-lobby', 'a1-back-door'],

  // Block A vertical core (L1 <-> L2 <-> L3)
  ['a1-core', 'a2-core'],
  ['a2-core', 'a3-core'],

  // Block A Level 2
  ['a2-bridge', 'a2-hall'],
  ['a2-core', 'a2-hall'],
  ['a2-hall', 'a2-water'],
  ['a2-hall', 'a2-toilet'],

  // Block A Level 3
  ['a3-core', 'a3-hall'],
  ['a3-hall', 'a3-water'],
  ['a3-hall', 'a3-toilet'],
]);

export const PRESET_3D_ROUTES = Object.freeze([
  Object.freeze({
    id: 'a1-to-water',
    label: 'Block A Entrance -> A1 Water Dispenser',
    startId: 'start-a1',
    facilityId: 1008,
    endId: 'a1-water',
  }),
  Object.freeze({
    id: 'b1-to-water',
    label: 'Block B Entrance -> B1 Water Dispenser',
    startId: 'start-b1',
    facilityId: 1012,
    endId: 'b1-water',
  }),
  Object.freeze({
    id: 'bus-to-moto',
    label: 'Bus Stop KL2346 -> Motorcycle Parking',
    startId: 'start-bus',
    facilityId: 1009,
    endId: 'out-moto-back',
  }),
  Object.freeze({
    id: 'b1-to-toilet',
    label: 'Block B Entrance -> B1 Central Toilet',
    startId: 'start-b1',
    facilityId: 1005,
    endId: 'b1-central-toilet',
  }),
  Object.freeze({
    id: 'a1-to-a2-toilet',
    label: "Block A Entrance -> A2 Women's Toilet",
    startId: 'start-a1',
    facilityId: 1002,
    endId: 'a2-toilet',
  }),
  Object.freeze({
    id: 'b3-to-a2-water',
    label: 'Skybridge B3 <-> A2 -> A2 Water Dispenser',
    startId: 'start-bridge',
    facilityId: 1010,
    endId: 'a2-water',
  }),
]);

function buildAdjacencyMap() {
  const adj = new Map();
  for (const key of Object.keys(CAMPUS_3D_WAYPOINTS)) {
    adj.set(key, []);
  }
  for (const [u, v] of CAMPUS_3D_EDGES) {
    const a = CAMPUS_3D_WAYPOINTS[u];
    const b = CAMPUS_3D_WAYPOINTS[v];
    if (!a || !b) continue;
    const planar = Math.hypot(a.x - b.x, a.y - b.y);
    const floorPenalty = a.floorKey !== b.floorKey ? 10 : 0;
    const weight = +(planar + floorPenalty).toFixed(2);
    adj.get(u).push({ to: v, weight, planar });
    adj.get(v).push({ to: u, weight, planar });
  }
  return adj;
}

const ADJACENCY = buildAdjacencyMap();

function describeSteps(waypoints) {
  if (!waypoints.length) return [];
  const steps = [`Start at ${waypoints[0].label} (${waypoints[0].floorKey})`];
  for (let i = 1; i < waypoints.length; i++) {
    const prev = waypoints[i - 1];
    const curr = waypoints[i];
    const isFinal = i === waypoints.length - 1;
    if (prev.floorKey !== curr.floorKey) {
      if (prev.kind === 'bridge' || curr.kind === 'bridge') {
        steps.push(`Cross Skybridge B3 <-> A2 to ${curr.floorKey}`);
      } else if (prev.kind === 'link' || curr.kind === 'link') {
        steps.push(`Walk via Covered Link to ${curr.floorKey}`);
      } else if (prev.floorKey === 'OUTDOOR' || curr.floorKey === 'OUTDOOR') {
        steps.push(`Enter/exit via ${curr.label} (${curr.floorKey})`);
      } else {
        steps.push(`Take stairs/lift from ${prev.floorKey} to ${curr.floorKey}`);
      }
    }
    if (isFinal) {
      steps.push(`Arrive at ${curr.label} (${curr.floorKey})`);
    }
  }
  return steps;
}

/**
 * Compute shortest weighted 3D campus route between two waypoint IDs.
 * @param {string} startId
 * @param {string} endId
 * @returns {object}
 */
export function findShortest3DPath(startId, endId) {
  if (!CAMPUS_3D_WAYPOINTS[startId] || !CAMPUS_3D_WAYPOINTS[endId]) {
    return {
      found: false,
      startId,
      endId,
      waypoints: [],
      totalMeters: 0,
      estimatedSeconds: 0,
      floorsVisited: [],
      steps: [],
      disclaimer: NON_EVACUATION_DISCLAIMER.message,
    };
  }

  const dist = new Map();
  const prev = new Map();
  const unvisited = new Set(Object.keys(CAMPUS_3D_WAYPOINTS));

  for (const id of unvisited) dist.set(id, Infinity);
  dist.set(startId, 0);

  while (unvisited.size > 0) {
    let current = null;
    let best = Infinity;
    for (const candidate of unvisited) {
      const d = dist.get(candidate);
      if (d < best) {
        best = d;
        current = candidate;
      }
    }

    if (current === null || !Number.isFinite(best) || current === endId) {
      break;
    }

    unvisited.delete(current);
    for (const edge of ADJACENCY.get(current) || []) {
      if (!unvisited.has(edge.to)) continue;
      const alt = best + edge.weight;
      if (alt < dist.get(edge.to)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, current);
      }
    }
  }

  if (!Number.isFinite(dist.get(endId))) {
    return {
      found: false,
      startId,
      endId,
      waypoints: [],
      totalMeters: 0,
      estimatedSeconds: 0,
      floorsVisited: [],
      steps: [],
      disclaimer: NON_EVACUATION_DISCLAIMER.message,
    };
  }

  const ids = [];
  let walk = endId;
  while (walk !== undefined) {
    ids.unshift(walk);
    if (walk === startId) break;
    walk = prev.get(walk);
  }

  const waypoints = ids.map((id) => CAMPUS_3D_WAYPOINTS[id]);
  let totalMeters = 0;
  for (let i = 1; i < waypoints.length; i++) {
    const a = waypoints[i - 1];
    const b = waypoints[i];
    const planar = Math.hypot(a.x - b.x, a.y - b.y);
    totalMeters += planar + (a.floorKey !== b.floorKey ? 4 : 0);
  }
  totalMeters = Math.max(1, Math.round(totalMeters));
  const estimatedSeconds = Math.max(5, Math.round(totalMeters / 1.25));
  const floorsVisited = [];
  for (const wp of waypoints) {
    if (!floorsVisited.includes(wp.floorKey)) {
      floorsVisited.push(wp.floorKey);
    }
  }

  return {
    found: true,
    startId,
    endId,
    waypoints,
    totalMeters,
    estimatedSeconds,
    floorsVisited,
    steps: describeSteps(waypoints),
    disclaimer: NON_EVACUATION_DISCLAIMER.message,
  };
}

/**
 * Route from a start waypoint ID to any 3D facility node (by facility_id, seedId, or node object).
 * @param {string} startId
 * @param {number | string | object} facilityOrId
 * @param {Array<object>} nodes
 * @returns {object}
 */
export function findRouteToFacility(startId, facilityOrId, nodes = STATIC_3D_FACILITY_NODES) {
  let target = null;
  if (facilityOrId && typeof facilityOrId === 'object') {
    target = facilityOrId;
  } else {
    const raw = String(facilityOrId ?? '').trim();
    const num = Number(raw);
    target = (Array.isArray(nodes) ? nodes : STATIC_3D_FACILITY_NODES).find(
      (n) =>
        (Number.isFinite(num) && (Number(n.facility_id) === num || Number(n.liveFacilityId) === num)) ||
        String(n.seedId ?? n.id ?? '') === raw ||
        String(n.waypointId ?? '') === raw
    );
  }

  if (!target || !target.waypointId) {
    return findShortest3DPath(startId, '');
  }

  const route = findShortest3DPath(startId, target.waypointId);
  return {
    ...route,
    targetFacility: target,
  };
}
