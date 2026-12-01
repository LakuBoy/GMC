import { Box, Button, Flex, IconButton, Input, InputGroup, InputRightElement, Spinner, Text } from '@chakra-ui/react';
import { useState, type FormEvent } from 'react';
import { BiCurrentLocation, BiSearch } from 'react-icons/bi';
import AccountMenu from './AccountMenu';
import ColorModeToggle from './ColorModeToggle';
import { CATEGORY_META, CategoryIcon, Logo } from './icons';
import type { SearchResult } from '../lib/osm'; // types only, so no server code reaches the browser
import type { Category } from '../lib/types';

const TYPES: Category[] = ['restaurants', 'hotels', 'attractions'];

interface Props {
  type: Category;
  setType: (type: Category) => void;
  onPick: (result: SearchResult) => void;
  onLocate: () => void;
  locating: boolean;
  floating?: boolean;
}

export default function Header({ type, setType, onPick, onLocate, locating, floating }: Props) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResult[] | null>(null); // null: closed
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Search runs on Enter or the button, not on every key: the public geocoder allows 1 request per second.
  async function search(e: FormEvent) {
    e.preventDefault();
    if (q.trim().length < 3) { setError('Type at least 3 characters'); setResults(null); return; }
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Search failed');
      setResults(body.results);
      if (!body.results.length) setError('No place found. Try a different name.');
    } catch (err) {
      setError((err as Error).message); setResults(null);
    } finally {
      setBusy(false);
    }
  }

  function pick(r: SearchResult) {
    setResults(null); setError(null); setQ(r.name.split(',')[0]);
    onPick(r);
  }

  const chips = (
    <Flex gap={2} overflowX="auto" role="tablist" aria-label="Category" py={1} sx={{ scrollbarWidth: 'none' }}>
      {TYPES.map((id) => {
        const active = type === id;
        return (
          <Button
            key={id} role="tab" aria-selected={active} onClick={() => setType(id)}
            leftIcon={<CategoryIcon category={id} size={18} />} size="sm" flexShrink={0}
            variant={active ? 'solid' : 'outline'} bg={active ? undefined : 'surface'} borderColor="line"
            shadow={floating ? 'card' : 'none'} _hover={active ? undefined : { bg: 'subtle' }}
          >
            {CATEGORY_META[id].label}
          </Button>
        );
      })}
    </Flex>
  );

  return (
    <Box
      as="header"
      position={floating ? 'absolute' : 'relative'} top={0} left={0} right={0} zIndex={1100}
      bg={floating ? 'transparent' : 'surface'} borderBottomWidth={floating ? 0 : '1px'} borderColor="line"
      px={{ base: 3, md: 5 }} py={floating ? 3 : 3}
      pointerEvents={floating ? 'none' : 'auto'}
    >
      {/* On wide screens: one row when it fits. Otherwise the buttons move to a second row, so none is cut off. */}
      <Flex
        direction={{ base: 'column', lg: floating ? 'column' : 'row' }} gap={3} align={{ lg: floating ? 'stretch' : 'center' }}
        wrap={{ lg: floating ? 'nowrap' : 'wrap' }}
      >
        <Flex align="center" gap={2} pointerEvents="auto" display={floating ? 'none' : 'flex'}>
          <Logo />
          <Text fontWeight={800} fontSize="lg" letterSpacing="-0.02em" whiteSpace="nowrap">Places nearby</Text>
        </Flex>

        <Flex gap={2} align="center" flex={{ lg: floating ? undefined : '1 1 260px' }} maxW={{ lg: floating ? undefined : '460px' }}>
          <Box position="relative" flex={1} minW={0} pointerEvents="auto">
            <form onSubmit={search} role="search">
              <InputGroup size="lg">
                <Input
                  value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a place, e.g. Lugogo Mall"
                  aria-label="Search a place" bg="surface" rounded="pill" borderColor="line"
                  shadow={floating ? 'lift' : 'none'} pl={5} fontSize="md"
                />
                <InputRightElement width="3.2rem">
                  {busy ? <Spinner size="sm" color="primary" /> : (
                    <IconButton type="submit" aria-label="Search" icon={<BiSearch size={20} />} size="sm" variant="ghost" rounded="full" />
                  )}
                </InputRightElement>
              </InputGroup>
            </form>
            {error && (
              <Text fontSize="sm" color="red.600" _dark={{ color: 'red.300' }} bg="surface" rounded="md" px={3} py={1} mt={1} display="inline-block" shadow="card">
                {error}
              </Text>
            )}
            {results && results.length > 0 && (
              <Box
                position="absolute" top="56px" left={0} right={0} bg="surface" shadow="lift" rounded="xl"
                borderWidth="1px" borderColor="line" overflow="hidden" zIndex={1200} role="listbox"
              >
                {results.map((r, i) => (
                  <Box
                    key={i} as="button" type="button" role="option" textAlign="start" width="full" px={4} py={3} fontSize="sm"
                    _hover={{ bg: 'subtle' }} onClick={() => pick(r)} borderTopWidth={i ? '1px' : 0} borderColor="line"
                  >
                    {r.name}
                  </Box>
                ))}
              </Box>
            )}
          </Box>
          {floating && (
            <>
              <ColorModeToggle size="sm" bg="surface" shadow="card" flexShrink={0} pointerEvents="auto" />
              <AccountMenu compact bg="surface" shadow="card" pointerEvents="auto" />
            </>
          )}
        </Flex>

        <Flex gap={2} align="center" pointerEvents="auto" flex={{ lg: floating ? 1 : '1 0 auto' }} overflow="hidden">
          <Box flex={1} minW={0}>{chips}</Box>
          {!floating && (
            <>
              <Button
                onClick={onLocate} isLoading={locating} leftIcon={<BiCurrentLocation size={18} />} size="sm"
                variant="outline" borderColor="line" flexShrink={0}
              >
                Use my location
              </Button>
              <ColorModeToggle size="sm" />
              <AccountMenu />
            </>
          )}
        </Flex>
      </Flex>
    </Box>
  );
}
