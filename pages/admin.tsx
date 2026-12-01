import { Badge, Box, Button, Flex, Link, Spinner, Text, useToast, type ButtonProps } from '@chakra-ui/react';
import Head from 'next/head';
import NextLink from 'next/link';
import { useSession } from 'next-auth/react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Stars } from '../components/community';
import PageShell from '../components/PageShell';
import { REPORT_REASONS } from '../lib/community';
import { api } from '../lib/community-client';
import type { FileTotals, ReportedItem, Reports } from '../lib/types';

const reasonText = (reasons: string[]) => REPORT_REASONS
  .map((r) => [r.label, reasons.filter((x) => x === r.id).length] as const)
  .filter(([, n]) => n)
  .map(([label, n]) => `${label} (${n})`)
  .join(', ');

// The first press asks, the second one acts.
type ConfirmProps = ButtonProps & { label: string; confirmLabel: string; onConfirm: () => void };

function ConfirmButton({ label, confirmLabel, onConfirm, ...props }: ConfirmProps) {
  const [asking, setAsking] = useState(false);
  return (
    <Button
      size="sm" colorScheme="red" variant={asking ? 'solid' : 'outline'} {...props}
      onClick={() => { if (asking) { setAsking(false); onConfirm(); } else setAsking(true); }}
      onBlur={() => setAsking(false)}
    >
      {asking ? confirmLabel : label}
    </Button>
  );
}

type Action = 'remove' | 'keep';

function Reported({ item, busy, onAct, children }: {
  item: ReportedItem;
  busy: boolean;
  onAct: (action: Action) => void;
  children: ReactNode;
}) {
  return (
    <Box bg="surface" p={4} rounded="card" shadow="card">
      <Flex gap={2} align="center" wrap="wrap">
        <Text fontWeight={700} fontSize="sm">{item.author}</Text>
        <Badge colorScheme={item.hidden ? 'red' : 'gray'}>{item.hidden ? 'Hidden' : 'Still visible'}</Badge>
        <Link as={NextLink} href={`/place/${item.placeId.replace('/', '-')}`} fontSize="sm" textDecoration="underline">
          View place
        </Link>
      </Flex>
      <Box my={2}>{children}</Box>
      <Text fontSize="xs" color="muted" mb={3}>
        {item.reports === 1 ? '1 report' : `${item.reports} reports`}: {reasonText(item.reasons)}
      </Text>
      <Flex gap={2}>
        <ConfirmButton label="Remove" confirmLabel="Press again to remove" isLoading={busy} onConfirm={() => onAct('remove')} />
        <Button size="sm" variant="ghost" isDisabled={busy} onClick={() => onAct('keep')}>Keep and clear reports</Button>
      </Flex>
    </Box>
  );
}

function Cleanup() {
  const [found, setFound] = useState<FileTotals | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function run(method: 'GET' | 'POST') {
    setBusy(true);
    setMessage('');
    try {
      const result = await api<FileTotals>('/api/admin/cleanup', method);
      if (method === 'GET') setFound(result);
      else { setFound(null); setMessage(`Deleted ${result.count} unused files.`); }
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box as="section" bg="surface" p={4} rounded="card" shadow="card">
      <Text as="h2" fontWeight={800} mb={1}>Unused photo files</Text>
      <Text fontSize="sm" color="muted" mb={3}>
        Finds stored files that no review in this database uses and that are over an hour old. Only use this if no
        other site or database shares this photo store, or its photos would be deleted.
      </Text>
      <Flex gap={2} wrap="wrap">
        <Button size="sm" variant="outline" borderColor="line" isLoading={busy} onClick={() => run('GET')}>Check</Button>
        {(found?.count as number) > 0 && (
          <ConfirmButton
            label={`Delete ${found!.count} files`} confirmLabel="Press again to delete for good"
            isDisabled={busy} onConfirm={() => run('POST')}
          />
        )}
      </Flex>
      <Text fontSize="sm" mt={2} role="status">
        {found && (found.count ? `Found ${found.count} unused files (${Math.ceil(found.bytes / 1024)} KB).` : 'No unused files found.')}
        {message}
      </Text>
    </Box>
  );
}

export default function Admin() {
  const { data: session, status } = useSession();
  const admin = Boolean(session?.user?.admin);
  const [data, setData] = useState<Reports | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      setData(await api<Reports>('/api/admin/reports'));
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => { if (admin) load(); }, [admin, load]);

  async function act(kind: 'review' | 'photo', id: number, action: Action) {
    setBusy(`${kind}-${id}`);
    try {
      await api('/api/admin/reports', 'POST', { kind, id, action });
      toast({ title: action === 'remove' ? 'Removed' : 'Reports cleared', status: 'success', duration: 2500, position: 'top' });
    } catch (e) {
      toast({ title: (e as Error).message, status: 'error', duration: 4000, position: 'top' });
    }
    await load();
    setBusy(null);
  }

  return (
    <>
      <Head>
        <title>Reports · Places nearby</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
      </Head>
      <PageShell>
        {status === 'loading' && <Spinner color="primary" alignSelf="center" />}
        {/* The API refuses everyone else too: this only decides what to draw. */}
        {status !== 'loading' && !admin && <Text>Page not found.</Text>}

        {admin && (
          <>
            <Text as="h1" fontSize="2xl" fontWeight={800}>Reports</Text>
            {error && (
              <Flex gap={2} align="center">
                <Text color="muted" fontSize="sm">{error}</Text>
                <Button size="xs" onClick={load}>Try again</Button>
              </Flex>
            )}
            {!data && !error && <Spinner color="primary" />}
            {data && !data.reviews.length && !data.photos.length && <Text color="muted">Nothing has been reported.</Text>}

            {data?.photos.map((p) => (
              <Reported key={`photo-${p.id}`} item={p} busy={busy === `photo-${p.id}`} onAct={(a) => act('photo', p.id, a)}>
                <Link href={p.url} isExternal display="inline-block">
                  <Box as="img" src={p.thumbUrl} alt="Reported photo. Opens the full photo." maxW="160px" rounded="lg" />
                </Link>
              </Reported>
            ))}

            {data?.reviews.map((r) => (
              <Reported key={`review-${r.id}`} item={r} busy={busy === `review-${r.id}`} onAct={(a) => act('review', r.id, a)}>
                <Stars value={r.rating} />
                <Text fontSize="sm" whiteSpace="pre-wrap" wordBreak="break-word" dir="auto">
                  {r.body || '(No text.)'}
                </Text>
                <Text fontSize="xs" color="muted">Removing a review also removes its photos.</Text>
              </Reported>
            ))}

            <Cleanup />
          </>
        )}
      </PageShell>
    </>
  );
}
