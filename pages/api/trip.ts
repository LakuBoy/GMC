// GET  /api/trip : is the planner available?
// POST /api/trip { q } : what was asked for, and where. The browser then builds the days.
import { askForTrip } from '../../lib/ai';
import { aiRoute, centerOf } from '../../lib/server/ai-route';
import { cleanTrip } from '../../lib/trip';

export default aiRoute(
  'trip',
  async (q) => cleanTrip(await askForTrip(q), q),
  async (trip) => ({ trip, center: trip.area ? await centerOf(trip.area) : null }),
);
