// Finds and deletes stored photo files that no review uses, such as one left by an upload that was
// still running while its review or account was deleted.
// This trusts the database: never point two databases at the same Blob store.
import type { FileTotals } from '../../../lib/types';
import { ApiError, route } from '../../../lib/server/api';
import { findOrphans } from '../../../lib/server/admin-rules';
import { sql } from '../../../lib/server/db';
import { deleteFiles, listFiles, photosEnabled } from '../../../lib/server/photos';

async function orphans() {
  if (!photosEnabled()) throw new ApiError(503, 'Photos are not set up on this server');
  // Files first, then rows: a row saved in between still protects its file.
  const files = await listFiles();
  const rows = await sql`select url, thumb_url from review_photos`;
  return findOrphans(files, rows.flatMap((r) => [r.url, r.thumb_url]));
}

const totals = (list: { size: number }[]): FileTotals => ({
  count: list.length, bytes: list.reduce((sum, f) => sum + f.size, 0),
});

export default route({
  // Only looks.
  GET: async () => totals(await orphans()),
  // Looks again, then deletes.
  POST: async () => {
    const list = await orphans();
    for (let i = 0; i < list.length; i += 100) {
      await deleteFiles(list.slice(i, i + 100).map((f) => f.url));
    }
    return totals(list);
  },
}, { admin: true });
