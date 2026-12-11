import type { Notebook } from './model';

export interface NotebookMeta { id: string; title: string; color: string; updatedAt: number; pageCount: number; thumb?: string }

const DB = 'sketchnote';
const FULL = 'notebooks';
const META = 'meta';

let dbp: Promise<IDBDatabase> | null = null;
const memory = { full: new Map<string, Notebook>(), meta: new Map<string, NotebookMeta>() };
let useMemory = typeof indexedDB === 'undefined';

function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(FULL, { keyPath: 'id' });
        req.result.createObjectStore(META, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch((e) => { useMemory = true; dbp = null; throw e; });
  }
  return dbp!;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
}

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
  try { return (await wrap((await open()).transaction(FULL).objectStore(FULL).get(id))) ?? null; }
  catch { return memory.full.get(id) ?? null; }
}

export async function saveNotebook(nb: Notebook, thumb?: string): Promise<void> {
  const meta = metaOf(nb, thumb);
  if (!thumb) { // keep the previous thumbnail when none was rendered this time
    const prev = (await listMeta()).find((m) => m.id === nb.id);
    meta.thumb = prev?.thumb;
  }
  const snapshot = JSON.parse(JSON.stringify(nb)) as Notebook;
  if (!useMemory) {
    try {
      const db = await open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([FULL, META], 'readwrite');
        tx.objectStore(FULL).put(snapshot);
        tx.objectStore(META).put(meta);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      return;
    } catch (e) {
      if (!useMemory) throw e; // real storage error (e.g. quota): let the UI tell the user
    }
  }
  memory.full.set(nb.id, snapshot);
  memory.meta.set(nb.id, meta);
}

export async function deleteNotebook(id: string): Promise<void> {
  memory.full.delete(id); memory.meta.delete(id);
  if (useMemory) return;
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([FULL, META], 'readwrite');
    tx.objectStore(FULL).delete(id);
    tx.objectStore(META).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Ask the browser to keep our data when storage is tight (best effort). */
export function requestPersistence(): void {
  try { void navigator.storage?.persist?.(); } catch { /* optional */ }
}
