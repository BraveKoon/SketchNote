import { describe, expect, it } from 'vitest';
import { CATEGORIES, HOME_TOOLS, QUICK_IDS, formatSize, searchTools } from '../src/tools';
import { t } from '../src/i18n';

describe('home tools', () => {
  it('have unique ids, a known category and what their page needs', () => {
    expect(new Set(HOME_TOOLS.map((x) => x.id)).size).toBe(HOME_TOOLS.length);
    for (const x of HOME_TOOLS) {
      expect(CATEGORIES).toContain(x.cat);
      expect(x.cat === 'create' ? x.template : x.cat === 'import' ? x.accept : x.format).toBeTruthy();
      expect(t(x.title) && t(x.desc)).toBeTruthy();
    }
    for (const id of QUICK_IDS) expect(HOME_TOOLS.some((x) => x.id === id)).toBe(true);
  });
  it('can be searched by title and description', () => {
    expect(searchTools('hwp', t).map((x) => x.id)).toEqual(['hwp']);
    expect(searchTools(' 코넬 ', t).map((x) => x.id)).toEqual(['cornell']);
    expect(searchTools('', t)).toEqual([]);
  });
  it('shows file sizes', () => {
    expect([500, 2048, 3.5 * 1024 ** 2].map(formatSize)).toEqual(['500 B', '2 KB', '3.5 MB']);
  });
});
