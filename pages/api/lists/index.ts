import { MAX_LISTS, schemas } from '../../../lib/community';
import { ApiError, limit, parse, route } from '../../../lib/server/api';
import { sql } from '../../../lib/server/db';
import { requireList, uniqueName } from '../../../lib/server/saved';

// Create, rename and delete lists. They are read together with saved places in /api/favorites.
export default route({
  POST: async ({ req, user }) => {
    const { name } = parse(schemas.newList, req.body);
    await limit(user.id, 'list', 60, 60);
    const [list] = await uniqueName(sql`
      insert into lists (user_id, name)
      select ${user.id}::int, ${name}::text
      where (select count(*) from lists where user_id = ${user.id}) < ${MAX_LISTS}::int
      returning id, name`);
    if (!list) throw new ApiError(400, `You can have up to ${MAX_LISTS} lists`);
    return { list: { ...list, placeIds: [] } };
  },
  PATCH: async ({ req, user }) => {
    const { listId, name } = parse(schemas.renameList, req.body);
    await limit(user.id, 'list', 60, 60);
    await requireList(user.id, listId);
    await uniqueName(sql`update lists set name = ${name} where id = ${listId} and user_id = ${user.id}`);
    return { name };
  },
  // The places on the list stay saved.
  DELETE: async ({ req, user }) => {
    const { listId } = parse(schemas.listById, req.body);
    await requireList(user.id, listId);
    await sql`delete from lists where id = ${listId} and user_id = ${user.id}`;
  },
});
