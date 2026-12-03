// Limits on "Ask", which guests may use. Each answer costs computing time, or money with a hosted model.
import { createHmac } from 'node:crypto';
import { sql } from './db';
import { ApiError } from './http';

export const PER_VISITOR = 10; // in 10 minutes
const DAILY = () => Number(process.env.ASK_DAILY_LIMIT) || 500; // for the whole site

// The address is never stored: only a code made from it with our secret, which changes every day.
export function visitorKey(address: string, secret: string, now = new Date()) {
  return createHmac('sha256', secret).update(`${now.toISOString().slice(0, 10)} ${address}`).digest('hex').slice(0, 32);
}

// Hosts such as Vercel set x-forwarded-for themselves. A self-hosted server must do the same in its
// proxy, or visitors could invent addresses (the daily limit still holds).
export function addressOf(req: { headers: Record<string, unknown>; socket?: { remoteAddress?: string } }) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

export async function limitAsk(visitor: string) {
  await sql`delete from ask_events where at < now() - interval '1 day'`;
  const added = await sql`
    insert into ask_events (visitor)
    select ${visitor}::text
    where (select count(*) from ask_events
           where visitor = ${visitor} and at > now() - interval '10 minutes') < ${PER_VISITOR}::int
      and (select count(*) from ask_events) < ${DAILY()}::int
    returning 1`;
  if (!added.length) throw new ApiError(429, 'This has been used a lot just now. Please try again later.');
}
