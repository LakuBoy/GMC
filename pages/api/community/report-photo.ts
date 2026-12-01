import { schemas } from '../../../lib/community';
import { ApiError, limit, parse, route } from '../../../lib/server/api';
import { sql } from '../../../lib/server/db';

export default route({
  POST: async ({ req, user }) => {
    const { photoId, reason } = parse(schemas.photoReport, req.body);
    await limit(user.id, 'report', 20, 60);
    const [photo] = await sql`
      select r.user_id, r.place_id, p.sha256 from review_photos p join reviews r on r.id = p.review_id
      where p.id = ${photoId}`;
    if (!photo) throw new ApiError(404, 'That photo no longer exists');
    if (photo.user_id === user.id) throw new ApiError(400, 'You cannot report your own photo');
    await sql`
      insert into photo_reports (reporter_id, author_id, place_id, sha256, reason)
      values (${user.id}, ${photo.user_id}, ${photo.place_id}, ${photo.sha256}, ${reason})
      on conflict do nothing`;
  },
});
