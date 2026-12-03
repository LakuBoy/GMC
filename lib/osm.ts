// Server-side helpers for OpenStreetMap services (used by the API routes only).
// Public servers have usage policies: identify ourselves, cache, and stay at low volume.
import type { Category, FeatureId, Features, Place } from './types';

type Tags = Record<string, string | undefined>;
// [south, west, north, east]
export type Box = [number, number, number, number] | number[];

// The parts of the two services' answers that we read.
interface NominatimItem {
  osm_type: string;
  osm_id: number;
  display_name: string;
  name?: string;
  type?: string;
  lat: string;
  lon: string;
  boundingbox?: string[];
  addresstype?: string;
  extratags?: Tags | null;
  address?: Tags;
}
interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Tags;
}

const CONTACT = process.env.OSM_CONTACT || 'gmc-local-dev';
export const USER_AGENT = `gmc-places/0.2 (${CONTACT})`;

const NOMINATIM = process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
const OVERPASS = (process.env.OVERPASS_URL ||
  'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter')
  .split(',').map((u) => u.trim()).filter(Boolean);

// Tiny in-memory cache (per server instance).
const cache = new Map<string, { value: unknown; expires: number }>();
export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return Promise.resolve(hit.value as T);
  return load().then((value) => {
    cache.set(key, { value, expires: Date.now() + ttlMs });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    return value;
  });
}

// Nominatim allows at most 1 request per second.
let nextSlot = 0;
async function throttle() {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + 1100;
  if (wait) await new Promise<unknown>((r) => setTimeout(r, wait));
}

export interface SearchResult {
  name: string;
  lat: number;
  lng: number;
  bbox: number[] | null;
  kind: string | null; // what the geocoder says it is: city, suburb, state...
}

export async function searchPlace(q: string): Promise<SearchResult[]> {
  await throttle();
  const url = `${NOMINATIM}/search?${new URLSearchParams({ q, format: 'jsonv2', limit: '5', addressdetails: '0' })}`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  const items: NominatimItem[] = await res.json();
  return items.map((i) => ({
    name: i.display_name,
    lat: Number(i.lat),
    lng: Number(i.lon),
    // [south, north, west, east] as strings in Nominatim
    bbox: i.boundingbox ? i.boundingbox.map(Number) : null,
    kind: i.addresstype || null,
  }));
}

export const CATEGORIES: Record<Category, { label: string; filter: string }> = {
  restaurants: { label: 'Restaurant', filter: '["amenity"~"^(restaurant|fast_food|cafe)$"]' },
  hotels: { label: 'Hotel', filter: '["tourism"~"^(hotel|guest_house|hostel|motel|apartment)$"]' },
  attractions: { label: 'Attraction', filter: '["tourism"~"^(attraction|museum|viewpoint|zoo|theme_park|gallery)$"]' },
};

// Practical facts visitors filter by, read from OSM tags (only set when the map says so).
export function featuresOf(t: Tags): Features {
  const pay = (k: string) => t[`payment:${k}`] === 'yes';
  return {
    wifi: ['yes', 'wlan', 'wifi'].includes(t.internet_access as string) || t['internet_access:fee'] === 'no' ? true : null,
    wheelchair: t.wheelchair === 'yes' || t.wheelchair === 'limited' ? true : null,
    takeaway: t.takeaway === 'yes' || t.takeaway === 'only' ? true : null,
    outdoor: t.outdoor_seating === 'yes' ? true : null,
    cards: pay('cards') || pay('credit_cards') || pay('visa') || pay('mastercard') ? true : null,
    delivery: t.delivery === 'yes' ? true : null,
  };
}

// Only an explicit "no" counts: a missing tag says nothing.
export function lacksOf(t: Tags): FeatureId[] {
  const no = (tag: string) => t[tag] === 'no';
  const tags: [FeatureId, string][] = [
    ['wifi', 'internet_access'], ['wheelchair', 'wheelchair'], ['takeaway', 'takeaway'],
    ['outdoor', 'outdoor_seating'], ['cards', 'payment:cards'], ['delivery', 'delivery'],
  ];
  return tags.filter(([, tag]) => no(tag)).map(([id]) => id);
}

function describe(tags: Tags, type: string) {
  const raw: string = tags.amenity || tags.tourism || type;
  return raw.replace(/_/g, ' ');
}

function address(tags: Tags) {
  const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
  return [street, tags['addr:suburb'], tags['addr:city']].filter(Boolean).join(', ') || null;
}

async function overpassPlaces(type: Category, [south, west, north, east]: Box): Promise<Place[]> {
  const cat = CATEGORIES[type];
  const query = `[out:json][timeout:20];nwr${cat.filter}["name"](${south},${west},${north},${east});out center 120;`;
  let lastError;
  for (const base of OVERPASS) {
    try {
      const res = await fetch(base, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) throw new Error(`overpass ${res.status}`);
      const { elements }: { elements: OverpassElement[] } = await res.json();
      return elements
        .map((e) => {
          const lat = e.lat ?? e.center?.lat;
          const lng = e.lon ?? e.center?.lon;
          if (lat == null || lng == null) return null;
          const t = e.tags || {};
          return {
            id: `${e.type}/${e.id}`,
            category: type,
            name: t.name!, // the query asks only for places with a name
            kind: describe(t, cat.label.toLowerCase()),
            lat, lng,
            cuisine: t.cuisine ? t.cuisine.replace(/;/g, ', ').replace(/_/g, ' ') : null,
            stars: t.stars || null,
            phone: t.phone || t['contact:phone'] || null,
            website: t.website || t['contact:website'] || null,
            hours: t.opening_hours || null,
            features: featuresOf(t),
            lacks: lacksOf(t),
            exhibit: t.attraction === 'animal',
            charge: t.charge || null,
            address: address(t),
          };
        })
        .filter(Boolean) as Place[];
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error('no overpass server configured');
}

// Fallback when the public Overpass servers are down: the geocoder can also list places inside a box.
// It returns at most about 40 places, but its servers are far more reliable.
const NOMINATIM_TERM: Record<Category, string> = { restaurants: 'restaurant', hotels: 'hotel', attractions: 'attraction' };

function categoryOf(i: NominatimItem): Category {
  if (['restaurant', 'fast_food', 'cafe'].includes(i.type as string)) return 'restaurants';
  if (['hotel', 'guest_house', 'hostel', 'motel', 'apartment'].includes(i.type as string)) return 'hotels';
  return 'attractions';
}

function shapeNominatim(i: NominatimItem, category: Category = categoryOf(i)): Place {
  const t: Tags = i.extratags || {};
  const a: Tags = i.address || {};
  return {
    id: `${i.osm_type}/${i.osm_id}`,
    category,
    name: (i.name || i.display_name?.split(',')[0])!,
    kind: (i.type || CATEGORIES[category].label).replace(/_/g, ' '),
    lat: Number(i.lat), lng: Number(i.lon),
    cuisine: t.cuisine ? t.cuisine.replace(/;/g, ', ').replace(/_/g, ' ') : null,
    stars: t.stars || null,
    phone: t.phone || t['contact:phone'] || null,
    website: t.website || t['contact:website'] || null,
    hours: t.opening_hours || null,
    features: featuresOf(t),
    lacks: lacksOf(t),
    exhibit: t.attraction === 'animal',
    charge: t.charge || null,
    address: [[a.house_number, a.road].filter(Boolean).join(' '), a.suburb, a.city || a.town].filter(Boolean).join(', ') || null,
  };
}

async function nominatimPlaces(type: Category, [south, west, north, east]: Box) {
  const r5 = (n: number) => Number(n).toFixed(5); // short numbers; the geocoder sometimes rejects long ones
  const params = new URLSearchParams({
    q: NOMINATIM_TERM[type], format: 'jsonv2', limit: '40', bounded: '1',
    viewbox: `${r5(west)},${r5(north)},${r5(east)},${r5(south)}`, extratags: '1', addressdetails: '1',
  });
  // The public geocoder now and then answers with a one-off error, so try twice before giving up.
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await throttle();
    try {
      const res = await fetch(`${NOMINATIM}/search?${params}`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`nominatim ${res.status}: ${(await res.text()).slice(0, 160)}`);
      const items: NominatimItem[] = await res.json();
      return items.filter((i) => i.name).map((i) => shapeNominatim(i, type));
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

// If Overpass failed recently, skip it for a few minutes so users are not kept waiting.
let overpassDownUntil = 0;

export async function placesIn(type: Category, box: Box): Promise<Place[]> {
  if (Date.now() >= overpassDownUntil) {
    try {
      const found = await overpassPlaces(type, box);
      if (found.length) return found;
      // Some Overpass mirrors lag behind; an empty answer is worth a second opinion from the geocoder.
      return await nominatimPlaces(type, box).catch(() => found);
    } catch (e) {
      overpassDownUntil = Date.now() + 5 * 60 * 1000;
      console.warn('overpass unavailable, using geocoder fallback:', (e as Error).message);
    }
  }
  return nominatimPlaces(type, box);
}

// One place by OpenStreetMap id, for the shareable detail page. Returns null when it does not exist.
const OSM_PREFIX: Record<string, string> = { node: 'N', way: 'W', relation: 'R' };

// Several places in one request, for a shared trip. Ids look like "node/123".
export async function lookupPlaces(ids: string[]): Promise<Place[]> {
  const wanted = ids.map((id) => id.split('/'))
    .filter(([type, n]) => OSM_PREFIX[type] && /^\d{1,15}$/.test(n))
    .map(([type, n]) => `${OSM_PREFIX[type]}${n}`);
  if (!wanted.length) return [];
  await throttle();
  const params = new URLSearchParams({ osm_ids: wanted.join(','), format: 'jsonv2', extratags: '1', addressdetails: '1' });
  const res = await fetch(`${NOMINATIM}/lookup?${params}`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  const items: NominatimItem[] = await res.json();
  return items.map((i) => shapeNominatim(i));
}

export async function lookupPlace(osmType: string, osmId: string | number) {
  if (!OSM_PREFIX[osmType] || !/^\d{1,15}$/.test(String(osmId))) return null;
  await throttle();
  const params = new URLSearchParams({
    osm_ids: `${OSM_PREFIX[osmType]}${osmId}`, format: 'jsonv2', extratags: '1', addressdetails: '1',
  });
  const res = await fetch(`${NOMINATIM}/lookup?${params}`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  const [item]: NominatimItem[] = await res.json();
  return item ? shapeNominatim(item) : null;
}
