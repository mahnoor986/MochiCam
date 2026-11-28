// download-all and multi-select: bundles gallery images into one .zip (or shares several files on phones).
import { zipSync } from 'fflate';

import { stampOf } from '@/lib/dates';
import { toBlob } from '@/lib/files';
import { saveFile } from '@/lib/share';
import type { GalleryItem } from '@/lib/storage';

const extOf = (blob: Blob) => (blob.type === 'image/gif' ? 'gif' : 'jpg');

/** items that actually have an image (a strip that was never opened doesn't yet) */
export const withImage = (items: GalleryItem[]) => items.filter((it) => it.uri);

/** zips the items and saves the .zip. returns how many images went in (0 = nothing to download) */
export async function downloadZip(items: GalleryItem[]): Promise<number> {
  const files: Record<string, Uint8Array> = {};
  for (const it of withImage(items)) {
    const blob = await toBlob(it.uri);
    files[`mochicam-${it.type}-${stampOf(it.createdAt)}-${it.id}.${extOf(blob)}`] = new Uint8Array(
      await blob.arrayBuffer(),
    );
  }
  const n = Object.keys(files).length;
  if (!n) return 0;
  // jpegs and gifs are already compressed, so just store them
  const zipped = zipSync(files, { level: 0 });
  saveFile(new Blob([new Uint8Array(zipped)], { type: 'application/zip' }), `mochicam-photos-${stampOf(Date.now())}.zip`);
  return n;
}

/** phones: the share sheet with all the files. otherwise a zip. returns how many went out */
export async function shareMany(items: GalleryItem[]): Promise<number> {
  const list = withImage(items);
  if (!list.length) return 0;
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch) {
    const files = await Promise.all(
      list.map(async (it) => {
        const blob = await toBlob(it.uri);
        return new File([blob], `mochicam-${it.type}-${it.id}.${extOf(blob)}`, { type: blob.type });
      }),
    );
    if (navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files, title: 'my mochicam photos ♡' });
        return files.length;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return files.length;
      }
    }
  }
  return downloadZip(list);
}
