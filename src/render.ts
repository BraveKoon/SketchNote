import { PAGE_H, PAGE_W, type Item, type Page, type PageBg, type Stroke, type Template } from './model';
import { textBox } from './geometry';

export const PAPER = '#FFFFFF';
export const FONT = '"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif';

const imageCache = new Map<string, HTMLImageElement>();
/** Returns the decoded image, or null while it is still loading (onLoad fires when ready). */
export function getImage(src: string, onLoad?: () => void): HTMLImageElement | null {
  let img = imageCache.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    imageCache.set(src, img);
    if (onLoad) img.addEventListener('load', onLoad, { once: true });
    return null;
  }
  if (!img.complete || img.naturalWidth === 0) {
    if (onLoad) img.addEventListener('load', onLoad, { once: true });
    return null;
  }
  return img;
}

// Document pages are large (≈15 MB decoded) and a file can have hundreds, so only the last few stay in memory.
const BG_KEEP = 6;
const bgCache = new Map<string, HTMLImageElement>();
function getBg(bg: PageBg): HTMLImageElement {
  let img = bgCache.get(bg.id);
  if (!img || img.src !== bg.src) { img = new Image(); img.src = bg.src; }
  bgCache.delete(bg.id);
  bgCache.set(bg.id, img); // most recently used goes last
  for (const k of bgCache.keys()) { if (bgCache.size <= BG_KEEP) break; bgCache.delete(k); }
  return img;
}
const isReady = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;

/** True when everything on the page can be drawn right now (nothing would come out as a placeholder). */
export function imagesReady(page: Page): boolean {
  if (page.bg && !isReady(getBg(page.bg))) return false;
  return page.items.every((i) => { if (i.t !== 'image') return true; const im = imageCache.get(i.src); return !!im && isReady(im); });
}

export function drawTemplate(ctx: CanvasRenderingContext2D, template: Template): void {
  ctx.save();
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.strokeStyle = '#E3DCCD';
  ctx.fillStyle = '#E3DCCD';
  ctx.lineWidth = 1;
  const gap = 32;
  if (template === 'lined' || template === 'cornell') {
    ctx.beginPath();
    for (let y = 96; y < PAGE_H - 24; y += gap) { ctx.moveTo(0, y + 0.5); ctx.lineTo(PAGE_W, y + 0.5); }
    ctx.stroke();
    if (template === 'lined') {
      ctx.strokeStyle = '#EDC4B3';
      ctx.beginPath(); ctx.moveTo(72.5, 0); ctx.lineTo(72.5, PAGE_H); ctx.stroke();
    }
  }
  if (template === 'cornell') {
    ctx.strokeStyle = '#D97757';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(220.5, 0); ctx.lineTo(220.5, PAGE_H - 200.5);
    ctx.moveTo(0, PAGE_H - 200.5); ctx.lineTo(PAGE_W, PAGE_H - 200.5);
    ctx.stroke();
  }
  if (template === 'grid') {
    ctx.beginPath();
    for (let x = gap; x < PAGE_W; x += gap) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, PAGE_H); }
    for (let y = gap; y < PAGE_H; y += gap) { ctx.moveTo(0, y + 0.5); ctx.lineTo(PAGE_W, y + 0.5); }
    ctx.stroke();
  }
  if (template === 'dot') {
    for (let x = gap; x < PAGE_W; x += gap) for (let y = gap; y < PAGE_H; y += gap) { ctx.beginPath(); ctx.arc(x, y, 1.4, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}

function widthAt(kind: Stroke['kind'], size: number, p: number): number {
  switch (kind) {
    case 'pen': return size * (0.45 + 1.1 * p);   // pressure-sensitive ink
    case 'pencil': return size * (0.6 + 0.8 * p);
    default: return size;                          // marker / highlighter stay flat
  }
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke): void {
  const pts = s.pts;
  const n = pts.length / 3;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  if (s.kind === 'highlighter') { ctx.globalAlpha = 0.35; ctx.lineCap = 'butt'; }
  if (s.kind === 'pencil') ctx.globalAlpha = 0.82;
  if (s.kind === 'marker') ctx.globalAlpha = 0.92;

  if (n === 1) {
    ctx.beginPath();
    ctx.arc(pts[0], pts[1], widthAt(s.kind, s.kind === 'highlighter' ? s.size : s.size, pts[2]) / 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (s.kind === 'highlighter' || s.kind === 'marker') {
    // One path → no darker overlaps where the stroke crosses itself.
    ctx.lineWidth = s.kind === 'highlighter' ? s.size * 3 : s.size * 1.6;
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 1; i < n - 1; i++) {
      const mx = (pts[i * 3] + pts[i * 3 + 3]) / 2, my = (pts[i * 3 + 1] + pts[i * 3 + 4]) / 2;
      ctx.quadraticCurveTo(pts[i * 3], pts[i * 3 + 1], mx, my);
    }
    ctx.lineTo(pts[(n - 1) * 3], pts[(n - 1) * 3 + 1]);
    ctx.stroke();
  } else {
    // Pressure strokes: one smoothed segment at a time so width can vary.
    let px = pts[0], py = pts[1];
    for (let i = 1; i < n; i++) {
      const x = pts[i * 3], y = pts[i * 3 + 1];
      const mx = i === n - 1 ? x : (x + pts[i * 3 + 3]) / 2;
      const my = i === n - 1 ? y : (y + pts[i * 3 + 4]) / 2;
      ctx.lineWidth = widthAt(s.kind, s.size, (pts[i * 3 + 2] + pts[i * 3 - 1]) / 2);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(x, y, mx, my);
      ctx.stroke();
      px = mx; py = my;
    }
  }
  ctx.restore();
}

export function drawShape(ctx: CanvasRenderingContext2D, it: Extract<Item, { t: 'shape' }>): void {
  ctx.save();
  ctx.strokeStyle = it.color;
  ctx.fillStyle = it.color;
  ctx.lineWidth = it.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (it.kind === 'rect') ctx.rect(Math.min(it.x1, it.x2), Math.min(it.y1, it.y2), Math.abs(it.x2 - it.x1), Math.abs(it.y2 - it.y1));
  else if (it.kind === 'ellipse') ctx.ellipse((it.x1 + it.x2) / 2, (it.y1 + it.y2) / 2, Math.abs(it.x2 - it.x1) / 2, Math.abs(it.y2 - it.y1) / 2, 0, 0, Math.PI * 2);
  else {
    ctx.moveTo(it.x1, it.y1);
    ctx.lineTo(it.x2, it.y2);
    if (it.kind === 'arrow') {
      const ang = Math.atan2(it.y2 - it.y1, it.x2 - it.x1);
      const head = Math.max(12, it.size * 4);
      for (const d of [-0.45, 0.45]) {
        ctx.moveTo(it.x2, it.y2);
        ctx.lineTo(it.x2 - head * Math.cos(ang + d), it.y2 - head * Math.sin(ang + d));
      }
    }
  }
  ctx.stroke();
  ctx.restore();
}

export function drawItem(ctx: CanvasRenderingContext2D, it: Item, onImageLoad?: () => void): void {
  switch (it.t) {
    case 'stroke': drawStroke(ctx, it); break;
    case 'shape': drawShape(ctx, it); break;
    case 'text': {
      ctx.save();
      ctx.fillStyle = it.color;
      ctx.font = `${it.size}px ${FONT}`;
      ctx.textBaseline = 'top';
      it.text.split('\n').forEach((line, i) => ctx.fillText(line, it.x, it.y + i * it.size * 1.3));
      ctx.restore();
      break;
    }
    case 'image': {
      const img = getImage(it.src, onImageLoad);
      if (img) ctx.drawImage(img, it.x, it.y, it.w, it.h);
      else { ctx.save(); ctx.fillStyle = '#F0EEE6'; ctx.fillRect(it.x, it.y, it.w, it.h); ctx.restore(); }
      break;
    }
  }
}

export function drawPage(ctx: CanvasRenderingContext2D, page: Page, opts: { skip?: Set<string>; onImageLoad?: () => void } = {}): void {
  drawTemplate(ctx, page.template);
  if (page.bg) {
    const img = getBg(page.bg);
    if (isReady(img)) ctx.drawImage(img, 0, 0, PAGE_W, PAGE_H);
    else if (opts.onImageLoad) img.addEventListener('load', opts.onImageLoad, { once: true });
  }
  for (const it of page.items) if (!opts.skip?.has(it.id)) drawItem(ctx, it, opts.onImageLoad);
}

/** Render a page to a canvas at the given pixel width (used for thumbnails and export). */
export function renderPageToCanvas(page: Page, pxWidth: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const scale = pxWidth / PAGE_W;
  c.width = Math.round(PAGE_W * scale);
  c.height = Math.round(PAGE_H * scale);
  const ctx = c.getContext('2d')!;
  ctx.scale(scale, scale);
  drawPage(ctx, page);
  return c;
}

export { textBox };

/** Resolves once every image on the page has finished decoding (or failed), so exports aren't missing photos. */
export function ensureImages(page: Page): Promise<void> {
  const imgs = page.items.filter((i): i is Extract<Item, { t: 'image' }> => i.t === 'image').map((i) => {
    let img = imageCache.get(i.src);
    if (!img) { img = new Image(); img.src = i.src; imageCache.set(i.src, img); }
    return img;
  });
  if (page.bg) imgs.push(getBg(page.bg));
  const loads = imgs.map((im) => {
    if (im.complete) return Promise.resolve();
    return new Promise<void>((res) => { im.addEventListener('load', () => res(), { once: true }); im.addEventListener('error', () => res(), { once: true }); });
  });
  return Promise.all(loads).then(() => undefined);
}

/** A photo centred on white note paper, as a page background to write on. */
export async function photoPage(photo: { src: string; w: number; h: number }): Promise<string> {
  const img = new Image();
  img.src = photo.src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = PAGE_W * 2; c.height = PAGE_H * 2;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, c.width, c.height);
  const k = Math.min(c.width / photo.w, c.height / photo.h);
  ctx.drawImage(img, (c.width - photo.w * k) / 2, (c.height - photo.h * k) / 2, photo.w * k, photo.h * k);
  const src = c.toDataURL('image/jpeg', 0.88);
  c.width = 0;
  return src;
}
