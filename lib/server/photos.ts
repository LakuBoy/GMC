// Review photos: clean the image, then keep it in Vercel Blob.
import { del, list, put, type ListBlobResult } from '@vercel/blob';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { PHOTO_EDGE, THUMB_EDGE } from '../community';
import { ApiError } from './http';

export const photosEnabled = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

// Judged by the first bytes, not by what the browser says. Anything else never reaches the image library.
export function isAllowedImage(b: Buffer | null | undefined) {
  if (!b || b.length < 12) return false;
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
  return jpeg || png || webp;
}

// Always writes a new JPEG, so location and other hidden details are left behind.
export async function cleanImage(input: Buffer) {
  if (!isAllowedImage(input)) throw new ApiError(415, 'Choose a JPEG, PNG or WebP photo');
  const render = (edge: number, quality: number) => sharp(input, { limitInputPixels: 40_000_000 })
    .rotate() // apply the camera orientation before it is removed
    .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  try {
    const [full, thumb] = await Promise.all([render(PHOTO_EDGE, 76), render(THUMB_EDGE, 70)]);
    return {
      full: full.data,
      thumb: thumb.data,
      width: full.info.width,
      height: full.info.height,
      sha256: createHash('sha256').update(full.data).digest('hex'),
    };
  } catch {
    throw new ApiError(400, 'That photo could not be read. Try a different one.');
  }
}

type Stored = PromiseFulfilledResult<{ url: string }>;

// File names are random, so they say nothing about the person or the place.
export async function storeImage({ full, thumb }: { full: Buffer; thumb: Buffer }) {
  const name = `reviews/${randomUUID()}`;
  const options = { access: 'public' as const, contentType: 'image/jpeg' };
  const results = await Promise.allSettled([
    put(`${name}.jpg`, full, options),
    put(`${name}-thumb.jpg`, thumb, options),
  ]);
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) {
    await deleteFiles(results.filter((r) => (r as Stored).value).map((r) => (r as Stored).value.url)).catch(() => {});
    throw (failed as PromiseRejectedResult).reason;
  }
  return { url: (results[0] as Stored).value.url, thumbUrl: (results[1] as Stored).value.url };
}

// Every stored review photo file.
export async function listFiles() {
  const files: ListBlobResult['blobs'] = [];
  let cursor: string | undefined;
  do {
    const page: ListBlobResult = await list({ prefix: 'reviews/', limit: 1000, cursor });
    files.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return files;
}

// Call this before deleting the rows: if it fails, nothing else should be deleted, so the person can
// try again and no public file is left behind unnoticed.
export async function deleteFiles(urls: string[]) {
  if (!urls.length) return;
  try {
    await del(urls);
  } catch (e) {
    console.error('Deleting photo files failed:', (e as Error).message);
    throw new ApiError(503, 'The photos could not be deleted just now. Please try again.');
  }
}

export const filesOf = (rows: Record<string, any>[]): string[] => rows.flatMap((r) => [r.url, r.thumb_url]);
