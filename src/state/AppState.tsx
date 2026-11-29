// everything the booth remembers for the signed-in person: name, settings and the gallery. it's kept per account in the
// browser (so shared browsers stay private) and copied to their Supabase account in the background (see lib/cloud).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { DELETE_DELAY_MS, syncOnce, type SyncStatus } from '@/lib/cloud';
import { setSoundOn } from '@/lib/sound';
import {
  countLegacy,
  dismissLegacy,
  loadAll,
  loadSyncState,
  saveGallery,
  saveMode,
  saveName,
  saveSound,
  saveSyncState,
  saveTimer,
  takeLegacy,
  type BoothMode,
  type GalleryItem,
  type Stored,
  type SyncState,
} from '@/lib/storage';
import { FAKE_BACKEND } from '@/lib/supabase';

type AppState = Stored & {
  ready: boolean;
  /** the signed-in account's id (null when signed out) */
  uid: string | null;
  setName: (name: string) => void;
  setMode: (mode: BoothMode) => void;
  setTimer: (seconds: number) => void;
  setSound: (on: boolean) => void;
  /** newest first */
  addItem: (item: GalleryItem) => void;
  updateItem: (id: string, patch: Partial<GalleryItem>) => void;
  removeItem: (id: string) => void;
  /** delete several at once; returns what was removed so it can be undone */
  removeItems: (ids: string[]) => GalleryItem[];
  /** put deleted items back (keeps newest-first order) */
  restoreItems: (items: GalleryItem[]) => void;
  toggleFavorite: (id: string) => void;
  clearGallery: () => void;
  /** cloud backup progress */
  sync: SyncStatus;
  syncNow: () => void;
  /** photos from before accounts that are still in this browser, waiting for "add them to my account" */
  legacyCount: number;
  importLegacy: () => Promise<number>;
  dismissLegacy: () => void;
};

const Ctx = createContext<AppState | null>(null);

/** the name is always shown trimmed + lowercase */
export const displayName = (s: string) => s.trim().toLowerCase();

const EMPTY: Stored = { name: '', firstLaunch: true, mode: 'single', timer: 3, sound: true, gallery: [] };
const newestFirst = (a: GalleryItem, b: GalleryItem) => b.createdAt - a.createdAt;
const EMPTY_SYNC: SyncState = { done: {}, pendingDeletes: [] };

type Props = {
  /** null while signed out */
  user: { id: string } | null;
  /** the name they signed up with, used until they pick another */
  defaultName?: string;
  children: ReactNode;
};

export function AppStateProvider({ user, defaultName = '', children }: Props) {
  const uid = user?.id ?? null;
  // signed out there's nothing to load; the provider is remounted (see the key in _layout) whenever the account changes
  const [ready, setReady] = useState(!uid);
  const [data, setData] = useState<Stored>(EMPTY);
  const [sync, setSync] = useState<SyncStatus>({ state: 'off', pending: 0 });
  const [legacyCount, setLegacyCount] = useState(0);

  const uidRef = useRef(uid);
  const galleryRef = useRef(data.gallery);
  const syncRef = useRef<SyncState>(EMPTY_SYNC);
  const loadedFor = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const busy = useRef(false);
  const rerun = useRef(false);
  // the newest sync status, set the moment it's reported (state would lag a render behind)
  const statusRef = useRef<SyncStatus>(sync);
  useEffect(() => {
    uidRef.current = uid;
    galleryRef.current = data.gallery;
  });

  // load this account's data whenever the signed-in person changes
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    Promise.all([loadAll(uid), loadSyncState(uid), countLegacy(uid)])
      .then(([d, s, legacy]) => {
        if (!alive) return;
        setData({ ...d, name: d.name || displayName(defaultName) });
        setSoundOn(d.sound);
        syncRef.current = s;
        setLegacyCount(legacy);
        loadedFor.current = uid;
      })
      .catch(() => {}) // fall back to first-launch defaults
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
    // defaultName only matters for the first load of an account
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  // keep the gallery on disk in step with memory (only once this account's own data has been loaded)
  useEffect(() => {
    if (ready && uid && loadedFor.current === uid) saveGallery(uid, data.gallery);
  }, [ready, uid, data.gallery]);

  const persistSync = useCallback(() => {
    if (uidRef.current) saveSyncState(uidRef.current, syncRef.current).catch(() => {});
  }, []);

  // ---- settings
  const setName = useCallback((raw: string) => {
    const name = displayName(raw);
    setData((d) => ({ ...d, name, firstLaunch: false }));
    if (uidRef.current) saveName(uidRef.current, name);
  }, []);

  const setMode = useCallback((mode: BoothMode) => {
    setData((d) => ({ ...d, mode }));
    if (uidRef.current) saveMode(uidRef.current, mode);
  }, []);

  const setTimer = useCallback((timer: number) => {
    setData((d) => ({ ...d, timer }));
    if (uidRef.current) saveTimer(uidRef.current, timer);
  }, []);

  const setSound = useCallback((sound: boolean) => {
    setData((d) => ({ ...d, sound }));
    setSoundOn(sound);
    if (uidRef.current) saveSound(uidRef.current, sound);
  }, []);

  // ---- gallery
  const addItem = useCallback((item: GalleryItem) => {
    setData((d) => ({ ...d, gallery: [{ ...item, updatedAt: item.updatedAt ?? Date.now() }, ...d.gallery] }));
  }, []);

  const updateItem = useCallback((id: string, patch: Partial<GalleryItem>) => {
    setData((d) => ({
      ...d,
      gallery: d.gallery.map((g) => (g.id === id ? { ...g, ...patch, updatedAt: Date.now() } : g)),
    }));
  }, []);

  /** deletes are sent to the account a little later, so undo can still cancel them */
  const queueDeletes = useCallback(
    (ids: string[]) => {
      const at = Date.now();
      const known = new Set(syncRef.current.pendingDeletes.map((d) => d.id));
      syncRef.current = {
        ...syncRef.current,
        pendingDeletes: [...syncRef.current.pendingDeletes, ...ids.filter((id) => !known.has(id)).map((id) => ({ id, at }))],
      };
      persistSync();
    },
    [persistSync],
  );

  const removeItem = useCallback(
    (id: string) => {
      queueDeletes([id]);
      setData((d) => ({ ...d, gallery: d.gallery.filter((g) => g.id !== id) }));
    },
    [queueDeletes],
  );

  const removeItems = useCallback(
    (ids: string[]) => {
      const gone = galleryRef.current.filter((g) => ids.includes(g.id));
      queueDeletes(gone.map((g) => g.id));
      setData((d) => ({ ...d, gallery: d.gallery.filter((g) => !ids.includes(g.id)) }));
      return gone;
    },
    [queueDeletes],
  );

  const restoreItems = useCallback(
    (items: GalleryItem[]) => {
      const back = new Set(items.map((i) => i.id));
      syncRef.current = { ...syncRef.current, pendingDeletes: syncRef.current.pendingDeletes.filter((d) => !back.has(d.id)) };
      persistSync();
      setData((d) => ({ ...d, gallery: [...items, ...d.gallery].sort(newestFirst) }));
    },
    [persistSync],
  );

  const toggleFavorite = useCallback((id: string) => {
    setData((d) => ({
      ...d,
      gallery: d.gallery.map((g) => (g.id === id ? { ...g, favorite: !g.favorite, updatedAt: Date.now() } : g)),
    }));
  }, []);

  const clearGallery = useCallback(() => {
    queueDeletes(galleryRef.current.map((g) => g.id));
    setData((d) => ({ ...d, gallery: [] }));
  }, [queueDeletes]);

  // ---- cloud backup
  const scheduleSync = useCallback((delay: number) => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => runSyncRef.current(), delay);
  }, []);

  const runSyncRef = useRef<() => void>(() => {});
  const runSync = useCallback(async () => {
    const id = uidRef.current;
    if (!id || FAKE_BACKEND || loadedFor.current !== id) return;
    if (busy.current) {
      rerun.current = true;
      return;
    }
    busy.current = true;
    try {
      await syncOnce({
        uid: id,
        getGallery: () => galleryRef.current,
        getState: () => syncRef.current,
        saveState: (s) => {
          syncRef.current = s;
          persistSync();
        },
        addPulled: (items) =>
          setData((d) => ({
            ...d,
            gallery: [...items, ...d.gallery.filter((g) => !items.some((i) => i.id === g.id))].sort(newestFirst),
          })),
        replacePulled: (item) => setData((d) => ({ ...d, gallery: d.gallery.map((g) => (g.id === item.id ? item : g)) })),
        onStatus: (s) => {
          statusRef.current = s;
          setSync(s);
        },
      });
    } finally {
      busy.current = false;
      if (rerun.current) {
        rerun.current = false;
        scheduleSync(500);
      } else if (statusRef.current.state === 'error') {
        // try again in a bit (offline, or the cloud was busy), unless the account is simply full: that only changes
        // when photos are deleted, which triggers a new sync by itself
        if (statusRef.current.reason !== 'limit') scheduleSync(30_000);
      } else if (syncRef.current.pendingDeletes.length) {
        scheduleSync(DELETE_DELAY_MS + 500); // deletes wait a few seconds so undo works
      }
    }
  }, [persistSync, scheduleSync]);
  useEffect(() => {
    runSyncRef.current = runSync;
  }, [runSync]);

  // sync soon after the gallery changes, when the account loads, and whenever the tab comes back or the net returns
  useEffect(() => {
    if (!ready || !uid || FAKE_BACKEND) return;
    scheduleSync(2500);
    return () => clearTimeout(timerRef.current);
  }, [ready, uid, data.gallery, scheduleSync]);

  useEffect(() => {
    if (!uid || FAKE_BACKEND) return;
    const wake = () => {
      if (document.visibilityState !== 'hidden') scheduleSync(300);
    };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [uid, scheduleSync]);

  const syncNow = useCallback(() => scheduleSync(0), [scheduleSync]);

  // ---- photos from before accounts
  const importLegacy = useCallback(async () => {
    const id = uidRef.current;
    if (!id) return 0;
    const old = await takeLegacy(id);
    const have = new Set(galleryRef.current.map((g) => g.id));
    const fresh = old.filter((o) => !have.has(o.id)).map((o) => ({ ...o, updatedAt: Date.now() }));
    setData((d) => ({ ...d, gallery: [...fresh, ...d.gallery].sort(newestFirst) }));
    setLegacyCount(0);
    return fresh.length;
  }, []);

  const dismissOld = useCallback(() => {
    if (uidRef.current) dismissLegacy(uidRef.current).catch(() => {});
    setLegacyCount(0);
  }, []);

  const value = useMemo(
    () => ({
      ...data,
      ready,
      uid,
      setName,
      setMode,
      setTimer,
      setSound,
      addItem,
      updateItem,
      removeItem,
      removeItems,
      restoreItems,
      toggleFavorite,
      clearGallery,
      sync: FAKE_BACKEND ? ({ state: 'off', pending: 0 } as SyncStatus) : sync,
      syncNow,
      legacyCount,
      importLegacy,
      dismissLegacy: dismissOld,
    }),
    [
      data,
      ready,
      uid,
      setName,
      setMode,
      setTimer,
      setSound,
      addItem,
      updateItem,
      removeItem,
      removeItems,
      restoreItems,
      toggleFavorite,
      clearGallery,
      sync,
      syncNow,
      legacyCount,
      importLegacy,
      dismissOld,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppStateProvider');
  return v;
}
