import { schemas } from '../../../lib/community';
import { limit, parse, route } from '../../../lib/server/api';
import { sql } from '../../../lib/server/db';
import { deleteFiles, filesOf } from '../../../lib/server/photos';

// One review per person per place: PUT creates or replaces it.
export default route({
  PUT: async ({ req, user }) => {
    const r = parse(schemas.review, req.body);
    await limit(user.id, 'review', 10, 60);
    // The form always sends the whole review, so a rating that is left out is removed.
    const { service = null, food = null, value = null, cleanliness = null } = r.aspects;
    await sql`
      insert into reviews (user_id, place_id, rating, body, service_rating, food_rating, value_rating, cleanliness_rating)
      values (${user.id}, ${r.placeId}, ${r.rating}, ${r.body}, ${service}, ${food}, ${value}, ${cleanliness})
      on conflict (user_id, place_id)
      do update set rating = excluded.rating, body = excluded.body, service_rating = excluded.service_rating,
        food_rating = excluded.food_rating, value_rating = excluded.value_rating,
        cleanliness_rating = excluded.cleanliness_rating, updated_at = now()`;
  },
  DELETE: async ({ req, user }) => {
    const { placeId } = parse(schemas.removeById, req.body);
    const photos = await sql`
      select p.url, p.thumb_url from review_photos p join reviews r on r.id = p.review_id
      where r.user_id = ${user.id} and r.place_id = ${placeId}`;
    await deleteFiles(filesOf(photos));
    await sql`delete from reviews where user_id = ${user.id} and place_id = ${placeId}`;
  },
});
