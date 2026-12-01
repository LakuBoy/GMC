import { schemas } from '../../../lib/community';
import { limit, parse, route } from '../../../lib/server/api';
import { sql } from '../../../lib/server/db';
import { requireList, saveFavorite } from '../../../lib/server/saved';

export default route({
  // Adding a place to a list also saves it.
  PUT: async ({ req, user }) => {
    const { listId, place } = parse(schemas.addToList, req.body);
    await limit(user.id, 'list-item', 200, 60);
    await requireList(user.id, listId);
    await saveFavorite(user.id, place);
    await sql`
      insert into list_items (list_id, user_id, place_id)
      values (${listId}, ${user.id}, ${place.placeId})
      on conflict (list_id, place_id) do nothing`;
  },
  // The place stays saved.
  DELETE: async ({ req, user }) => {
    const { listId, placeId } = parse(schemas.removeFromList, req.body);
    await requireList(user.id, listId);
    await sql`
      delete from list_items where list_id = ${listId} and user_id = ${user.id} and place_id = ${placeId}`;
  },
});
