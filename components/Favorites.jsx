// The signed-in person's saved places and lists. They live together because every listed place is saved.
import {
  AlertDialog, AlertDialogBody, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogOverlay,
  Button, IconButton, useToast,
} from '@chakra-ui/react';
import { signIn, useSession } from 'next-auth/react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { IoHeart, IoHeartOutline } from 'react-icons/io5';
import { api } from '../lib/community-client';

const Context = createContext({ saved: [], lists: [], ids: new Set(), loading: false, toggle: () => {} });
export const useFavorites = () => useContext(Context);

export const asFavorite = (p) => ({
  placeId: p.id, name: p.name, category: p.category, kind: p.kind || null, lat: p.lat, lng: p.lng,
});

const EMPTY = { owner: null, saved: [], lists: [] };
const withSaved = (item) => (s) => (s.saved.some((f) => f.placeId === item.placeId)
  ? s : { ...s, saved: [item, ...s.saved] });
const withList = (id, change) => (s) => ({ ...s, lists: s.lists.map((l) => (l.id === id ? change(l) : l)) });
const without = (ids, placeId) => ids.filter((x) => x !== placeId);

export function FavoritesProvider({ children }) {
  const { data: session, status } = useSession();
  const userId = session?.user?.id;
  const [state, setState] = useState(EMPTY);
  const [asking, setAsking] = useState(null); // a listed place waiting for "yes, remove it"
  const keepRef = useRef(null);
  const toast = useToast();

  useEffect(() => {
    setAsking(null);
    if (!userId) { setState(EMPTY); return undefined; }
    let alive = true;
    api('/api/favorites')
      .then((b) => { if (alive) setState({ owner: userId, saved: b.favorites, lists: b.lists }); })
      .catch(() => { if (alive) setState({ ...EMPTY, owner: userId }); });
    return () => { alive = false; };
  }, [userId]);

  const fail = useCallback((e) => {
    toast({ title: e.message, status: 'error', duration: 4000, position: 'top' });
  }, [toast]);

  // Shows the change at once and puts it back if the server refuses.
  const save = useCallback(async (item) => {
    setState(withSaved(item));
    try {
      await api('/api/favorites', 'PUT', item);
    } catch (e) {
      setState((s) => ({ ...s, saved: s.saved.filter((f) => f.placeId !== item.placeId) }));
      fail(e);
    }
  }, [fail]);

  const remove = useCallback(async (item) => {
    const wasOn = new Set(state.lists.filter((l) => l.placeIds.includes(item.placeId)).map((l) => l.id));
    setState((s) => ({
      ...s,
      saved: s.saved.filter((f) => f.placeId !== item.placeId),
      lists: s.lists.map((l) => ({ ...l, placeIds: without(l.placeIds, item.placeId) })),
    }));
    try {
      await api('/api/favorites', 'DELETE', { placeId: item.placeId });
    } catch (e) {
      setState((s) => ({
        ...withSaved(item)(s),
        lists: s.lists.map((l) => (wasOn.has(l.id)
          ? { ...l, placeIds: [item.placeId, ...without(l.placeIds, item.placeId)] } : l)),
      }));
      fail(e);
    }
  }, [state.lists, fail]);

  const toggle = useCallback((place) => {
    if (!userId) { signIn(); return; }
    const item = place.placeId ? place : asFavorite(place);
    if (!state.saved.some((f) => f.placeId === item.placeId)) { save(item); return; }
    const listNames = state.lists.filter((l) => l.placeIds.includes(item.placeId)).map((l) => l.name);
    if (listNames.length) setAsking({ item, listNames });
    else remove(item);
  }, [userId, state, save, remove]);

  // The actions for lists wait for the server. They return false, after telling the visitor, if it refuses.
  const attempt = useCallback(async (task) => {
    try {
      await task();
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [fail]);

  const listActions = useMemo(() => ({
    createList: async (name) => {
      let made = null;
      await attempt(async () => {
        const { list } = await api('/api/lists', 'POST', { name });
        made = list;
        setState((s) => ({ ...s, lists: [...s.lists, list] }));
      });
      return made;
    },
    renameList: (listId, name) => attempt(async () => {
      const saved = await api('/api/lists', 'PATCH', { listId, name });
      setState(withList(listId, (l) => ({ ...l, name: saved.name })));
    }),
    deleteList: (listId) => attempt(async () => {
      await api('/api/lists', 'DELETE', { listId });
      setState((s) => ({ ...s, lists: s.lists.filter((l) => l.id !== listId) }));
    }),
    addToList: (listId, item) => attempt(async () => {
      await api('/api/lists/item', 'PUT', { listId, place: item });
      setState((s) => withList(listId, (l) => ({
        ...l, placeIds: [item.placeId, ...without(l.placeIds, item.placeId)],
      }))(withSaved(item)(s)));
    }),
    removeFromList: (listId, placeId) => attempt(async () => {
      await api('/api/lists/item', 'DELETE', { listId, placeId });
      setState(withList(listId, (l) => ({ ...l, placeIds: without(l.placeIds, placeId) })));
    }),
  }), [attempt]);

  const value = useMemo(() => ({
    saved: state.saved,
    lists: state.lists,
    ids: new Set(state.saved.map((f) => f.placeId)),
    loading: status === 'loading' || (!!userId && state.owner !== userId),
    toggle,
    ...listActions,
  }), [state, status, userId, toggle, listActions]);

  return (
    <Context.Provider value={value}>
      {children}
      <AlertDialog isOpen={!!asking} onClose={() => setAsking(null)} leastDestructiveRef={keepRef} isCentered>
        <AlertDialogOverlay>
          <AlertDialogContent mx={4} bg="surface">
            <AlertDialogHeader>Remove from saved places?</AlertDialogHeader>
            <AlertDialogBody wordBreak="break-word">
              {asking && `${asking.item.name} is on ${asking.listNames.length === 1 ? 'this list' : 'these lists'}: ${asking.listNames.join(', ')}. Removing it takes it off ${asking.listNames.length === 1 ? 'that list' : 'those lists'} too.`}
            </AlertDialogBody>
            <AlertDialogFooter gap={2}>
              <Button ref={keepRef} variant="ghost" onClick={() => setAsking(null)}>Keep it</Button>
              <Button colorScheme="red" onClick={() => { remove(asking.item); setAsking(null); }}>Remove</Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>
    </Context.Provider>
  );
}

export function SaveButton({ place, ...props }) {
  const { ids, toggle } = useFavorites();
  const on = ids.has(place.id);
  return (
    <IconButton
      aria-label={on ? `Remove ${place.name} from saved places` : `Save ${place.name}`} aria-pressed={on}
      icon={on ? <IoHeart size={20} /> : <IoHeartOutline size={20} />} variant="ghost" size="sm" rounded="full"
      onClick={(e) => { e.stopPropagation(); toggle(place); }}
      onKeyDown={(e) => e.stopPropagation()}
      {...props}
    />
  );
}
