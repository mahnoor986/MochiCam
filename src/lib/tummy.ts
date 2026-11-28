// "mochi's tummy": how full the browser storage is with photos, as a fun 0..1 meter.
import { useEffect, useState } from 'react';

import type { GalleryItem } from '@/lib/storage';

const FALLBACK_CAPACITY = 100 * 1024 * 1024;
const MAX_CAPACITY = 200 * 1024 * 1024;

/** rough bytes the photos take (data: uris are about a byte per character) */
export const bytesOf = (gallery: GalleryItem[]) =>
  gallery.reduce((n, g) => n + g.uri.length + (g.shots?.reduce((m, s) => m + s.length, 0) ?? 0), 0);

export const mb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0);

/** a comfortable amount of room, well under what the browser would really allow */
async function capacity() {
  try {
    const { quota } = (await navigator.storage?.estimate?.()) ?? {};
    if (quota) return Math.min(quota * 0.6, MAX_CAPACITY);
  } catch {
    // no estimate available
  }
  return FALLBACK_CAPACITY;
}

export function useTummy(gallery: GalleryItem[]) {
  const [cap, setCap] = useState(FALLBACK_CAPACITY);
  useEffect(() => {
    capacity().then(setCap);
  }, []);
  const bytes = bytesOf(gallery);
  return { bytes, cap, pct: Math.min(1, bytes / cap) };
}

export function tummyLine(pct: number) {
  if (pct < 0.4) return 'rumble rumble… feed me photos ♡';
  if (pct < 0.7) return 'yum! mochi is getting full';
  if (pct < 0.9) return 'so full… maybe download a backup?';
  return "can't eat another bite! download & clear some ♡";
}
