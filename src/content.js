// Контент сайту з адмін-панелі.
// Сайт бере тексти й налаштування з public/content.json (його зберігає адмін-панель),
// а все, чого там немає, — з src/data.js. Порожнє поле фото = стандартне фото.
import * as D from './data';

// які частини data.js можна змінювати
export const KEYS = ['church', 'hero', 'stream', 'recordings', 'schedule', 'firstVisit', 'sundaySchool',
  'holidays', 'donate', 'socials', 'instagram', 'texts', 'facts', 'sections', 'photos', 'pastor'];

const clone = (v) => JSON.parse(JSON.stringify(v));
/** Стандартні значення — знімок data.js до будь-яких змін */
export const DEFAULTS = Object.fromEntries(KEYS.map((k) => [k, clone(D[k])]));

const BASE = import.meta.env.BASE_URL;
/** «uploads/foto.jpg» → повна адреса на сайті */
export const resolveUrl = (v) => (typeof v === 'string' && v.startsWith('uploads/') ? BASE + v : v);

const isImageKey = (k) => k === 'image' || k === 'instagram' || k === 'photos';

// зливаємо значення з content.json у значення за замовчуванням
function merge(def, val, imageCtx) {
  if (val === undefined) return def;
  if (val === null || val === '') return imageCtx ? def : val;
  if (Array.isArray(val)) return val.map((v, i) => merge(Array.isArray(def) ? def[i] : undefined, v, imageCtx));
  if (typeof val === 'object') {
    const out = { ...(def && typeof def === 'object' ? def : {}) };
    for (const k of Object.keys(val)) out[k] = merge(def ? def[k] : undefined, val[k], imageCtx || isImageKey(k));
    return out;
  }
  return imageCtx ? resolveUrl(val) : val;
}

/** Підмінює вміст експортів data.js (об'єкти й масиви змінюються «на місці») */
export function applyContent(json) {
  if (!json || typeof json !== 'object') return;
  for (const k of KEYS) {
    if (!(k in json)) continue;
    const next = merge(DEFAULTS[k], json[k], isImageKey(k));
    const target = D[k];
    if (Array.isArray(target)) { target.length = 0; target.push(...next); }
    else { for (const key of Object.keys(target)) delete target[key]; Object.assign(target, next); }
  }
}

/** Завантаження перед першим показом сайту. ?preview=1 — чернетка з адмін-панелі */
export async function loadContent() {
  try {
    const draft = new URLSearchParams(location.search).has('preview') && localStorage.getItem('sz-draft');
    if (draft) { applyContent(JSON.parse(draft)); return 'draft'; }
  } catch { /* ignore */ }
  try {
    const res = await fetch(`${BASE}content.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) applyContent(await res.json());
  } catch { /* немає файлу — показуємо стандартний вміст */ }
  return 'live';
}
