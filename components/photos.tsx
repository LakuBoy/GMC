import { Box, Button, Flex, Link, Text } from '@chakra-ui/react';
import { useRef } from 'react';
import { MAX_PHOTOS } from '../lib/community';
import type { Photo } from '../lib/types';
import ReportMenu from './ReportMenu';

// Small previews load with the page. The large photo loads only when someone opens it.
interface StripProps {
  photos: Photo[];
  mine: boolean;
  author: string;
  busy: string | null;
  onRemove: (photoId: number) => void;
  onReport: (photoId: number, reason: string) => void;
}

export function PhotoStrip({ photos, mine, author, busy, onRemove, onReport }: StripProps) {
  if (!photos?.length) return null;
  return (
    <Flex gap={3} mt={2} wrap="wrap">
      {photos.map((p, i) => (
        <Flex key={p.id} direction="column" align="center" gap={1}>
          <Link href={p.url} isExternal rounded="lg" overflow="hidden" display="block">
            <Box
              as="img" src={p.thumbUrl} loading="lazy" w="88px" h="88px" objectFit="cover" bg="subtle"
              alt={`Photo ${i + 1} from ${mine ? 'your' : `${author}'s`} review. Opens the full photo.`}
            />
          </Link>
          {mine ? (
            <Button
              size="xs" variant="ghost" color="muted" isLoading={busy === `photo-${p.id}`}
              aria-label={`Remove photo ${i + 1}`} onClick={() => onRemove(p.id)}
            >
              Remove
            </Button>
          ) : (
            <ReportMenu label={`Report photo ${i + 1}`} onReport={(reason) => onReport(p.id, reason)} />
          )}
          {p.hidden && <Text fontSize="xs" color="muted" maxW="88px" textAlign="center">Hidden from others</Text>}
        </Flex>
      ))}
    </Flex>
  );
}

export function AddPhoto({ count, busy, onPick }: { count: number; busy: boolean; onPick: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  if (count >= MAX_PHOTOS) {
    return <Text fontSize="xs" color="muted" mb={3}>Your review has the most photos allowed ({MAX_PHOTOS}).</Text>;
  }
  return (
    <Box mb={3}>
      <input
        ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // so the same file can be picked again after an error
          if (file) onPick(file);
        }}
      />
      <Button size="sm" variant="outline" borderColor="line" isLoading={busy} onClick={() => input.current!.click()}>
        Add a photo ({count} of {MAX_PHOTOS})
      </Button>
      <Text fontSize="xs" color="muted" mt={1}>
        Photos are public. Only share your own, and ask before showing people. They are made smaller before sending.
      </Text>
    </Box>
  );
}
