// Тема інтерфейсу оператора: 'system' | 'light' | 'dark'. Вікно LIVE не змінюється.
const KEY = 'bv-theme';
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
export const getTheme = () => { try { return localStorage.getItem(KEY) || 'system'; } catch { return 'system'; } };
export function applyTheme(t = getTheme()) {
  const dark = t === 'dark' || (t === 'system' && mq?.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
export function setTheme(t) { try { localStorage.setItem(KEY, t); } catch {} applyTheme(t); }
mq?.addEventListener?.('change', () => applyTheme());
