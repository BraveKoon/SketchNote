export type ImportKind = 'note' | 'hwp';

/** Decides what an imported file is from its first bytes; names and MIME types are unreliable, especially on iOS. */
export function detectImport(bytes: Uint8Array): ImportKind | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return 'hwp'; // HWP 5 (OLE compound file)
  if (starts(0x50, 0x4b, 0x03, 0x04)) return 'hwp'; // HWPX (ZIP)
  const head = new TextDecoder('utf-8').decode(bytes.subarray(0, 64)).replace(/^\uFEFF/, '').trimStart();
  if (head.startsWith('HWP Document File')) return 'hwp'; // HWP 3
  if (head.startsWith('{')) return 'note';
  return null;
}

/** "장보기.hwpx" → "장보기" */
export function titleFromFile(name: string): string {
  return name.replace(/\.[^.]{1,10}$/, '').normalize('NFC').trim().slice(0, 120);
}

/** Parses "3-20", "3~20" or "7" (1-based, inclusive). Null when it is not a valid range of at most `max` pages. */
export function parsePageRange(text: string, count: number, max: number): { from: number; to: number } | null {
  const m = /^\s*(\d{1,6})\s*(?:[-~–]\s*(\d{1,6})\s*)?$/.exec(text);
  if (!m) return null;
  const from = Number(m[1]);
  const to = Math.min(m[2] ? Number(m[2]) : from, count);
  if (from < 1 || from > to || to - from + 1 > max) return null;
  return { from, to };
}
