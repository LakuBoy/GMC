// GET  /api/ask : is "Ask" available?
// POST /api/ask { q } : the sentence as search filters, and where the named area is.
import { askForFilters } from '../../lib/ai';
import { cleanFilters } from '../../lib/ask';
import { aiRoute, centerOf } from '../../lib/server/ai-route';

export default aiRoute(
  'ask',
  async (q) => cleanFilters(await askForFilters(q), q),
  async (filters) => ({ filters, center: filters.area ? await centerOf(filters.area) : null }),
);
