import { MAX_PHOTOS, MAX_UPLOAD_BYTES, schemas } from '../../../lib/community';
import { ApiError, limit, parse, route } from '../../../lib/server/api';
import { sql } from '../../../lib/server/db';
import { readBody } from '../../../lib/server/http';
import { cleanImage, deleteFiles, filesOf, photosEnabled, storeImage } from '../../../lib/server/photos';

// The photo arrives as the raw request body, so Next must not parse it. DELETE reads its JSON itself.
export const config = { api: { bodyParser: false } };

export default route({
  // POST /api/community/photo?id=node/1 : add a photo to your review of that place.
  POST: async ({ req, user }) => {
    if (!photosEnabled()) throw new ApiError(503, 'Photos are not set up on this server');
    const { id } = parse(schemas.placeId, req.query);
    await limit(user.id, 'photo', 20, 60);
    const [review] = await sql`
      select r.id, (select count(*)::int from review_photos p where p.review_id = r.id) as photos
      from reviews r where r.user_id = ${user.id} and r.place_id = ${id}`;
    if (!review) throw new ApiError(400, 'Post your review first, then add photos');
    if (review.photos >= MAX_PHOTOS) throw new ApiError(400, `A review can have up to ${MAX_PHOTOS} photos`);

    const image = await cleanImage(await readBody(req, MAX_UPLOAD_BYTES));
    const [same] = await sql`select 1 from review_photos where review_id = ${review.id} and sha256 = ${image.sha256}`;
    if (same) throw new ApiError(400, 'You have already added that photo');

    const { url, thumbUrl } = await storeImage(image);
    let added = [];
    try {
      // Takes the lowest free slot. No free slot means no row.
      added = await sql`
        insert into review_photos (review_id, slot, url, thumb_url, width, height, sha256)
        select ${review.id}::int, s, ${url}::text, ${thumbUrl}::text, ${image.width}::int, ${image.height}::int,
          ${image.sha256}::text
        from generate_series(1, ${MAX_PHOTOS}::int) s
        where not exists (select 1 from review_photos p where p.review_id = ${review.id} and p.slot = s)
        order by s limit 1
        on conflict do nothing
        returning id`;
    } finally {
      // Never keep a file that has no row.
      if (!added.length) await deleteFiles([url, thumbUrl]).catch(() => {});
    }
    if (!added.length) throw new ApiError(409, 'That photo could not be added. Please try again.');
    return { id: added[0].id };
  },
  DELETE: async ({ req, user }) => {
    let body;
    try {
      body = JSON.parse((await readBody(req, 1000)).toString('utf8'));
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(400, 'Invalid request');
    }
    const { photoId } = parse(schemas.photoId, body);
    const photos = await sql`
      select p.url, p.thumb_url from review_photos p join reviews r on r.id = p.review_id
      where p.id = ${photoId} and r.user_id = ${user.id}`;
    if (!photos.length) throw new ApiError(404, 'That photo no longer exists');
    await deleteFiles(filesOf(photos));
    await sql`delete from review_photos where id = ${photoId}`;
  },
});
