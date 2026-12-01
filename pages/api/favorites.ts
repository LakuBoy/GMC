import { schemas } from '../../lib/community';
import type { Favorite, SavedList } from '../../lib/types';
import { ApiError, limit, parse, route } from '../../lib/server/api';
import { sql } from '../../lib/server/db';
import { listsOf, saveFavorite } from '../../lib/server/saved';

export default route({
  GET: async ({ user }) => {
    if (!user) throw new ApiError(401, 'Please sign in first');
    const [rows, lists] = await Promise.all([
      sql<Favorite>`
        select place_id as "placeId", name, category, kind, lat, lng
        from favorites where user_id = ${user.id} order by created_at desc`,
      listsOf(user.id),
    ]);
    return { favorites: rows, lists } satisfies { favorites: Favorite[]; lists: SavedList[] };
  },
  PUT: async ({ req, user }) => {
    const f = parse(schemas.favorite, req.body);
    await limit(user.id, 'favorite', 120, 60);
    await saveFavorite(user.id, f);
  },
  DELETE: async ({ req, user }) => {
    const { placeId } = parse(schemas.removeById, req.body);
    await sql`delete from favorites where user_id = ${user.id} and place_id = ${placeId}`;
  },
});
