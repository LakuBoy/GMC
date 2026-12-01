// Browser-side access to our own data.
import { useCallback, useEffect, useState } from 'react';
import { MAX_IDS, MAX_UPLOAD_BYTES, PHOTO_EDGE } from './community';
import type { PlaceCommunity, Summary } from './types';

// The caller names what it expects back. The server's own types are checked against the same shapes.
export async function api<T = unknown>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

// Shrinks a photo in the browser to save the visitor's data. The server cleans it again.
async function shrinkPhoto(file: File) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('That photo could not be opened. Choose a JPEG, PNG or WebP photo.');
  }
  const scale = Math.min(1, PHOTO_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff'; // transparent areas would otherwise turn black in a JPEG
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.8));
  if (!blob || blob.size > MAX_UPLOAD_BYTES) throw new Error('That photo is too large. Try a different one.');
  return blob;
}

export async function uploadPhoto(placeId: string, file: File) {
  const res = await fetch(`/api/community/photo?id=${encodeURIComponent(placeId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg' },
    body: await shrinkPhoto(file),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'The photo could not be uploaded. Please try again.');
  return data;
}

// Ratings, confirmations and facts for the places in the list. The list still works if this fails.
// Change `version` to load again after the visitor adds something.
export function useSummaries(places: { id: string }[], version = 0) {
  const [summaries, setSummaries] = useState<Record<string, Summary>>({});
  const ids = places.slice(0, MAX_IDS).map((p) => p.id).join(',');
  useEffect(() => {
    if (!ids) return undefined;
    let alive = true;
    api<{ summaries: Record<string, Summary> }>(`/api/community/summaries?ids=${encodeURIComponent(ids)}`)
      .then((b) => { if (alive) setSummaries(b.summaries); })
      .catch(() => {});
    return () => { alive = false; };
  }, [ids, version]);
  return summaries;
}

// Everything about one place. `data` is null until it arrives.
export function usePlaceCommunity(placeId: string, viewerId?: number) {
  const [state, setState] = useState<{ id: string | null; data: PlaceCommunity | null; error: string | null }>(
    { id: null, data: null, error: null },
  );
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    api<PlaceCommunity>(`/api/community/place?id=${encodeURIComponent(placeId)}`)
      .then((data) => { if (alive) setState({ id: placeId, data, error: null }); })
      .catch((e) => { if (alive) setState({ id: placeId, data: null, error: e.message }); });
    return () => { alive = false; };
  }, [placeId, viewerId, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const current = state.id === placeId; // never show the previous place's reviews
  return { data: current ? state.data : null, error: current ? state.error : null, reload };
}
