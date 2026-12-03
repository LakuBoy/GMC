// The "Ask" box above the list, and the state behind it. The state lives in the page, so it survives
// opening a place and coming back.
import { Box, Button, Flex, Input, Spinner, Tag, TagCloseButton, TagLabel, Text } from '@chakra-ui/react';
import NextLink from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { IoCalendarOutline, IoSparklesOutline } from 'react-icons/io5';
import { MAX_QUESTION, NEEDS, type AskFilters } from '../lib/ask';
import { api } from '../lib/community-client';

interface Answer {
  filters: AskFilters;
  center: [number, number] | null;
}

export function useAsk(onAnswer: (answer: Answer) => void) {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const current = useRef<AbortController | null>(null);

  useEffect(() => {
    api<{ enabled: boolean }>('/api/ask').then((b) => setEnabled(b.enabled)).catch(() => {});
    return () => current.current?.abort();
  }, []);

  // Also ignores an answer that is still on its way.
  const cancel = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setBusy(false);
  }, []);

  const clear = useCallback(() => {
    cancel();
    setAnswer(null);
    setError(null);
  }, [cancel]);

  async function submit() {
    cancel();
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: text }),
        signal: controller.signal,
      });
      const body = await res.json().catch(() => ({}));
      if (current.current !== controller) return;
      if (!res.ok) throw new Error(body.error || 'Ask could not answer. Try again.');
      setAnswer(body);
      onAnswer(body);
    } catch (e) {
      if (current.current === controller) setError((e as Error).message);
    } finally {
      if (current.current === controller) setBusy(false);
    }
  }

  const change = (part: Partial<AskFilters>) => setAnswer((a) => a && { ...a, filters: { ...a.filters, ...part } });

  return { enabled, open, setOpen, text, setText, busy, error, answer, submit, cancel, clear, change };
}

export function AskBar({ ask }: { ask: ReturnType<typeof useAsk> }) {
  const { enabled, open, setOpen, text, setText, busy, error, answer, submit, cancel, clear, change } = ask;
  if (!enabled) return null;
  const f = answer?.filters;

  if (!open && !answer && !busy) {
    return (
      <Flex px={3} pt={2} gap={2}>
        <Button size="sm" flex={1} variant="outline" borderColor="line" leftIcon={<IoSparklesOutline />} onClick={() => setOpen(true)}>
          Ask for what you want
        </Button>
        <Button as={NextLink} href="/plan" size="sm" flexShrink={0} variant="outline" borderColor="line" leftIcon={<IoCalendarOutline />}>
          Plan a trip
        </Button>
      </Flex>
    );
  }

  const parts = f ? [
    ...(f.openNow ? [{ key: 'open', label: 'Open now', remove: () => change({ openNow: false }) }] : []),
    ...f.needs.map((id) => ({
      key: id, label: NEEDS.find((n) => n.id === id)!.label, remove: () => change({ needs: f.needs.filter((x) => x !== id) }),
    })),
    ...(f.cuisine ? [{ key: 'cuisine', label: `${f.cuisine} food`, remove: () => change({ cuisine: null }) }] : []),
    ...(f.maxPriceUGX
      ? [{ key: 'price', label: `Up to UGX ${f.maxPriceUGX.toLocaleString('en-US')}`, remove: () => change({ maxPriceUGX: null }) }]
      : []),
  ] : [];

  function send(e: FormEvent) {
    e.preventDefault();
    if (text.trim().length >= 3) submit();
  }

  return (
    <Box px={3} pt={2} flexShrink={0}>
      <Flex as="form" onSubmit={send} gap={2}>
        <Input
          size="sm" rounded="pill" bg="surface" borderColor="line" value={text} maxLength={MAX_QUESTION}
          onChange={(e) => setText(e.target.value)} aria-label="Ask for what you want"
          placeholder="e.g. vegetarian dinner in Ntinda, open now" autoFocus={!answer}
        />
        <Button type="submit" size="sm" flexShrink={0} isDisabled={busy || text.trim().length < 3}>Ask</Button>
        <Button size="sm" flexShrink={0} variant="ghost" onClick={() => { clear(); setText(''); setOpen(false); }}>
          Close
        </Button>
      </Flex>

      <Box role="status" fontSize="sm">
        {busy && (
          <Flex align="center" gap={2} mt={2}>
            <Spinner size="sm" color="primary" />
            <Text flex={1}>Working it out. This can take a minute or more.</Text>
            <Button size="xs" variant="ghost" onClick={cancel}>Cancel</Button>
          </Flex>
        )}
        {error && !busy && <Text mt={2} color="red.600" _dark={{ color: 'red.300' }}>{error}</Text>}
        {answer && f && !busy && (
          <Box mt={2}>
            <Text>
              Looking for {f.category}
              {f.area && (answer.center ? ` near ${f.area}` : `. “${f.area}” was not found, so this is the area on the map`)}.
            </Text>
            {parts.length > 0 && (
              <Flex gap={2} wrap="wrap" mt={1}>
                {parts.map((p) => (
                  <Tag key={p.key} rounded="pill" colorScheme="brand">
                    <TagLabel textTransform="capitalize">{p.label}</TagLabel>
                    <TagCloseButton aria-label={`Remove ${p.label}`} onClick={p.remove} />
                  </Tag>
                ))}
              </Flex>
            )}
            {f.cannotCheck.length > 0 && (
              <Text color="muted" mt={1} dir="auto">We cannot check: {f.cannotCheck.join(', ')}.</Text>
            )}
            <Text color="faint" fontSize="xs" mt={1}>AI read your request and can get it wrong. Remove anything you did not ask for.</Text>
          </Box>
        )}
      </Box>
    </Box>
  );
}
