// "mochi's tummy": how full the browser storage is with photos, as a fun 0..1 meter.
import { useEffect, useState } from 'react';

import type { GalleryItem } from '@/lib/storage';
import { FAKE_BACKEND, supabase } from '@/lib/supabase';
import { useApp } from '@/state/AppState';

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

/**
 * how full the storage is. signed in for real, this is the account's actual usage against its limit (the database
 * counts it, see public.my_storage); otherwise a rough guess from the photos in this browser.
 */
export function useTummy(gallery: GalleryItem[]) {
  const { sync } = useApp();
  const [cap, setCap] = useState(FALLBACK_CAPACITY);
  const [cloud, setCloud] = useState<{ used: number; limit: number } | null>(null);
  useEffect(() => {
    capacity().then(setCap);
  }, []);

  // ask again whenever the backup state or the number of photos changes
  const refresh = `${sync.state}:${sync.pending}:${gallery.length}`;
  useEffect(() => {
    if (FAKE_BACKEND) return;
    let alive = true;
    supabase.rpc('my_storage').then(
      ({ data }) => {
        const v = data as { used?: number; limit?: number } | null;
        if (alive && v && typeof v.used === 'number' && typeof v.limit === 'number') setCloud({ used: v.used, limit: v.limit });
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [refresh]);

  if (cloud) return { bytes: cloud.used, cap: cloud.limit, pct: Math.min(1, cloud.used / cloud.limit), cloud: true };
  const bytes = bytesOf(gallery);
  return { bytes, cap, pct: Math.min(1, bytes / cap), cloud: false };
}

export function tummyLine(pct: number) {
  if (pct < 0.4) return 'rumble rumble… feed me photos ♡';
  if (pct < 0.7) return 'yum! mochi is getting full';
  if (pct < 0.9) return 'so full… maybe download a backup?';
  return "can't eat another bite! delete some photos to make room ♡";
}
