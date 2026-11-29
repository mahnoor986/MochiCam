// everything the booth remembers for the signed-in person: name, settings and the gallery. it's kept per account in the
// browser, so people who share one browser never see each other's photos.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { setSoundOn } from '@/lib/sound';
import {
  countLegacy,
  dismissLegacy,
  loadAll,
  saveGallery,
  saveMode,
  saveName,
  saveSound,
  saveTimer,
  takeLegacy,
  type BoothMode,
  type GalleryItem,
  type Stored,
} from '@/lib/storage';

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
  const [legacyCount, setLegacyCount] = useState(0);

  const uidRef = useRef(uid);
  const galleryRef = useRef(data.gallery);
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    uidRef.current = uid;
    galleryRef.current = data.gallery;
  });

  // load this account's data whenever the signed-in person changes
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    Promise.all([loadAll(uid), countLegacy(uid)])
      .then(([d, legacy]) => {
        if (!alive) return;
        setData({ ...d, name: d.name || displayName(defaultName) });
        setSoundOn(d.sound);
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

  const removeItem = useCallback((id: string) => {
    setData((d) => ({ ...d, gallery: d.gallery.filter((g) => g.id !== id) }));
  }, []);

  const removeItems = useCallback((ids: string[]) => {
    const gone = galleryRef.current.filter((g) => ids.includes(g.id));
    setData((d) => ({ ...d, gallery: d.gallery.filter((g) => !ids.includes(g.id)) }));
    return gone;
  }, []);

  const restoreItems = useCallback((items: GalleryItem[]) => {
    setData((d) => ({ ...d, gallery: [...items, ...d.gallery].sort(newestFirst) }));
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    setData((d) => ({
      ...d,
      gallery: d.gallery.map((g) => (g.id === id ? { ...g, favorite: !g.favorite, updatedAt: Date.now() } : g)),
    }));
  }, []);

  const clearGallery = useCallback(() => setData((d) => ({ ...d, gallery: [] })), []);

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
