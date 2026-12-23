import type { Dict } from './i18n';
import type { Template } from './model';

export type ToolCategory = 'create' | 'import' | 'export';
export type ExportKind = 'pdf' | 'png' | 'svg' | 'json';
export interface HomeTool {
  id: string; icon: string; cat: ToolCategory;
  title: keyof Dict; desc: keyof Dict;
  template?: Template;              // create: paper picked beforehand
  accept?: string; photo?: boolean; // import
  format?: ExportKind; onePage?: boolean; // export
}

export const CATEGORIES: ToolCategory[] = ['create', 'import', 'export'];
export const HOME_TOOLS: HomeTool[] = [
  { id: 'new', icon: '📝', cat: 'create', title: 'do_new', desc: 'do_new_d', template: 'lined' },
  { id: 'cornell', icon: '🎓', cat: 'create', title: 'do_cornell', desc: 'do_cornell_d', template: 'cornell' },
  { id: 'grid', icon: '📐', cat: 'create', title: 'do_grid', desc: 'do_grid_d', template: 'grid' },
  { id: 'hwp', icon: '📄', cat: 'import', title: 'do_hwp', desc: 'do_hwp_d', accept: '.hwp,.hwpx' },
  { id: 'photo', icon: '🖼️', cat: 'import', title: 'do_photo', desc: 'do_photo_d', accept: 'image/*', photo: true },
  { id: 'restore', icon: '📦', cat: 'import', title: 'do_restore', desc: 'do_restore_d', accept: '.sketchnote,.json,application/json' },
  { id: 'pdf', icon: '📕', cat: 'export', title: 'do_pdf', desc: 'do_pdf_d', format: 'pdf' },
  { id: 'png', icon: '📷', cat: 'export', title: 'do_png', desc: 'do_png_d', format: 'png', onePage: true },
  { id: 'svg', icon: '✒️', cat: 'export', title: 'do_svg', desc: 'do_svg_d', format: 'svg', onePage: true },
  { id: 'backup', icon: '💾', cat: 'export', title: 'do_backup', desc: 'do_backup_d', format: 'json' },
];
export const QUICK_IDS = ['new', 'hwp', 'photo', 'pdf', 'cornell', 'backup'];

export function searchTools(query: string, text: (k: keyof Dict) => string): HomeTool[] {
  const q = query.trim().toLowerCase();
  return q ? HOME_TOOLS.filter((x) => `${text(x.title)} ${text(x.desc)}`.toLowerCase().includes(q)) : [];
}
export function formatSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}
