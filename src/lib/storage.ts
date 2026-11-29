// everything mochicam keeps between visits lives in the browser's IndexedDB (photos are data: uris,
// which would overflow localStorage's ~5MB quickly).

/** single photo · 4-cut strip · 2×2 grid collage · wide 4-across strip · burst gif */
export type BoothMode = 'single' | 'four' | 'grid' | 'wide' | 'burst';
export const BOOTH_MODES: BoothMode[] = ['single', 'four', 'grid', 'wide', 'burst'];

export type GalleryItem = {
  id: string;
  type: 'photo' | 'strip';
  /** jpeg data: uri ('' for a strip that hasn't been exported yet) */
  uri: string;
  filter: string;
  /** animal face filter that was on when it was taken (lib/faces), if any */
  face?: string;
  frame: string | null;
  caption: string;
  showDate: boolean;
  showCaption: boolean;
  createdAt: number;
  /** last time anything about it changed (ms); decides which copy wins when syncing with the cloud */
  updatedAt?: number;
  /** hearted in the gallery */
  favorite?: boolean;
  /** strips only: the 4 baked shots, kept so the strip can be re-exported with another frame */
  shots?: string[];
};

/** image to use for small thumbnails: a strip shows its first shot */
export const thumbOf = (item: GalleryItem) => (item.type === 'strip' ? (item.shots?.[0] ?? item.uri) : item.uri);

export type Stored = {
  name: string;
  firstLaunch: boolean;
  mode: BoothMode;
  /** seconds the booth counts down by default (0 = off) */
  timer: number;
  /** shutter click, countdown beeps, save chime */
  sound: boolean;
  gallery: GalleryItem[];
};

const FIELDS = ['name', 'firstLaunch', 'mode', 'timer', 'sound', 'gallery'] as const;
type Field = (typeof FIELDS)[number];

/** everything is kept per account, so people who share one browser never see each other's photos */
const keyFor = (uid: string, field: string) => `mochicam:${uid}:${field}`;
/** where things were kept before accounts existed */
const legacyKey = (field: Field) => `mochicam:${field}`;

const DB = 'mochicam';
const STORE = 'kv';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** runs the requests in one transaction and resolves with their results */
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>[]): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const reqs = fn(tx.objectStore(STORE));
    tx.oncomplete = () => {
      db.close();
      resolve(reqs.map((r) => r.result));
    };
    tx.onerror = tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}

const getMany = async (keys: string[]) => {
  const vals = await run<unknown>('readonly', (s) => keys.map((k) => s.get(k)));
  return Object.fromEntries(keys.map((k, i) => [k, vals[i] as string | undefined]));
};

const setMany = (rows: [string, string][]) => run('readwrite', (s) => rows.map(([k, v]) => s.put(v, k))).then(() => {});

const deleteMany = (keys: string[]) => run('readwrite', (s) => keys.map((k) => s.delete(k))).then(() => {});

export async function loadAll(uid: string): Promise<Stored> {
  let rows: Record<string, string | undefined> = {};
  try {
    rows = await getMany(FIELDS.map((f) => keyFor(uid, f)));
  } catch {
    // storage blocked (some private modes): run with an empty gallery rather than not at all
  }
  const get = (f: Field) => rows[keyFor(uid, f)];
  let gallery: GalleryItem[] = [];
  try {
    gallery = JSON.parse(get('gallery') ?? '[]');
  } catch {
    // a broken index should never brick the app; start fresh
  }
  return {
    name: get('name') ?? '',
    firstLaunch: get('firstLaunch') !== 'false',
    mode: BOOTH_MODES.find((m) => m === get('mode')) ?? 'single',
    timer: [0, 3, 5, 10].includes(Number(get('timer'))) && get('timer') !== undefined ? Number(get('timer')) : 3,
    sound: get('sound') !== 'false',
    gallery,
  };
}

export const saveName = (uid: string, name: string) =>
  setMany([
    [keyFor(uid, 'name'), name],
    [keyFor(uid, 'firstLaunch'), 'false'],
  ]);

export const saveMode = (uid: string, mode: BoothMode) => setMany([[keyFor(uid, 'mode'), mode]]);

export const saveTimer = (uid: string, timer: number) => setMany([[keyFor(uid, 'timer'), String(timer)]]);

export const saveSound = (uid: string, sound: boolean) => setMany([[keyFor(uid, 'sound'), String(sound)]]);

export const saveGallery = (uid: string, items: GalleryItem[]) =>
  setMany([[keyFor(uid, 'gallery'), JSON.stringify(items)]]);

// ---- photos from before accounts existed -----------------------------------------------------------------------
// they stay where they are until the person says "add them to my account", so a friend signing in first on someone
// else's browser never takes (or uploads) photos that aren't theirs.

/** how many photos from before accounts are still sitting in this browser (0 if none, or once dismissed) */
export async function countLegacy(uid: string): Promise<number> {
  try {
    const rows = await getMany([legacyKey('gallery'), keyFor(uid, 'legacyDismissed')]);
    if (rows[keyFor(uid, 'legacyDismissed')]) return 0;
    const list = JSON.parse(rows[legacyKey('gallery')] ?? '[]');
    return Array.isArray(list) ? list.length : 0;
  } catch {
    return 0;
  }
}

/** moves the old photos into this account's gallery and clears the old copy; returns them so they can be shown now */
export async function takeLegacy(uid: string): Promise<GalleryItem[]> {
  const rows = await getMany([legacyKey('gallery')]);
  let list: GalleryItem[] = [];
  try {
    list = JSON.parse(rows[legacyKey('gallery')] ?? '[]');
  } catch {
    // unreadable: nothing to take
  }
  await deleteMany([legacyKey('gallery')]);
  return Array.isArray(list) ? list : [];
}

export const dismissLegacy = (uid: string) => setMany([[keyFor(uid, 'legacyDismissed'), '1']]);

// ---- cloud sync bookkeeping ------------------------------------------------------------------------------------

/** what has already been sent to the cloud for each item, and deletes still waiting to be sent */
export type SyncState = {
  done: Record<string, { at: number; sig: string }>;
  pendingDeletes: { id: string; at: number }[];
};

export async function loadSyncState(uid: string): Promise<SyncState> {
  try {
    const rows = await getMany([keyFor(uid, 'sync')]);
    const parsed = JSON.parse(rows[keyFor(uid, 'sync')] ?? 'null');
    if (parsed && typeof parsed === 'object') return { done: parsed.done ?? {}, pendingDeletes: parsed.pendingDeletes ?? [] };
  } catch {
    // start clean
  }
  return { done: {}, pendingDeletes: [] };
}

export const saveSyncState = (uid: string, state: SyncState) =>
  setMany([[keyFor(uid, 'sync'), JSON.stringify(state)]]);
