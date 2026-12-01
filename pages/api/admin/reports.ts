import { HIDE_AFTER_REPORTS, publicName, schemas } from '../../../lib/community';
import type { Reports } from '../../../lib/types';
import { ApiError, parse, route } from '../../../lib/server/api';
import { sql, type Row } from '../../../lib/server/db';
import { deleteFiles, filesOf } from '../../../lib/server/photos';

const shape = (r: Row) => ({
  author: publicName(r),
  placeId: r.place_id,
  reports: r.reports,
  reasons: r.reasons, // one entry per report
  hidden: r.reports >= HIDE_AFTER_REPORTS,
});

export default route({
  // Everything that has at least one report, most reported first.
  GET: async () => {
    const [reviews, photos] = await Promise.all([
      sql`
        select r.id, r.place_id, r.rating, r.body, u.name, u.display_name,
          count(*)::int as reports, array_agg(x.reason) as reasons
        from review_reports x
        join reviews r on r.user_id = x.author_id and r.place_id = x.place_id
        join users u on u.id = r.user_id
        group by r.id, u.id
        order by count(*) desc, max(x.created_at) desc
        limit 100`,
      sql`
        select p.id, p.url, p.thumb_url, r.place_id, u.name, u.display_name,
          count(*)::int as reports, array_agg(x.reason) as reasons
        from photo_reports x
        join reviews r on r.user_id = x.author_id and r.place_id = x.place_id
        join review_photos p on p.review_id = r.id and p.sha256 = x.sha256
        join users u on u.id = r.user_id
        group by p.id, r.id, u.id
        order by count(*) desc, max(x.created_at) desc
        limit 100`,
    ]);
    return {
      reviews: reviews.map((r) => ({ id: r.id, rating: r.rating, body: r.body, ...shape(r) })),
      photos: photos.map((p) => ({ id: p.id, url: p.url, thumbUrl: p.thumb_url, ...shape(p) })),
    } satisfies Reports;
  },
  // remove: delete the content. keep: clear its reports, so it is shown again.
  POST: async ({ req }) => {
    const { kind, id, action } = parse(schemas.moderate, req.body);
    if (kind === 'photo') {
      const [photo] = await sql`
        select p.url, p.thumb_url, p.sha256, r.user_id, r.place_id
        from review_photos p join reviews r on r.id = p.review_id where p.id = ${id}`;
      if (!photo) throw new ApiError(404, 'That photo no longer exists');
      if (action === 'remove') {
        await deleteFiles(filesOf([photo]));
        await sql`delete from review_photos where id = ${id}`;
      } else {
        await sql`delete from photo_reports
          where author_id = ${photo.user_id} and place_id = ${photo.place_id} and sha256 = ${photo.sha256}`;
      }
      return;
    }
    const [review] = await sql`select user_id, place_id from reviews where id = ${id}`;
    if (!review) throw new ApiError(404, 'That review no longer exists');
    if (action === 'remove') {
      const photos = await sql`select url, thumb_url from review_photos where review_id = ${id}`;
      await deleteFiles(filesOf(photos));
      await sql`delete from reviews where id = ${id}`;
    } else {
      await sql`delete from review_reports where author_id = ${review.user_id} and place_id = ${review.place_id}`;
    }
  },
}, { admin: true });
