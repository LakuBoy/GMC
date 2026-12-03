// Shared by the routes that send a visitor's sentence to the AI. Open to guests, so they do not use
// the signed-in route() wrapper. The sentence is never logged or stored.
//   GET  : is it available?
//   POST { q } : the answer
import type { NextApiRequest, NextApiResponse } from 'next';
import { aiEnabled, aiModel } from '../ai';
import { askSchema, pickArea } from '../ask';
import { cached, searchPlace } from '../osm';
import { ApiError, parse } from './api';
import { addressOf, limitAsk, visitorKey } from './ask-limit';
import { sameOrigin } from './http';

const available = () => aiEnabled() && Boolean(process.env.DATABASE_URL && process.env.NEXTAUTH_SECRET);

// Where the area is, preferring Uganda. Null when the map does not know it in this part of the world.
export async function centerOf(area: string): Promise<[number, number] | null> {
  for (const q of [`${area}, Uganda`, area]) {
    const found = await cached(`s:${q.toLowerCase()}`, 24 * 3600 * 1000, () => searchPlace(q)).catch(() => []);
    const hit = pickArea(found);
    if (hit) return [hit.lat, hit.lng];
  }
  return null;
}

// read(q) returns the tidied answer of the model, or null when the model answered in the wrong shape.
export function aiRoute<T>(name: string, read: (q: string) => Promise<T | null>, reply: (answer: T) => Promise<object>) {
  return async function handler(req: NextApiRequest, res: NextApiResponse) {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      if (req.method === 'GET') return res.status(200).json({ enabled: available() });
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        throw new ApiError(405, 'Method not allowed');
      }
      if (!sameOrigin(req.headers)) throw new ApiError(403, 'Request blocked');
      if (!available()) throw new ApiError(503, 'This is not set up on this server');
      const { q } = parse(askSchema, req.body);
      await limitAsk(visitorKey(addressOf(req), process.env.NEXTAUTH_SECRET!));

      // The same sentence is answered from memory for an hour. Only good answers are kept.
      const answer = await cached(`${name}:${aiModel()}:${q.toLowerCase()}`, 3600 * 1000, async () => {
        const clean = await read(q);
        if (!clean) throw new Error('the model answered in the wrong shape');
        return clean;
      }).catch((e) => {
        console.error(`${name} failed:`, e instanceof SyntaxError ? 'the model did not answer with JSON' : (e as Error).message);
        throw new ApiError(503, 'The helper could not answer. Try again, or use the search box.');
      });

      return res.status(200).json(await reply(answer));
    } catch (e) {
      if (e instanceof ApiError) return res.status(e.status).json({ error: e.message });
      console.error(`${name} failed:`, (e as Error).message);
      return res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  };
}
