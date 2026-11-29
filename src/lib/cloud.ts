// keeps each person's gallery in step with their private Supabase account:
//   - new and changed photos are uploaded (image files go to the private "photos" bucket, details to the photos table)
//   - photos that exist in the account but not on this device are downloaded (a new phone, another browser)
//   - deleting a photo removes it from the account too, after a short delay so "undo" still works
// everything is safe to repeat: running it twice in a row does nothing the second time. the database's row level
// security means this can only ever touch the signed-in person's own rows and files.
import { toBlob } from '@/lib/files';
import type { GalleryItem, SyncState } from '@/lib/storage';
import { PHOTO_BUCKET, supabase } from '@/lib/supabase';

type Row = {
  client_id: string;
  kind: 'photo' | 'strip';
  filter: string;
  face: string | null;
  frame: string | null;
  caption: string;
  show_date: boolean;
  show_caption: boolean;
  favorite: boolean;
  taken_at: string;
  image_path: string | null;
  shot_paths: string[];
  updated_at: string;
};

const COLUMNS =
  'client_id,kind,filter,face,frame,caption,show_date,show_caption,favorite,taken_at,image_path,shot_paths,updated_at';

/** a deleted photo waits this long before it's removed from the account, so undo can bring it back */
export const DELETE_DELAY_MS = 10_000;

export type SyncStatus = {
  state: 'off' | 'idle' | 'syncing' | 'error';
  /** photos still waiting to be sent */
  pending: number;
  message?: string;
  /** why it stopped, when that needs a clear message for the person */
  reason?: 'limit';
};

export type SyncContext = {
  uid: string;
  getGallery: () => GalleryItem[];
  getState: () => SyncState;
  saveState: (s: SyncState) => void;
  /** photos that exist in the account but not here yet */
  addPulled: (items: GalleryItem[]) => void;
  /** an item that was changed on another device; keeps the cloud's timestamp so it isn't sent straight back */
  replacePulled: (item: GalleryItem) => void;
  onStatus: (s: SyncStatus) => void;
};

const bucket = () => supabase.storage.from(PHOTO_BUCKET);
const extOf = (uri: string) => (uri.startsWith('data:image/gif') ? 'gif' : 'jpg');
const stamp = (it: GalleryItem) => it.updatedAt ?? it.createdAt;

/** cheap fingerprint of the images, to tell if they changed since the last upload */
const sigOf = (it: GalleryItem) => `${it.uri.length}:${it.uri.slice(-24)}|${(it.shots ?? []).map((s) => s.length).join(',')}`;

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** the account has reached its storage limit (the database refuses new uploads) */
class StorageFull extends Error {
  constructor() {
    super('storage full');
    this.name = 'StorageFull';
  }
}

async function upload(path: string, uri: string) {
  const blob = await toBlob(uri);
  const { error } = await bucket().upload(path, blob, { upsert: true, contentType: blob.type || 'image/jpeg' });
  if (error) {
    // the "stop uploads at the limit" rule shows up as a row level security refusal (403)
    if (/row-level security/i.test(error.message) || (error as { statusCode?: string }).statusCode === '403') throw new StorageFull();
    throw error;
  }
}

async function download(path: string): Promise<string> {
  const { data, error } = await bucket().download(path);
  if (error || !data) throw error ?? new Error('download failed');
  return blobToDataUri(data);
}

async function pushItem(uid: string, it: GalleryItem, lastSig: string | undefined) {
  const sig = sigOf(it);
  const imagePath = it.uri ? `${uid}/${it.id}.${extOf(it.uri)}` : null;
  const shotPaths = (it.shots ?? []).map((_, i) => `${uid}/${it.id}-s${i + 1}.jpg`);
  if (sig !== lastSig) {
    if (imagePath) await upload(imagePath, it.uri);
    for (let i = 0; i < shotPaths.length; i++) await upload(shotPaths[i], (it.shots ?? [])[i]);
  }
  const { error } = await supabase.from('photos').upsert(
    {
      user_id: uid,
      client_id: it.id,
      kind: it.type,
      filter: it.filter,
      face: it.face ?? null,
      frame: it.frame,
      caption: it.caption,
      show_date: it.showDate,
      show_caption: it.showCaption,
      favorite: !!it.favorite,
      taken_at: new Date(it.createdAt).toISOString(),
      image_path: imagePath,
      shot_paths: shotPaths,
      updated_at: new Date(stamp(it)).toISOString(),
    },
    { onConflict: 'user_id,client_id' },
  );
  if (error) throw error;
}

async function pullRow(row: Row): Promise<GalleryItem> {
  const uri = row.image_path ? await download(row.image_path) : '';
  const shots: string[] = [];
  for (const p of row.shot_paths ?? []) shots.push(await download(p));
  return {
    id: row.client_id,
    type: row.kind,
    uri,
    filter: row.filter,
    face: row.face ?? undefined,
    frame: row.frame,
    caption: row.caption,
    showDate: row.show_date,
    showCaption: row.show_caption,
    favorite: row.favorite,
    createdAt: Date.parse(row.taken_at),
    updatedAt: Date.parse(row.updated_at),
    ...(shots.length ? { shots } : {}),
  };
}

async function deleteRemote(id: string) {
  const { data } = await supabase.from('photos').select('image_path,shot_paths').eq('client_id', id).maybeSingle();
  const paths = [...(data?.image_path ? [data.image_path] : []), ...(data?.shot_paths ?? [])];
  if (paths.length) {
    const { error } = await bucket().remove(paths);
    if (error) throw error;
  }
  const { error } = await supabase.from('photos').delete().eq('client_id', id);
  if (error) throw error;
}

/** how many local photos haven't reached the account yet */
function countPending(local: GalleryItem[], state: SyncState) {
  return local.filter((it) => !state.done[it.id] || stamp(it) > state.done[it.id].at).length + state.pendingDeletes.length;
}

export async function syncOnce(ctx: SyncContext): Promise<void> {
  const state: SyncState = JSON.parse(JSON.stringify(ctx.getState()));
  ctx.onStatus({ state: 'syncing', pending: countPending(ctx.getGallery(), state) });
  try {
    // 1. deletes that have waited long enough
    const now = Date.now();
    const waiting: SyncState['pendingDeletes'] = [];
    for (const d of state.pendingDeletes) {
      if (now - d.at < DELETE_DELAY_MS) {
        waiting.push(d);
        continue;
      }
      await deleteRemote(d.id);
      delete state.done[d.id];
    }
    state.pendingDeletes = waiting;

    // 2. what the account has
    const { data, error } = await supabase.from('photos').select(COLUMNS).order('taken_at', { ascending: false }).limit(2000);
    if (error) throw error;
    const rows = (data ?? []) as Row[];
    const remote = new Map(rows.map((r) => [r.client_id, r]));
    const waitingIds = new Set(waiting.map((d) => d.id));
    const local = ctx.getGallery();
    const localIds = new Set(local.map((i) => i.id));

    // 3. photos only the account has: bring them here
    for (const row of rows) {
      if (localIds.has(row.client_id) || waitingIds.has(row.client_id)) continue;
      const item = await pullRow(row);
      ctx.addPulled([item]);
      state.done[item.id] = { at: Date.parse(row.updated_at), sig: sigOf(item) };
    }

    // 4. photos this device has: send new and changed ones, take changes made elsewhere
    for (const it of local) {
      const row = remote.get(it.id);
      const done = state.done[it.id];
      const localAt = stamp(it);
      if (!row) {
        await pushItem(ctx.uid, it, undefined);
        state.done[it.id] = { at: localAt, sig: sigOf(it) };
      } else {
        const remoteAt = Date.parse(row.updated_at);
        const changedHere = done ? localAt > done.at : localAt > remoteAt;
        const changedThere = done ? remoteAt > done.at : remoteAt > localAt;
        if (changedHere) {
          await pushItem(ctx.uid, it, done?.sig);
          state.done[it.id] = { at: localAt, sig: sigOf(it) };
        } else if (changedThere) {
          const item = await pullRow(row);
          ctx.replacePulled(item);
          state.done[it.id] = { at: remoteAt, sig: sigOf(item) };
        } else if (!done) {
          state.done[it.id] = { at: localAt, sig: sigOf(it) };
        }
      }
    }

    ctx.saveState(state);
    ctx.onStatus({ state: 'idle', pending: countPending(ctx.getGallery(), state) });
  } catch (e) {
    ctx.saveState(state); // keep whatever got done before the problem
    const message = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : 'sync failed';
    if (!(e instanceof StorageFull)) console.warn('[mochicam] cloud sync problem', e);
    ctx.onStatus({
      state: 'error',
      pending: countPending(ctx.getGallery(), state),
      message,
      ...(e instanceof StorageFull ? { reason: 'limit' as const } : {}),
    });
  }
}

/** removes everything of this person's from the account (photos table rows and image files) */
export async function deleteAllRemote(uid: string): Promise<void> {
  const { data, error } = await supabase.from('photos').select('client_id,image_path,shot_paths');
  if (error) throw error;
  const paths = (data ?? []).flatMap((r) => [...(r.image_path ? [r.image_path] : []), ...(r.shot_paths ?? [])]);
  for (let i = 0; i < paths.length; i += 100) {
    const { error: e } = await bucket().remove(paths.slice(i, i + 100));
    if (e) throw e;
  }
  const { error: e2 } = await supabase.from('photos').delete().eq('user_id', uid);
  if (e2) throw e2;
}
