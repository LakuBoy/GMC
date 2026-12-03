import { describe, expect, it } from 'vitest';
import {
  SLOTS, addDays, buildPlan, candidates, cleanTrip, daysIn, decodeTrip, encodeTrip, hoursAt, unmatched, type Choices,
} from '../lib/trip';
import type { Place } from '../lib/types';

const place = (id: number, over: Partial<Place> = {}): Place => ({
  id: `node/${id}`, category: 'restaurants', name: `Place ${id}`, kind: 'restaurant', lat: 0.33, lng: 32.58,
  cuisine: null, stars: null, phone: null, website: null, hours: null, charge: null, address: null,
  features: { wifi: null, wheelchair: null, takeaway: null, outdoor: null, cards: null, delivery: null },
  ...over,
});
const sight = (id: number, over: Partial<Place> = {}) => place(id, { category: 'attractions', kind: 'attraction', ...over });
const choices = (over: Partial<Choices> = {}): Choices => ({
  activities: [], food: [], interests: [], center: [0.33, 32.58], closed: new Set(), ...over,
});
const raw = { area: 'Kampala', interests: [], cannotCheck: [] };

describe('reading a request', () => {
  it('counts the days from the words', () => {
    expect(daysIn('two days in Kampala')).toBe(2);
    expect(daysIn('a 3-day visit')).toBe(3);
    expect(daysIn('a weekend in Jinja')).toBe(2);
    expect(daysIn('one week in Uganda')).toBe(7);
    expect(daysIn('Kampala, we like food')).toBeNull();
  });
  it('limits a long trip and says what was asked', () => {
    expect(cleanTrip(raw, 'ten days in Kampala')).toMatchObject({ days: 3, askedDays: 10 });
    expect(cleanTrip(raw, 'a day out')).toMatchObject({ days: 1 });
  });
  it('finds interests even when the model misses them, and ignores unknown ones', () => {
    const t = cleanTrip({ ...raw, interests: ['art', 'skydiving'] }, 'two days of history and food')!;
    expect(t.interests).toEqual(['history', 'art', 'food']);
  });
  it('does not report days, area or understood interests as unchecked', () => {
    const t = cleanTrip({ ...raw, cannotCheck: ['two days', 'Kampala', 'history', 'no car', 'luxury'] },
      'two days in Kampala, history, no car')!;
    expect(t.cannotCheck).toEqual(['no car']);
  });
  it('refuses the wrong shape', () => {
    expect(cleanTrip({ area: 3 }, 'x')).toBeNull();
  });
});

describe('building days', () => {
  const food = [1, 2, 3, 4, 5, 6].map((i) => place(i, { lng: 32.58 + i / 1000 }));
  const activities = [11, 12, 13, 14].map((i) => sight(i, { lng: 32.58 + (i - 10) / 100 }));

  it('never uses a place twice', () => {
    const plan = buildPlan(3, '2026-12-05', choices({ food, activities }));
    const ids = plan.flat().filter(Boolean).map((p) => p!.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(plan).toHaveLength(3);
    expect(plan[0].map((p) => p?.category)).toEqual(['attractions', 'restaurants', 'attractions', 'restaurants']);
    expect(plan[2][0]).toBeNull(); // only four sights for six slots
  });
  it('puts interests before distance', () => {
    const museum = sight(20, { kind: 'museum', lng: 32.66 });
    const plan = buildPlan(1, '2026-12-05', choices({ activities: [...activities, museum], interests: ['history'] }));
    expect(plan[0][0]!.id).toBe('node/20');
  });
  it('skips places that are closed then, or reported closed', () => {
    const evenings = place(30, { hours: 'Mo-Su 18:00-23:00' });
    const reported = place(31);
    const set = choices({ food: [evenings, reported, place(32, { lng: 32.62 })], closed: new Set(['node/31']) });
    expect(candidates(SLOTS[1], '2026-12-05', set.center, set, []).map((p) => p.id)).toEqual(['node/32']);
    expect(candidates(SLOTS[3], '2026-12-05', set.center, set, []).map((p) => p.id)).toEqual(['node/30', 'node/32']);
  });
  it('skips animal enclosures and says which interests were not matched', () => {
    const enclosure = sight(50, { name: 'Banded mongoose', exhibit: true });
    const fort = sight(51, { name: 'Fort Lugard' });
    const plan = buildPlan(1, '2026-12-05', choices({ activities: [enclosure, fort], interests: ['art', 'history', 'food'] }));
    expect(plan[0].map((p) => p?.id ?? null)).toEqual(['node/51', null, null, null]);
    expect(unmatched(plan, ['art', 'history', 'food']).map((i) => i.id)).toEqual(['art']);
  });
  it('checks hours for the right day in Kampala', () => {
    const weekdays = sight(40, { hours: 'Mo-Fr 09:00-17:00' });
    expect(hoursAt(weekdays, '2026-12-04', SLOTS[0])).toBe('open'); // Friday
    expect(hoursAt(weekdays, '2026-12-05', SLOTS[0])).toBe('closed'); // Saturday
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('share links', () => {
  it('round-trips ids and gaps', () => {
    const plan = [['node/1', null, 'way/2', 'relation/3']];
    const q = new URLSearchParams(encodeTrip('2026-12-05', plan));
    expect(q.get('p')).toBe('n1.x.w2.r3');
    expect(decodeTrip(q.get('d'), q.get('p'))).toEqual({ start: '2026-12-05', days: plan });
  });
  it('refuses anything else', () => {
    const p = 'n1.x.x.x';
    for (const [d, bad] of [['2026-13-05', p], ['2026-02-30', p], ['today', p], ['2026-12-05', 'n1.x'],
      ['2026-12-05', 'z1.x.x.x'], ['2026-12-05', [p, p, p, p].join('_')], ['2026-12-05', undefined]]) {
      expect(decodeTrip(d, bad)).toBeNull();
    }
  });
});
