import { describe, expect, it } from 'vitest';
import { buildPdf, notebookFromJson, notebookToJson, pageToSvg, safeFileName } from '../src/export';
import { newNotebook, parseNotebook } from '../src/model';

describe('buildPdf', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9, 1, 2, 3]);
  const pdf = buildPdf([{ jpeg, pxW: 10, pxH: 20 }, { jpeg, pxW: 10, pxH: 20 }]);
  const text = new TextDecoder('latin1').decode(pdf);

  it('has header, page count and trailer', () => {
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });
  it('xref offsets point at the objects', () => {
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe('xref');
    const entries = [...text.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    expect(entries.length).toBe(8);
    entries.forEach((off, i) => expect(text.slice(off, off + 8)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  });
  it('embeds the JPEG bytes verbatim with the right length', () => {
    expect(text).toContain(`/Length ${jpeg.length}`);
    expect(text).toContain('/Filter /DCTDecode');
  });
});

describe('notebook JSON', () => {
  it('round-trips', () => {
    const nb = newNotebook('테스트');
    nb.pages[0].items.push({ t: 'text', id: 'a', x: 1, y: 2, text: '안녕', size: 20, color: '#000000' });
    const back = notebookFromJson(notebookToJson(nb));
    expect(back?.title).toBe('테스트');
    expect(back?.pages[0].items[0]).toMatchObject({ t: 'text', text: '안녕' });
  });
  it('rejects garbage and sanitises hostile values', () => {
    expect(notebookFromJson('not json')).toBeNull();
    expect(parseNotebook({ v: 2 })).toBeNull();
    const nb = parseNotebook({ v: 1, pages: [{ template: 'weird', items: [
      { t: 'stroke', color: 'red;}</style>', size: 1e9, pts: [1, 2, 0.5, 3, 4, 0.5] },
      { t: 'image', x: 0, y: 0, w: 10, h: 10, src: 'javascript:alert(1)' },
      { t: 'stroke', pts: [1, 'x', 3] },
    ] }] })!;
    expect(nb.pages[0].template).toBe('blank');
    expect(nb.pages[0].items).toHaveLength(1);
    const s = nb.pages[0].items[0] as { color: string; size: number };
    expect(s.color).toBe('#1f1b16');
    expect(s.size).toBe(80);
  });
});

describe('svg and names', () => {
  it('escapes text', () => {
    const nb = newNotebook('x');
    nb.pages[0].items.push({ t: 'text', id: 't', x: 0, y: 0, text: '<b>&', size: 10, color: '#000000' });
    expect(pageToSvg(nb.pages[0])).toContain('&lt;b&gt;&amp;');
  });
  it('makes safe file names', () => {
    expect(safeFileName('a/b:c*')).toBe('a_b_c_');
    expect(safeFileName('  ')).toBe('SketchNote');
  });
});
