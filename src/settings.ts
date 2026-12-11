export type FingerMode = 'auto' | 'draw' | 'pan';
export interface Settings {
  lang: 'ko' | 'en';
  fingerMode: FingerMode; // auto: finger scrolls once a pen has been seen
  holdToShape: boolean;
  penSeen: boolean;
}

const KEY = 'sketchnote.settings.v1';

export function defaultSettings(): Settings {
  const lang = typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ko') ? 'ko' : 'en';
  return { lang, fingerMode: 'auto', holdToShape: true, penSeen: false };
}

export function loadSettings(): Settings {
  const d = defaultSettings();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      lang: raw.lang === 'en' || raw.lang === 'ko' ? raw.lang : d.lang,
      fingerMode: raw.fingerMode === 'draw' || raw.fingerMode === 'pan' ? raw.fingerMode : 'auto',
      holdToShape: typeof raw.holdToShape === 'boolean' ? raw.holdToShape : d.holdToShape,
      penSeen: raw.penSeen === true,
    };
  } catch { return d; }
}

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full/blocked: keep running */ }
}
