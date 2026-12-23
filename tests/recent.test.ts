import { beforeEach, describe, expect, it } from 'vitest';
import { forgetPage, lastPageIndex, recentNotes, rememberPage, resumeIndex } from '../src/recent';
import { formatAgo } from '../src/i18n';

const data = new Map<string, string>();
beforeEach(() => {
  data.clear();
  (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) };
});

describe('resuming', () => {
  const pages = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('returns to the same page even if it moved, or the nearest one if it is gone', () => {
    expect(resumeIndex('n', pages)).toBe(0);
    rememberPage('n', 'b', 1);
    expect(resumeIndex('n', pages)).toBe(1);
    expect(resumeIndex('n', [{ id: 'x' }, ...pages])).toBe(2);
    rememberPage('n', 'gone', 9);
    expect(resumeIndex('n', pages)).toBe(2);
    forgetPage('n');
    expect(lastPageIndex('n', 3)).toBe(0);
  });
  it('ignores damaged storage', () => {
    for (const bad of ['{', 'null', '[]', '{"n":{"id":1,"index":"x"}}', '{"n":null}']) {
      data.set('sketchnote.lastpage.v1', bad);
      expect(resumeIndex('n', pages)).toBe(0);
    }
  });
});

describe('recent list', () => {
  const now = new Date(2026, 5, 15, 15, 0).getTime();
  const day = 864e5;
  it('is newest first, limited to the last two weeks, and never empty when notes exist', () => {
    const n = (d: number) => ({ updatedAt: now - d * day });
    expect(recentNotes([n(3), n(0), n(20)], now)).toEqual([n(0), n(3)]);
    expect(recentNotes([n(40), n(30)], now)).toEqual([n(30)]);
    expect(recentNotes([], now)).toEqual([]);
  });
  it('describes times the way people say them', () => {
    expect(formatAgo(now - 20_000, now)).toBe('방금 전');
    expect(formatAgo(now - 5 * 60_000, now)).toBe('5분 전');
    expect(formatAgo(now - 3 * 3600_000, now)).toBe('3시간 전');
    expect(formatAgo(now - 20 * 3600_000, now)).toBe('어제');
    expect(formatAgo(now - 5 * day, now)).toContain('2026');
  });
});
