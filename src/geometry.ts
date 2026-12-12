import type { Item, ShapeKind } from './model';

export interface Rect { x: number; y: number; w: number; h: number }

export function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function textBox(it: { x: number; y: number; text: string; size: number }): Rect {
  const lines = it.text.split('\n');
  const longest = Math.max(...lines.map((l) => l.length), 1);
  return { x: it.x, y: it.y, w: Math.max(it.size, longest * it.size * 0.62), h: lines.length * it.size * 1.3 };
}

export function itemBounds(it: Item): Rect {
  switch (it.t) {
    case 'stroke': {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < it.pts.length; i += 3) {
        x0 = Math.min(x0, it.pts[i]); x1 = Math.max(x1, it.pts[i]);
        y0 = Math.min(y0, it.pts[i + 1]); y1 = Math.max(y1, it.pts[i + 1]);
      }
      const r = it.size / 2;
      return { x: x0 - r, y: y0 - r, w: x1 - x0 + it.size, h: y1 - y0 + it.size };
    }
    case 'shape': {
      const r = it.size / 2;
      const x = Math.min(it.x1, it.x2) - r, y = Math.min(it.y1, it.y2) - r;
      return { x, y, w: Math.abs(it.x2 - it.x1) + it.size, h: Math.abs(it.y2 - it.y1) + it.size };
    }
    case 'text': return textBox(it);
    case 'image': return { x: it.x, y: it.y, w: it.w, h: it.h };
  }
}

export function unionBounds(items: Item[]): Rect | null {
  if (!items.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const it of items) {
    const b = itemBounds(it);
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Does a circle of radius r at (px,py) touch the item? Used by the eraser. */
export function hitItem(it: Item, px: number, py: number, r: number): boolean {
  const b = itemBounds(it);
  if (px < b.x - r || px > b.x + b.w + r || py < b.y - r || py > b.y + b.h + r) return false;
  switch (it.t) {
    case 'stroke': {
      const reach = r + it.size / 2;
      if (it.pts.length === 3) return Math.hypot(px - it.pts[0], py - it.pts[1]) <= reach;
      for (let i = 0; i + 5 < it.pts.length; i += 3) {
        if (distToSegment(px, py, it.pts[i], it.pts[i + 1], it.pts[i + 3], it.pts[i + 4]) <= reach) return true;
      }
      return false;
    }
    case 'shape': {
      const reach = r + it.size / 2;
      if (it.kind === 'line' || it.kind === 'arrow') return distToSegment(px, py, it.x1, it.y1, it.x2, it.y2) <= reach;
      if (it.kind === 'rect') {
        const [l, t, rr, bb] = [Math.min(it.x1, it.x2), Math.min(it.y1, it.y2), Math.max(it.x1, it.x2), Math.max(it.y1, it.y2)];
        return distToSegment(px, py, l, t, rr, t) <= reach || distToSegment(px, py, rr, t, rr, bb) <= reach ||
          distToSegment(px, py, rr, bb, l, bb) <= reach || distToSegment(px, py, l, bb, l, t) <= reach;
      }
      const cx = (it.x1 + it.x2) / 2, cy = (it.y1 + it.y2) / 2;
      const a = Math.abs(it.x2 - it.x1) / 2 || 1, bq = Math.abs(it.y2 - it.y1) / 2 || 1;
      const d = Math.sqrt(((px - cx) / a) ** 2 + ((py - cy) / bq) ** 2);
      return Math.abs(d - 1) * Math.min(a, bq) <= reach;
    }
    case 'text': case 'image': return true; // already inside padded bounds
  }
}

export function pointInPolygon(px: number, py: number, poly: number[]): boolean {
  let inside = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2], yi = poly[i * 2 + 1], xj = poly[j * 2], yj = poly[j * 2 + 1];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** An item is selected by the lasso when at least half of its sample points are inside. */
export function itemInLasso(it: Item, poly: number[]): boolean {
  if (poly.length < 6) return false;
  const samples: number[] = [];
  if (it.t === 'stroke') {
    const step = Math.max(3, Math.floor(it.pts.length / 3 / 12) * 3);
    for (let i = 0; i < it.pts.length; i += step) samples.push(it.pts[i], it.pts[i + 1]);
  } else {
    const b = itemBounds(it);
    samples.push(b.x, b.y, b.x + b.w, b.y, b.x, b.y + b.h, b.x + b.w, b.y + b.h, b.x + b.w / 2, b.y + b.h / 2);
  }
  let inside = 0;
  for (let i = 0; i < samples.length; i += 2) if (pointInPolygon(samples[i], samples[i + 1], poly)) inside++;
  return inside * 2 >= samples.length / 2 && inside > 0;
}

export function transformItem(it: Item, dx: number, dy: number, s = 1, ox = 0, oy = 0): Item {
  const fx = (x: number) => ox + (x - ox) * s + dx;
  const fy = (y: number) => oy + (y - oy) * s + dy;
  switch (it.t) {
    case 'stroke': {
      const pts = it.pts.slice();
      for (let i = 0; i < pts.length; i += 3) { pts[i] = fx(pts[i]); pts[i + 1] = fy(pts[i + 1]); }
      return { ...it, pts, size: it.size * s };
    }
    case 'shape': return { ...it, x1: fx(it.x1), y1: fy(it.y1), x2: fx(it.x2), y2: fy(it.y2), size: it.size * s };
    case 'text': return { ...it, x: fx(it.x), y: fy(it.y), size: it.size * s };
    case 'image': return { ...it, x: fx(it.x), y: fy(it.y), w: it.w * s, h: it.h * s };
  }
}

export interface RecognizedShape { kind: ShapeKind; x1: number; y1: number; x2: number; y2: number }

/**
 * Hold-to-snap: turns a rough hand-drawn line / circle / rectangle into a clean shape.
 * Returns null when the stroke doesn't look like one of them (it stays as ink).
 */
export function recognizeShape(pts: number[]): RecognizedShape | null {
  const n = pts.length / 3;
  if (n < 5) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, len = 0;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3], y = pts[i * 3 + 1];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    if (i) len += Math.hypot(x - pts[i * 3 - 3], y - pts[i * 3 - 2]);
  }
  const w = x1 - x0, h = y1 - y0;
  const diag = Math.hypot(w, h);
  if (len < 30 || diag < 20) return null;
  const sx = pts[0], sy = pts[1], ex = pts[(n - 1) * 3], ey = pts[(n - 1) * 3 + 1];
  const gap = Math.hypot(ex - sx, ey - sy);

  // Open stroke → straight line when it hugs the chord.
  if (gap > 0.6 * len) {
    let maxDev = 0;
    for (let i = 0; i < n; i++) maxDev = Math.max(maxDev, distToSegment(pts[i * 3], pts[i * 3 + 1], sx, sy, ex, ey));
    return maxDev <= Math.max(6, 0.07 * gap) ? { kind: 'line', x1: sx, y1: sy, x2: ex, y2: ey } : null;
  }

  // Closed-ish stroke → ellipse or rectangle, whichever fits better.
  if (gap > 0.25 * diag || w < 20 || h < 20) return null;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, a = w / 2, b = h / 2;
  let eErr = 0, rErr = 0;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3], y = pts[i * 3 + 1];
    eErr += Math.abs(Math.sqrt(((x - cx) / a) ** 2 + ((y - cy) / b) ** 2) - 1);
    const dEdge = Math.min(Math.abs(x - x0) / w, Math.abs(x - x1) / w) + 0; // distance to vertical edges
    const dEdgeY = Math.min(Math.abs(y - y0) / h, Math.abs(y - y1) / h);
    rErr += Math.min(dEdge, dEdgeY);
  }
  eErr /= n; rErr /= n;
  if (Math.min(eErr, rErr) > 0.16) return null;
  return { kind: eErr <= rErr ? 'ellipse' : 'rect', x1: x0, y1: y0, x2: x1, y2: y1 };
}
