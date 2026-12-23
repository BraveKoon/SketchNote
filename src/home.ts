// Everything outside the editor: the floating tab bar (home / files / search / tools) and the
// full-screen page of each tool. Same structure and measurements as SketchPDF.
import { COVER_COLORS, PAGE_W, type Template } from './model';
import { listMeta, type NotebookMeta } from './store';
import { formatAgo, t, type Dict } from './i18n';
import { drawTemplate } from './render';
import { lastPageIndex } from './recent';
import { CATEGORIES, HOME_TOOLS, QUICK_IDS, formatSize, searchTools, type ExportKind, type HomeTool, type ToolCategory } from './tools';
import { h, icons, menu, toast, type MenuItem } from './ui/dom';

export const TEMPLATES: Template[] = ['lined', 'blank', 'grid', 'dot', 'cornell'];
type TabId = 'home' | 'files' | 'search' | 'tools';
const TABS: { id: TabId; icon: string; label: keyof Dict }[] = [
  { id: 'home', icon: '🏠', label: 'tab_home' },
  { id: 'files', icon: '📁', label: 'tab_files' },
  { id: 'search', icon: '🔍', label: 'tab_search' },
  { id: 'tools', icon: '🧰', label: 'tab_tools' },
];
const PROMOS: { icon: string; title: keyof Dict; body: keyof Dict }[] = [
  { icon: '✏️', title: 'promo_free', body: 'promo_free_d' },
  { icon: '📄', title: 'promo_hwp', body: 'promo_hwp_d' },
  { icon: '🔒', title: 'promo_local', body: 'promo_local_d' },
];

export interface ExportResult { name: string; blob: Blob }
export interface HomeActions {
  openNote(id: string): Promise<void>;
  createNote(title: string, template: Template, color: string): Promise<void>;
  /** Lets the user pick a file and turns it into a note (which then opens). */
  importWith(accept: string, photo?: boolean): Promise<void>;
  exportNote(id: string, kind: ExportKind, page: number): Promise<ExportResult | null>;
  save(result: ExportResult): Promise<void>;
  noteMenu(m: NotebookMeta): MenuItem[];
  openSettings(): void;
}

export function createHome(root: HTMLElement, act: HomeActions): { render(): Promise<void>; closeTool(): void } {
  let tab: TabId = 'home';
  let tool: HomeTool | null = null;
  let category: ToolCategory | null = null;
  let query = '';
  let metas: NotebookMeta[] = [];
  let shown = ''; // which page is on screen, to keep its scroll position across refreshes
  let cleanup: () => void = () => undefined;

  const emoji = (s: string, cls: string) => h('span', { class: cls, 'aria-hidden': true }, s);
  const page = (...children: Parameters<typeof h>[2][]) => h('div', { class: 'sn-page' }, h('div', { class: 'sn-page-in' }, ...children));
  const empty = (text: string) => h('p', { class: 'sn-none' }, text);
  const backTo = (label: string, onClick: () => void) => h('button', { class: 'sn-back', type: 'button', on: { click: onClick } }, `‹ ${label}`);

  function go(next: TabId): void { tab = next; tool = null; shown = ''; paint(); }
  function openTool(next: HomeTool): void { tool = next; paint(); }
  function closeTool(): void { tool = null; }

  // ---------- shared pieces ----------
  function toolCard(x: HomeTool): HTMLElement {
    return h('button', { class: 'sn-tcard', type: 'button', on: { click: () => openTool(x) } },
      emoji(x.icon, 'ic'), h('span', { class: 'ttl' }, t(x.title)), h('span', { class: 'desc' }, t(x.desc)));
  }

  function thumb(m: NotebookMeta): HTMLElement {
    return h('span', { class: 'sn-thumb', style: `--nb:${m.color}` }, m.thumb ? h('img', { src: m.thumb, alt: '', draggable: false }) : null);
  }
  const where = (m: NotebookMeta) => `${t('pageAt', { n: lastPageIndex(m.id, m.pageCount) + 1, m: m.pageCount })} · ${formatAgo(m.updatedAt)}`;

  function noteRow(m: NotebookMeta): HTMLElement {
    const more = h('button', { class: 'sn-row-more', type: 'button', 'aria-label': `${t('more')}: ${m.title}` }, '⋯');
    more.addEventListener('click', () => menu(more, act.noteMenu(m)));
    return h('div', { class: 'sn-note', role: 'listitem' },
      h('button', { class: 'sn-note-open', type: 'button', 'aria-label': `${t('continueTitle')}: ${m.title}, ${where(m)}`, on: { click: () => void act.openNote(m.id) } },
        thumb(m), h('span', { class: 'txt' }, h('span', { class: 'ttl' }, m.title), h('span', { class: 'sub' }, where(m)))),
      more);
  }
  const noteList = (list: NotebookMeta[]) => h('div', { role: 'list' }, list.map(noteRow));

  // ---------- tabs ----------
  function homeTab(): HTMLElement {
    const quick = QUICK_IDS.map((id) => HOME_TOOLS.find((x) => x.id === id)!);
    return page(
      h('header', { class: 'sn-brandbar' }, h('span', { class: 'mark', html: icons.logo }), h('span', { class: 'name' }, t('appName')),
        h('button', { class: 'sn-icon-btn', type: 'button', 'aria-label': t('settings'), title: t('settings'), html: icons.gear, on: { click: act.openSettings } })),
      h('h1', { class: 'sn-h1 first' }, t('welcome')),
      h('div', { class: 'sn-hscroll sn-promos' }, PROMOS.map((p) => h('div', { class: 'sn-promo' }, emoji(p.icon, 'art'),
        h('div', {}, h('strong', {}, t(p.title)), h('p', {}, t(p.body)))))),
      h('h2', { class: 'sn-h2' }, t('whatToDo')),
      h('div', { class: 'sn-hscroll sn-quick' }, quick.map((x) => h('button', { type: 'button', on: { click: () => openTool(x) } }, emoji(x.icon, 'tile'), h('span', {}, t(x.title))))),
      h('div', { class: 'sn-under' }, h('h2', {}, t('recentWork'))),
      metas.length ? noteList(metas) : empty(t('homeEmpty')));
  }

  function filesTab(): HTMLElement {
    const row = (icon: string, label: string, onClick: () => void) =>
      h('button', { class: 'sn-place', type: 'button', on: { click: onClick } }, emoji(icon, 'ic'), h('span', {}, label), emoji('›', 'chev'));
    return page(
      h('h1', { class: 'sn-h1' }, t('places')),
      h('div', { class: 'sn-places' },
        row('🕘', t('recentWork'), () => go('home')),
        row('📁', t('fromFiles'), () => void act.importWith('.hwp,.hwpx,.sketchnote,.json,application/json')),
        row('🖼️', t('do_photo'), () => void act.importWith('image/*', true))),
      h('h2', { class: 'sn-h3' }, t('storedHere')),
      metas.length ? noteList(metas) : empty(t('filesEmpty')));
  }

  function searchTab(): HTMLElement {
    const results = h('div', { 'aria-live': 'polite' });
    const update = () => {
      const q = query.trim().toLowerCase();
      const tools = searchTools(q, t);
      const notes = q ? metas.filter((m) => m.title.toLowerCase().includes(q)) : [];
      const parts: (HTMLElement | string | false)[] = [
        !q && empty(t('searchHint')),
        q && !tools.length && !notes.length && empty(t('noResults')),
        tools.length > 0 && h('h2', { class: 'sn-h3' }, t('tab_tools')),
        tools.length > 0 && h('div', { class: 'sn-tgrid' }, tools.map(toolCard)),
        notes.length > 0 && h('h2', { class: 'sn-h3' }, t('notes')),
        notes.length > 0 && noteList(notes),
      ];
      results.replaceChildren(...parts.filter((x): x is HTMLElement => x instanceof HTMLElement));
    };
    const input = h('input', { type: 'search', placeholder: t('search'), value: query, 'aria-label': t('search'), autocomplete: 'off', on: { input: (e) => { query = (e.target as HTMLInputElement).value; update(); } } });
    update();
    return page(h('label', { class: 'sn-searchbox' }, emoji('🔍', 'ic'), input), results);
  }

  function toolsTab(): HTMLElement {
    const grid = h('div', { class: 'sn-tgrid' });
    const bar = h('div', { class: 'sn-hscroll sn-cats', role: 'tablist' });
    const update = () => {
      bar.replaceChildren(...[null, ...CATEGORIES].map((c) => h('button', { type: 'button', role: 'tab', 'aria-selected': c === category, on: { click: () => { category = c; update(); } } },
        t(c ? (`cat_${c}` as keyof Dict) : 'cat_all'))));
      grid.replaceChildren(...HOME_TOOLS.filter((x) => !category || x.cat === category).map(toolCard));
    };
    update();
    return page(h('h1', { class: 'sn-h1' }, t('tab_tools')), bar, grid);
  }

  // ---------- tool pages ----------
  function createForm(x: HomeTool): HTMLElement[] {
    let template: Template = x.template ?? 'lined';
    let color = COVER_COLORS[0];
    const title = h('input', { class: 'sn-input', type: 'text', placeholder: t('untitled'), maxLength: 120, 'aria-label': t('noteTitle') });
    const choices = h('div', { class: 'sn-choices', role: 'radiogroup', 'aria-label': t('template') });
    const covers = h('div', { class: 'sn-covers', role: 'radiogroup', 'aria-label': t('cover') });
    const update = () => {
      choices.replaceChildren(...TEMPLATES.map((tp) => {
        const cv = h('canvas', { width: 128, height: 181 });
        const c = cv.getContext('2d')!; c.scale(128 / PAGE_W, 128 / PAGE_W); drawTemplate(c, tp);
        return h('button', { class: 'sn-choice' + (tp === template ? ' on' : ''), type: 'button', role: 'radio', 'aria-checked': tp === template, on: { click: () => { template = tp; update(); } } }, cv, h('span', {}, t(`tpl_${tp}` as keyof Dict)));
      }));
      covers.replaceChildren(...COVER_COLORS.map((c) => h('button', { class: c === color ? 'on' : '', type: 'button', role: 'radio', 'aria-checked': c === color, 'aria-label': c, style: `background:${c}`, on: { click: () => { color = c; update(); } } })));
    };
    update();
    const create = h('button', { class: 'sn-btn primary big sn-run', type: 'button', on: { click: () => start() } }, t('create'));
    function start(): void {
      if (create.disabled) return; // a double tap must not make two notes
      create.disabled = true;
      act.createNote(title.value.trim() || t('untitled'), template, color).catch(() => { create.disabled = false; toast(t('saveFailed')); });
    }
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) start(); });
    return [
      h('div', { class: 'sn-label' }, t('noteTitle')), title,
      h('div', { class: 'sn-label' }, t('template')), choices,
      h('div', { class: 'sn-label' }, t('cover')), covers,
      create,
    ];
  }

  function exportForm(x: HomeTool): HTMLElement[] {
    if (!metas.length) return [empty(t('exportEmpty')), h('button', { class: 'sn-btn primary big sn-run', type: 'button', on: { click: () => openTool(HOME_TOOLS[0]) } }, t('do_new'))];
    let picked = metas[0];
    let url = '';
    cleanup = () => { if (url) URL.revokeObjectURL(url); };
    const list = h('div', { class: 'sn-pick', role: 'radiogroup', 'aria-label': t('chooseNote') });
    const pageNo = h('input', { class: 'sn-input', type: 'number', inputMode: 'numeric', min: 1, 'aria-label': t('pageNumber') });
    const pageLabel = h('div', { class: 'sn-label' });
    const result = h('div', { 'aria-live': 'polite' });
    const run = h('button', { class: 'sn-btn primary big sn-run', type: 'button' }, t('run'));
    const pick = (m: NotebookMeta) => {
      picked = m;
      pageNo.max = String(m.pageCount);
      pageNo.value = String(lastPageIndex(m.id, m.pageCount) + 1);
      pageLabel.textContent = `${t('pageNumber')} (1–${m.pageCount})`;
      result.replaceChildren();
      for (const b of list.children) b.setAttribute('aria-checked', String((b as HTMLElement).dataset.id === m.id));
    };
    list.append(...metas.map((m) => {
      const b = h('button', { type: 'button', role: 'radio', on: { click: () => pick(m) } }, thumb(m), h('span', { class: 'txt' }, h('span', { class: 'ttl' }, m.title), h('span', { class: 'sub' }, where(m))));
      b.dataset.id = m.id;
      return b;
    }));
    pick(picked);
    run.addEventListener('click', () => void (async () => {
      const n = Number(pageNo.value);
      if (x.onePage && !(Number.isInteger(n) && n >= 1 && n <= picked.pageCount)) { toast(t('pageBad', { m: picked.pageCount })); return; }
      const m = picked;
      run.disabled = true; run.textContent = t('rendering');
      try {
        const out = await act.exportNote(m.id, x.format!, n - 1);
        if (!out) throw new Error('note not found');
        if (picked !== m || !result.isConnected) return; // moved on meanwhile
        cleanup();
        url = x.format === 'png' ? URL.createObjectURL(out.blob) : '';
        result.replaceChildren(h('div', { class: 'sn-result' },
          url || m.thumb ? h('img', { src: url || m.thumb, alt: '' }) : null,
          h('div', { class: 'txt' }, h('div', { class: 'ttl' }, out.name), h('div', { class: 'sub' }, formatSize(out.blob.size))),
          h('div', { class: 'btns' },
            h('button', { class: 'sn-btn primary', type: 'button', on: { click: () => void act.save(out) } }, t('saveShare')),
            h('button', { class: 'sn-btn ghost', type: 'button', on: { click: () => void act.openNote(m.id) } }, t('continueTitle')))));
        result.scrollIntoView({ block: 'nearest' });
      } catch (e) {
        console.warn('export failed', e);
        toast(t('exportFailed'));
      } finally { run.disabled = false; run.textContent = t('run'); }
    })());
    return [h('div', { class: 'sn-label' }, t('chooseNote')), list, ...(x.onePage ? [pageLabel, pageNo] : []), run, result];
  }

  function toolPage(x: HomeTool): HTMLElement {
    const body = x.cat === 'create' ? createForm(x) : x.cat === 'export' ? exportForm(x)
      : [h('button', { class: 'sn-btn ghost big sn-run', type: 'button', on: { click: () => void act.importWith(x.accept!, x.photo) } }, t(x.photo ? 'choosePhoto' : 'chooseFile'))];
    const el = page(backTo(t('goBack'), () => { closeTool(); paint(); }), h('h1', { class: 'sn-tool-title' }, `${t(x.title)}`), h('p', { class: 'sn-tool-desc' }, t(x.desc)), ...body);
    el.classList.add('sn-tool-page');
    return el;
  }

  // ---------- frame ----------
  function paint(): void {
    const key = tool ? `tool:${tool.id}` : tab;
    const top = key === shown ? root.querySelector('.sn-page')?.scrollTop ?? 0 : 0;
    cleanup(); cleanup = () => undefined;
    const body = tool ? toolPage(tool) : { home: homeTab, files: filesTab, search: searchTab, tools: toolsTab }[tab]();
    const bar = tool ? null : h('div', { class: 'sn-tabwrap' }, h('nav', { class: 'sn-tabbar', role: 'tablist', 'aria-label': t('appName') }, TABS.map((x) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': x.id === tab, on: { click: () => go(x.id) } }, emoji(x.icon, 'ic'), h('span', {}, t(x.label))))));
    root.replaceChildren(body, ...(bar ? [bar] : []));
    shown = key;
    body.scrollTop = top;
  }

  return {
    async render() { metas = await listMeta(); paint(); },
    closeTool,
  };
}

