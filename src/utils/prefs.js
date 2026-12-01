import { useSyncExternalStore } from 'react';

const KEY = 'aftercode-prefs-v1';
const DEFAULTS = { fontSize: 0, fontKey: 'default', customFont: '', ligatures: false };

export const FONTS = [
  { key: 'default', label: 'Default (monospace)', family: 'monospace' },
  { key: 'system', label: 'System UI mono', family: 'ui-monospace, "SF Mono", Menlo, Consolas, "Roboto Mono", monospace' },
  { key: 'courier', label: 'Courier New', family: '"Courier New", Courier, monospace' },
  { key: 'fira', label: 'Fira Code (online)', family: '"Fira Code", monospace', web: 'Fira+Code:wght@400;500' },
  { key: 'jetbrains', label: 'JetBrains Mono (online)', family: '"JetBrains Mono", monospace', web: 'JetBrains+Mono:wght@400;500' },
  { key: 'custom', label: 'Custom name...', family: '' },
];

const read = () => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
};

let state = read();
const listeners = new Set();

export const getPrefs = () => state;
export const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const setPrefs = (patch) => {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  listeners.forEach((l) => l());
};
export const usePrefs = () => useSyncExternalStore(subscribe, getPrefs);

export const fontFamilyFor = (p) => {
  if (p.fontKey === 'custom') {
    const name = (p.customFont || '').trim().replace(/"/g, '');
    if (!name) return 'monospace';
    return name.includes(',') ? name + ', monospace' : '"' + name + '", monospace';
  }
  return (FONTS.find((f) => f.key === p.fontKey) || FONTS[0]).family;
};

export const ensureWebFont = (p) => {
  const f = FONTS.find((x) => x.key === p.fontKey);
  if (!f || !f.web) return;
  const id = 'ac-font-' + f.key;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=' + f.web + '&display=swap';
  document.head.appendChild(link);
};
