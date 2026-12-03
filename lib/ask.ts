// "Ask": a sentence becomes search filters, and ordinary code matches places against them.
// The model only fills in the filters. It never names, ranks or describes a place.
import { z } from 'zod';
import { LOCAL_FACTS } from './community';
import { convert } from './money';
import type { Category, FeatureId, ListPlace, Rates } from './types';

export const MAX_QUESTION = 200;
export const askSchema = z.object({
  q: z.string().trim().min(3, 'Type at least 3 characters').max(MAX_QUESTION, `Use at most ${MAX_QUESTION} characters`),
});

const fact = (id: string) => LOCAL_FACTS.find((f) => f.id === id)!;

// What can be asked for. `osm` ones may be answered by the map data as well as by visitors.
export const NEEDS: { id: string; label: string; osm?: FeatureId; only?: Category[] }[] = [
  { id: 'wifi', label: 'Wi-Fi', osm: 'wifi' },
  { id: 'wheelchair', label: 'Wheelchair access', osm: 'wheelchair' },
  { id: 'takeaway', label: 'Takeaway', osm: 'takeaway', only: ['restaurants'] },
  { id: 'outdoor', label: 'Outdoor seating', osm: 'outdoor', only: ['restaurants'] },
  { id: 'cards', label: 'Pays by card', osm: 'cards' },
  ...['mobile_money', 'cash_only', 'generator', 'safe_parking', 'boda_access', 'safe_after_dark', 'english_menu', 'vegetarian']
    .map((id) => ({ id, label: fact(id).label, only: fact(id).only })),
];

export interface AskFilters {
  category: Category;
  area: string | null;
  openNow: boolean;
  needs: string[];
  cuisine: string | null;
  maxPriceUGX: number | null;
  cannotCheck: string[]; // wishes that no data of ours can answer
}

// The shape the model is asked to fill in.
export const filtersShape = z.object({
  category: z.enum(['restaurants', 'hotels', 'attractions']),
  area: z.string().nullable(),
  openNow: z.boolean(),
  needs: z.array(z.string()),
  cuisine: z.string().nullable(),
  maxPriceUGX: z.number().int().nullable(),
  cannotCheck: z.array(z.string()),
});

const text = (value: string | null, max: number) => {
  const clean = (value || '').replace(/\s+/g, ' ').trim().slice(0, max);
  return !clean || /^(null|none|n\/a)$/i.test(clean) ? null : clean;
};

// Words that do not name a place, and the one landmark visitors name without saying which.
export function areaOf(value: string | null) {
  const area = text(value, 80)?.replace(/^the /i, '') ?? null;
  if (!area || /^(me|my location|here|nearby|town|city|city cent(re|er)|cent(re|er))$/i.test(area)) return null;
  return /^airport$/i.test(area) ? 'Entebbe International Airport' : area;
}

export const words = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Words that are not wishes.
const FILLER = /^(breakfast|lunch|dinner|supper|food|meal|today|tonight|now|somewhere|place)$/;

// Wishes we have no data for. They are reported even when the model forgets them.
const QUALITIES = /\b(quiet|cheap|affordable|romantic|clean|friendly|family friendly)\b/g;

// The model sometimes lists wishes nobody made, or repeats a filter. An entry is shown only when those
// words are in the question and are not already covered by a feature that was understood.
export function unchecked(listed: string[], question: string, needs: string[]) {
  const asked = ` ${words(question)} `;
  const covered = NEEDS.filter((n) => needs.includes(n.id)).map((n) => ` ${words(n.label)} ${words(n.id)} `);
  const kept = [...listed, ...(words(question).match(QUALITIES) || [])]
    .map((entry) => words(text(entry, 40) || '').replace(/ (places?|spots?)$/, ''))
    .filter((entry) => {
      const core = entry.replace(/^((has|have|with|a|an|the|is) )+/, '');
      return core && !FILLER.test(core) && asked.includes(` ${entry} `) && !covered.some((c) => c.includes(` ${core} `));
    });
  return [...new Set(kept)].slice(0, 5);
}

// Uganda and its neighbours. A match elsewhere in the world is a different place with the same name.
export const inRegion = (lat: number, lng: number) => lat >= -11.8 && lat <= 4.3 && lng >= 28.8 && lng <= 42;

// A district is often listed before the town of the same name, and its centre can be far out in the country.
const WIDE_AREAS = ['country', 'state', 'region', 'state_district', 'county'];
export function pickArea<T extends { lat: number; lng: number; kind: string | null }>(found: T[]): T | null {
  const near = found.filter((r) => inRegion(r.lat, r.lng));
  return near.find((r) => !WIDE_AREAS.includes(r.kind || '')) || near[0] || null;
}

// Checks and tidies what the model returned. It is treated like any other input from outside.
export function cleanFilters(raw: unknown, question: string): AskFilters | null {
  const parsed = filtersShape.safeParse(raw);
  if (!parsed.success) return null;
  const f = parsed.data;
  const offered = NEEDS.filter((n) => !n.only || n.only.includes(f.category)).map((n) => n.id);
  // An amount nobody typed was made up: "cheap" is not a number.
  const price = /\d/.test(question) && f.maxPriceUGX && f.maxPriceUGX > 0 && f.maxPriceUGX <= 100_000_000
    ? f.maxPriceUGX : null;
  return {
    category: f.category,
    area: areaOf(f.area),
    openNow: f.openNow,
    needs: offered.filter((id) => f.needs.includes(id)),
    cuisine: f.category === 'restaurants' ? text(f.cuisine, 40)?.toLowerCase() ?? null : null,
    maxPriceUGX: price,
    cannotCheck: unchecked(f.cannotCheck, question, offered.filter((id) => f.needs.includes(id))),
  };
}

export interface Fit {
  match: string[]; // what we know this place has
  unknown: string[]; // what nobody has told us either way
}

type Answer = 'yes' | 'no' | 'unknown';

function needAnswer(place: ListPlace, id: string): Answer {
  const need = NEEDS.find((n) => n.id === id)!;
  const votes = place.summary?.tally[id];
  const yes = votes?.yes || 0;
  const no = votes?.no || 0;
  if (yes > no) return 'yes';
  if (no > yes) return 'no';
  if (need.osm && place.features[need.osm]) return 'yes';
  if (need.osm && place.lacks?.includes(need.osm)) return 'no';
  return 'unknown';
}

function cuisineAnswer(place: ListPlace, wanted: string): Answer {
  const listed = (place.cuisine || '').toLowerCase();
  if (listed.includes(wanted) || place.name.toLowerCase().includes(wanted)) return 'yes';
  return listed ? 'no' : 'unknown';
}

function priceAnswer(place: ListPlace, max: number, rates?: Rates): Answer {
  const price = place.price && convert(place.price.amount, place.price.currency, 'UGX', rates);
  if (price == null) return 'unknown';
  return price <= max ? 'yes' : 'no';
}

// null when the place is known not to fit.
export function fitOf(place: ListPlace, f: AskFilters, rates?: Rates): Fit | null {
  const answers: [string, Answer][] = [];
  if (f.openNow) {
    const { state } = place.status;
    answers.push(['Open now', state === 'open' ? 'yes' : state === 'closed' ? 'no' : 'unknown']);
  }
  f.needs.forEach((id) => answers.push([NEEDS.find((n) => n.id === id)!.label, needAnswer(place, id)]));
  if (f.cuisine) answers.push([`${f.cuisine} food`, cuisineAnswer(place, f.cuisine)]);
  if (f.maxPriceUGX) answers.push(['price within budget', priceAnswer(place, f.maxPriceUGX, rates)]);
  if (answers.some(([, a]) => a === 'no')) return null;
  return {
    match: answers.filter(([, a]) => a === 'yes').map(([label]) => label),
    unknown: answers.filter(([, a]) => a === 'unknown').map(([label]) => label),
  };
}

// Most confirmed first, then fewest unknowns, then nearest.
export function rankForAsk(places: ListPlace[], f: AskFilters, rates?: Rates): ListPlace[] {
  return places
    .flatMap((p) => {
      const fit = fitOf(p, f, rates);
      return fit ? [{ ...p, fit }] : [];
    })
    .sort((a, b) => b.fit.match.length - a.fit.match.length || a.fit.unknown.length - b.fit.unknown.length || a.km - b.km);
}
