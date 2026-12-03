// GET  /api/ask : is "Ask" available?
// POST /api/ask { q } : the sentence as search filters, and where the named area is.
// Open to guests, so it does not use the signed-in route() wrapper. The sentence is never logged or stored.
import type { NextApiRequest, NextApiResponse } from 'next';
import { aiEnabled, aiModel, askForFilters } from '../../lib/ai';
import { askSchema, cleanFilters, inRegion } from '../../lib/ask';
import { cached, searchPlace } from '../../lib/osm';
import { ApiError, parse } from '../../lib/server/api';
import { addressOf, limitAsk, visitorKey } from '../../lib/server/ask-limit';
import { sameOrigin } from '../../lib/server/http';

const available = () => aiEnabled() && Boolean(process.env.DATABASE_URL && process.env.NEXTAUTH_SECRET);

// Where the area is, preferring Uganda. Null when the map does not know it in this part of the world.
async function centerOf(area: string): Promise<[number, number] | null> {
  for (const q of [`${area}, Uganda`, area]) {
    const found = await cached(`s:${q.toLowerCase()}`, 24 * 3600 * 1000, () => searchPlace(q)).catch(() => []);
    const hit = found.find((r) => inRegion(r.lat, r.lng));
    if (hit) return [hit.lat, hit.lng];
  }
  return null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (req.method === 'GET') return res.status(200).json({ enabled: available() });
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      throw new ApiError(405, 'Method not allowed');
    }
    if (!sameOrigin(req.headers)) throw new ApiError(403, 'Request blocked');
    if (!available()) throw new ApiError(503, 'Ask is not set up on this server');
    const { q } = parse(askSchema, req.body);
    await limitAsk(visitorKey(addressOf(req), process.env.NEXTAUTH_SECRET!));

    // The same question is answered from memory for an hour. Only good answers are kept.
    const filters = await cached(`ask:${aiModel()}:${q.toLowerCase()}`, 3600 * 1000, async () => {
      const clean = cleanFilters(await askForFilters(q), q);
      if (!clean) throw new Error('the model answered in the wrong shape');
      return clean;
    }).catch((e) => {
      console.error('ask failed:', e instanceof SyntaxError ? 'the model did not answer with JSON' : (e as Error).message);
      throw new ApiError(503, 'Ask could not answer. Try again, or use the search box.');
    });

    const center = filters.area ? await centerOf(filters.area) : null;
    return res.status(200).json({ filters, center });
  } catch (e) {
    if (e instanceof ApiError) return res.status(e.status).json({ error: e.message });
    console.error('ask failed:', (e as Error).message);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
