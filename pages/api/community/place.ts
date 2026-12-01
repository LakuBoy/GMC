import { HIDE_AFTER_REPORTS, aspectsOf, publicName, schemas } from '../../../lib/community';
import type { PlaceCommunity } from '../../../lib/types';
import { parse, route } from '../../../lib/server/api';
import { summariesFor } from '../../../lib/server/community';
import { sql, type Row } from '../../../lib/server/db';
import { photosEnabled } from '../../../lib/server/photos';

// GET /api/community/place?id=node/1 : everything for one place, plus the viewer's own answers.
export default route({
  GET: async ({ req, user }) => {
    const { id } = parse(schemas.placeId, req.query);
    const viewer = user?.id ?? 0;
    const [summaries, reviews, myCheck, myVotes, photos] = await Promise.all([
      summariesFor([id]),
      sql`
        select r.id, r.user_id, r.rating, r.body, r.updated_at, u.name, u.display_name,
          r.service_rating, r.food_rating, r.value_rating, r.cleanliness_rating,
          (select count(*)::int from review_reports x
           where x.author_id = r.user_id and x.place_id = r.place_id) as reports,
          exists (select 1 from review_reports x
                  where x.author_id = r.user_id and x.place_id = r.place_id and x.reporter_id = ${viewer}) as reported
        from reviews r join users u on u.id = r.user_id
        where r.place_id = ${id}
        order by (r.user_id = ${viewer}) desc, r.updated_at desc
        limit 100`,
      sql`select status from confirmations where user_id = ${viewer} and place_id = ${id}`,
      sql`select fact, value from fact_votes where user_id = ${viewer} and place_id = ${id}`,
      sql`
        select p.id, p.review_id, p.url, p.thumb_url, p.width, p.height,
          (select count(*)::int from photo_reports x
           where x.author_id = r.user_id and x.place_id = r.place_id and x.sha256 = p.sha256) as reports,
          exists (select 1 from photo_reports x
                  where x.author_id = r.user_id and x.place_id = r.place_id and x.sha256 = p.sha256
                    and x.reporter_id = ${viewer}) as reported
        from review_photos p join reviews r on r.id = p.review_id
        where r.place_id = ${id}
        order by p.created_at, p.id`,
    ]);

    // The same rule as for reviews: hidden photos are only sent to their author.
    const photosOf = (review: Row) => photos
      .filter((p) => p.review_id === review.id
        && (review.user_id === viewer || (p.reports < HIDE_AFTER_REPORTS && !p.reported)))
      .map((p) => ({
        id: p.id,
        url: p.url,
        thumbUrl: p.thumb_url,
        width: p.width,
        height: p.height,
        hidden: p.reports >= HIDE_AFTER_REPORTS,
      }));

    return {
      photosEnabled: photosEnabled(),
      summary: summaries[id] || null,
      // Hidden reviews are only sent to their author. Reporters no longer see what they reported.
      reviews: reviews
        .filter((r) => r.user_id === viewer || (r.reports < HIDE_AFTER_REPORTS && !r.reported))
        .map((r) => ({
          id: r.id,
          mine: r.user_id === viewer,
          author: publicName(r),
          rating: r.rating,
          aspects: aspectsOf(r),
          body: r.body,
          updatedAt: r.updated_at,
          hidden: r.reports >= HIDE_AFTER_REPORTS,
          photos: photosOf(r),
        })),
      mine: {
        status: myCheck[0]?.status || null,
        facts: Object.fromEntries(myVotes.map((v) => [v.fact, v.value])),
      },
    } satisfies PlaceCommunity;
  },
});
