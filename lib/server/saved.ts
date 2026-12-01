// A person's saved places and lists.
import { MAX_SAVED, type schemas } from '../community';
import type { z } from 'zod';
import type { SavedList } from '../types';
import { ApiError } from './http';
import { sql } from './db';

// Does nothing if the place is already saved.
export async function saveFavorite(userId: number, f: z.output<typeof schemas.favorite>) {
  const [{ n, saved }] = await sql`
    select count(*)::int as n, coalesce(bool_or(place_id = ${f.placeId}), false) as saved
    from favorites where user_id = ${userId}`;
  if (saved) return;
  if (n >= MAX_SAVED) throw new ApiError(400, `You can save up to ${MAX_SAVED} places`);
  await sql`
    insert into favorites (user_id, place_id, name, category, kind, lat, lng)
    values (${userId}, ${f.placeId}, ${f.name}, ${f.category}, ${f.kind ?? null}, ${f.lat}, ${f.lng})
    on conflict (user_id, place_id) do nothing`;
}

// -> [{ id, name, placeIds }], oldest list first.
export const listsOf = (userId: number) => sql<SavedList>`
  select l.id, l.name,
    coalesce(array_agg(i.place_id order by i.added_at desc) filter (where i.place_id is not null), '{}') as "placeIds"
  from lists l left join list_items i on i.list_id = l.id
  where l.user_id = ${userId}
  group by l.id
  order by l.created_at, l.id`;

// Another person's list is reported the same way as one that does not exist.
export async function requireList(userId: number, listId: number) {
  const [list] = await sql`select id from lists where id = ${listId} and user_id = ${userId}`;
  if (!list) throw new ApiError(404, 'List not found');
}

// Turns the database's "name already used" error into a message for the visitor.
export async function uniqueName<T>(query: Promise<T>) {
  try {
    return await query;
  } catch (e) {
    if ((e as { code?: string }).code === '23505') throw new ApiError(409, 'You already have a list with that name');
    throw e;
  }
}
