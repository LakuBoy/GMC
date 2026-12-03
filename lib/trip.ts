// Trip planner. The model reads the request. Everything else here is plain rules on real places.
import { z } from 'zod';
import { areaOf, unchecked, words } from './ask';
import { distanceKm } from './geo';
import { openStatus } from './hours';
import type { Place } from './types';

export const MAX_DAYS = 3;

// `kinds` and `named` decide which places match; `asked` finds the interest in the visitor's words.
export const INTERESTS = [
  {
    id: 'history', label: 'History and culture', kinds: ['museum'],
    named: /museum|tomb|palace|shrine|monument|cathedral|mosque|temple|memorial|martyr|heritage|\bfort\b|cultur/i,
    asked: /histor|cultur|heritage|museum|tradition/i,
  },
  { id: 'art', label: 'Art and crafts', kinds: ['gallery'], named: /\barts?\b|craft|gallery/i, asked: /\barts?\b|craft|galler/i },
  {
    id: 'views', label: 'Views and nature', kinds: ['viewpoint'], named: /view|\bhill\b|falls|garden|lake|forest/i,
    asked: /view|scener|nature|outdoor|hik|sunset/i,
  },
  {
    id: 'wildlife', label: 'Animals and birds', kinds: ['zoo'], named: /zoo|wildlife|sanctuary|reptile|bird|chimp|snake/i,
    asked: /wildlife|animal|\bzoo\b|bird|safari/i,
  },
  {
    id: 'fun', label: 'Family fun', kinds: ['theme park'], named: /amusement|water park|beach|fun/i,
    asked: /\bfun\b|\bkids?\b|children|theme park|beach|swim/i,
  },
  { id: 'food', label: 'Food', kinds: [], named: /(?!)/, asked: /\bfood\b|\beat|cuisine|\bdish|restaurant/i },
];

export interface TripRequest {
  area: string | null;
  days: number;
  askedDays: number;
  interests: string[];
  cannotCheck: string[];
}

export const tripShape = z.object({
  area: z.string().nullable(),
  interests: z.array(z.string()),
  cannotCheck: z.array(z.string()),
});

const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

// Read from the words themselves: a model is not needed to count.
export function daysIn(question: string): number | null {
  const q = question.toLowerCase();
  const m = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)[\s-]*(?:full\s+)?days?\b/.exec(q);
  if (m) return Number(m[1]) || NUMBERS.indexOf(m[1]) + 1;
  if (/\bweekend\b/.test(q)) return 2;
  if (/\b(a|one) week\b/.test(q)) return 7;
  return null;
}

export function cleanTrip(raw: unknown, question: string): TripRequest | null {
  const parsed = tripShape.safeParse(raw);
  if (!parsed.success) return null;
  const askedDays = Math.max(daysIn(question) ?? 1, 1);
  const area = areaOf(parsed.data.area);
  const interests = INTERESTS.filter((i) => parsed.data.interests.includes(i.id) || i.asked.test(question)).map((i) => i.id);
  // Not wishes: the number of days, the area, and what was understood as an interest.
  const understood = (entry: string) => /\bdays?\b|weekend/.test(entry)
    || (area && words(area).includes(entry))
    || INTERESTS.some((i) => interests.includes(i.id) && (i.asked.test(entry) || entry === i.id));
  return {
    area,
    days: Math.min(askedDays, MAX_DAYS),
    askedDays,
    interests,
    cannotCheck: unchecked(parsed.data.cannotCheck, question, []).filter((e) => !understood(e)),
  };
}

export const SLOTS = [
  { id: 'morning', label: 'Morning', time: '09:30', eat: false },
  { id: 'lunch', label: 'Lunch', time: '12:30', eat: true },
  { id: 'afternoon', label: 'Afternoon', time: '14:30', eat: false },
  { id: 'dinner', label: 'Dinner', time: '19:00', eat: true },
] as const;
export type Slot = (typeof SLOTS)[number];

export type Plan = (Place | null)[][]; // days, then one entry per slot
export type LatLng = [number, number];

// East Africa Time is UTC+3 all year.
export const timeOn = (date: string, time: string) => new Date(`${date}T${time}:00+03:00`);
export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const hoursAt = (place: Place, date: string, slot: Slot) => openStatus(place.hours, timeOn(date, slot.time)).state;

export const interestsOf = (place: Place, wanted: string[]) => INTERESTS
  .filter((i) => wanted.includes(i.id) && (i.kinds.includes(place.kind) || i.named.test(place.name)));

export interface Choices {
  activities: Place[];
  food: Place[];
  interests: string[];
  center: LatLng;
  closed: Set<string>; // places visitors recently reported closed
}

// Suitable places for one slot, best first.
export function candidates(
  slot: Slot, date: string, near: LatLng, choices: Choices, used: Place[], skip = new Set<string>(),
) {
  const taken = new Set(used.map((p) => p.id));
  const names = new Set(used.map((p) => p.name.toLowerCase()));
  return (slot.eat ? choices.food : choices.activities)
    .filter((p) => !p.exhibit && !taken.has(p.id) && !names.has(p.name.toLowerCase()) && !skip.has(p.id) && !choices.closed.has(p.id))
    .map((place) => {
      const state = hoursAt(place, date, slot);
      let score = distanceKm(near[0], near[1], place.lat, place.lng) + (state === 'unknown' ? 0.5 : 0);
      if (slot.eat) {
        if (place.kind === 'restaurant') score -= 0.3;
        if (choices.interests.includes('food') && place.cuisine) score -= 0.5;
      } else if (!interestsOf(place, choices.interests).length) {
        score += 1000; // anything that matches an interest comes first, however far in the area
      }
      return { place, state, score };
    })
    .filter((c) => c.state !== 'closed')
    .sort((a, b) => a.score - b.score)
    .map((c) => c.place);
}

// Where the slot before this one was, or the middle of the area.
export function startingPoint(day: (Place | null)[], index: number, center: LatLng): LatLng {
  const before = day.slice(0, index).reverse().find(Boolean);
  return before ? [before.lat, before.lng] : center;
}

export function buildPlan(days: number, start: string, choices: Choices): Plan {
  const used: Place[] = [];
  return Array.from({ length: days }, (_, d) => {
    const day: (Place | null)[] = [];
    SLOTS.forEach((slot, s) => {
      const pick = candidates(slot, addDays(start, d), startingPoint(day, s, choices.center), choices, used)[0] || null;
      if (pick) used.push(pick);
      day.push(pick);
    });
    return day;
  });
}

// Interests that no stop in the plan answers. Food is about where to eat, so it is not counted.
export const unmatched = (plan: Plan, interests: string[]) => INTERESTS.filter((i) => i.id !== 'food'
  && interests.includes(i.id) && !plan.flat().some((p) => p && interestsOf(p, [i.id]).length));

// ---- Share links: only place ids and the start date. ----

const toToken = (id: string) => `${id[0]}${id.split('/')[1]}`;
const TYPES: Record<string, string> = { n: 'node', w: 'way', r: 'relation' };

export function encodeTrip(start: string, plan: (Place | string | null)[][]) {
  const p = plan.map((day) => day.map((s) => (s ? toToken(typeof s === 'string' ? s : s.id) : 'x')).join('.')).join('_');
  return `d=${start}&p=${p}`;
}

// null for anything that is not a well-formed link.
export function decodeTrip(d: unknown, p: unknown): { start: string; days: (string | null)[][] } | null {
  if (typeof d !== 'string' || typeof p !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || p.length > 400) return null;
  const date = new Date(`${d}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== d) return null;
  const days = p.split('_').map((day) => day.split('.'));
  const ok = days.length <= MAX_DAYS
    && days.every((day) => day.length === SLOTS.length && day.every((t) => /^(x|[nwr]\d{1,15})$/.test(t)));
  if (!ok) return null;
  return { start: d, days: days.map((day) => day.map((t) => (t === 'x' ? null : `${TYPES[t[0]]}/${t.slice(1)}`))) };
}
