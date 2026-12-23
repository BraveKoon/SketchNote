import { PAGE_H, PAGE_W, parseNotebook, type Item, type Notebook, type Page } from './model';

// ---------- PDF (JPEG pages, no dependencies) ----------

export interface PdfPage { jpeg: Uint8Array; pxW: number; pxH: number }

/** Builds a minimal PDF where every page is a full-bleed JPEG sized to A4-like points. */
export function buildPdf(pages: PdfPage[], ptW = 595.28, ptH = (595.28 * PAGE_H) / PAGE_W): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const push = (b: Uint8Array | string) => { const u = typeof b === 'string' ? enc.encode(b) : b; chunks.push(u); pos += u.length; };
  const obj = (n: number, body: string | (() => void)) => {
    offsets[n] = pos;
    push(`${n} 0 obj\n`);
    if (typeof body === 'string') push(body); else body();
    push('\nendobj\n');
  };
  // Object ids: 1 catalog, 2 pages, then per page: page, content, image.
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  pages.forEach((p, i) => {
    const pg = 3 + i * 3, ct = pg + 1, im = pg + 2;
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW.toFixed(2)} ${ptH.toFixed(2)}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`);
    const content = `q ${ptW.toFixed(2)} 0 0 ${ptH.toFixed(2)} 0 0 cm /Im0 Do Q`;
    obj(ct, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(im, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.pxW} /Height ${p.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg);
      push('\nendstream');
    });
  });
  const count = 3 + pages.length * 3;
  const xref = pos;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let i = 1; i < count; i++) push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(pos);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

// ---------- SVG ----------

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r2 = (n: number) => Math.round(n * 100) / 100;

function itemSvg(it: Item): string {
  switch (it.t) {
    case 'stroke': {
      const n = it.pts.length / 3;
      const hl = it.kind === 'highlighter';
      const w = hl ? it.size * 3 : it.kind === 'marker' ? it.size * 1.6 : it.size;
      const op = hl ? 0.35 : it.kind === 'pencil' ? 0.82 : it.kind === 'marker' ? 0.92 : 1;
      if (n === 1) return `<circle cx="${r2(it.pts[0])}" cy="${r2(it.pts[1])}" r="${r2(w / 2)}" fill="${it.color}" opacity="${op}"/>`;
      let d = `M${r2(it.pts[0])} ${r2(it.pts[1])}`;
      for (let i = 1; i < n - 1; i++) d += `Q${r2(it.pts[i * 3])} ${r2(it.pts[i * 3 + 1])} ${r2((it.pts[i * 3] + it.pts[i * 3 + 3]) / 2)} ${r2((it.pts[i * 3 + 1] + it.pts[i * 3 + 4]) / 2)}`;
      d += `L${r2(it.pts[(n - 1) * 3])} ${r2(it.pts[(n - 1) * 3 + 1])}`;
      return `<path d="${d}" fill="none" stroke="${it.color}" stroke-width="${r2(w)}" stroke-linecap="${hl ? 'butt' : 'round'}" stroke-linejoin="round" opacity="${op}"/>`;
    }
    case 'shape': {
      const a = `fill="none" stroke="${it.color}" stroke-width="${it.size}" stroke-linecap="round" stroke-linejoin="round"`;
      if (it.kind === 'rect') return `<rect x="${r2(Math.min(it.x1, it.x2))}" y="${r2(Math.min(it.y1, it.y2))}" width="${r2(Math.abs(it.x2 - it.x1))}" height="${r2(Math.abs(it.y2 - it.y1))}" ${a}/>`;
      if (it.kind === 'ellipse') return `<ellipse cx="${r2((it.x1 + it.x2) / 2)}" cy="${r2((it.y1 + it.y2) / 2)}" rx="${r2(Math.abs(it.x2 - it.x1) / 2)}" ry="${r2(Math.abs(it.y2 - it.y1) / 2)}" ${a}/>`;
      let d = `M${r2(it.x1)} ${r2(it.y1)}L${r2(it.x2)} ${r2(it.y2)}`;
      if (it.kind === 'arrow') {
        const ang = Math.atan2(it.y2 - it.y1, it.x2 - it.x1), head = Math.max(12, it.size * 4);
        for (const dd of [-0.45, 0.45]) d += `M${r2(it.x2)} ${r2(it.y2)}L${r2(it.x2 - head * Math.cos(ang + dd))} ${r2(it.y2 - head * Math.sin(ang + dd))}`;
      }
      return `<path d="${d}" ${a}/>`;
    }
    case 'text':
      return it.text.split('\n').map((l, i) => `<text x="${r2(it.x)}" y="${r2(it.y + i * it.size * 1.3 + it.size * 0.85)}" font-size="${r2(it.size)}" fill="${it.color}" font-family="sans-serif" xml:space="preserve">${esc(l)}</text>`).join('');
    case 'image':
      return `<image x="${r2(it.x)}" y="${r2(it.y)}" width="${r2(it.w)}" height="${r2(it.h)}" href="${esc(it.src)}"/>`;
  }
}

export function pageToSvg(page: Page): string {
  const bg = page.bg ? `<image x="0" y="0" width="${PAGE_W}" height="${PAGE_H}" preserveAspectRatio="none" href="${esc(page.bg.src)}"/>\n` : '';
  const body = bg + page.items.map(itemSvg).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_W}" height="${PAGE_H}" viewBox="0 0 ${PAGE_W} ${PAGE_H}">\n<rect width="${PAGE_W}" height="${PAGE_H}" fill="#FFFFFF"/>\n${body}\n</svg>\n`;
}

// ---------- .sketchnote (JSON backup / sharing) ----------

export function notebookToJson(nb: Notebook): string {
  return JSON.stringify(nb);
}

export function notebookFromJson(text: string): Notebook | null {
  try { return parseNotebook(JSON.parse(text)); } catch { return null; }
}

export function safeFileName(name: string): string {
  return (name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'SketchNote').slice(0, 80);
}
