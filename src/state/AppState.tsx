import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import {
  loadAll,
  saveGallery,
  saveMode,
  saveName,
  saveSound,
  saveTimer,
  type BoothMode,
  type GalleryItem,
  type Stored,
} from '@/lib/storage';
import { setSoundOn } from '@/lib/sound';

type AppState = Stored & {
  ready: boolean;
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
};

const Ctx = createContext<AppState | null>(null);

/** the name is always shown trimmed + lowercase */
export const displayName = (s: string) => s.trim().toLowerCase();

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<Stored>({ name: '', firstLaunch: true, mode: 'single', timer: 3, sound: true, gallery: [] });

  useEffect(() => {
    loadAll()
      .then((d) => {
        setData(d);
        setSoundOn(d.sound);
      })
      .catch(() => {}) // fall back to first-launch defaults
      .finally(() => setReady(true));
  }, []);

  // keep the gallery index on disk in step with memory (skipped until the stored one is loaded)
  useEffect(() => {
    if (ready) saveGallery(data.gallery);
  }, [ready, data.gallery]);

  const setName = useCallback((raw: string) => {
    const name = displayName(raw);
    setData((d) => ({ ...d, name, firstLaunch: false }));
    saveName(name);
  }, []);

  const setMode = useCallback((mode: BoothMode) => {
    setData((d) => ({ ...d, mode }));
    saveMode(mode);
  }, []);

  const setTimer = useCallback((timer: number) => {
    setData((d) => ({ ...d, timer }));
    saveTimer(timer);
  }, []);

  const setSound = useCallback((sound: boolean) => {
    setData((d) => ({ ...d, sound }));
    setSoundOn(sound);
    saveSound(sound);
  }, []);

  const addItem = useCallback((item: GalleryItem) => {
    setData((d) => ({ ...d, gallery: [item, ...d.gallery] }));
  }, []);

  const updateItem = useCallback((id: string, patch: Partial<GalleryItem>) => {
    setData((d) => ({ ...d, gallery: d.gallery.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
  }, []);

  const removeItem = useCallback((id: string) => {
    setData((d) => ({ ...d, gallery: d.gallery.filter((g) => g.id !== id) }));
  }, []);

  // the latest gallery, for removeItems to read what it removed (kept in a ref so the callback stays stable)
  const galleryRef = useRef(data.gallery);
  useEffect(() => {
    galleryRef.current = data.gallery;
  }, [data.gallery]);

  const removeItems = useCallback((ids: string[]) => {
    const gone = galleryRef.current.filter((g) => ids.includes(g.id));
    setData((d) => ({ ...d, gallery: d.gallery.filter((g) => !ids.includes(g.id)) }));
    return gone;
  }, []);

  const restoreItems = useCallback((items: GalleryItem[]) => {
    setData((d) => ({ ...d, gallery: [...items, ...d.gallery].sort((a, b) => b.createdAt - a.createdAt) }));
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    setData((d) => ({ ...d, gallery: d.gallery.map((g) => (g.id === id ? { ...g, favorite: !g.favorite } : g)) }));
  }, []);

  const clearGallery = useCallback(() => setData((d) => ({ ...d, gallery: [] })), []);

  const value = useMemo(
    () => ({
      ...data,
      ready,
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
    }),
    [data, ready, setName, setMode, setTimer, setSound, addItem, updateItem, removeItem, removeItems, restoreItems, toggleFavorite, clearGallery],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppStateProvider');
  return v;
}
