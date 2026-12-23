// Where the user left off in each note. Kept apart from the note itself: turning a page is not an edit.
export interface LastPage { id: string; index: number }

const KEY = 'sketchnote.lastpage.v1';
const RECENT_DAYS = 14;
const RECENT_MAX = 12;

function read(): Record<string, LastPage> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch { return {}; }
}
function write(all: Record<string, LastPage>): void {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* only a convenience */ }
}

export function rememberPage(noteId: string, pageId: string, index: number): void {
  const all = read();
  if (all[noteId]?.id === pageId && all[noteId].index === index) return;
  all[noteId] = { id: pageId, index };
  write(all);
}
export function forgetPage(noteId: string): void {
  const all = read();
  if (noteId in all) { delete all[noteId]; write(all); }
}
/** Page numbers (0-based) to show on the library cards. */
export function lastPageIndex(noteId: string, pageCount: number): number {
  const i = Number(read()[noteId]?.index);
  return Number.isInteger(i) ? Math.max(0, Math.min(i, pageCount - 1)) : 0;
}
/** The page to reopen: the same page if it still exists, otherwise the nearest one. */
export function resumeIndex(noteId: string, pages: { id: string }[]): number {
  const last = read()[noteId];
  const at = last ? pages.findIndex((p) => p.id === last.id) : -1;
  return at >= 0 ? at : lastPageIndex(noteId, pages.length);
}

/** Notes edited lately, newest first; if nothing is that fresh, the one edited last. */
export function recentNotes<T extends { updatedAt: number }>(metas: T[], now = Date.now()): T[] {
  const sorted = [...metas].sort((a, b) => b.updatedAt - a.updatedAt);
  const fresh = sorted.filter((m) => now - m.updatedAt < RECENT_DAYS * 864e5).slice(0, RECENT_MAX);
  return fresh.length ? fresh : sorted.slice(0, 1);
}
