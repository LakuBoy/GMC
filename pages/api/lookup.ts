// GET /api/lookup?ids=node/1,way/2 : the places in a shared trip link.
import type { NextApiRequest, NextApiResponse } from 'next';
import { schemas } from '../../lib/community';
import { cached, lookupPlaces } from '../../lib/osm';
import { MAX_DAYS, SLOTS } from '../../lib/trip';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const parsed = schemas.idList.safeParse(req.query);
  if (!parsed.success || parsed.data.ids.length > MAX_DAYS * SLOTS.length) {
    return res.status(400).json({ error: 'Unknown places' });
  }
  const ids = [...new Set(parsed.data.ids)].sort();
  try {
    const places = await cached(`m:${ids}`, 3600 * 1000, () => lookupPlaces(ids));
    res.setHeader('Cache-Control', 'public, s-maxage=3600');
    return res.status(200).json({ places });
  } catch (e) {
    console.error('lookup failed:', (e as Error).message);
    return res.status(502).json({ error: 'The OpenStreetMap place service is busy. Try again in a moment.' });
  }
}
