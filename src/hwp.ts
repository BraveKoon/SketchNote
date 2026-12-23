// HWP / HWPX import. Pages are drawn by rhwp (MIT, Rust → WebAssembly) entirely on the device and
// become locked page backgrounds to write on. The engine is ~12 MB, so it loads on first use only.
import type { HwpDocument } from '@rhwp/core';
import wasmUrl from '@rhwp/core/rhwp_bg.wasm?url';
import { PAGE_H, PAGE_W } from './model';

export type { HwpDocument };
export class HwpEngineError extends Error {}
export class HwpPasswordError extends Error { constructor(readonly wrong: boolean) { super('password'); } }

type Engine = typeof import('@rhwp/core');
let engine: Promise<Engine> | null = null;

function loadEngine(): Promise<Engine> {
  engine ??= (async () => {
    // The layout code asks the browser how wide text is.
    const ctx = document.createElement('canvas').getContext('2d')!;
    let last = '';
    (globalThis as unknown as Record<string, unknown>).measureTextWidth = (font: string, text: string) => {
      if (font !== last) { ctx.font = font; last = font; }
      return ctx.measureText(text).width;
    };
    const [mod, bytes] = await Promise.all([
      import('@rhwp/core'),
      fetch(wasmUrl).then((r) => { if (!r.ok) throw new Error(`wasm ${r.status}`); return r.arrayBuffer(); }),
    ]);
    await mod.default({ module_or_path: bytes }); // bytes, so custom schemes (app://, capacitor://) need no wasm MIME type
    return mod;
  })().catch((e) => { engine = null; throw new HwpEngineError(String(e)); });
  return engine;
}

/** Opens a document. The caller must call free() on it. */
export async function openHwp(bytes: Uint8Array, password?: string): Promise<HwpDocument> {
  const { HwpDocument } = await loadEngine();
  try {
    return password === undefined ? new HwpDocument(bytes) : HwpDocument.openWithPassword(bytes, password);
  } catch (e) {
    const msg = String(e);
    if (msg.includes('비밀번호가 필요')) throw new HwpPasswordError(false);
    if (msg.includes('비밀번호가 일치하지 않')) throw new HwpPasswordError(true);
    throw e;
  }
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const probe = document.createElement('canvas');
function fingerprint(c: HTMLCanvasElement): number {
  probe.width = 410; probe.height = 580;
  const ctx = probe.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(c, 0, 0, 410, 580);
  const d = ctx.getImageData(0, 0, 410, 580).data;
  let s = 0;
  for (let i = 0; i < d.length; i += 4) s = (s * 31 + d[i] * 3 + d[i + 1] * 5 + d[i + 2]) >>> 0;
  return s;
}

/** Draws one document page (0-based) on white note paper, centred and never stretched, and returns it as a JPEG. */
export async function renderHwpPage(doc: HwpDocument, index: number): Promise<string> {
  const RES = 2; // pixels per note unit
  const info = JSON.parse(doc.getPageInfo(index)) as { width: number; height: number };
  const scale = Math.min(PAGE_W / info.width, PAGE_H / info.height) * RES;
  const page = document.createElement('canvas');
  doc.renderPageToCanvas(index, page, scale);

  // Pictures inside the document decode asynchronously and show up only on a later draw.
  const pictures = [...doc.renderPageSvg(index).matchAll(/href="(data:image\/[^"]+)"/g)].map((m) => m[1]);
  if (pictures.length) {
    await Promise.all(pictures.map((src) => { const i = new Image(); i.src = src; return i.decode().catch(() => undefined); }));
    let prev = -1;
    for (let n = 0; n < 8; n++) {
      await wait(60);
      doc.renderPageToCanvas(index, page, scale);
      const now = fingerprint(page);
      if (now === prev) break;
      prev = now;
    }
  }

  const out = document.createElement('canvas');
  out.width = PAGE_W * RES; out.height = PAGE_H * RES;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(page, Math.round((out.width - page.width) / 2), Math.round((out.height - page.height) / 2));
  const src = out.toDataURL('image/jpeg', 0.88);
  page.width = out.width = 0; // iOS keeps canvas memory until it is resized
  return src;
}
