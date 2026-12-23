// Data model. Items are treated as immutable: edits create new objects, so history
// snapshots can share references cheaply.

export const PAGE_W = 820;
export const PAGE_H = 1160;

export type PenKind = 'pen' | 'pencil' | 'marker' | 'highlighter';
export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse';
export type Template = 'blank' | 'lined' | 'grid' | 'dot' | 'cornell';

export interface Stroke { t: 'stroke'; id: string; kind: PenKind; color: string; size: number; pts: number[] } // x,y,pressure triplets
export interface ShapeItem { t: 'shape'; id: string; kind: ShapeKind; color: string; size: number; x1: number; y1: number; x2: number; y2: number }
export interface TextItem { t: 'text'; id: string; x: number; y: number; text: string; size: number; color: string }
export interface ImageItem { t: 'image'; id: string; x: number; y: number; w: number; h: number; src: string }
export type Item = Stroke | ShapeItem | TextItem | ImageItem;

/** A locked full-page picture under the ink (an imported document page). Never edited, so it is stored once by id. */
export interface PageBg { id: string; src: string }
export interface Page { id: string; template: Template; items: Item[]; bg?: PageBg }
export interface Notebook {
  v: 1;
  id: string;
  title: string;
  color: string; // cover accent
  createdAt: number;
  updatedAt: number;
  pages: Page[];
}

export const COVER_COLORS = ['#D97757', '#C2410C', '#B45309', '#65A30D', '#0F766E', '#2563EB', '#7C3AED', '#BE185D', '#44403C'];

let counter = 0;
export function uid(): string {
  counter = (counter + 1) % 1e6;
  return Date.now().toString(36) + counter.toString(36) + Math.random().toString(36).slice(2, 7);
}

export function newPage(template: Template = 'lined'): Page {
  return { id: uid(), template, items: [] };
}

export function newNotebook(title: string, template: Template = 'lined', color = COVER_COLORS[0]): Notebook {
  const now = Date.now();
  return { v: 1, id: uid(), title, color, createdAt: now, updatedAt: now, pages: [newPage(template)] };
}

const TEMPLATES: Template[] = ['blank', 'lined', 'grid', 'dot', 'cornell'];

/** Validates untrusted JSON (imported .sketchnote files) and returns a clean notebook, or null. */
export function parseNotebook(raw: unknown): Notebook | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || !Array.isArray(r.pages) || r.pages.length === 0) return null;
  const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const str = (x: unknown) => (typeof x === 'string' ? x : null);
  const pages: Page[] = [];
  for (const p of r.pages as unknown[]) {
    if (!p || typeof p !== 'object') return null;
    const pp = p as Record<string, unknown>;
    const items: Item[] = [];
    if (!Array.isArray(pp.items)) return null;
    for (const it of pp.items as unknown[]) {
      const i = it as Record<string, unknown>;
      if (!i || typeof i !== 'object') continue;
      const id = str(i.id) ?? uid();
      if (i.t === 'stroke' && Array.isArray(i.pts) && i.pts.length >= 3 && i.pts.every((n) => num(n) !== null)) {
        const kind = (['pen', 'pencil', 'marker', 'highlighter'] as const).find((k) => k === i.kind) ?? 'pen';
        items.push({ t: 'stroke', id, kind, color: safeColor(i.color), size: clamp(num(i.size) ?? 3, 0.5, 80), pts: (i.pts as number[]).slice(0, Math.floor(i.pts.length / 3) * 3) });
      } else if (i.t === 'shape') {
        const kind = (['line', 'arrow', 'rect', 'ellipse'] as const).find((k) => k === i.kind);
        const [x1, y1, x2, y2] = [num(i.x1), num(i.y1), num(i.x2), num(i.y2)];
        if (kind && x1 !== null && y1 !== null && x2 !== null && y2 !== null) items.push({ t: 'shape', id, kind, color: safeColor(i.color), size: clamp(num(i.size) ?? 3, 0.5, 80), x1, y1, x2, y2 });
      } else if (i.t === 'text') {
        const [x, y] = [num(i.x), num(i.y)];
        if (x !== null && y !== null && typeof i.text === 'string') items.push({ t: 'text', id, x, y, text: i.text.slice(0, 5000), size: clamp(num(i.size) ?? 24, 6, 300), color: safeColor(i.color) });
      } else if (i.t === 'image') {
        const [x, y, w, h] = [num(i.x), num(i.y), num(i.w), num(i.h)];
        if (x !== null && y !== null && w !== null && h !== null && w > 0 && h > 0 && isImageData(i.src)) items.push({ t: 'image', id, x, y, w, h, src: i.src });
      }
    }
    const template = TEMPLATES.find((t) => t === pp.template) ?? 'blank';
    const page: Page = { id: str(pp.id) ?? uid(), template, items };
    const bg = pp.bg as Record<string, unknown> | undefined;
    if (bg && typeof bg === 'object' && isImageData(bg.src)) page.bg = { id: str(bg.id) ?? uid(), src: bg.src };
    pages.push(page);
  }
  const now = Date.now();
  return {
    v: 1,
    id: str(r.id) ?? uid(),
    title: (str(r.title) ?? '가져온 노트').slice(0, 200),
    color: safeColor(r.color, COVER_COLORS[0]),
    createdAt: num(r.createdAt) ?? now,
    updatedAt: num(r.updatedAt) ?? now,
    pages,
  };
}

function isImageData(s: unknown): s is string {
  return typeof s === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s);
}
function safeColor(c: unknown, fallback = '#1f1b16'): string {
  return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c : fallback;
}
export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}
