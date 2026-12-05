# Sika

Find restaurants, hotels and attractions on a map. Built with Next.js (pages router), Chakra UI and
Leaflet. Place data comes from OpenStreetMap; ratings, reviews and local facts come from our own
visitors. No Google Maps.

## Run

```bash
npm install
cp .env.example .env.local     # set OSM_CONTACT, and the account settings if you want sign-in
npm run db:migrate             # creates the tables (safe to run again)
npm run dev -- -p 3100         # http://localhost:3100
```

## Accounts and visitor data

- Sign-in uses NextAuth 4 with database sessions in Neon Postgres. In development, email sign-in prints
  the link in the server log. Production has no email sign-in until a sending service is added, so only
  Google works there.
- Signed-in visitors can save places, write one review per place, report reviews, answer "is it still
  there?" and vote on local facts. Guests can read everything.
- A review or photo is hidden after 3 people report it.
- `/admin` lists reported reviews and photos, to remove them or keep them and clear their reports. It is only for
  the emails in `ADMIN_EMAILS`; the server returns "not found" to everyone else. Removing content does not block
  its author.
- `/admin` can also delete stored photo files that no review uses (over an hour old). It trusts the current
  database, so give every database its own Blob store. Sharing one between local and live databases would let
  cleanup in one delete the other's photos.
- Reviews can have up to 3 photos. The browser makes them smaller; the server accepts only JPEG, PNG and WebP,
  and saves a new JPEG (longest side 1600 px, plus a 320 px preview) without location or other hidden details.
- Photo files are in a public Vercel Blob store: hiding a photo does not disable its direct address. Removing a
  photo, review or account deletes the files first; if that fails, nothing is deleted and the person can retry.
- To set up photos, create a public Blob store, connect it to the Vercel project (including Development), then run
  `npx vercel env pull .env.local`. Without these settings the app works and the photo button is hidden.
  Each photo uses two uploads. Check the plan's storage and upload limits; the Hobby plan is for personal or
  non-commercial use only.
- Reviews show a chosen name or "First L.", never the email address.
- Google's sign-in tokens are not saved (`lib/server/accounts.ts`).
- `/privacy` describes what is stored and where data goes. Set `NEXT_PUBLIC_OPERATOR_NAME` and
  `NEXT_PUBLIC_PRIVACY_EMAIL` (both public). Update the page in the same change as any new stored data,
  outside service, cookie or tracking. It has not had a legal review.
- `/account` has saved places, the display name and account deletion (which removes all their data).
- API routes share one wrapper (`lib/server/api.ts`): same-origin check, sign-in, Zod validation and
  per-user rate limits. Rules shared with the browser are in `lib/community.ts`.
- Place ids are checked for format only, not for whether the place exists in OpenStreetMap.

Needs Node 20.9 or newer. `npm run build` then `npm start` for production.

## TypeScript

The app and tests are TypeScript in strict mode (version 6, which Next.js asks for). `npm run typecheck`
checks everything, including the tests, and `npm run build` stops on a type error. `npm test` does not
check types. Shapes sent between the server and the browser are in `lib/types.ts`. Database results are
not type-checked against `db/schema.sql`. The command-line scripts in `scripts/` are plain JavaScript;
the Foursquare ones import TypeScript directly, so they need Node 22.18 or newer.

## Ask (plain-language search)

"Ask for what you want" turns a sentence into filters with an AI model (`lib/ai`). Ordinary code
(`lib/ask.ts`) then matches and ranks real places, so the model cannot invent one. Places known not to
fit are left out. Missing information is shown as "Not confirmed".

- Development: install [Ollama](https://ollama.com), then `ollama pull qwen3.5:9b` (about 6.6 GB). A
  search takes about 20 seconds on a laptop with a small graphics card, and over a minute the first time.
- Production: off for now. A hosted model has not been added yet.
- Guests may use it: 10 requests per visitor in 10 minutes and 500 a day for the site. It needs
  `DATABASE_URL` and `NEXTAUTH_SECRET`. Run `npm run db:migrate` once for its table.

## Trip planner

`/plan` turns a request into up to three days of stops. The model only reads the area and interests; plain
rules (`lib/trip.ts`) choose real places, skip those known to be closed at that time and keep stops near each
other. Distances are straight lines, not travel times. A share link (`/plan?d=...&p=...`) holds only the start
date and place ids, and opens without any AI. It uses the same setup and limits as Ask.

## Fly mode

_Planned: not built yet._

A Map | Fly switch lets you fly an original character over the city, find places and open them. Guests fly
with the standard character; signed-in visitors choose how theirs looks. The app opens in Map, and nothing
for Fly mode downloads until you choose it.

## How it works

- Map: Leaflet with OpenStreetMap tiles.
- `GET /api/search?q=` finds a place by name (Nominatim, cached, max 1 request/second).
- `GET /api/places?type=restaurants|hotels|attractions&south=&west=&north=&east=` lists places in the
  visible map area (Overpass; falls back to Nominatim when the public Overpass servers are down, which
  then returns at most about 40 places). Results are cached for 10 minutes.
- The browser only talks to this app's own `/api` routes.

## Design system

- Theme tokens live in `theme/index.ts` (brand teal, semantic colors for light and dark, radii, shadows). Components use tokens such as `bg="surface"` and `color="muted"`, never raw colors, so dark mode needs no per-component code.
- Font: Plus Jakarta Sans, bundled through `@fontsource-variable` (no request to Google Fonts).
- Phone layout: full-screen map with a draggable bottom sheet (peek, half, full). Desktop: results panel beside the map.
- Map pins are clustered and colored by category; the chosen place is orange. Dark mode darkens the tiles.
- Every place has a shareable page at `/place/<node|way|relation>-<osm id>`, rendered on the server for link previews.
- The browser never asks for location on load; "Use my location" asks only when pressed.

## Notes

- Public OpenStreetMap servers are for light use. For real traffic, self-host them or use a paid provider.
- OpenStreetMap has no ratings or photos, so the old rating filter and photos are gone.
- Coverage varies by area; contribute missing places at openstreetmap.org.
