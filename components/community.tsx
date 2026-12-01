import { Alert, AlertDescription, AlertIcon, Box, Button, Flex, Skeleton, Text, Textarea, useToast } from '@chakra-ui/react';
import { signIn, useSession } from 'next-auth/react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { IoStar, IoStarOutline } from 'react-icons/io5';
import { LOCAL_FACTS, aspectsFor, timeAgo } from '../lib/community';
import { api, uploadPhoto, usePlaceCommunity } from '../lib/community-client';
import { AddPhoto, PhotoStrip } from './photos';
import ReportMenu from './ReportMenu';
import type { Aspects, Category, ConfirmStatus, Place, Review as ReviewData, Summary } from '../lib/types';

export function Stars({ value, size = '14px' }: { value: number; size?: string }) {
  return (
    <Flex as="span" display="inline-flex" gap="1px" color="accent.500" fontSize={size} role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Box as={i <= Math.round(value) ? IoStar : IoStarOutline} key={i} aria-hidden="true" />
      ))}
    </Flex>
  );
}

// "Last confirmed open ..." or a warning that people reported it closed. Nothing when nobody has answered.
export function ConfirmedLine({ summary }: { summary?: Summary | null }) {
  if (summary?.goneCount) {
    return (
      <Text fontSize="xs" fontWeight={700} color="red.600" _dark={{ color: 'red.300' }}>
        Reported closed by {summary.goneCount === 1 ? '1 visitor' : `${summary.goneCount} visitors`}
      </Text>
    );
  }
  if (summary?.lastOpenAt) {
    return <Text fontSize="xs" color="muted">Confirmed open {timeAgo(summary.lastOpenAt)}</Text>;
  }
  return null;
}

function Heading({ children }: { children: ReactNode }) {
  return <Text as="h2" fontWeight={800} fontSize="md" mb={2}>{children}</Text>;
}

// A row of stars that works as one choice. `name` tells screen readers which rating it is.
interface PickerProps {
  name: string;
  value: number;
  onChange: (stars: number) => void;
  size?: string;
  icon?: string;
}

function StarPicker({ name, value, onChange, size = '36px', icon = '26px' }: PickerProps) {
  return (
    <Flex gap={1} role="radiogroup" aria-label={name}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Button
          key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} star${i > 1 ? 's' : ''}`}
          onClick={() => onChange(i)} variant="unstyled" display="grid" placeItems="center" minW={size} h={size}
          color="accent.500" fontSize={icon}
        >
          <Box as={i <= value ? IoStar : IoStarOutline} />
        </Button>
      ))}
    </Flex>
  );
}

// A rating that has been cleared in the form is null.
type FormAspects = { [id in keyof Aspects]: number | null };

interface FormProps {
  category: Category;
  mine?: ReviewData;
  busy: boolean;
  onSave: (rating: number, body: string, aspects: FormAspects) => void;
  onDelete: () => void;
}

function ReviewForm({ category, mine, busy, onSave, onDelete }: FormProps) {
  const [rating, setRating] = useState(mine?.rating || 0);
  const [aspects, setAspects] = useState<FormAspects>(mine?.aspects || {});
  const offered = aspectsFor(category);
  const [body, setBody] = useState(mine?.body || '');
  const [editing, setEditing] = useState(!mine);

  useEffect(() => {
    setRating(mine?.rating || 0); setBody(mine?.body || ''); setAspects(mine?.aspects || {}); setEditing(!mine);
  }, [mine?.id, mine?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!editing) {
    return (
      <Flex gap={2} mb={3}>
        <Button size="xs" variant="outline" borderColor="line" onClick={() => setEditing(true)}>Edit your review</Button>
        <Button size="xs" variant="ghost" colorScheme="red" isLoading={busy} onClick={onDelete}>Delete it</Button>
      </Flex>
    );
  }

  return (
    <Box
      as="form" mb={4}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSave(rating, body, Object.fromEntries(offered.map((a) => [a.id, aspects[a.id] || null])));
      }}
    >
      <Text fontSize="sm" fontWeight={700}>Overall</Text>
      <StarPicker name="Your overall rating" value={rating} onChange={setRating} />
      <Box mt={2}>
        <Text fontSize="xs" color="muted">Rate the details (optional)</Text>
        {offered.map((a) => (
          <Flex key={a.id} align="center" gap={2}>
            <Text fontSize="sm" w="88px" flexShrink={0}>{a.label}</Text>
            <StarPicker
              name={`${a.label} rating`} value={aspects[a.id] || 0} size="32px" icon="20px"
              onChange={(value) => setAspects((now) => ({ ...now, [a.id]: value }))}
            />
            {aspects[a.id] && (
              <Button
                type="button" size="xs" variant="ghost" aria-label={`Clear ${a.label.toLowerCase()} rating`}
                onClick={() => setAspects((now) => ({ ...now, [a.id]: null }))}
              >
                Clear
              </Button>
            )}
          </Flex>
        ))}
      </Box>
      <Textarea
        mt={2} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={3} fontSize="sm"
        aria-label="Your review" placeholder="What should other visitors know? (optional)" borderColor="line"
      />
      <Flex gap={2} mt={2}>
        <Button type="submit" size="sm" isDisabled={!rating} aria-describedby={rating ? undefined : 'rating-hint'} isLoading={busy}>{mine ? 'Update review' : 'Post review'}</Button>
        {mine && <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
      </Flex>
      {!rating && (
        <Text id="rating-hint" fontSize="xs" color="muted" mt={1}>Choose an overall star rating to post your review.</Text>
      )}
    </Box>
  );
}

interface ReviewProps {
  category: Category;
  review: ReviewData;
  busy: string | null;
  onReport: (reviewId: number, reason: string) => void;
  onRemovePhoto: (photoId: number) => void;
  onReportPhoto: (photoId: number, reason: string) => void;
}

function Review({ category, review, busy, onReport, onRemovePhoto, onReportPhoto }: ReviewProps) {
  const details = aspectsFor(category).filter((a) => review.aspects?.[a.id]);
  return (
    <Box py={3} borderTopWidth="1px" borderColor="line">
      <Flex justify="space-between" gap={2} align="center">
        <Flex gap={2} align="center" wrap="wrap">
          <Text fontWeight={700} fontSize="sm">{review.mine ? 'You' : review.author}</Text>
          <Stars value={review.rating} />
          <Text fontSize="xs" color="faint">{timeAgo(review.updatedAt)}</Text>
        </Flex>
        {!review.mine && <ReportMenu label="Report review" onReport={(reason) => onReport(review.id, reason)} />}
      </Flex>
      {details.length > 0 && (
        <Text fontSize="xs" color="muted" mt={1}>
          {details.map((a) => `${a.label} ${review.aspects[a.id]}/5`).join(' · ')}
        </Text>
      )}
      {/* Review text comes from other people: React renders it as plain text. */}
      {review.body && <Text fontSize="sm" mt={1} whiteSpace="pre-wrap" wordBreak="break-word" dir="auto">{review.body}</Text>}
      <PhotoStrip
        photos={review.photos} mine={review.mine} author={review.author} busy={busy}
        onRemove={onRemovePhoto} onReport={onReportPhoto}
      />
      {review.hidden && (
        <Text fontSize="xs" color="muted" mt={1}>Hidden from others after several reports.</Text>
      )}
    </Box>
  );
}

// Everything visitors add to a place: "still open?", local facts and reviews.
export default function CommunitySection({ place, onChanged }: { place: Place; onChanged?: () => void }) {
  const { data: session } = useSession();
  const { data, error, reload } = usePlaceCommunity(place.id, session?.user?.id);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();

  if (error) {
    return (
      <Alert status="warning" rounded="lg" fontSize="sm" my={3}>
        <AlertIcon />
        <AlertDescription flex={1}>Reviews and visitor facts could not be loaded.</AlertDescription>
        <Button size="xs" onClick={reload}>Try again</Button>
      </Alert>
    );
  }
  if (!data) return <Skeleton height="120px" my={3} rounded="lg" />;

  const { summary, reviews, mine } = data;
  const myReview = reviews.find((r) => r.mine);
  const facts = LOCAL_FACTS.filter((f) => !f.only || f.only.includes(place.category));
  const breakdown = aspectsFor(place.category).filter((a) => summary?.aspects?.[a.id]);

  // Guests are sent to sign in; they come back to this place's page.
  async function run(key: string, task: () => Promise<unknown>, done?: string) {
    if (!session) {
      signIn(undefined, { callbackUrl: `/place/${place.id.replace('/', '-')}` });
      return;
    }
    setBusy(key);
    try {
      await task();
      reload();
      onChanged?.();
      if (done) toast({ title: done, status: 'success', duration: 2500, position: 'top' });
    } catch (e) {
      toast({ title: (e as Error).message, status: 'error', duration: 4000, position: 'top' });
    } finally {
      setBusy(null);
    }
  }

  const act = (key: string, url: string, method: string, body: unknown, done?: string) => run(key, () => api(url, method, body), done);

  const confirm = (status: ConfirmStatus) => act(
    `confirm-${status}`, '/api/community/confirm', 'PUT',
    { placeId: place.id, status: mine.status === status ? null : status },
  );

  // yes -> no -> no answer
  const vote = (fact: string) => {
    const now = mine.facts[fact];
    const value = now === undefined ? true : now ? false : null;
    act(`fact-${fact}`, '/api/community/fact', 'PUT', { placeId: place.id, fact, value });
  };

  return (
    <Box>
      <Box py={4} borderTopWidth="1px" borderColor="line">
        <Heading>Is this place still there?</Heading>
        <Flex gap={2} wrap="wrap" mb={2}>
          <Button
            size="sm" aria-pressed={mine.status === 'open'} variant={mine.status === 'open' ? 'solid' : 'outline'}
            isLoading={busy === 'confirm-open'} onClick={() => confirm('open')}
          >
            Yes, it is open
          </Button>
          <Button
            size="sm" colorScheme="red" aria-pressed={mine.status === 'gone'}
            variant={mine.status === 'gone' ? 'solid' : 'outline'}
            isLoading={busy === 'confirm-gone'} onClick={() => confirm('gone')}
          >
            No, it has closed
          </Button>
        </Flex>
        <ConfirmedLine summary={summary} />
        {!summary?.lastOpenAt && !summary?.goneCount && (
          <Text fontSize="xs" color="muted">No visitor has confirmed this place yet.</Text>
        )}
      </Box>

      <Box py={4} borderTopWidth="1px" borderColor="line">
        <Heading>What visitors say it has</Heading>
        <Flex gap={2} wrap="wrap">
          {facts.map((f) => {
            const t = summary?.tally[f.id];
            const my = mine.facts[f.id];
            return (
              <Button
                key={f.id} size="xs" rounded="pill" isLoading={busy === `fact-${f.id}`} onClick={() => vote(f.id)}
                variant={my === undefined ? 'outline' : 'solid'} colorScheme={my === false ? 'gray' : 'brand'}
                borderColor="line" fontWeight={summary?.facts.includes(f.id) ? 800 : 500}
                aria-label={`${f.label}. ${t?.yes || 0} yes, ${t?.no || 0} no. Your answer: ${my === undefined ? 'none' : my ? 'yes' : 'no'}`}
              >
                {my === true ? '✓ ' : my === false ? '✗ ' : ''}{f.label}
                {t && <Text as="span" ms={1.5} opacity={0.75}>{t.yes} yes · {t.no} no</Text>}
              </Button>
            );
          })}
        </Flex>
        <Text fontSize="xs" color="muted" mt={2}>
          Press once for yes, again for no, and a third time to remove your answer. These are visitor reports, not checked by us.
        </Text>
      </Box>

      <Box py={4} borderTopWidth="1px" borderColor="line">
        <Heading>Reviews</Heading>
        {summary?.count ? (
          <Flex gap={2} align="center" mb={3}>
            <Text fontSize="2xl" fontWeight={800}>{summary.rating!.toFixed(1)}</Text>
            <Stars value={summary.rating!} size="18px" />
            <Text fontSize="sm" color="muted">{summary.count === 1 ? '1 review' : `${summary.count} reviews`}</Text>
          </Flex>
        ) : (
          <Text fontSize="sm" color="muted" mb={3}>No reviews yet. Be the first.</Text>
        )}

        {breakdown.length > 0 && (
          <Box as="ul" listStyleType="none" mb={4} fontSize="sm" aria-label="Average detail ratings">
            {breakdown.map((a) => {
              const { rating, count } = summary!.aspects[a.id]!;
              return (
                <Flex as="li" key={a.id} gap={2} align="center">
                  <Text as="span" w="88px" flexShrink={0}>{a.label}</Text>
                  <Stars value={rating} size="13px" />
                  <Text as="span" fontWeight={700}>{rating.toFixed(1)}</Text>
                  <Text as="span" color="muted">({count})</Text>
                </Flex>
              );
            })}
          </Box>
        )}

        {session ? (
          <ReviewForm
            key={place.id} category={place.category} mine={myReview} busy={busy === 'review'}
            onSave={(rating, body, aspects) => act(
              'review', '/api/community/review', 'PUT', { placeId: place.id, rating, body, aspects }, 'Review saved',
            )}
            onDelete={() => act('review', '/api/community/review', 'DELETE', { placeId: place.id }, 'Review deleted')}
          />
        ) : (
          <Button size="sm" mb={3} onClick={() => signIn(undefined, { callbackUrl: `/place/${place.id.replace('/', '-')}` })}>
            Sign in to write a review
          </Button>
        )}

        {myReview && data.photosEnabled && (
          <AddPhoto
            count={myReview.photos.length} busy={busy === 'add-photo'}
            onPick={(file) => run('add-photo', () => uploadPhoto(place.id, file), 'Photo added')}
          />
        )}

        {reviews.map((r) => (
          <Review
            key={r.id} category={place.category} review={r} busy={busy}
            onRemovePhoto={(photoId) => act(`photo-${photoId}`, '/api/community/photo', 'DELETE', { photoId }, 'Photo removed')}
            onReportPhoto={(photoId, reason) => act(
              'report', '/api/community/report-photo', 'POST', { photoId, reason }, 'Thank you. The photo is now hidden for you.',
            )}
            onReport={(reviewId, reason) => act(
              'report', '/api/community/report', 'POST', { reviewId, reason }, 'Thank you. The review is now hidden for you.',
            )}
          />
        ))}
      </Box>
    </Box>
  );
}
