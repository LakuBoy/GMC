import { schemas } from '../../lib/community';
import { limit, parse, route } from '../../lib/server/api';
import { sql } from '../../lib/server/db';
import { deleteFiles, filesOf } from '../../lib/server/photos';

export default route({
  // Change the name shown next to reviews.
  PATCH: async ({ req, user }) => {
    const { displayName } = parse(schemas.profile, req.body);
    await limit(user.id, 'profile', 10, 60);
    await sql`update users set display_name = ${displayName} where id = ${user.id}`;
  },
  // Delete the account. Every table that references users does so with "on delete cascade".
  DELETE: async ({ user }) => {
    // Photo files first: the database cannot delete them for us.
    const photos = await sql`
      select p.url, p.thumb_url from review_photos p join reviews r on r.id = p.review_id
      where r.user_id = ${user.id}`;
    await deleteFiles(filesOf(photos));
    await sql`delete from verification_token where identifier = ${user.email}`;
    await sql`delete from users where id = ${user.id}`;
  },
});
