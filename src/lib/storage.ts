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

const KEY = {
  name: 'mochicam:name',
  firstLaunch: 'mochicam:firstLaunch',
  mode: 'mochicam:mode',
  timer: 'mochicam:timer',
  sound: 'mochicam:sound',
  gallery: 'mochicam:gallery',
} as const;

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

export async function loadAll(): Promise<Stored> {
  let rows: Record<string, string | undefined> = {};
  try {
    rows = await getMany(Object.values(KEY));
  } catch {
    // storage blocked (some private modes): run with an empty gallery rather than not at all
  }
  let gallery: GalleryItem[] = [];
  try {
    gallery = JSON.parse(rows[KEY.gallery] ?? '[]');
  } catch {
    // a broken index should never brick the app; start fresh
  }
  return {
    name: rows[KEY.name] ?? '',
    firstLaunch: rows[KEY.firstLaunch] !== 'false',
    mode: BOOTH_MODES.find((m) => m === rows[KEY.mode]) ?? 'single',
    timer: [0, 3, 5, 10].includes(Number(rows[KEY.timer])) && rows[KEY.timer] !== undefined ? Number(rows[KEY.timer]) : 3,
    sound: rows[KEY.sound] !== 'false',
    gallery,
  };
}

export const saveName = (name: string) =>
  setMany([
    [KEY.name, name],
    [KEY.firstLaunch, 'false'],
  ]);

export const saveMode = (mode: BoothMode) => setMany([[KEY.mode, mode]]);

export const saveTimer = (timer: number) => setMany([[KEY.timer, String(timer)]]);

export const saveSound = (sound: boolean) => setMany([[KEY.sound, String(sound)]]);

export const saveGallery = (items: GalleryItem[]) => setMany([[KEY.gallery, JSON.stringify(items)]]);
