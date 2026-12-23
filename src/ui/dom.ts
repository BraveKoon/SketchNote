import { t } from '../i18n';

type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown> & { class?: string; on?: Record<string, (e: Event & { target: EventTarget | null }) => void>; html?: string };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('aria-')) { if (v !== undefined && v !== null) el.setAttribute(k, String(v)); continue; }
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'on') for (const [ev, fn] of Object.entries(v as Record<string, EventListener>)) el.addEventListener(ev, fn);
    else if (k === 'html') el.innerHTML = String(v); // only ever called with our own static SVG strings
    else if (k in el && k !== 'list') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

const svg = (body: string) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const icons = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  undo: svg('<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 010 12" transform="translate(0 -5)"/>'),
  redo: svg('<path d="M15 7l5 5-5 5"/><path d="M20 12H10a6 6 0 000 12" transform="translate(0 -5)"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  more: svg('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
  chevL: svg('<path d="M14 6l-6 6 6 6"/>'),
  chevR: svg('<path d="M10 6l6 6-6 6"/>'),
  pen: svg('<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19z"/><path d="M14 7l3 3"/>'),
  pencil: svg('<path d="M4 20l1.2-4.2L17 4a2 2 0 012.8 0l.2.2a2 2 0 010 2.8L8.2 18.8z"/><path d="M13.5 7.5l3 3"/><path d="M4 20h4" opacity=".0"/>'),
  marker: svg('<path d="M9 4l11 11-5 5L4 9z"/><path d="M4 9l-1 6 3 3 5-1"/><path d="M3 21h6"/>'),
  highlighter: svg('<path d="M14 4l6 6-8 8-6-6z"/><path d="M6 12l-2 6 3 1 3-1"/><path d="M3 21h18" stroke-width="3" opacity=".45"/>'),
  eraser: svg('<path d="M8 20h12"/><path d="M5.5 14.5l8.5-9a2 2 0 013 0l2.5 2.5a2 2 0 010 3L12 19H8l-2.5-2.5a2 2 0 010-2z"/><path d="M9 10l7 7"/>'),
  lasso: svg('<ellipse cx="12" cy="9" rx="8" ry="5.5" stroke-dasharray="3 2.6"/><path d="M8.5 13.6C7 16 8.5 19 11 19c1.2 0 2-.7 2-1.7"/>'),
  shape: svg('<rect x="3.5" y="11" width="9" height="9" rx="1.5"/><circle cx="15.5" cy="8.5" r="5"/>'),
  text: svg('<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'),
  image: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/>'),
  copy: svg('<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7.5a2 2 0 002 2h2.5"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 01-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 01-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 012.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 012.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
  download: svg('<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"/>'),
  upload: svg('<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 19h14"/>'),
  fit: svg('<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>'),
  logo: '<svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#D97757"/><path d="M13 35l1.6-6.4L30 13.2a3 3 0 014.2 4.2L18.8 32.8z" fill="#fff"/><path d="M12 36h24" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".75"/></svg>',
};

let toastTimer = 0;
export function toast(msg: string): void {
  let el = document.querySelector<HTMLElement>('.sn-toast');
  if (!el) { el = h('div', { class: 'sn-toast', role: 'status', 'aria-live': 'polite' }); document.querySelector('.sn-app')?.append(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove('show'), 2200);
}

export interface MenuItem { label: string; icon?: string; danger?: boolean; onClick: () => void; sep?: boolean; checked?: boolean }

/** Small popover menu anchored under (or above) a button. Closes on outside tap / Escape. */
export function menu(anchor: HTMLElement, items: MenuItem[], opts: { above?: boolean; align?: 'left' | 'right' } = {}): void {
  closeMenus();
  const app = document.querySelector('.sn-app') as HTMLElement;
  const box = h('div', { class: 'sn-menu', role: 'menu' });
  for (const it of items) {
    if (it.sep) { box.append(h('div', { class: 'sn-menu-sep' })); }
    box.append(h('button', {
      class: 'sn-menu-item' + (it.danger ? ' danger' : '') + (it.checked ? ' checked' : ''), role: 'menuitem', type: 'button',
      on: { click: () => { closeMenus(); it.onClick(); } },
    }, it.icon ? h('span', { class: 'ic', html: it.icon }) : null, h('span', {}, it.label), it.checked ? h('span', { class: 'tick' }, '✓') : null));
  }
  const shield = h('div', { class: 'sn-shield', on: { pointerdown: closeMenus } });
  app.append(shield, box);
  const a = anchor.getBoundingClientRect(), r = app.getBoundingClientRect();
  const mw = box.offsetWidth, mh = box.offsetHeight;
  let left = (opts.align === 'left' ? a.left : a.right - mw) - r.left;
  left = Math.max(8, Math.min(left, r.width - mw - 8));
  let top = opts.above ? a.top - r.top - mh - 8 : a.bottom - r.top + 8;
  top = Math.max(8, Math.min(top, r.height - mh - 8));
  box.style.left = left + 'px'; box.style.top = top + 'px';
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') closeMenus(); };
  window.addEventListener('keydown', esc);
  box.dataset.cleanup = '1';
  (box as unknown as { _off: () => void })._off = () => window.removeEventListener('keydown', esc);
}
export function closeMenus(): void {
  document.querySelectorAll<HTMLElement>('.sn-menu').forEach((m) => { (m as unknown as { _off?: () => void })._off?.(); m.remove(); });
  document.querySelectorAll('.sn-shield').forEach((s) => s.remove());
}

export function modal(build: (close: () => void) => HTMLElement[], opts: { wide?: boolean; label?: string; sticky?: boolean } = {}): void {
  const app = document.querySelector('.sn-app') as HTMLElement;
  const prevFocus = document.activeElement as HTMLElement | null;
  const close = () => { overlay.remove(); window.removeEventListener('keydown', onKey); prevFocus?.focus?.(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !opts.sticky) close(); }; // sticky: only its own buttons close it
  const card = h('div', { class: 'sn-modal' + (opts.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.label ?? '' }, ...build(close));
  const overlay = h('div', { class: 'sn-overlay', on: { pointerdown: (e) => { if (e.target === overlay && !opts.sticky) close(); } } }, card);
  app.append(overlay);
  window.addEventListener('keydown', onKey);
  (card.querySelector('input,button.primary') as HTMLElement | null)?.focus();
}

export function confirmDialog(title: string, body: string, okLabel: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;
    const answer = (v: boolean, close: () => void) => { answered = true; close(); resolve(v); };
    modal((close) => {
      const obs = new MutationObserver(() => { if (!document.body.contains(card) && !answered) { answered = true; resolve(false); obs.disconnect(); } });
      const card = h('div', { class: 'sn-modal-body' }, h('h2', {}, title), h('p', { class: 'muted' }, body));
      obs.observe(document.body, { childList: true, subtree: true });
      return [card, h('div', { class: 'sn-actions' },
        h('button', { class: 'sn-btn ghost', type: 'button', on: { click: () => answer(false, close) } }, t('cancel')),
        h('button', { class: 'sn-btn primary' + (danger ? ' danger' : ''), type: 'button', on: { click: () => answer(true, close) } }, okLabel))];
    }, { label: title });
  });
}

export function promptDialog(title: string, value: string, okLabel: string, opts: { body?: string; password?: boolean } = {}): Promise<string | null> {
  return new Promise((resolve) => {
    let answered = false;
    modal((close) => {
      const input = h('input', { class: 'sn-input', type: opts.password ? 'password' : 'text', value, maxLength: 120, autocomplete: 'off', 'aria-label': title, on: { keydown: (e) => { if ((e as KeyboardEvent).key === 'Enter') go(); } } });
      const go = () => { answered = true; close(); resolve(opts.password ? input.value : input.value.trim() || value); };
      const card = h('div', { class: 'sn-modal-body' }, h('h2', {}, title), opts.body ? h('p', { class: 'muted' }, opts.body) : null, input);
      const obs = new MutationObserver(() => { if (!document.body.contains(card) && !answered) { answered = true; resolve(null); obs.disconnect(); } });
      obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => input.select(), 30);
      return [card, h('div', { class: 'sn-actions' },
        h('button', { class: 'sn-btn ghost', type: 'button', on: { click: () => { answered = true; close(); resolve(null); } } }, t('cancel')),
        h('button', { class: 'sn-btn primary', type: 'button', on: { click: go } }, okLabel))];
    }, { label: title });
  });
}
