import { describe, expect, it } from 'vitest';
import { askSchema, cleanFilters, fitOf, inRegion, pickArea, rankForAsk, type AskFilters } from '../lib/ask';
import { lacksOf } from '../lib/osm';
import { addressOf, visitorKey } from '../lib/server/ask-limit';
import type { ListPlace } from '../lib/types';

const raw = {
  category: 'restaurants', area: 'Kololo', openNow: false, needs: [], cuisine: null, maxPriceUGX: null, cannotCheck: [],
};
const filters = (over: Partial<AskFilters> = {}): AskFilters => ({ ...cleanFilters(raw, 'x')!, ...over });

const place = (over: Partial<ListPlace> = {}): ListPlace => ({
  id: 'node/1', category: 'restaurants', name: 'Test', kind: 'restaurant', lat: 0, lng: 0, cuisine: null, stars: null,
  phone: null, website: null, hours: null, charge: null, address: null, km: 1, price: null,
  features: { wifi: null, wheelchair: null, takeaway: null, outdoor: null, cards: null, delivery: null },
  status: { state: 'unknown', label: '' },
  ...over,
});
const votes = (id: string, yes: number, no: number): ListPlace['summary'] => ({
  rating: null, count: 0, aspects: {}, lastOpenAt: null, goneCount: 0, facts: [], tally: { [id]: { yes, no } },
});

describe('what the model returns', () => {
  it('is refused when it has the wrong shape', () => {
    for (const bad of [null, 'text', {}, { ...raw, category: 'bars' }, { ...raw, openNow: 'yes' }]) {
      expect(cleanFilters(bad, 'x')).toBeNull();
    }
  });
  it('keeps only features we know and that suit the category', () => {
    const r = { ...raw, category: 'hotels', needs: ['wifi', 'free_beer', 'takeaway', 'wifi'], cuisine: 'indian' };
    expect(cleanFilters(r, 'x')).toMatchObject({ needs: ['wifi'], cuisine: null });
  });
  it('drops an amount nobody typed', () => {
    const r = { ...raw, maxPriceUGX: 30000 };
    expect(cleanFilters(r, 'cheap pizza')!.maxPriceUGX).toBeNull();
    expect(cleanFilters(r, 'pizza under 30k')!.maxPriceUGX).toBe(30000);
    expect(cleanFilters({ ...raw, maxPriceUGX: -5 }, 'under 5')!.maxPriceUGX).toBeNull();
  });
  it('tidies text and limits it', () => {
    const f = cleanFilters({ ...raw, area: 'null', cuisine: ' Indian ' }, 'x')!;
    expect(f.area).toBeNull();
    expect(f.cuisine).toBe('indian');
  });
  it('lists as unchecked only what was asked and is not already used', () => {
    const cannot = (listed: string[], q: string, needs: string[] = []) => cleanFilters({ ...raw, needs, cannotCheck: listed }, q)!.cannotCheck;
    expect(cannot(['quiet', 'cheap'], 'indian food in Kololo')).toEqual([]);
    expect(cannot(['Good matoke', 'quiet', 'quiet'], 'Quiet place with good matoke')).toEqual(['good matoke', 'quiet']);
    expect(cannot(['has_generator', 'lunch', 'easy_to_reach'], 'lunch that has generator and is easy to reach by boda', ['generator', 'boda_access'])).toEqual([]);
    expect(cannot([], 'a quiet, cheap cafe')).toEqual(['quiet', 'cheap']);
    expect(cannot(['b', 'c', 'd', 'e', 'f', 'g'], 'b c d e f g')).toHaveLength(5);
  });
  it('ignores vague areas and knows which airport is meant', () => {
    const area = (a: string) => cleanFilters({ ...raw, area: a }, 'x')!.area;
    for (const vague of ['me', 'here', 'town', 'the city centre']) expect(area(vague)).toBeNull();
    expect(area('the airport')).toBe('Entebbe International Airport');
    expect(area('Kololo')).toBe('Kololo');
  });
  it('rejects map matches far from East Africa', () => {
    expect(inRegion(0.33, 32.59)).toBe(true); // Kampala
    expect(inRegion(-6.8, 39.28)).toBe(true); // Dar es Salaam
    expect(inRegion(4.86, 31.61)).toBe(false); // Juba
    expect(inRegion(51.47, -0.45)).toBe(false); // London
  });
  it('prefers a town to the district of the same name', () => {
    const district = { lat: 0.58, lng: 33.28, kind: 'state' };
    const town = { lat: 0.44, lng: 33.21, kind: 'city' };
    expect(pickArea([district, town])).toBe(town);
    expect(pickArea([district])).toBe(district);
    expect(pickArea([{ lat: 51.5, lng: -0.1, kind: 'city' }])).toBeNull();
  });
  it('merges a wish listed twice', () => {
    expect(cleanFilters({ ...raw, cannotCheck: ['quiet places', 'quiet'] }, 'quiet places')!.cannotCheck).toEqual(['quiet']);
  });
  it('limits the question', () => {
    for (const q of ['', 'ab', 'x'.repeat(201), 7]) expect(askSchema.safeParse({ q }).success).toBe(false);
  });
});

describe('matching places', () => {
  it('leaves out places known not to fit, and marks what is unknown', () => {
    const wanted = filters({ openNow: true, needs: ['wifi'] });
    expect(fitOf(place({ status: { state: 'closed', label: '' } }), wanted)).toBeNull();
    expect(fitOf(place({ lacks: ['wifi'] }), wanted)).toBeNull();
    expect(fitOf(place({ summary: votes('wifi', 0, 2) }), wanted)).toBeNull();
    expect(fitOf(place(), wanted)).toEqual({ match: [], unknown: ['Open now', 'Wi-Fi'] });
  });
  it('lets visitors outweigh the map', () => {
    const wanted = filters({ needs: ['wheelchair'] });
    expect(fitOf(place({ lacks: ['wheelchair'], summary: votes('wheelchair', 2, 0) }), wanted)?.match).toEqual(['Wheelchair access']);
  });
  it('compares food style and price only when they are known', () => {
    const wanted = filters({ cuisine: 'indian', maxPriceUGX: 20000 });
    expect(fitOf(place({ cuisine: 'chinese' }), wanted)).toBeNull();
    expect(fitOf(place({ price: { amount: 10, currency: 'USD' } }), wanted, { UGX: 4000 })).toBeNull();
    expect(fitOf(place({ cuisine: 'indian, chinese', price: { amount: 5000, currency: 'UGX' } }), wanted)?.match)
      .toEqual(['indian food', 'price within budget']);
    expect(fitOf(place(), wanted)?.unknown).toHaveLength(2);
  });
  it('ranks confirmed places first, then the nearest', () => {
    const wanted = filters({ needs: ['wifi'] });
    const yes = { ...place().features, wifi: true as const };
    const ranked = rankForAsk([
      place({ id: 'node/near', km: 0.1 }), place({ id: 'node/far-yes', km: 5, features: yes }),
      place({ id: 'node/no', lacks: ['wifi'] }), place({ id: 'node/near-yes', km: 2, features: yes }),
    ], wanted);
    expect(ranked.map((p) => p.id)).toEqual(['node/near-yes', 'node/far-yes', 'node/near']);
  });
  it('reads only an explicit "no" from the map', () => {
    expect(lacksOf({ wheelchair: 'no', takeaway: 'yes', outdoor_seating: 'no' })).toEqual(['wheelchair', 'outdoor']);
    expect(lacksOf({})).toEqual([]);
  });
});

describe('Ask limits', () => {
  it('stores a daily code, never the address', () => {
    const day1 = visitorKey('41.210.1.2', 'secret', new Date('2026-12-03T10:00:00Z'));
    expect(day1).toMatch(/^[0-9a-f]{32}$/);
    expect(day1).toBe(visitorKey('41.210.1.2', 'secret', new Date('2026-12-03T23:00:00Z')));
    expect(day1).not.toBe(visitorKey('41.210.1.2', 'secret', new Date('2026-12-04T01:00:00Z')));
    expect(day1).not.toBe(visitorKey('41.210.1.3', 'secret', new Date('2026-12-03T10:00:00Z')));
  });
  it('takes the address the host reports', () => {
    expect(addressOf({ headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' } })).toBe('1.2.3.4');
    expect(addressOf({ headers: {}, socket: { remoteAddress: '::1' } })).toBe('::1');
  });
});
