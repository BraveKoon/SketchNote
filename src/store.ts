import type { Notebook } from './model';

export interface NotebookMeta { id: string; title: string; color: string; updatedAt: number; pageCount: number; thumb?: string }

const DB = 'sketchnote';
const FULL = 'notebooks';
const META = 'meta';
const BG = 'backgrounds'; // imported document pages, written once instead of on every autosave

let dbp: Promise<IDBDatabase> | null = null;
const memory = { full: new Map<string, Notebook>(), meta: new Map<string, NotebookMeta>() };
let useMemory = typeof indexedDB === 'undefined';

function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB, 2);
      req.onupgradeneeded = () => {
        const has = req.result.objectStoreNames;
        if (!has.contains(FULL)) req.result.createObjectStore(FULL, { keyPath: 'id' });
        if (!has.contains(META)) req.result.createObjectStore(META, { keyPath: 'id' });
        if (!has.contains(BG)) req.result.createObjectStore(BG, { keyPath: ['nb', 'id'] });
      };
      req.onsuccess = () => {
        // Let a newer version in another tab upgrade instead of blocking it.
        req.result.onversionchange = () => { req.result.close(); dbp = null; };
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    }).catch((e) => { useMemory = true; dbp = null; throw e; });
  }
  return dbp!;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
}

interface BgRow { nb: string; id: string; src: string }
const bgSaved = new Set<string>(); // "<notebook>/<background>" already on disk
const bgKey = (nb: string, id: string) => `${nb}/${id}`;
const bgRange = (nb: string) => IDBKeyRange.bound([nb], [nb, []]);

export function metaOf(nb: Notebook, thumb?: string): NotebookMeta {
  return { id: nb.id, title: nb.title, color: nb.color, updatedAt: nb.updatedAt, pageCount: nb.pages.length, thumb };
}

export async function listMeta(): Promise<NotebookMeta[]> {
  let list: NotebookMeta[];
  if (useMemory) list = [...memory.meta.values()];
  else {
    try { list = await wrap((await open()).transaction(META).objectStore(META).getAll()); }
    catch { list = [...memory.meta.values()]; }
  }
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadNotebook(id: string): Promise<Notebook | null> {
  if (useMemory) return memory.full.get(id) ?? null;
  try {
    const tx = (await open()).transaction([FULL, BG]);
    const [nb, rows] = await Promise.all([
      wrap<Notebook | undefined>(tx.objectStore(FULL).get(id)),
      wrap<BgRow[]>(tx.objectStore(BG).getAll(bgRange(id))),
    ]);
    if (!nb) return null;
    const src = new Map(rows.map((r) => [r.id, r.src]));
    for (const p of nb.pages) {
      if (!p.bg) continue;
      const s = src.get(p.bg.id);
      if (s) { p.bg = { id: p.bg.id, src: s }; bgSaved.add(bgKey(id, p.bg.id)); }
    }
    return nb;
  }
  catch { return memory.full.get(id) ?? null; }
}

export async function saveNotebook(nb: Notebook, thumb?: string): Promise<void> {
  const meta = metaOf(nb, thumb);
  if (!thumb) { // keep the previous thumbnail when none was rendered this time
    const prev = (await listMeta()).find((m) => m.id === nb.id);
    meta.thumb = prev?.thumb;
  }
  if (!useMemory) {
    try {
      const db = await open();
      // put() clones what it is given. Backgrounds go to their own store, only the first time.
      const fresh = new Map<string, BgRow>();
      const pages = nb.pages.map((p) => {
        if (!p.bg) return p;
        const key = bgKey(nb.id, p.bg.id);
        if (p.bg.src && !bgSaved.has(key)) fresh.set(key, { nb: nb.id, id: p.bg.id, src: p.bg.src });
        return { ...p, bg: { id: p.bg.id, src: '' } };
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([FULL, META, BG], 'readwrite');
        tx.objectStore(FULL).put({ ...nb, pages });
        tx.objectStore(META).put(meta);
        for (const row of fresh.values()) tx.objectStore(BG).put(row);
        tx.oncomplete = () => { for (const k of fresh.keys()) bgSaved.add(k); resolve(); };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      return;
    } catch (e) {
      if (!useMemory) throw e; // real storage error (e.g. quota): let the UI tell the user
    }
  }
  memory.full.set(nb.id, JSON.parse(JSON.stringify(nb)) as Notebook);
  memory.meta.set(nb.id, meta);
}

export async function deleteNotebook(id: string): Promise<void> {
  memory.full.delete(id); memory.meta.delete(id);
  if (useMemory) return;
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([FULL, META, BG], 'readwrite');
    tx.objectStore(FULL).delete(id);
    tx.objectStore(BG).delete(bgRange(id));
    tx.objectStore(META).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Ask the browser to keep our data when storage is tight (best effort). */
export function requestPersistence(): void {
  try { void navigator.storage?.persist?.(); } catch { /* optional */ }
}
