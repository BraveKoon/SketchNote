import { describe, expect, it } from 'vitest';
import { hitItem, itemBounds, itemInLasso, pointInPolygon, recognizeShape, transformItem } from '../src/geometry';
import type { Stroke } from '../src/model';

const stroke = (pts: [number, number][]): Stroke => ({ t: 'stroke', id: 's', kind: 'pen', color: '#000000', size: 4, pts: pts.flatMap(([x, y]) => [x, y, 0.5]) });
const flat = (pts: [number, number][]) => pts.flatMap(([x, y]) => [x, y, 0.5]);

describe('recognizeShape', () => {
  it('snaps a wobbly line', () => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 40; i++) pts.push([10 + i * 5, 20 + i * 2 + (i % 2 ? 1.5 : -1.5)]);
    const r = recognizeShape(flat(pts));
    expect(r?.kind).toBe('line');
    expect(r?.x1).toBe(10);
  });
  it('snaps a rough circle to an ellipse', () => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 60; i++) { const a = (i / 60) * Math.PI * 2; pts.push([200 + 80 * Math.cos(a) + (i % 3), 200 + 80 * Math.sin(a) - (i % 2)]); }
    expect(recognizeShape(flat(pts))?.kind).toBe('ellipse');
  });
  it('snaps a rough square to a rectangle', () => {
    const pts: [number, number][] = [];
    const side = (ax: number, ay: number, bx: number, by: number) => { for (let i = 0; i < 15; i++) pts.push([ax + ((bx - ax) * i) / 15, ay + ((by - ay) * i) / 15]); };
    side(100, 100, 300, 100); side(300, 100, 300, 260); side(300, 260, 100, 260); side(100, 260, 102, 104);
    expect(recognizeShape(flat(pts))?.kind).toBe('rect');
  });
  it('leaves a squiggle as ink', () => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 50; i++) pts.push([i * 4, 50 + Math.sin(i / 3) * 40]);
    expect(recognizeShape(flat(pts))).toBeNull();
  });
  it('ignores tiny strokes', () => {
    expect(recognizeShape(flat([[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]))).toBeNull();
  });
});

describe('hit testing and lasso', () => {
  const s = stroke([[0, 0], [100, 0]]);
  it('eraser touches a nearby stroke but not a far one', () => {
    expect(hitItem(s, 50, 8, 8)).toBe(true);
    expect(hitItem(s, 50, 40, 8)).toBe(false);
  });
  it('point in polygon', () => {
    const sq = [0, 0, 10, 0, 10, 10, 0, 10];
    expect(pointInPolygon(5, 5, sq)).toBe(true);
    expect(pointInPolygon(15, 5, sq)).toBe(false);
  });
  it('lasso selects strokes mostly inside', () => {
    const poly = [-10, -10, 120, -10, 120, 10, -10, 10];
    expect(itemInLasso(s, poly)).toBe(true);
    expect(itemInLasso(stroke([[0, 200], [100, 200]]), poly)).toBe(false);
  });
});

describe('transformItem', () => {
  it('moves and scales strokes', () => {
    const moved = transformItem(stroke([[0, 0], [10, 10]]), 5, 7) as Stroke;
    expect(moved.pts.slice(0, 2)).toEqual([5, 7]);
    const scaled = transformItem(stroke([[10, 10], [20, 20]]), 0, 0, 2, 10, 10) as Stroke;
    expect(scaled.pts.slice(3, 5)).toEqual([30, 30]);
  });
  it('bounds include stroke width', () => {
    const b = itemBounds(stroke([[10, 10], [20, 20]]));
    expect(b.x).toBe(8);
    expect(b.w).toBe(14);
  });
});
