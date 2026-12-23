import { PAGE_H, PAGE_W, clamp, newPage, uid, type Item, type Notebook, type Page, type PenKind, type ShapeKind, type Stroke, type Template } from './model';
import { drawItem, drawPage, drawShape, drawStroke, getImage } from './render';
import { hitItem, itemBounds, itemInLasso, recognizeShape, textBox, transformItem, unionBounds, type Rect } from './geometry';
import type { Settings } from './settings';

export type Tool = PenKind | 'eraser' | 'lasso' | 'shape' | 'text';
export interface ToolStyle { color: string; size: number }
export interface EditorHost {
  settings(): Settings;
  patchSettings(p: Partial<Settings>): void;
  toast(msg: string): void;
  changed(): void; // content changed → autosave
  state(): void;   // toolbar-relevant state changed
}

const SURFACE = '#EFEBE2';
const ACCENT = '#D97757';
const MIN_SCALE = 0.15, MAX_SCALE = 8;

interface Snapshot { pages: Page[]; index: number }
type Mode = 'idle' | 'draw' | 'erase' | 'lasso' | 'shape' | 'move' | 'scale' | 'pan' | 'pinch' | 'texttap';
interface Ptr { x: number; y: number; type: string }

export const DEFAULT_STYLES: Record<Tool, ToolStyle> = {
  pen: { color: '#1f1b16', size: 3 },
  pencil: { color: '#44403C', size: 3 },
  marker: { color: '#D97757', size: 6 },
  highlighter: { color: '#FACC15', size: 8 },
  eraser: { color: '#000000', size: 16 },
  lasso: { color: '#1f1b16', size: 3 },
  shape: { color: '#1f1b16', size: 3 },
  text: { color: '#1f1b16', size: 26 },
};

export class Editor {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  nb: Notebook;
  pageIndex = 0;
  tool: Tool = 'pen';
  shapeKind: ShapeKind = 'rect';
  styles: Record<Tool, ToolStyle> = JSON.parse(JSON.stringify(DEFAULT_STYLES));

  // view
  private scale = 1; private ox = 0; private oy = 0;
  private userZoomed = false;
  private dpr = 1; private cssW = 0; private cssH = 0;
  pad = { top: 64, bottom: 100, side: 16 };

  // render cache
  private cache = document.createElement('canvas');
  private cacheScale = 0; private cacheDirty = true;
  private raf = 0; private gestureUntil = 0;

  // interaction
  private mode: Mode = 'idle';
  private ptrs = new Map<number, Ptr>();
  private active: Stroke | null = null;
  private shapeStart: { x: number; y: number } | null = null;
  private shapeEnd: { x: number; y: number } | null = null;
  private lasso: number[] = [];
  private hidden = new Set<string>();
  private erasePos: { x: number; y: number } | null = null;
  private hover: { x: number; y: number } | null = null;
  private holdAnchor = { x: 0, y: 0 }; private holdSince = 0;
  private pinch = { dist: 0, cx: 0, cy: 0, scale: 1, ox: 0, oy: 0 };
  private panLast = { x: 0, y: 0 };
  private primary: number | null = null;
  private regrow = 0;
  private spaceDown = false;
  private dragStart = { x: 0, y: 0 };
  private textEl: HTMLTextAreaElement | null = null;

  // selection
  selected = new Set<string>();
  private selDx = 0; private selDy = 0; private selS = 1;

  // history
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];

  constructor(private root: HTMLElement, nb: Notebook, private host: EditorHost) {
    this.nb = nb;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'editor-canvas';
    this.canvas.tabIndex = 0;
    this.ctx = this.canvas.getContext('2d')!;
    root.appendChild(this.canvas);
    this.bind();
    this.resize();
  }

  /** The host flips this once its toolbar exists; until then state callbacks are skipped. */
  ready = false;
  private notify(): void { if (this.ready) this.host.state(); }

  get page(): Page { return this.nb.pages[this.pageIndex]; }
  get style(): ToolStyle { return this.styles[this.tool]; }
  get canUndo(): boolean { return this.undoStack.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }
  get zoomPercent(): number { return Math.round((this.scale / this.fitScale()) * 100); }

  // ---------- lifecycle ----------
  private ro?: ResizeObserver;
  private cleanups: (() => void)[] = [];
  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.closeText(true);
    this.cleanups.forEach((f) => f());
    this.canvas.remove();
  }

  private on(el: HTMLElement | Window | Document, ev: string, fn: (e: never) => void, opts?: AddEventListenerOptions): void {
    el.addEventListener(ev, fn as EventListener, opts);
    this.cleanups.push(() => el.removeEventListener(ev, fn as EventListener, opts));
  }

  private bind(): void {
    const c = this.canvas;
    this.on(c, 'pointerdown', (e: PointerEvent) => this.onDown(e));
    this.on(c, 'pointermove', (e: PointerEvent) => this.onMove(e));
    this.on(c, 'pointerup', (e: PointerEvent) => this.onUp(e));
    this.on(c, 'pointercancel', (e: PointerEvent) => this.onUp(e, true));
    this.on(c, 'pointerleave', () => { this.hover = null; this.requestDraw(); });
    this.on(c, 'wheel', (e: WheelEvent) => this.onWheel(e), { passive: false });
    this.on(c, 'contextmenu', (e: Event) => e.preventDefault());
    this.on(window, 'keydown', (e: KeyboardEvent) => this.onKey(e));
    this.on(window, 'keyup', (e: KeyboardEvent) => { if (e.code === 'Space') this.spaceDown = false; });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.root);
  }

  resize(): void {
    const r = this.root.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.cssW = r.width; this.cssH = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.canvas.style.width = r.width + 'px';
    this.canvas.style.height = r.height + 'px';
    if (!this.userZoomed) this.fit(); else this.requestDraw();
  }

  private fitScale(): number {
    const aw = Math.max(50, this.cssW - this.pad.side * 2), ah = Math.max(50, this.cssH - this.pad.top - this.pad.bottom);
    return Math.min(aw / PAGE_W, ah / PAGE_H);
  }

  fit(): void {
    this.scale = this.fitScale();
    this.ox = (this.cssW - PAGE_W * this.scale) / 2;
    this.oy = this.pad.top + (this.cssH - this.pad.top - this.pad.bottom - PAGE_H * this.scale) / 2;
    this.userZoomed = false;
    this.requestDraw();
    this.notify();
  }

  zoomBy(f: number, cx = this.cssW / 2, cy = this.cssH / 2): void {
    const ns = clamp(this.scale * f, MIN_SCALE, MAX_SCALE);
    const k = ns / this.scale;
    this.ox = cx - (cx - this.ox) * k;
    this.oy = cy - (cy - this.oy) * k;
    this.scale = ns;
    this.userZoomed = true;
    this.gestureUntil = performance.now() + 160;
    this.requestDraw();
    this.notify();
  }

  private toPage(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.ox) / this.scale, y: (sy - this.oy) / this.scale };
  }
  private local(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  // ---------- history ----------
  private snapshot(): Snapshot {
    return { pages: this.nb.pages.map((p) => ({ ...p, items: p.items.slice() })), index: this.pageIndex };
  }
  checkpoint(): void {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }
  private restore(s: Snapshot): void {
    this.nb.pages = s.pages.map((p) => ({ ...p, items: p.items.slice() }));
    this.pageIndex = Math.min(s.index, this.nb.pages.length - 1);
    this.selected.clear();
    this.cacheDirty = true;
    this.requestDraw();
    this.host.changed();
    this.notify();
  }
  undo(): void {
    this.closeText(true);
    const s = this.undoStack.pop();
    if (!s) return;
    this.redoStack.push(this.snapshot());
    this.restore(s);
  }
  redo(): void {
    this.closeText(true);
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(this.snapshot());
    this.restore(s);
  }

  // ---------- tools / style ----------
  setTool(t: Tool): void {
    this.closeText(true);
    if (t !== 'lasso') this.selected.clear();
    this.tool = t;
    this.canvas.style.cursor = t === 'lasso' ? 'default' : t === 'text' ? 'text' : 'crosshair';
    this.requestDraw();
    this.notify();
  }
  setColor(c: string): void {
    if (this.tool === 'lasso' && this.selected.size) { this.mapSelection((it) => (it.t === 'image' ? it : { ...it, color: c })); }
    this.style.color = c;
    this.notify();
  }
  setSize(n: number): void {
    this.style.size = n;
    if (this.tool === 'lasso' && this.selected.size) this.mapSelection((it) => (it.t === 'stroke' || it.t === 'shape' ? { ...it, size: n } : it));
    this.notify();
  }

  // ---------- pages ----------
  goto(i: number): void {
    if (i < 0 || i >= this.nb.pages.length) return;
    this.closeText(true);
    this.pageIndex = i;
    this.selected.clear();
    this.cacheDirty = true;
    this.fit();
  }
  addPage(template?: Template): void {
    this.closeText(true);
    this.checkpoint();
    this.nb.pages.splice(this.pageIndex + 1, 0, newPage(template ?? this.page.template));
    this.host.changed();
    this.goto(this.pageIndex + 1);
  }
  duplicatePage(): void {
    this.checkpoint();
    const copy: Page = { id: uid(), template: this.page.template, items: this.page.items.map((it) => ({ ...it, id: uid() }) as Item) };
    if (this.page.bg) copy.bg = this.page.bg;
    this.nb.pages.splice(this.pageIndex + 1, 0, copy);
    this.host.changed();
    this.goto(this.pageIndex + 1);
  }
  deletePage(): boolean {
    if (this.nb.pages.length <= 1) return false;
    this.checkpoint();
    this.nb.pages.splice(this.pageIndex, 1);
    const i = Math.min(this.pageIndex, this.nb.pages.length - 1);
    this.host.changed();
    this.pageIndex = -1;
    this.goto(i);
    return true;
  }
  setTemplate(t: Template): void {
    if (this.page.template === t) return;
    this.checkpoint();
    this.page.template = t;
    this.cacheDirty = true;
    this.requestDraw();
    this.host.changed();
  }
  clearPage(): void {
    if (!this.page.items.length) return;
    this.checkpoint();
    this.page.items = [];
    this.selected.clear();
    this.cacheDirty = true;
    this.requestDraw();
    this.host.changed();
    this.notify();
  }

  // ---------- content ops ----------
  private addItem(it: Item, incremental = true): void {
    this.page.items.push(it);
    if (incremental && !this.cacheDirty && this.cacheScale > 0) {
      const cc = this.cache.getContext('2d')!;
      cc.setTransform(this.cacheScale, 0, 0, this.cacheScale, 0, 0);
      drawItem(cc, it, () => { this.cacheDirty = true; this.requestDraw(); });
    } else this.cacheDirty = true;
    this.host.changed();
    this.requestDraw();
  }

  private mapSelection(fn: (it: Item) => Item): void {
    this.checkpoint();
    this.page.items = this.page.items.map((it) => (this.selected.has(it.id) ? fn(it) : it));
    this.cacheDirty = true;
    this.requestDraw();
    this.host.changed();
  }
  deleteSelection(): void {
    if (!this.selected.size) return;
    this.checkpoint();
    this.page.items = this.page.items.filter((it) => !this.selected.has(it.id));
    this.selected.clear();
    this.cacheDirty = true;
    this.requestDraw();
    this.host.changed();
    this.notify();
  }
  duplicateSelection(): void {
    if (!this.selected.size) return;
    this.checkpoint();
    const copies = this.page.items.filter((it) => this.selected.has(it.id)).map((it) => ({ ...transformItem(it, 24, 24), id: uid() }) as Item);
    this.page.items.push(...copies);
    this.selected = new Set(copies.map((c) => c.id));
    this.cacheDirty = true;
    this.requestDraw();
    this.host.changed();
    this.notify();
  }

  insertImage(src: string, w: number, h: number): void {
    this.closeText(true);
    this.checkpoint();
    const maxW = PAGE_W * 0.6, maxH = PAGE_H * 0.5;
    const k = Math.min(1, maxW / w, maxH / h);
    const it: Item = { t: 'image', id: uid(), x: (PAGE_W - w * k) / 2, y: 120, w: w * k, h: h * k, src };
    this.page.items.push(it);
    this.cacheDirty = true;
    this.tool = 'lasso';
    this.selected = new Set([it.id]);
    this.canvas.style.cursor = 'default';
    this.host.changed();
    this.notify();
    this.requestDraw();
  }

  hasSelection(): boolean { return this.selected.size > 0; }

  // ---------- pointer input ----------
  private fingerPans(e: PointerEvent): boolean {
    if (e.pointerType !== 'touch') return false;
    const s = this.host.settings();
    return s.fingerMode === 'pan' || (s.fingerMode === 'auto' && s.penSeen);
  }

  private onDown(e: PointerEvent): void {
    e.preventDefault();
    this.canvas.focus({ preventScroll: true });
    if (e.pointerType === 'pen' && !this.host.settings().penSeen) this.host.patchSettings({ penSeen: true });
    const l = this.local(e);
    this.ptrs.set(e.pointerId, { x: l.x, y: l.y, type: e.pointerType });
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* not capturable */ }

    // Two fingers → pinch zoom / pan, cancelling any stroke in progress.
    const touches = [...this.ptrs.values()].filter((p) => p.type === 'touch');
    if (touches.length >= 2) {
      this.cancelActive();
      const [a, b] = touches;
      this.mode = 'pinch'; this.primary = null;
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, scale: this.scale, ox: this.ox, oy: this.oy };
      return;
    }
    if (this.mode !== 'idle') return; // a stray palm/finger while another pointer is busy
    this.primary = e.pointerId;

    if (e.button === 1 || e.button === 2 || this.spaceDown || this.fingerPans(e)) {
      this.mode = 'pan';
      this.panLast = l;
      this.canvas.style.cursor = 'grabbing';
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const p = this.toPage(l.x, l.y);
    const pr = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
    this.holdAnchor = l; this.holdSince = performance.now();
    this.dragStart = p;

    switch (this.tool) {
      case 'pen': case 'pencil': case 'marker': case 'highlighter': {
        this.closeText(true);
        this.mode = 'draw';
        this.active = { t: 'stroke', id: uid(), kind: this.tool, color: this.style.color, size: this.style.size, pts: [p.x, p.y, pr] };
        break;
      }
      case 'eraser':
        this.closeText(true);
        this.mode = 'erase'; this.hidden.clear(); this.erasePos = p; this.eraseAt(p);
        break;
      case 'shape':
        this.closeText(true);
        this.mode = 'shape'; this.shapeStart = p; this.shapeEnd = p;
        break;
      case 'text':
        this.mode = 'texttap';
        break;
      case 'lasso': {
        this.closeText(true);
        const sb = this.selectionRect();
        if (sb) {
          const h = 20 / this.scale;
          if (Math.hypot(p.x - (sb.x + sb.w), p.y - (sb.y + sb.h)) < h) { this.mode = 'scale'; this.selS = 1; this.cacheDirty = true; break; }
          if (p.x >= sb.x && p.x <= sb.x + sb.w && p.y >= sb.y && p.y <= sb.y + sb.h) { this.mode = 'move'; this.selDx = 0; this.selDy = 0; this.cacheDirty = true; break; }
        }
        // tapping an image/text selects it directly; otherwise start a lasso loop
        this.selected.clear();
        this.mode = 'lasso';
        this.lasso = [p.x, p.y];
        this.notify();
        break;
      }
    }
    this.requestDraw();
  }

  private onMove(e: PointerEvent): void {
    const l = this.local(e);
    if (e.pointerType === 'mouse') { this.hover = this.toPage(l.x, l.y); if (this.tool === 'eraser' || this.mode === 'idle') this.requestDraw(); }
    const prev = this.ptrs.get(e.pointerId);
    if (!prev) return;
    prev.x = l.x; prev.y = l.y;
    if (this.mode !== 'pinch' && e.pointerId !== this.primary) return;
    e.preventDefault();

    if (this.mode === 'pinch') {
      const t = [...this.ptrs.values()].filter((p) => p.type === 'touch');
      if (t.length < 2) return;
      const [a, b] = t;
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      const ns = clamp(this.pinch.scale * (dist / this.pinch.dist), MIN_SCALE, MAX_SCALE);
      const k = ns / this.pinch.scale;
      this.ox = cx - (this.pinch.cx - this.pinch.ox) * k;
      this.oy = cy - (this.pinch.cy - this.pinch.oy) * k;
      this.scale = ns; this.userZoomed = true;
      this.gestureUntil = performance.now() + 160;
      this.requestDraw();
      return;
    }
    if (this.mode === 'pan') {
      this.ox += l.x - this.panLast.x; this.oy += l.y - this.panLast.y;
      this.panLast = l; this.userZoomed = true;
      this.requestDraw();
      return;
    }

    const evs = this.mode === 'draw' && typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    const list = evs.length ? evs : [e];
    for (const ev of list) {
      const ll = this.local(ev);
      const p = this.toPage(ll.x, ll.y);
      const pr = ev.pointerType === 'pen' ? ev.pressure || 0.5 : 0.5;
      if (Math.hypot(ll.x - this.holdAnchor.x, ll.y - this.holdAnchor.y) > 5) { this.holdAnchor = ll; this.holdSince = performance.now(); }
      switch (this.mode) {
        case 'draw': {
          const a = this.active!;
          const n = a.pts.length;
          if (Math.hypot(p.x - a.pts[n - 3], p.y - a.pts[n - 2]) * this.scale >= 0.8) a.pts.push(p.x, p.y, pr);
          break;
        }
        case 'erase': this.erasePos = p; this.eraseAt(p); break;
        case 'shape': this.shapeEnd = this.constrain(p, ev.shiftKey); break;
        case 'lasso': this.lasso.push(p.x, p.y); break;
        case 'move': this.selDx = p.x - this.dragStart.x; this.selDy = p.y - this.dragStart.y; break;
        case 'scale': {
          const sb = this.selectionRect()!;
          const k = Math.max(0.1, (p.x - sb.x) / Math.max(1, this.dragStart.x - sb.x));
          const k2 = Math.max(0.1, (p.y - sb.y) / Math.max(1, this.dragStart.y - sb.y));
          this.selS = clamp((k + k2) / 2, 0.1, 10);
          break;
        }
        default: break;
      }
    }
    this.requestDraw();
  }

  private constrain(p: { x: number; y: number }, shift: boolean): { x: number; y: number } {
    if (!shift || !this.shapeStart) return p;
    const dx = p.x - this.shapeStart.x, dy = p.y - this.shapeStart.y;
    if (this.shapeKind === 'rect' || this.shapeKind === 'ellipse') { const m = Math.max(Math.abs(dx), Math.abs(dy)); return { x: this.shapeStart.x + Math.sign(dx || 1) * m, y: this.shapeStart.y + Math.sign(dy || 1) * m }; }
    const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), d = Math.hypot(dx, dy);
    return { x: this.shapeStart.x + d * Math.cos(a), y: this.shapeStart.y + d * Math.sin(a) };
  }

  private onUp(e: PointerEvent, cancelled = false): void {
    if (!this.ptrs.has(e.pointerId)) return;
    const l = this.local(e);
    const wasMode = this.mode;
    this.ptrs.delete(e.pointerId);
    try { this.canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (wasMode !== 'pinch' && e.pointerId !== this.primary) return;
    this.primary = null;

    if (wasMode === 'pinch') {
      if ([...this.ptrs.values()].filter((q) => q.type === 'touch').length < 2) { this.mode = 'idle'; this.ptrs.clear(); }
      this.requestDraw();
      return;
    }
    this.mode = 'idle';
    this.canvas.style.cursor = this.tool === 'lasso' ? 'default' : this.tool === 'text' ? 'text' : 'crosshair';
    if (cancelled) { this.cancelActive(); return; }
    const p = this.toPage(l.x, l.y);

    switch (wasMode) {
      case 'draw': {
        const a = this.active; this.active = null;
        if (!a) break;
        this.checkpoint();
        const held = this.host.settings().holdToShape && a.kind !== 'highlighter' && performance.now() - this.holdSince >= 520;
        const shape = held ? recognizeShape(a.pts) : null;
        if (shape) {
          this.addItem({ t: 'shape', id: a.id, color: a.color, size: a.size, ...shape }, false);
          this.host.toast(this.host.settings().lang === 'ko' ? '도형으로 맞췄어요' : 'Snapped to shape');
        } else this.addItem(a);
        break;
      }
      case 'erase': {
        if (this.hidden.size) {
          this.checkpoint();
          this.page.items = this.page.items.filter((it) => !this.hidden.has(it.id));
          this.host.changed();
        }
        this.hidden.clear(); this.erasePos = null; this.cacheDirty = true;
        break;
      }
      case 'shape': {
        const s = this.shapeStart, en = this.shapeEnd; this.shapeStart = this.shapeEnd = null;
        if (s && en && Math.hypot(en.x - s.x, en.y - s.y) * this.scale > 4) {
          this.checkpoint();
          this.addItem({ t: 'shape', id: uid(), kind: this.shapeKind, color: this.style.color, size: this.style.size, x1: s.x, y1: s.y, x2: en.x, y2: en.y });
        }
        break;
      }
      case 'lasso': {
        const poly = this.lasso; this.lasso = [];
        if (poly.length >= 6) {
          const hits = this.page.items.filter((it) => itemInLasso(it, poly));
          this.selected = new Set(hits.map((h) => h.id));
        } else {
          // A tap: select the topmost item under the finger.
          const hit = [...this.page.items].reverse().find((it) => hitItem(it, p.x, p.y, 6 / this.scale));
          this.selected = new Set(hit ? [hit.id] : []);
        }
        this.cacheDirty = true;
        this.notify();
        break;
      }
      case 'move': case 'scale': {
        if (Math.abs(this.selDx) + Math.abs(this.selDy) > 0.5 || this.selS !== 1) {
          const sb = this.selectionRect(true)!;
          const dx = this.selDx, dy = this.selDy, s = this.selS;
          this.mapSelection((it) => transformItem(it, dx, dy, s, sb.x, sb.y));
        }
        this.selDx = this.selDy = 0; this.selS = 1; this.cacheDirty = true;
        break;
      }
      case 'texttap': {
        if (Math.hypot(p.x - this.dragStart.x, p.y - this.dragStart.y) * this.scale < 8) this.openText(p);
        break;
      }
      default: break;
    }
    this.requestDraw();
    this.notify();
  }

  private cancelActive(): void {
    this.active = null; this.shapeStart = this.shapeEnd = null; this.lasso = [];
    if (this.hidden.size) { this.hidden.clear(); this.cacheDirty = true; }
    this.selDx = this.selDy = 0; this.selS = 1;
    this.mode = 'idle';
    this.requestDraw();
  }

  private eraseAt(p: { x: number; y: number }): void {
    const r = this.styles.eraser.size / 2 + 2;
    let changed = false;
    for (const it of this.page.items) if (!this.hidden.has(it.id) && hitItem(it, p.x, p.y, r)) { this.hidden.add(it.id); changed = true; }
    if (changed) this.cacheDirty = true;
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const l = this.local(e);
    if (e.ctrlKey || e.metaKey) this.zoomBy(Math.exp(-e.deltaY * 0.01), l.x, l.y);
    else { this.ox -= e.deltaX; this.oy -= e.deltaY; this.userZoomed = true; this.requestDraw(); }
  }

  private onKey(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.code === 'Space') { this.spaceDown = true; e.preventDefault(); return; }
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); this.redo(); }
    else if (mod && (e.key === '=' || e.key === '+')) { e.preventDefault(); this.zoomBy(1.25); }
    else if (mod && e.key === '-') { e.preventDefault(); this.zoomBy(0.8); }
    else if (mod && e.key === '0') { e.preventDefault(); this.fit(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && this.selected.size) { e.preventDefault(); this.deleteSelection(); }
    else if (e.key === 'Escape') { this.selected.clear(); this.requestDraw(); this.notify(); }
    else if (e.key === 'PageDown') this.goto(this.pageIndex + 1);
    else if (e.key === 'PageUp') this.goto(this.pageIndex - 1);
  }

  // ---------- text ----------
  private editingId: string | null = null;
  private openText(p: { x: number; y: number }): void {
    this.closeText(true);
    const existing = [...this.page.items].reverse().find((it): it is Extract<Item, { t: 'text' }> => {
      if (it.t !== 'text') return false;
      const b = textBox(it);
      return p.x >= b.x - 4 && p.x <= b.x + b.w + 4 && p.y >= b.y - 4 && p.y <= b.y + b.h + 4;
    });
    const x = existing ? existing.x : p.x, y = existing ? existing.y : p.y;
    const size = existing ? existing.size : this.styles.text.size;
    const color = existing ? existing.color : this.styles.text.color;
    this.editingId = existing?.id ?? null;
    if (existing) { this.hidden.add(existing.id); this.cacheDirty = true; this.requestDraw(); }

    const ta = document.createElement('textarea');
    ta.className = 'text-edit';
    ta.value = existing?.text ?? '';
    ta.rows = 1;
    ta.spellcheck = false;
    ta.dataset.x = String(x); ta.dataset.y = String(y); ta.dataset.size = String(size); ta.dataset.color = color;
    this.textEl = ta;
    this.root.appendChild(ta);
    this.layoutText();
    ta.addEventListener('input', () => this.layoutText());
    ta.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); this.closeText(true); } });
    ta.addEventListener('blur', () => this.closeText(true));
    ta.focus({ preventScroll: true }); // must happen inside the tap handler or iOS won't raise the keyboard
  }
  private layoutText(): void {
    const ta = this.textEl; if (!ta) return;
    const x = Number(ta.dataset.x), y = Number(ta.dataset.y), size = Number(ta.dataset.size);
    ta.style.left = this.ox + x * this.scale - 4 + 'px';
    ta.style.top = this.oy + y * this.scale - 2 + 'px';
    ta.style.fontSize = size * this.scale + 'px';
    ta.style.lineHeight = '1.3';
    ta.style.color = ta.dataset.color!;
    ta.style.minWidth = Math.max(80, size * this.scale * 4) + 'px';
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
  }
  closeText(commit: boolean): void {
    const ta = this.textEl;
    if (!ta) return;
    this.textEl = null;
    const text = ta.value.replace(/\s+$/, '');
    const x = Number(ta.dataset.x), y = Number(ta.dataset.y), size = Number(ta.dataset.size), color = ta.dataset.color!;
    ta.remove();
    const id = this.editingId; this.editingId = null;
    this.hidden.delete(id ?? '');
    const old = id ? this.page.items.find((i) => i.id === id) : undefined;
    if (commit && (text || old)) {
      if (!old || (old.t === 'text' && old.text !== text)) {
        this.checkpoint();
        this.page.items = this.page.items.filter((i) => i.id !== id);
        if (text) this.page.items.push({ t: 'text', id: uid(), x, y, text, size, color });
        this.host.changed();
      }
    }
    this.cacheDirty = true;
    this.requestDraw();
  }

  // ---------- selection geometry ----------
  private selectionRect(original = false): Rect | null {
    if (!this.selected.size) return null;
    const b = unionBounds(this.page.items.filter((it) => this.selected.has(it.id)));
    if (!b) return null;
    const pad = original ? 0 : 6;
    return { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
  }

  // ---------- drawing ----------
  requestDraw(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); });
  }

  /** Mark the page raster stale (call after external changes to page content). */
  invalidate(): void { this.cacheDirty = true; this.requestDraw(); }

  private ensureCache(): void {
    const want = clamp(this.scale * this.dpr, 0.5, Math.min(3, 4096 / PAGE_H));
    const gesturing = performance.now() < this.gestureUntil;
    const stale = this.cacheScale === 0 || this.cacheDirty || (!gesturing && (want / this.cacheScale > 1.25 || want / this.cacheScale < 0.8));
    if (!stale) return;
    if (gesturing && !this.cacheDirty && this.cacheScale > 0) {
      if (!this.regrow) this.regrow = window.setTimeout(() => { this.regrow = 0; this.requestDraw(); }, 180);
      return;
    }
    const skip = new Set<string>([...this.hidden, ...(this.mode === 'move' || this.mode === 'scale' ? this.selected : [])]);
    // keep selected items out of the raster while dragging so they can be drawn live
    this.cacheScale = want;
    this.cache.width = Math.round(PAGE_W * want);
    this.cache.height = Math.round(PAGE_H * want);
    const cc = this.cache.getContext('2d')!;
    cc.setTransform(want, 0, 0, want, 0, 0);
    drawPage(cc, this.page, { skip, onImageLoad: () => { this.cacheDirty = true; this.requestDraw(); } });
    this.cacheDirty = false;
  }

  private draw(): void {
    const ctx = this.ctx;
    this.ensureCache();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = SURFACE;
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    ctx.save();
    ctx.translate(this.ox, this.oy);
    ctx.scale(this.scale, this.scale);
    ctx.save();
    ctx.shadowColor = 'rgba(70,45,20,0.20)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.restore();
    ctx.drawImage(this.cache, 0, 0, PAGE_W, PAGE_H);

    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, PAGE_W, PAGE_H); ctx.clip();
    if (this.active) drawStroke(ctx, this.active);
    if (this.shapeStart && this.shapeEnd) drawShape(ctx, { t: 'shape', id: 'tmp', kind: this.shapeKind, color: this.style.color, size: this.style.size, x1: this.shapeStart.x, y1: this.shapeStart.y, x2: this.shapeEnd.x, y2: this.shapeEnd.y });
    if (this.selected.size && (this.mode === 'move' || this.mode === 'scale')) {
      const sb = this.selectionRect(true)!;
      ctx.save();
      ctx.translate(sb.x + this.selDx, sb.y + this.selDy);
      ctx.scale(this.selS, this.selS);
      ctx.translate(-sb.x, -sb.y);
      for (const it of this.page.items) if (this.selected.has(it.id)) drawItem(ctx, it, () => this.requestDraw());
      ctx.restore();
    }
    ctx.restore();

    const px = 1 / this.scale;
    if (this.lasso.length >= 4) {
      ctx.save();
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 2 * px; ctx.setLineDash([6 * px, 5 * px]);
      ctx.fillStyle = 'rgba(217,119,87,0.08)';
      ctx.beginPath(); ctx.moveTo(this.lasso[0], this.lasso[1]);
      for (let i = 2; i < this.lasso.length; i += 2) ctx.lineTo(this.lasso[i], this.lasso[i + 1]);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    if (this.selected.size && this.tool === 'lasso') {
      const sb = this.selectionRect(this.mode === 'move' || this.mode === 'scale');
      if (sb) {
        const x = sb.x + (this.mode === 'move' || this.mode === 'scale' ? this.selDx : 0), y = sb.y + (this.mode === 'move' || this.mode === 'scale' ? this.selDy : 0);
        const w = sb.w * (this.mode === 'scale' ? this.selS : 1), h = sb.h * (this.mode === 'scale' ? this.selS : 1);
        ctx.save();
        ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5 * px; ctx.setLineDash([6 * px, 4 * px]);
        ctx.strokeRect(x, y, w, h);
        ctx.setLineDash([]);
        ctx.fillStyle = '#fff'; ctx.lineWidth = 2 * px;
        ctx.beginPath(); ctx.arc(x + w, y + h, 9 * px, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }
    const cur = this.erasePos ?? (this.tool === 'eraser' ? this.hover : null);
    if (cur && this.tool === 'eraser') {
      ctx.save();
      ctx.strokeStyle = 'rgba(60,50,40,0.7)'; ctx.lineWidth = 1.5 * px; ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath(); ctx.arc(cur.x, cur.y, this.styles.eraser.size / 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    if (this.textEl) this.layoutText();
  }

  // ---------- export helpers ----------
  pageHasImages(): boolean { return this.page.items.some((i) => i.t === 'image' && !getImage(i.src)); }
  bounds(it: Item): Rect { return itemBounds(it); }
}
