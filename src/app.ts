import { COVER_COLORS, PAGE_W, newNotebook, newPage, uid, type Notebook, type ShapeKind, type Template } from './model';
import { Editor, DEFAULT_STYLES, type Tool } from './editor';
import { deleteNotebook, listMeta, loadNotebook, requestPersistence, saveNotebook, type NotebookMeta } from './store';
import { loadSettings, saveSettings, type FingerMode, type Settings } from './settings';
import { formatAgo, formatDate, setLang, t, type Dict } from './i18n';
import { buildPdf, notebookFromJson, notebookToJson, pageToSvg, safeFileName } from './export';
import { drawTemplate, ensureImages, imagesReady, renderPageToCanvas } from './render';
import { detectImport, parsePageRange, titleFromFile } from './filetype';
import { HwpEngineError, HwpPasswordError, openHwp, renderHwpPage, type HwpDocument } from './hwp';
import { forgetPage, lastPageIndex, recentNotes, rememberPage, resumeIndex } from './recent';
import { isNative, pickFile, readImage, saveFile } from './platform';
import { closeMenus, confirmDialog, h, icons, menu, modal, promptDialog, toast, type MenuItem } from './ui/dom';


const TEMPLATES: Template[] = ['lined', 'blank', 'grid', 'dot', 'cornell'];
const PALETTE = ['#1f1b16', '#6B7280', '#B91C1C', '#D97757', '#F59E0B', '#FACC15', '#65A30D', '#0F766E', '#2563EB', '#7C3AED', '#DB2777', '#8B5E3C'];
const TOOLS: { id: Tool | 'image'; icon: string; label: keyof Dict }[] = [
  { id: 'pen', icon: icons.pen, label: 'tool_pen' },
  { id: 'pencil', icon: icons.pencil, label: 'tool_pencil' },
  { id: 'marker', icon: icons.marker, label: 'tool_marker' },
  { id: 'highlighter', icon: icons.highlighter, label: 'tool_highlighter' },
  { id: 'eraser', icon: icons.eraser, label: 'tool_eraser' },
  { id: 'lasso', icon: icons.lasso, label: 'tool_lasso' },
  { id: 'shape', icon: icons.shape, label: 'tool_shape' },
  { id: 'text', icon: icons.text, label: 'tool_text' },
  { id: 'image', icon: icons.image, label: 'tool_image' },
];
const SIZE_RANGE: Record<Tool, [number, number]> = {
  pen: [1, 14], pencil: [1, 10], marker: [2, 24], highlighter: [4, 24], eraser: [8, 60], lasso: [1, 14], shape: [1, 14], text: [12, 72],
};
const HWP_MAX_PAGES = 200; // per import; more would strain memory on phones and tablets
const SHAPES: ShapeKind[] = ['line', 'arrow', 'rect', 'ellipse'];

export function mountSketchNote(host: HTMLElement): void {
  let settings: Settings = loadSettings();
  setLang(settings.lang);
  requestPersistence();

  const app = h('div', { class: 'sn-app' });
  host.replaceChildren(app);

  let editor: Editor | null = null;
  let openId: string | null = null;
  let query = '';
  let saveTimer = 0;
  let dirty = false; // unsaved edits; just looking at a note must not move it to the top of the recent list
  let saving: Promise<void> = Promise.resolve();

  const patchSettings = (p: Partial<Settings>) => { settings = { ...settings, ...p }; saveSettings(settings); };

  // ---------------------------------------------------------------- library
  const libScreen = h('section', { class: 'sn-screen', 'aria-label': 'Library' });
  app.append(libScreen);

  async function renderLibrary(): Promise<void> {
    const metas = await listMeta();
    const q = query.trim().toLowerCase();
    const shown = q ? metas.filter((m) => m.title.toLowerCase().includes(q)) : metas;

    const search = h('input', { type: 'search', placeholder: t('search'), value: query, 'aria-label': t('search'), on: {
      input: (e) => { query = (e.target as HTMLInputElement).value; void renderGrid(); },
    } });
    const head = h('header', { class: 'sn-lib-head' },
      h('div', { class: 'sn-brand' }, h('span', { html: icons.logo }), h('div', {}, h('h1', {}, t('appName')), h('p', {}, t('tagline')))),
      h('button', { class: 'sn-icon-btn', type: 'button', 'aria-label': t('settings'), title: t('settings'), html: icons.gear, on: { click: openSettings } }));
    const tools = h('div', { class: 'sn-lib-tools' },
      h('label', { class: 'sn-search' }, h('span', { html: icons.search }), search),
      h('button', { class: 'sn-btn ghost', type: 'button', title: t('importHint'), on: { click: () => void importNote() } }, h('span', { html: icons.upload }), t('import')),
      h('button', { class: 'sn-btn primary', type: 'button', on: { click: openNewNote } }, h('span', { html: icons.plus }), t('newNote')));
    const recent = h('div', { class: 'sn-recent-wrap' });
    const allTitle = h('h2', { class: 'sn-section' }, t('allNotes'));
    const grid = h('div', { class: 'sn-grid', role: 'list' });
    const at = libScreen.querySelector('.sn-lib-scroll')?.scrollTop ?? 0;
    const scroll = h('div', { class: 'sn-lib-scroll' }, recent, allTitle, grid);
    libScreen.replaceChildren(head, tools, scroll);

    function renderRecent() {
      const show = !query.trim() && metas.length > 0;
      recent.hidden = allTitle.hidden = !show;
      if (!show) return;
      recent.replaceChildren(
        h('h2', { class: 'sn-section' }, t('continueTitle')),
        h('div', { class: 'sn-recent', role: 'list' }, recentNotes(metas).map(recentCard)));
    }

    async function renderGrid() {
      renderRecent();
      const list = (await listMeta()).filter((m) => !query.trim() || m.title.toLowerCase().includes(query.trim().toLowerCase()));
      grid.replaceChildren(...(list.length ? list.map(card) : [empty(metas.length === 0)]));
    }
    renderRecent();
    grid.replaceChildren(...(shown.length ? shown.map(card) : [empty(metas.length === 0)]));
    scroll.scrollTop = at;
  }

  function recentCard(m: NotebookMeta): HTMLElement {
    const where = `${t('pageAt', { n: lastPageIndex(m.id, m.pageCount) + 1, m: m.pageCount })} · ${formatAgo(m.updatedAt)}`;
    return h('div', { class: 'sn-recent-item', role: 'listitem' },
      h('button', { class: 'sn-recent-card', type: 'button', 'aria-label': `${t('continueTitle')}: ${m.title}, ${where}`, on: { click: () => void openNotebook(m.id) } },
        h('span', { class: 'sn-recent-thumb', style: `--nb:${m.color}` }, m.thumb ? h('img', { src: m.thumb, alt: '', draggable: false }) : null),
        h('span', { class: 'sn-recent-text' }, h('span', { class: 'ttl' }, m.title), h('span', { class: 'sub' }, where))));
  }

  function empty(firstRun: boolean): HTMLElement {
    return h('div', { class: 'sn-empty' },
      firstRun ? h('div', { class: 'art' }) : null,
      h('h2', {}, firstRun ? t('emptyTitle') : t('noResults')),
      firstRun ? h('p', { class: 'muted' }, t('emptyBody')) : null,
      firstRun ? h('button', { class: 'sn-btn primary', type: 'button', on: { click: openNewNote } }, h('span', { html: icons.plus }), t('newNote')) : null);
  }

  function card(m: NotebookMeta): HTMLElement {
    const more = h('button', { class: 'sn-card-more', type: 'button', 'aria-label': t('more'), html: icons.more });
    more.addEventListener('click', (e) => { e.stopPropagation(); menu(more, noteMenu(m), { above: true }); });
    const el = h('div', { class: 'sn-card', role: 'listitem' },
      h('button', { class: 'sn-cover-btn', type: 'button', 'aria-label': `${t('open')}: ${m.title}`, on: { click: () => void openNotebook(m.id) } },
        h('div', { class: 'sn-cover', style: `--nb:${m.color}` }, m.thumb ? h('img', { src: m.thumb, alt: '', draggable: false }) : null)),
      h('div', { class: 'sn-card-title' }, m.title),
      h('div', { class: 'sn-card-sub' }, `${formatDate(m.updatedAt)} · ${m.pageCount} ${t('pages')}`),
      more);
    return el;
  }

  function noteMenu(m: NotebookMeta): MenuItem[] {
    return [
      { label: t('open'), onClick: () => void openNotebook(m.id) },
      { label: t('rename'), onClick: async () => {
        const name = await promptDialog(t('rename'), m.title, t('ok'));
        const nb = name ? await loadNotebook(m.id) : null;
        if (nb && name) { nb.title = name; nb.updatedAt = Date.now(); await saveNotebook(nb); void renderLibrary(); }
      } },
      { label: t('duplicate'), onClick: async () => {
        const nb = await loadNotebook(m.id);
        if (!nb) return;
        const copy: Notebook = { ...JSON.parse(JSON.stringify(nb)), id: uid(), title: nb.title + t('copySuffix'), createdAt: Date.now(), updatedAt: Date.now() };
        await saveNotebook(copy, m.thumb);
        void renderLibrary();
      } },
      { label: t('exportJson'), onClick: async () => { const nb = await loadNotebook(m.id); if (nb) await exportJson(nb); } },
      { label: t('exportPdf'), onClick: async () => { const nb = await loadNotebook(m.id); if (nb) await exportPdf(nb); } },
      { sep: true, label: t('delete'), danger: true, onClick: async () => {
        if (await confirmDialog(t('deleteNoteQ'), t('deleteNoteBody'), t('delete'), true)) { await deleteNotebook(m.id); forgetPage(m.id); void renderLibrary(); }
      } },
    ];
  }

  function openNewNote(): void {
    let template: Template = 'lined';
    let color = COVER_COLORS[0];
    modal((close) => {
      const title = h('input', { class: 'sn-input', type: 'text', value: t('untitled'), maxLength: 120, 'aria-label': t('noteTitle') });
      const choices = h('div', { class: 'sn-choices', role: 'radiogroup', 'aria-label': t('template') });
      const covers = h('div', { class: 'sn-covers', role: 'radiogroup', 'aria-label': t('cover') });
      const paint = () => {
        choices.replaceChildren(...TEMPLATES.map((tp) => {
          const cv = h('canvas', { width: 128, height: 181 });
          const c = cv.getContext('2d')!; c.scale(128 / PAGE_W, 128 / PAGE_W); drawTemplate(c, tp);
          return h('button', { class: 'sn-choice' + (tp === template ? ' on' : ''), type: 'button', role: 'radio', 'aria-checked': tp === template, on: { click: () => { template = tp; paint(); } } }, cv, h('span', {}, t(`tpl_${tp}` as keyof Dict)));
        }));
        covers.replaceChildren(...COVER_COLORS.map((c) => h('button', { class: c === color ? 'on' : '', type: 'button', role: 'radio', 'aria-checked': c === color, 'aria-label': c, style: `background:${c}`, on: { click: () => { color = c; paint(); } } })));
      };
      paint();
      const go = async () => {
        const nb = newNotebook(title.value.trim() || t('untitled'), template, color);
        close();
        await saveNotebook(nb, makeThumb(nb));
        await openNotebook(nb.id);
      };
      title.addEventListener('keydown', (e) => { if (e.key === 'Enter') void go(); });
      return [
        h('div', { class: 'sn-modal-body' }, h('h2', {}, t('newNote')), title,
          h('div', { class: 'sn-label' }, t('template')), choices,
          h('div', { class: 'sn-label' }, t('cover')), covers),
        h('div', { class: 'sn-actions' },
          h('button', { class: 'sn-btn ghost', type: 'button', on: { click: close } }, t('cancel')),
          h('button', { class: 'sn-btn primary', type: 'button', on: { click: () => void go() } }, t('create'))),
      ];
    }, { wide: true, label: t('newNote') });
  }

  async function importNote(): Promise<void> {
    // iOS greys out file types it doesn't know, so let everything through there and look at the content.
    const f = await pickFile(isNative() ? '' : '.hwp,.hwpx,.sketchnote,.json,application/json');
    if (!f) return;
    const bytes = new Uint8Array(await f.arrayBuffer());
    const kind = detectImport(bytes);
    if (kind === 'hwp') { await importHwp(f.name, bytes); return; }
    const nb = kind === 'note' ? notebookFromJson(new TextDecoder().decode(bytes)) : null;
    if (!nb) { toast(t('importFailed')); return; }
    await ensureImages(nb.pages[0]);
    nb.id = uid();
    nb.updatedAt = Date.now();
    await saveNotebook(nb, makeThumb(nb));
    toast(t('imported'));
    void renderLibrary();
  }

  /** Opens the document, asking for its password as often as needed. Null when the user gives up. */
  async function openLocked(bytes: Uint8Array): Promise<HwpDocument | null> {
    let password: string | undefined;
    for (;;) {
      try { return await openHwp(bytes, password); }
      catch (e) {
        if (!(e instanceof HwpPasswordError)) throw e;
        const answer = await promptDialog(t('hwpPassword'), '', t('open'), { body: t(e.wrong ? 'hwpPasswordWrong' : 'hwpPasswordBody'), password: true });
        if (answer === null) return null;
        password = answer;
      }
    }
  }

  async function importHwp(fileName: string, bytes: Uint8Array): Promise<void> {
    let doc: HwpDocument | null = null;
    let closeProgress: () => void = () => undefined;
    try {
      // Up first and only closed by its button: loading the engine takes a moment and nothing else may start meanwhile.
      const label = h('p', { class: 'muted', 'aria-live': 'polite' }, t('hwpLoading'));
      const bar = h('progress', { class: 'sn-progress', max: 1 }); // no value = indeterminate
      modal((close) => {
        closeProgress = close;
        return [h('div', { class: 'sn-modal-body' }, h('h2', {}, t('hwpOpening')), label, bar),
          h('div', { class: 'sn-actions' }, h('button', { class: 'sn-btn ghost', type: 'button', on: { click: close } }, t('cancel')))];
      }, { label: t('hwpOpening'), sticky: true });
      await new Promise((r) => setTimeout(r, 50)); // let the message appear before the engine takes the main thread
      doc = await openLocked(bytes);
      if (!doc || !label.isConnected) return;
      const count = doc.pageCount();
      if (count < 1) throw new Error('empty document');
      let range = { from: 1, to: count };
      if (count > HWP_MAX_PAGES) {
        const vars = { m: count, max: HWP_MAX_PAGES };
        for (;;) {
          const answer = await promptDialog(t('hwpRange'), `1-${HWP_MAX_PAGES}`, t('import'), { body: t('hwpRangeBody', vars) });
          if (answer === null) return;
          const picked = parsePageRange(answer, count, HWP_MAX_PAGES);
          if (picked) { range = picked; break; }
          toast(t('hwpRangeBad', vars));
        }
      }
      const total = range.to - range.from + 1;
      bar.max = total;
      const nb = newNotebook(titleFromFile(fileName) || t('untitled'), 'blank');
      nb.pages = [];
      for (let i = 0; i < total; i++) {
        label.textContent = t('hwpProgress', { n: i + 1, m: total });
        bar.value = i;
        await new Promise((r) => setTimeout(r)); // repaint and let Cancel through
        if (!label.isConnected) return; // dialog dismissed = cancelled
        nb.pages.push({ ...newPage('blank'), bg: { id: uid(), src: await renderHwpPage(doc, range.from - 1 + i) } });
      }
      if (!label.isConnected) return;
      await ensureImages(nb.pages[0]);
      try { await saveNotebook(nb, makeThumb(nb)); } catch { toast(t('saveFailed')); return; }
      closeProgress();
      await openNotebook(nb.id);
      toast(t('hwpDone'));
    } catch (e) {
      console.warn('HWP import failed', e);
      toast(t(e instanceof HwpEngineError ? 'hwpEngineFailed' : 'importFailed'));
    } finally {
      closeProgress();
      doc?.free();
    }
  }

  // ---------------------------------------------------------------- settings
  function openSettings(): void {
    modal((close) => {
      const body = h('div', { class: 'sn-modal-body' });
      const paint = () => {
        const seg = (cur: string, opts: [string, string][], on: (v: string) => void) =>
          h('div', { class: 'sn-seg', role: 'radiogroup' }, opts.map(([v, label]) => h('button', { type: 'button', role: 'radio', 'aria-checked': cur === v, class: cur === v ? 'on' : '', on: { click: () => on(v) } }, label)));
        const sw = h('button', { class: 'sn-switch', type: 'button', role: 'switch', 'aria-checked': settings.holdToShape, 'aria-label': t('holdShape'), on: { click: () => { patchSettings({ holdToShape: !settings.holdToShape }); paint(); } } });
        body.replaceChildren(
          h('h2', {}, t('settings')),
          h('div', { class: 'sn-free' }, h('strong', {}, '🎉 ' + t('freeTitle')), t('freeBody')),
          h('div', { class: 'sn-label' }, t('language')),
          seg(settings.lang, [['ko', '한국어'], ['en', 'English']], (v) => { patchSettings({ lang: v as Settings['lang'] }); setLang(settings.lang); close(); void rebuild(); }),
          h('div', { class: 'sn-label' }, t('finger')),
          seg(settings.fingerMode, [['auto', t('finger_auto')], ['draw', t('finger_draw')], ['pan', t('finger_pan')]], (v) => { patchSettings({ fingerMode: v as FingerMode }); paint(); }),
          h('div', { class: 'sn-row' }, h('div', {}, h('div', { style: 'font-weight:700' }, t('holdShape')), h('div', { class: 'muted', style: 'font-size:13px' }, t('holdShapeHint'))), sw),
          h('div', { class: 'muted', style: 'font-size:12.5px' }, `${t('version')} ${__APP_VERSION__}`),
          h('div', { class: 'muted', style: 'font-size:11.5px' }, t('hwpCredit')));
      };
      paint();
      return [body, h('div', { class: 'sn-actions' }, h('button', { class: 'sn-btn primary', type: 'button', on: { click: close } }, t('close')))];
    }, { label: t('settings') });
  }

  // ---------------------------------------------------------------- editor
  const edScreen = h('section', { class: 'sn-screen', hidden: true, 'aria-label': 'Editor' });
  app.append(edScreen);

  function makeThumb(nb: Notebook): string | undefined {
    if (!imagesReady(nb.pages[0])) return undefined; // not decoded yet: the store keeps the previous thumbnail
    try { return renderPageToCanvas(nb.pages[0], 240).toDataURL('image/jpeg', 0.72); } catch { return undefined; }
  }

  function scheduleSave(): void {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => { void flushSave(); }, 700);
  }
  function flushSave(): Promise<void> {
    clearTimeout(saveTimer);
    const ed = editor;
    if (!ed || !dirty) return saving;
    dirty = false;
    ed.nb.updatedAt = Date.now();
    const nb = ed.nb;
    saving = saving.then(() => saveNotebook(nb, makeThumb(nb))).catch(() => { dirty = true; toast(t('saveFailed')); });
    return saving;
  }
  const onHide = () => { if (document.visibilityState === 'hidden') void flushSave(); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', () => void flushSave());

  async function openNotebook(id: string): Promise<void> {
    const nb = await loadNotebook(id);
    if (!nb) { void renderLibrary(); return; }
    if (editor) { editor.closeText(true); await flushSave(); editor?.destroy(); editor = null; }
    openId = id;
    dirty = false;
    libScreen.hidden = true;
    edScreen.hidden = false;
    buildEditor(nb);
  }

  async function closeEditor(): Promise<void> {
    closeMenus();
    editor?.closeText(true); // text still being typed is an edit too
    await flushSave();
    editor?.destroy();
    editor = null; openId = null;
    edScreen.replaceChildren();
    edScreen.hidden = true;
    libScreen.hidden = false;
    await renderLibrary();
  }

  function buildEditor(nb: Notebook): void {
    const stage = h('div', { class: 'sn-stage' });
    const ed = new Editor(stage, nb, {
      settings: () => settings,
      patchSettings,
      toast,
      changed: scheduleSave,
      state: () => refresh(),
    });
    editor = ed;

    // --- top bar
    const btn = (icon: string, label: string, onClick: (e: MouseEvent) => void, cls = 'sn-icon-btn') =>
      h('button', { class: cls, type: 'button', 'aria-label': label, title: label, html: icon, on: { click: onClick as (e: Event) => void } });
    const backBtn = btn(icons.back, t('back'), () => void closeEditor());
    const undoBtn = btn(icons.undo, t('undo'), () => ed.undo());
    const redoBtn = btn(icons.redo, t('redo'), () => ed.redo());
    const titleInput = h('input', { class: 'sn-title-input', type: 'text', value: nb.title, maxLength: 120, 'aria-label': t('noteTitle'), on: {
      change: (e) => { nb.title = (e.target as HTMLInputElement).value.trim() || t('untitled'); (e.target as HTMLInputElement).value = nb.title; scheduleSave(); },
      keydown: (e) => { if ((e as KeyboardEvent).key === 'Enter') (e.target as HTMLInputElement).blur(); },
    } });
    const prevBtn = btn(icons.chevL, t('prevPage'), () => ed.goto(ed.pageIndex - 1));
    const nextBtn = btn(icons.chevR, t('nextPage'), () => ed.goto(ed.pageIndex + 1));
    const pageLabel = h('span', { 'aria-live': 'polite' });
    const addBtn = btn(icons.plus, t('addPage'), () => ed.addPage());
    const moreBtn: HTMLButtonElement = btn(icons.more, t('more'), () => menu(moreBtn, moreItems())) as HTMLButtonElement;

    const top = h('div', { class: 'sn-top' },
      h('div', { class: 'sn-pill group' }, backBtn),
      h('div', { class: 'sn-pill group sn-title-wrap' }, titleInput),
      h('div', { class: 'sn-spacer' }),
      h('div', { class: 'sn-pill group' }, undoBtn, redoBtn),
      h('div', { class: 'sn-pill group sn-pager' }, prevBtn, pageLabel, nextBtn, addBtn),
      h('div', { class: 'sn-pill group' }, moreBtn));

    // --- dock
    const toolBtns = new Map<string, HTMLButtonElement>();
    const dock = h('div', { class: 'sn-pill sn-dock', role: 'toolbar', 'aria-label': 'Tools' });
    for (const tl of TOOLS) {
      if (tl.id === 'lasso' || tl.id === 'image') dock.append(h('div', { class: 'sep' }));
      const b = h('button', { class: 'sn-tool', type: 'button', 'aria-label': t(tl.label), title: t(tl.label), 'aria-pressed': false, html: tl.icon, on: { click: () => {
        if (tl.id === 'image') void insertPhoto(); else ed.setTool(tl.id as Tool);
      } } });
      toolBtns.set(tl.id, b);
      dock.append(b);
    }
    const options = h('div', { class: 'sn-pill sn-options' });
    const zoomPct = h('div', { class: 'pct' });
    const zoom = h('div', { class: 'sn-pill sn-zoom' }, btn(icons.plus, 'Zoom in', () => ed.zoomBy(1.25)), zoomPct, btn(icons.minus, 'Zoom out', () => ed.zoomBy(0.8)), btn(icons.fit, t('fitView'), () => ed.fit()));
    const dockWrap = h('div', { class: 'sn-dock-wrap' }, options, dock);
    edScreen.replaceChildren(stage, top, dockWrap, zoom);
    // Keep the page clear of the toolbar however tall the options panel gets (wraps on phones).
    const fitPad = () => {
      const bottom = Math.round(dockWrap.offsetHeight + 10), topH = Math.round(top.offsetHeight + 4);
      if (Math.abs(bottom - ed.pad.bottom) > 2 || Math.abs(topH - ed.pad.top) > 2) { ed.pad = { top: topH, bottom, side: 14 }; ed.resize(); }
    };
    ed.pad = { top: 68, bottom: 176, side: 14 };
    new ResizeObserver(fitPad).observe(dockWrap);
    fitPad();

    // --- options panel (rebuilt only when its shape changes, so sliders keep working mid-drag)
    let sig = '';
    let sync: () => void = () => undefined;
    function renderOptions() {
      const tool = ed.tool;
      const hasSel = ed.hasSelection();
      const next = `${tool}|${ed.shapeKind}|${hasSel}`;
      if (next === sig) { sync(); return; }
      sig = next;
      options.replaceChildren();
      options.hidden = false;
      const swatchEls: [string, HTMLElement][] = [];
      const custom = h('input', { type: 'color', value: ed.style.color, 'aria-label': t('customColor'), on: { change: (e) => ed.setColor((e.target as HTMLInputElement).value) } });
      const customSw = h('span', { class: 'sn-swatch custom', title: t('customColor') }, custom);
      const swatches = h('div', { class: 'sn-swatches', role: 'radiogroup', 'aria-label': t('color') },
        PALETTE.map((c) => { const s = h('button', { class: 'sn-swatch', type: 'button', role: 'radio', 'aria-label': c, style: `background:${c}`, on: { click: () => ed.setColor(c) } }); swatchEls.push([c, s]); return s; }), customSw);
      const [lo, hi] = SIZE_RANGE[tool];
      const preview = h('i', {});
      const slider = h('input', { type: 'range', min: lo, max: hi, step: 1, value: ed.style.size, 'aria-label': t('thickness'), on: { input: (e) => ed.setSize(Number((e.target as HTMLInputElement).value)) } });
      const sizeBox = h('div', { class: 'sn-size' }, h('span', { class: 'preview' }, preview), slider);
      sync = () => {
        for (const [c, el] of swatchEls) { el.classList.toggle('on', c.toLowerCase() === ed.style.color.toLowerCase()); el.setAttribute('aria-checked', String(c.toLowerCase() === ed.style.color.toLowerCase())); }
        custom.value = /^#[0-9a-f]{6}$/i.test(ed.style.color) ? ed.style.color : '#000000';
        slider.value = String(ed.style.size);
        const d = Math.max(4, Math.min(30, tool === 'text' ? ed.style.size / 2.4 : tool === 'highlighter' ? ed.style.size * 1.2 : ed.style.size * (tool === 'eraser' ? 0.5 : 1.3)));
        preview.style.width = preview.style.height = d + 'px';
        preview.style.color = tool === 'eraser' ? '#b9b2a2' : ed.style.color;
        preview.style.opacity = tool === 'highlighter' ? '.5' : '1';
      };
      if (tool === 'eraser') options.append(sizeBox);
      else if (tool === 'lasso') {
        if (hasSel) options.append(
          h('span', { class: 'sn-hint', style: 'font-weight:700' }, t('selection')), swatches,
          h('button', { class: 'sn-btn ghost', type: 'button', on: { click: () => ed.duplicateSelection() } }, h('span', { html: icons.copy }), t('dupSel')),
          h('button', { class: 'sn-btn ghost', type: 'button', style: 'color:var(--danger)', on: { click: () => ed.deleteSelection() } }, h('span', { html: icons.trash }), t('deleteSel')));
        else options.append(h('span', { class: 'sn-hint' }, t('lassoHint')));
      } else if (tool === 'shape') {
        options.append(h('div', { class: 'sn-shapes', role: 'radiogroup' }, SHAPES.map((k) => h('button', { type: 'button', role: 'radio', 'aria-checked': k === ed.shapeKind, class: k === ed.shapeKind ? 'on' : '', on: { click: () => { ed.shapeKind = k; refresh(); } } }, t(`shape_${k}` as keyof Dict)))), swatches, sizeBox);
      } else if (tool === 'text') options.append(swatches, sizeBox, h('span', { class: 'sn-hint' }, t('textHint')));
      else options.append(swatches, sizeBox);
      sync();
    }

    function refresh() {
      undoBtn.toggleAttribute('disabled', !ed.canUndo);
      redoBtn.toggleAttribute('disabled', !ed.canRedo);
      prevBtn.toggleAttribute('disabled', ed.pageIndex === 0);
      nextBtn.toggleAttribute('disabled', ed.pageIndex >= nb.pages.length - 1);
      rememberPage(nb.id, ed.page.id, ed.pageIndex);
      pageLabel.textContent = `${ed.pageIndex + 1} / ${nb.pages.length}`;
      zoomPct.textContent = ed.zoomPercent + '%';
      for (const [id, b] of toolBtns) { b.classList.toggle('on', id === ed.tool); b.setAttribute('aria-pressed', String(id === ed.tool)); if (id === ed.tool) b.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
      renderOptions();
    }

    function moreItems(): MenuItem[] {
      return [
        { label: t('rename'), onClick: async () => {
          const name = await promptDialog(t('rename'), nb.title, t('ok'));
          if (name) { nb.title = name; titleInput.value = name; scheduleSave(); }
        } },
        ...(ed.page.bg ? [] : [{ label: t('pageTemplate'), onClick: () => menu(moreBtn, TEMPLATES.map((tp) => ({ label: t(`tpl_${tp}` as keyof Dict), checked: ed.page.template === tp, onClick: () => { ed.setTemplate(tp); refresh(); } }))) }]),
        { label: t('duplicatePage'), icon: icons.copy, onClick: () => ed.duplicatePage() },
        { label: t('fitView'), icon: icons.fit, onClick: () => ed.fit() },
        { label: t('clearPage'), onClick: async () => { if (await confirmDialog(t('clearPageQ'), t('clearPageBody'), t('clearPage'), true)) ed.clearPage(); } },
        { label: t('deletePage'), icon: icons.trash, danger: true, onClick: async () => {
          if (nb.pages.length <= 1) { toast(t('lastPage')); return; }
          if (await confirmDialog(t('deletePageQ'), t('deleteNoteBody'), t('delete'), true)) ed.deletePage();
        } },
        { sep: true, label: t('exportPng'), icon: icons.download, onClick: () => void exportPng(ed) },
        { label: t('exportPdf'), icon: icons.download, onClick: () => void exportPdf(nb) },
        { label: t('exportSvg'), icon: icons.download, onClick: () => void exportSvg(ed) },
        { label: t('exportJson'), icon: icons.download, onClick: () => void exportJson(nb) },
      ];
    }

    async function insertPhoto() {
      const f = await pickFile('image/*');
      if (!f) return;
      try { const im = await readImage(f); ed.insertImage(im.src, im.w, im.h); } catch { toast(t('imageFailed')); }
    }

    ed.goto(resumeIndex(nb.id, nb.pages)); // back to where the user left off
    ed.ready = true;
    ed.setTool('pen');
    refresh();
  }

  // ---------------------------------------------------------------- exports
  const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), type, q));
  async function done(name: string, blob: Blob): Promise<void> {
    const r = await saveFile(name, blob);
    if (r !== 'cancelled') toast(t('exported'));
  }
  async function exportPng(ed: Editor): Promise<void> {
    toast(t('rendering'));
    await ensureImages(ed.page);
    await done(`${safeFileName(ed.nb.title)}-${ed.pageIndex + 1}.png`, await toBlob(renderPageToCanvas(ed.page, 1640), 'image/png'));
  }
  async function exportSvg(ed: Editor): Promise<void> {
    await done(`${safeFileName(ed.nb.title)}-${ed.pageIndex + 1}.svg`, new Blob([pageToSvg(ed.page)], { type: 'image/svg+xml' }));
  }
  async function exportPdf(nb: Notebook): Promise<void> {
    toast(t('rendering'));
    const pages = [];
    for (const p of nb.pages) {
      await ensureImages(p);
      const c = renderPageToCanvas(p, 1240);
      pages.push({ jpeg: new Uint8Array(await (await toBlob(c, 'image/jpeg', 0.9)).arrayBuffer()), pxW: c.width, pxH: c.height });
      c.width = c.height = 0; // iOS keeps canvas memory until it is resized; long documents would run out
    }
    await done(`${safeFileName(nb.title)}.pdf`, new Blob([buildPdf(pages) as BlobPart], { type: 'application/pdf' }));
  }
  async function exportJson(nb: Notebook): Promise<void> {
    await done(`${safeFileName(nb.title)}.sketchnote`, new Blob([notebookToJson(nb)], { type: 'application/json' }));
  }

  // ---------------------------------------------------------------- boot
  async function rebuild(): Promise<void> {
    const id = openId;
    if (id) { editor?.closeText(true); await flushSave(); editor?.destroy(); editor = null; }
    await renderLibrary();
    if (id) await openNotebook(id);
  }
  void renderLibrary();
}

export { DEFAULT_STYLES };
