import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { aspectsFor, aspectsOf, confirmedFacts, publicName, schemas, timeAgo } from '../lib/community';
import { withoutTokens } from '../lib/server/accounts';
import { findOrphans, isAdminEmail } from '../lib/server/admin-rules';
import { fetchWithRetry, readBody, sameOrigin } from '../lib/server/http';
import { cleanImage, isAllowedImage } from '../lib/server/photos';
import type { Category } from '../lib/types';

const ok = (schema: z.ZodType, v: unknown) => schema.safeParse(v).success;

describe('request rules', () => {
  it('accepts only OpenStreetMap ids', () => {
    expect(ok(schemas.placeId, { id: 'node/123' })).toBe(true);
    for (const id of ['node/abc', 'user/1', "node/1' or 1=1", '../node/1', '']) {
      expect(ok(schemas.placeId, { id })).toBe(false);
    }
  });
  it('splits and limits id lists', () => {
    expect(schemas.idList.parse({ ids: 'node/1,way/2' }).ids).toEqual(['node/1', 'way/2']);
    expect(ok(schemas.idList, { ids: Array(151).fill('node/1').join(',') })).toBe(false);
    expect(ok(schemas.idList, { ids: ['node/1'] })).toBe(false);
  });
  it('keeps ratings between 1 and 5 and reviews short', () => {
    const base = { placeId: 'node/1' };
    expect(ok(schemas.review, { ...base, rating: 5 })).toBe(true);
    for (const rating of [0, 6, 4.5, '5']) expect(ok(schemas.review, { ...base, rating })).toBe(false);
    expect(ok(schemas.review, { ...base, rating: 3, body: 'x'.repeat(2001) })).toBe(false);
  });
  it('rejects unknown facts and report reasons', () => {
    expect(ok(schemas.fact, { placeId: 'node/1', fact: 'generator', value: null })).toBe(true);
    expect(ok(schemas.fact, { placeId: 'node/1', fact: 'free_beer', value: true })).toBe(false);
    expect(ok(schemas.report, { reviewId: 1, reason: 'because' })).toBe(false);
  });
  it('refuses display names that look like emails or markup', () => {
    expect(ok(schemas.profile, { displayName: 'Amina K' })).toBe(true);
    for (const displayName of ['a', 'me@example.com', '<b>x</b>']) {
      expect(ok(schemas.profile, { displayName })).toBe(false);
    }
  });
});

describe('photos', () => {
  const picture = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#2a7f7f' } });

  it('removes location and other hidden details', async () => {
    const original = await picture(800, 600).jpeg()
      .withExif({ IFD0: { Make: 'SecretCam' }, IFD3: { GPSLatitudeRef: 'N' } }).toBuffer();
    expect((await sharp(original).metadata()).exif).toBeTruthy();
    expect(original.includes('SecretCam')).toBe(true);
    const out = await cleanImage(original);
    for (const file of [out.full, out.thumb]) {
      expect((await sharp(file).metadata()).exif).toBeUndefined();
      expect(file.includes('SecretCam')).toBe(false);
    }
  });
  it('makes large photos smaller and turns them the right way up', async () => {
    const sideways = await picture(3200, 1600).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const out = await cleanImage(sideways);
    expect([out.width, out.height]).toEqual([800, 1600]);
    const thumb = await sharp(out.thumb).metadata();
    expect([thumb.width, thumb.height]).toEqual([160, 320]);
  });
  it('accepts PNG and WebP and saves them as JPEG', async () => {
    for (const input of [await picture(50, 40).png().toBuffer(), await picture(50, 40).webp().toBuffer()]) {
      expect((await sharp((await cleanImage(input)).full).metadata()).format).toBe('jpeg');
    }
  });
  it('refuses other files, including ones that only look like images', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>');
    expect(isAllowedImage(svg)).toBe(false);
    await expect(cleanImage(svg)).rejects.toMatchObject({ status: 415 });
    await expect(cleanImage(Buffer.from('hello, not a photo'))).rejects.toMatchObject({ status: 415 });
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(100, 7)]);
    await expect(cleanImage(broken)).rejects.toMatchObject({ status: 400 });
  });
  it('stops reading an upload that is too large', async () => {
    async function* stream() { yield Buffer.alloc(600); yield Buffer.alloc(600); }
    await expect(readBody(stream(), 1000)).rejects.toMatchObject({ status: 413 });
    await expect(readBody(stream(), 2000)).resolves.toHaveLength(1200);
  });
});

describe('withoutTokens', () => {
  it('saves who the account belongs to, but none of the tokens', () => {
    let saved;
    const adapter = withoutTokens({ linkAccount: (a: unknown) => { saved = a; }, getUser: 'kept' });
    adapter.linkAccount({
      userId: 1, provider: 'google', type: 'oauth', providerAccountId: 'abc', access_token: 'secret-a',
      refresh_token: 'secret-r', id_token: 'secret-i', session_state: 'secret-s', expires_at: 99,
      scope: 'openid email', token_type: 'Bearer', something_new: 'secret-n',
    });
    expect(saved).toMatchObject({ userId: 1, provider: 'google', type: 'oauth', providerAccountId: 'abc' });
    expect(JSON.stringify(saved)).not.toContain('secret');
    expect(saved).toMatchObject({ access_token: null, refresh_token: null, id_token: null });
    expect(adapter.getUser).toBe('kept');
  });
});

describe('admin rules', () => {
  it('lets in only listed emails, and nobody when the list is empty', () => {
    expect(isAdminEmail('Boss@Example.com', 'a@example.com, boss@example.com')).toBe(true);
    expect(isAdminEmail('boss@example.co', 'boss@example.com')).toBe(false);
    for (const list of ['', undefined, ',', ' , ']) {
      expect(isAdminEmail('boss@example.com', list ?? '')).toBe(false);
      expect(isAdminEmail('', list ?? '')).toBe(false);
    }
  });
  it('treats only old files that no row uses as unused', () => {
    const now = Date.parse('2026-11-30T12:00:00Z');
    const files = [
      { url: 'used', uploadedAt: '2026-11-01T00:00:00Z' },
      { url: 'old', uploadedAt: '2026-11-30T10:00:00Z' },
      { url: 'new', uploadedAt: new Date('2026-11-30T11:30:00Z') },
    ];
    expect(findOrphans(files, ['used'], now).map((f) => f.url)).toEqual(['old']);
  });
});

describe('publicName', () => {
  it('never shows a full family name or an email address', () => {
    expect(publicName({ name: 'Sarah Nakato Okello' })).toBe('Sarah O.');
    expect(publicName({ name: 'sarah@example.com' })).toBe('Visitor');
    expect(publicName({})).toBe('Visitor');
    expect(publicName({ name: 'Sarah Okello', display_name: 'SaraO' })).toBe('SaraO');
  });
});

describe('confirmedFacts', () => {
  it('needs more yes than no', () => {
    const tally = { generator: { yes: 2, no: 1 }, wifi: { yes: 1, no: 1 }, cash_only: { yes: 0, no: 3 } };
    expect(confirmedFacts(tally)).toEqual(['generator']);
  });
});

describe('timeAgo', () => {
  it('uses plain words', () => {
    const now = new Date('2026-11-27T12:00:00Z');
    expect(timeAgo('2026-11-27T08:00:00Z', now)).toBe('today');
    expect(timeAgo('2026-11-24T08:00:00Z', now)).toBe('3 days ago');
    expect(timeAgo('2025-01-01T00:00:00Z', now)).toBe('over a year ago');
  });
});

describe('sameOrigin', () => {
  it('blocks writes sent from another site', () => {
    expect(sameOrigin({ host: 'localhost:3100', origin: 'http://localhost:3100' })).toBe(true);
    expect(sameOrigin({ host: 'localhost:3100', origin: 'https://evil.example' })).toBe(false);
    expect(sameOrigin({ host: 'localhost:3100', origin: 'null' })).toBe(false);
  });
});

describe('fetchWithRetry', () => {
  const failing = (code: string, times: number) => {
    let calls = 0;
    const send = async () => {
      calls += 1;
      if (calls <= times) throw Object.assign(new TypeError('fetch failed'), { cause: { code } });
      return 'done';
    };
    return { send, calls: () => calls };
  };
  it('tries again when the connection was never made', async () => {
    const f = failing('UND_ERR_CONNECT_TIMEOUT', 2);
    await expect(fetchWithRetry('u', {}, { send: f.send, delayMs: 1 })).resolves.toBe('done');
    expect(f.calls()).toBe(3);
  });
  it('gives up after three tries', async () => {
    const f = failing('ENOTFOUND', 9);
    await expect(fetchWithRetry('u', {}, { send: f.send, delayMs: 1 })).rejects.toThrow('fetch failed');
    expect(f.calls()).toBe(3);
  });
  it('never repeats a request that may have arrived', async () => {
    const f = failing('ECONNRESET', 1);
    await expect(fetchWithRetry('u', {}, { send: f.send, delayMs: 1 })).rejects.toThrow('fetch failed');
    expect(f.calls()).toBe(1);
  });
});

describe('detail ratings', () => {
  const review = (aspects?: Record<string, unknown>) => schemas.review.safeParse({ placeId: 'node/1', rating: 4, aspects });
  it('are optional, between 1 and 5, and only the known ones are kept', () => {
    expect(review(undefined).data!.aspects).toEqual({});
    expect(review({ service: 5, food: null }).data!.aspects).toEqual({ service: 5, food: null });
    expect(review({ vibes: 5 }).data!.aspects).toEqual({});
    for (const value of [0, 6, 2.5, '4']) expect(review({ value }).success).toBe(false);
  });
  it('offers food only where food is likely', () => {
    const ids = (category: Category) => aspectsFor(category).map((a) => a.id);
    expect(ids('restaurants')).toEqual(['service', 'food', 'value', 'cleanliness']);
    expect(ids('hotels')).toEqual(['service', 'food', 'value', 'cleanliness']);
    expect(ids('attractions')).toEqual(['service', 'value', 'cleanliness']);
  });
  it('leaves out ratings that were not given', () => {
    expect(aspectsOf({ service_rating: 3, food_rating: null, value_rating: 5, cleanliness_rating: null }))
      .toEqual({ service: 3, value: 5 });
  });
});

describe('list rules', () => {
  it('needs a short name', () => {
    expect(schemas.newList.parse({ name: '  Kampala weekend ' }).name).toBe('Kampala weekend');
    for (const name of ['', '   ', 'x'.repeat(61), 7]) expect(ok(schemas.newList, { name })).toBe(false);
  });
  it('accepts only whole list ids and real places', () => {
    expect(ok(schemas.listById, { listId: 3 })).toBe(true);
    for (const listId of [0, -1, 1.5, '3', 2147483648]) expect(ok(schemas.listById, { listId })).toBe(false);
    expect(ok(schemas.removeFromList, { listId: 1, placeId: 'user/1' })).toBe(false);
    expect(ok(schemas.addToList, { listId: 1, place: { placeId: 'node/1' } })).toBe(false);
  });
});
