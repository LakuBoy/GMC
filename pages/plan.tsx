// Plan a trip: a sentence and a start date become day-by-day stops at real places.
// A shared link carries only the start date and place ids, and needs no AI.
import { Box, Button, Flex, FormControl, FormLabel, Input, Link, Spinner, Text, useToast } from '@chakra-ui/react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { IoLogoWhatsapp, IoNavigate } from 'react-icons/io5';
import { CategoryTile } from '../components/icons';
import PageShell from '../components/PageShell';
import { MAX_QUESTION } from '../lib/ask';
import { api } from '../lib/community-client';
import { distanceKm } from '../lib/geo';
import type { Place, Summary } from '../lib/types';
import {
  INTERESTS, SLOTS, addDays, buildPlan, candidates, decodeTrip, encodeTrip, hoursAt, interestsOf, startingPoint, unmatched,
  type Choices, type LatLng, type Plan, type Slot, type TripRequest,
} from '../lib/trip';

const KAMPALA: LatLng = [0.3476, 32.5825];

interface Trip {
  start: string;
  plan: Plan;
  request: TripRequest | null; // null for a shared link
  choices: Choices | null;
  found: boolean; // the named area was found on the map
}

// Tomorrow's date in East Africa.
const tomorrow = () => addDays(new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10), 1);
const dayName = (date: string) => new Date(`${date}T12:00:00Z`)
  .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

async function placesAround(type: string, [lat, lng]: LatLng, reach: number, signal: AbortSignal): Promise<Place[]> {
  const q = new URLSearchParams({
    type, south: String(lat - reach), west: String(lng - reach), north: String(lat + reach), east: String(lng + reach),
  });
  const res = await fetch(`/api/places?${q}`, { signal });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || 'Could not load places');
  return body.places;
}

function Stop({ slot, date, place, previous, interests, onReplace, onRemove }: {
  slot: Slot;
  date: string;
  place: Place | null;
  previous: Place | undefined;
  interests: string[];
  onReplace?: () => void;
  onRemove?: () => void;
}) {
  const state = place && hoursAt(place, date, slot);
  const why = place ? interestsOf(place, interests).map((i) => i.label) : [];
  const km = place && previous ? distanceKm(previous.lat, previous.lng, place.lat, place.lng) : null;
  return (
    <Box py={3} borderTopWidth="1px" borderColor="line" data-stop={slot.id}>
      <Text fontSize="xs" fontWeight={800} color="muted">{slot.label} · {slot.time}</Text>
      {km != null && previous && place && (
        <Text fontSize="xs" color="faint">
          {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`} from {previous.name}, in a straight line.{' '}
          <Link
            href={`https://www.openstreetmap.org/directions?route=${previous.lat}%2C${previous.lng}%3B${place.lat}%2C${place.lng}`}
            isExternal rel="noopener noreferrer" textDecoration="underline"
          >
            Route
          </Link>
        </Text>
      )}
      {!place ? (
        <Flex mt={1} gap={2} align="center" justify="space-between">
          <Text fontSize="sm" color="muted">Free time</Text>
          {onReplace && <Button size="xs" variant="outline" borderColor="line" onClick={onReplace}>Suggest a place</Button>}
        </Flex>
      ) : (
        <Flex gap={3} mt={1}>
          <CategoryTile category={place.category} size={40} />
          <Box flex={1} minW={0}>
            <Link href={`/place/${place.id.replace('/', '-')}`} isExternal fontWeight={700} wordBreak="break-word">{place.name}</Link>
            <Text fontSize="sm" color="muted" textTransform="capitalize">{place.kind}</Text>
            {why.length > 0 && <Text fontSize="xs" fontWeight={700} color="primary">✓ {why.join(' · ')}</Text>}
            <Text fontSize="xs" color={state === 'closed' ? 'red.500' : 'muted'}>
              {state === 'open' ? `Open at ${slot.time}, going by the map`
                : state === 'closed' ? `The map says closed at ${slot.time}` : 'Opening hours not confirmed'}
            </Text>
            <Flex gap={2} mt={1} wrap="wrap">
              <Button
                as="a" href={`https://www.openstreetmap.org/directions?to=${place.lat}%2C${place.lng}`} target="_blank"
                rel="noopener noreferrer" size="xs" leftIcon={<IoNavigate />} variant="ghost"
              >
                Directions
              </Button>
              {onReplace && (
                <Button size="xs" variant="ghost" onClick={onReplace} aria-label={`Replace ${place.name}`}>Replace</Button>
              )}
              {onRemove && (
                <Button size="xs" variant="ghost" onClick={onRemove} aria-label={`Remove ${place.name}`}>Remove</Button>
              )}
            </Flex>
          </Box>
        </Flex>
      )}
    </Box>
  );
}

export default function PlanPage() {
  const router = useRouter();
  const toast = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  const [start, setStart] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [skipped, setSkipped] = useState<Record<string, Set<string>>>({});
  const current = useRef<AbortController | null>(null);
  const shared = router.isReady && (router.query.d !== undefined || router.query.p !== undefined);

  useEffect(() => {
    setStart(tomorrow());
    api<{ enabled: boolean }>('/api/trip').then((b) => setEnabled(b.enabled)).catch(() => setEnabled(false));
    return () => current.current?.abort();
  }, []);

  // A shared link: look up its places.
  useEffect(() => {
    if (!shared) return undefined;
    const link = decodeTrip(router.query.d, router.query.p);
    if (!link) { setError('This trip link is not complete. Ask for it to be sent again.'); return undefined; }
    const ids = [...new Set(link.days.flat().filter((id): id is string => !!id))];
    let alive = true;
    setBusy('Opening the trip…');
    (ids.length ? api<{ places: Place[] }>(`/api/lookup?ids=${encodeURIComponent(ids.join(','))}`) : Promise.resolve({ places: [] }))
      .then(({ places }) => {
        if (!alive) return;
        const byId = new Map(places.map((p) => [p.id, p]));
        const plan = link.days.map((day) => day.map((id) => (id && byId.get(id)) || null));
        setTrip({ start: link.start, plan, request: null, choices: null, found: true });
        if (ids.some((id) => !byId.has(id))) setError('Some places in this link are no longer on the map.');
      })
      .catch((e) => { if (alive) setError((e as Error).message); })
      .finally(() => { if (alive) setBusy(null); });
    return () => { alive = false; };
  }, [shared, router.query.d, router.query.p]);

  function cancel() {
    current.current?.abort();
    current.current = null;
    setBusy(null);
  }

  async function plan(e: FormEvent) {
    e.preventDefault();
    if (text.trim().length < 3 || !start) return;
    cancel();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    const mine = () => current.current === controller;
    setError(null);
    setTrip(null);
    setSkipped({});
    setBusy('Reading your request. This can take a minute or more.');
    try {
      const res = await fetch('/api/trip', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: text }), signal,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'The helper could not answer. Try again.');
      const request: TripRequest = body.trip;
      const center: LatLng = body.center || KAMPALA;
      if (!mine()) return;
      setBusy('Finding places…');
      // One after the other: the public map servers ask for light use.
      const activities = await placesAround('attractions', center, 0.1, signal);
      const food = await placesAround('restaurants', center, 0.04, signal);
      // Leave out places visitors recently reported closed. The plan still works if this fails.
      const ids = [...activities, ...food].slice(0, 150).map((p) => p.id);
      const summaries = ids.length
        ? await api<{ summaries: Record<string, Summary> }>(`/api/community/summaries?ids=${encodeURIComponent(ids.join(','))}`)
          .then((b) => b.summaries).catch(() => ({}))
        : {};
      const closed = new Set(Object.entries(summaries as Record<string, Summary>).filter(([, s]) => s.goneCount).map(([id]) => id));
      if (!mine()) return;
      if (!activities.length && !food.length) throw new Error('The map has no places there yet. Try a nearby town.');
      const choices: Choices = { activities, food, interests: request.interests, center, closed };
      setTrip({ start, plan: buildPlan(request.days, start, choices), request, choices, found: !!body.center });
      router.replace('/plan', undefined, { shallow: true });
    } catch (err) {
      if (mine()) setError((err as Error).message);
    } finally {
      if (mine()) setBusy(null);
    }
  }

  const setStop = (d: number, s: number, place: Place | null) => setTrip((t) => t && {
    ...t, plan: t.plan.map((day, i) => (i === d ? day.map((p, j) => (j === s ? place : p)) : day)),
  });

  function replace(d: number, s: number) {
    if (!trip?.choices) return;
    const key = `${d}-${s}`;
    const now = trip.plan[d][s];
    const skip = new Set(skipped[key]);
    if (now) skip.add(now.id);
    const used = trip.plan.flat().filter((p): p is Place => !!p);
    const from = startingPoint(trip.plan[d], s, trip.choices.center);
    const next = candidates(SLOTS[s], addDays(trip.start, d), from, trip.choices, used, skip)[0];
    if (!next) {
      toast({ title: 'No other suitable place found nearby', status: 'info', duration: 3000, position: 'top' });
      return;
    }
    setSkipped((all) => ({ ...all, [key]: skip }));
    setStop(d, s, next);
  }

  const link = trip && typeof window !== 'undefined' ? `${window.location.origin}/plan?${encodeTrip(trip.start, trip.plan)}` : '';

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: 'Link copied', status: 'success', duration: 2000, position: 'top' });
    } catch {
      toast({ title: 'Could not copy the link', status: 'error', duration: 3000, position: 'top' });
    }
  }

  const request = trip?.request;
  const interests = request?.interests || [];

  return (
    <>
      <Head>
        <title>Plan a trip · Places nearby</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <PageShell>
        <Box>
          <Text as="h1" fontSize="2xl" fontWeight={800}>{shared ? 'A trip shared with you' : 'Plan a trip'}</Text>
          <Text color="muted" fontSize="sm">
            {shared ? 'Check opening hours before you go.' : 'Say how long, where and what you like. Up to three days in one area.'}
          </Text>
        </Box>

        {shared && <Button as="a" href="/plan" size="sm" alignSelf="flex-start" variant="outline" borderColor="line">Plan your own</Button>}
        {!shared && enabled === false && <Text color="muted">Trip planning is not set up on this server yet.</Text>}
        {!shared && enabled && (
          <Box as="form" onSubmit={plan} bg="surface" p={4} rounded="card" shadow="card">
            <FormControl isRequired>
              <FormLabel fontSize="sm">Your trip</FormLabel>
              <Input
                value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_QUESTION}
                placeholder="e.g. two days in Kampala, we like food and history"
              />
            </FormControl>
            <FormControl isRequired mt={3}>
              <FormLabel fontSize="sm">First day</FormLabel>
              <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} maxW="220px" />
            </FormControl>
            <Button type="submit" size="sm" mt={3} isDisabled={!!busy || text.trim().length < 3}>Plan it</Button>
          </Box>
        )}

        <Box role="status">
          {busy && (
            <Flex align="center" gap={2}>
              <Spinner size="sm" color="primary" />
              <Text flex={1} fontSize="sm">{busy}</Text>
              {!shared && <Button size="xs" variant="ghost" onClick={cancel}>Cancel</Button>}
            </Flex>
          )}
          {error && !busy && <Text fontSize="sm" color="red.600" _dark={{ color: 'red.300' }}>{error}</Text>}
        </Box>

        {trip && (
          <>
            {request && (
              <Box fontSize="sm">
                <Text fontWeight={700}>
                  {request.days === 1 ? '1 day' : `${request.days} days`} near {trip.found && request.area ? request.area : 'central Kampala'}
                  {interests.length > 0 && ` · ${INTERESTS.filter((i) => interests.includes(i.id)).map((i) => i.label).join(', ')}`}
                </Text>
                {request.area && !trip.found && <Text color="muted">“{request.area}” was not found on the map.</Text>}
                {request.askedDays > request.days && (
                  <Text color="muted">You asked for {request.askedDays} days. The planner covers {request.days} for now.</Text>
                )}
                {request.cannotCheck.length > 0 && <Text color="muted">We cannot check: {request.cannotCheck.join(', ')}.</Text>}
                {unmatched(trip.plan, interests).map((i) => (
                  <Text key={i.id} color="muted">
                    Nothing in this plan matches “{i.label}”. The map may not list such a place here.
                  </Text>
                ))}
                <Text color="faint" fontSize="xs" mt={1}>AI read your request and can get it wrong.</Text>
              </Box>
            )}

            {trip.plan.map((day, d) => {
              const date = addDays(trip.start, d);
              return (
                <Box as="section" key={date} bg="surface" px={4} pt={4} pb={1} rounded="card" shadow="card">
                  <Text as="h2" fontWeight={800} mb={2}>Day {d + 1} · {dayName(date)}</Text>
                  {SLOTS.map((slot, s) => (
                    <Stop
                      key={slot.id} slot={slot} date={date} place={day[s]} interests={interests}
                      previous={day.slice(0, s).reverse().find((p): p is Place => !!p)}
                      onReplace={trip.choices ? () => replace(d, s) : undefined}
                      onRemove={trip.choices ? () => setStop(d, s, null) : undefined}
                    />
                  ))}
                </Box>
              );
            })}

            <Box>
              <Flex gap={2} wrap="wrap">
                <Button
                  as="a" href={`https://wa.me/?text=${encodeURIComponent(`Our trip plan: ${link}`)}`} target="_blank"
                  rel="noopener noreferrer" leftIcon={<IoLogoWhatsapp />} size="sm"
                >
                  Share on WhatsApp
                </Button>
                <Button size="sm" variant="outline" borderColor="line" onClick={copy}>Copy link</Button>
              </Flex>
              <Text fontSize="xs" color="muted" mt={2}>
                Anyone with the link can see these places and dates. This plan is not saved, so keep the link.
              </Text>
              <Text fontSize="xs" color="faint" mt={2}>
                A starting point built from map data, not a recommendation. Distances are in a straight line, not travel time.
                Place data © OpenStreetMap contributors.
              </Text>
            </Box>
          </>
        )}
      </PageShell>
    </>
  );
}
