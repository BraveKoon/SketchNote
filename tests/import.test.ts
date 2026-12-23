import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import init, { HwpDocument } from '@rhwp/core';
import { detectImport, parsePageRange, titleFromFile } from '../src/filetype';
import { notebookFromJson, notebookToJson, pageToSvg } from '../src/export';
import { newNotebook } from '../src/model';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('detectImport', () => {
  it('goes by content, not by name', () => {
    expect(detectImport(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0]))).toBe('hwp');
    expect(detectImport(new Uint8Array([0x50, 0x4b, 3, 4, 20]))).toBe('hwp');
    expect(detectImport(bytes('HWP Document File V3.00'))).toBe('hwp');
    expect(detectImport(bytes('\uFEFF {"v":1}'))).toBe('note');
    expect(detectImport(bytes('hello'))).toBeNull();
    expect(detectImport(new Uint8Array())).toBeNull();
  });
});

describe('page range and title', () => {
  it('accepts sensible ranges only', () => {
    expect(parsePageRange('1-200', 763, 200)).toEqual({ from: 1, to: 200 });
    expect(parsePageRange(' 700 ~ 900 ', 763, 200)).toEqual({ from: 700, to: 763 });
    expect(parsePageRange('7', 763, 200)).toEqual({ from: 7, to: 7 });
    for (const bad of ['', '0-3', '5-2', '1-201', '900', 'abc', '1-2-3']) expect(parsePageRange(bad, 763, 200)).toBeNull();
  });
  it('drops the extension and composes macOS file names', () => {
    expect(titleFromFile('회의록 v1.2.hwpx')).toBe('회의록 v1.2');
    expect(titleFromFile('한글.hwp'.normalize('NFD'))).toBe('한글');
  });
});

describe('page backgrounds', () => {
  const src = 'data:image/jpeg;base64,/9j/4AAQ';
  it('survive a .sketchnote round trip and appear in SVG export', () => {
    const nb = newNotebook('doc', 'blank');
    nb.pages[0].bg = { id: 'b1', src };
    const back = notebookFromJson(notebookToJson(nb))!;
    expect(back.pages[0].bg).toEqual({ id: 'b1', src });
    expect(pageToSvg(back.pages[0])).toContain(`href="${src}"`);
  });
  it('are dropped when they are not plain image data', () => {
    for (const bad of ['https://example.com/a.png', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,AA"onload="x', 5]) {
      const nb = JSON.parse(JSON.stringify(newNotebook('doc')));
      nb.pages[0].bg = { id: 'b', src: bad };
      expect(notebookFromJson(JSON.stringify(nb))!.pages[0].bg).toBeUndefined();
    }
  });
});

// Pins what src/hwp.ts relies on, so an engine upgrade that changes it fails here.
describe('rhwp engine contract', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).measureTextWidth = (_f: string, t: string) => t.length * 10;
    await init({ module_or_path: readFileSync(createRequire(import.meta.url).resolve('@rhwp/core/rhwp_bg.wasm')) });
  });
  const make = () => { const d = HwpDocument.createEmpty(); d.createBlankDocument(); d.insertText(0, 0, 0, '안녕하세요 한글'); return d; };

  it.each(['hwp', 'hwpx'] as const)('opens a %s file', (kind) => {
    const file = kind === 'hwp' ? make().exportHwp() : make().exportHwpx();
    expect(detectImport(file)).toBe('hwp');
    const doc = new HwpDocument(file);
    expect(doc.pageCount()).toBe(1);
    const info = JSON.parse(doc.getPageInfo(0));
    expect(info.width).toBeGreaterThan(100);
    expect(info.height).toBeGreaterThan(info.width);
    expect(doc.renderPageSvg(0).replace(/<[^>]+>/g, '')).toContain('안');
    doc.free();
  });
  it('reports missing and wrong passwords with the messages we look for', () => {
    const locked = make().exportHwpWithPassword('비밀1234');
    expect(() => new HwpDocument(locked)).toThrow(/비밀번호가 필요/);
    expect(() => HwpDocument.openWithPassword(locked, 'nope')).toThrow(/비밀번호가 일치하지 않/);
    expect(HwpDocument.openWithPassword(locked, '비밀1234').pageCount()).toBe(1);
  });
});
