// ШІ-помічник: надсилає останні речення проповіді в Gemini (через наш Google Apps Script,
// де лежить ключ Gemini) і отримує посилання на вірші.
import { BOOKS, BOOK_INDEX } from './books.js';

// той самий бекенд, що й у Стандартизатора (ключ доступу спільний — той самий сайт)
const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbwcoM7UagNdAYLpr59R-a5SpPm4bOwCIZKjSrJuSi5S-UX8nmxydbnGaD1ty2ooVHvcrQ/exec';
const NAMES = BOOKS.map((b) => b.name);

const ls = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const OLD_IDS = ['AKfycbxW4pOXP-o8VWa3lC_uTW-eZl-Wbl72bsOTp9K9w6QSU7D7ZOYYxsuVzShII9RxqS-YeA', 'AKfycbw-R8LOj_h-22k8B4AmJZ0Z_qQNv7lgjXQ4teloyKDV7ypxINscYPLWZ2D3zP0p2yDcNg', 'AKfycbwSHWqI8GI1TpnOnatTs8vJvvVKcv_kku8r8e3-hyEUnw7gdntsBMWv-CJEFbt5RwVGiA', 'AKfycbwOsAKjSSbjZ9YF4YnFX6AR69mB7E8lbiMEt7mxyiQuIvF821ARVlZ8fxYj19woe08iEg', 'AKfycbxAZgVPCr_lmIobsOeovRbFgTh3oD2hYpC0QsQzM3n4TTXU8v0jz3r5ZP4l_KTtkd8SLQ', 'AKfycbyFSk3-N2cR5Q7oVYsYThEX948QpdpD1xG9FJ91_vNMhf1nN4ptAVxdq_mcp961AHL3dg', 'AKfycbyHPGCsWbZCiMpaxn32OP5cHgY7oBw4P6-HbGHv9PSSAVHF2x2TStb0_r9RlJJ2XOYz'];
const apiUrl = () => { const u = ls('apiUrl'); return u && !OLD_IDS.some((id) => u.includes(id)) ? u : DEFAULT_API_URL; };
const BUILTIN_KEY = 'VZepxGtfgeRPSryZ15pOX8ui';   // спільний ключ для своїх (рішення адміністратора)
export const aiConfig = () => ({ key: ls('apiKey') || BUILTIN_KEY, url: apiUrl(), enabled: ls('bv-ai') !== 'off' });
export const setAiKey = (k) => { try { localStorage.setItem('apiKey', k.trim()); } catch {} };
export const setAiEnabled = (on) => { try { localStorage.setItem('bv-ai', on ? 'on' : 'off'); } catch {} };

/** Посилання з адреси: ...bible/#key=...&api=... (як у Стандартизатора) */
export function readKeyFromHash() {
  const h = location.hash;
  const k = h.match(/[#&]key=([^&]+)/), a = h.match(/api=([^&]+)/), dg = h.match(/dg=([^&]+)/), nt = h.match(/[#&]notes=([^&]+)/), ro = h.match(/[#&]roster=([^&]+)/);
  try {
    // посилання-налаштування для ноутбука служіння: ключ Deepgram + адмін-режим, без ручного вставляння
    if (dg) { localStorage.setItem('bv-deepgram-key', decodeURIComponent(dg[1])); localStorage.setItem('bv-deepgram-own', '1'); localStorage.setItem('bv-engine', 'deepgram'); localStorage.setItem('bv-admin', '1'); }
    // посилання з нотатками: додає рядки в «Нотатки» на цьому ноутбуці (без дублів)
    if (nt) {
      const add = decodeURIComponent(nt[1]).split('\n').map((x) => x.trim()).filter(Boolean);
      const cur = (localStorage.getItem('bv-notes') || '').split('\n');
      const out = cur.concat(add.filter((x) => cur.indexOf(x) < 0)).join('\n').replace(/^\n+/, '');
      localStorage.setItem('bv-notes', out);
      localStorage.setItem('bv-mode', 'notes');
    }
    // розклад і контакти проповідників: лише в цьому браузері (номери телефонів не потрапляють у код сайту)
    if (ro) { localStorage.setItem('bv-roster-import', decodeURIComponent(ro[1])); localStorage.setItem('bv-mode', 'speakers'); }
    if (k) localStorage.setItem('apiKey', decodeURIComponent(k[1]));
    if (a) {
      const v = decodeURIComponent(a[1]);
      localStorage.setItem('apiUrl', v.startsWith('http') ? v : `https://script.google.com/macros/s/${v}/exec`);
    }
  } catch {}
  if (k || a || dg || nt || ro) history.replaceState(null, '', location.pathname + location.search);
}

/** → [{ book, chapter, verse, verseEnd, confidence, ai: true }] — лише ті, що існують у Біблії */
export async function askAI(text, bible, timeoutMs = 20000, fn = 'bibleAI') {   // Apps Script після простою «прокидається» до 10–15 с
  const { key, url } = aiConfig();
  if (!key) throw new Error('немає ключа доступу');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ key, fn, args: [text, NAMES] }), signal: ctrl.signal,
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error);
    return (data.result || []).map((r) => {
      const book = BOOK_INDEX[r.book];
      if (book == null || !(r.chapter >= 1 && r.chapter <= bible.chapterCount(book))) return null;
      const max = bible.verseCount(book, r.chapter);
      const verse = r.verse >= 1 && r.verse <= max ? r.verse : null;
      const verseEnd = verse && r.verseEnd > verse && r.verseEnd <= max ? r.verseEnd : null;
      return { book, chapter: r.chapter, verse, verseEnd, confidence: 0.9, ai: true };
    }).filter(Boolean);
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'ШІ не відповів вчасно' : e.message);
  } finally { clearTimeout(timer); }
}

/** Уривок / переказ / цитата з іншого перекладу → місця в Біблії (до 3). */
export const askAIQuote = (text, bible) => askAI(text, bible, 20000, 'bibleQuote');

/** Загальний виклик бекенду (Apps Script): server('getProgram', '2027-01-03') */
export async function server(fn, args = [], timeoutMs = 30000) {
  const { key, url } = aiConfig();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ key, fn, args }), signal: ctrl.signal });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error);
    return data.result;
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'сервер не відповів вчасно' : e.message);
  } finally { clearTimeout(timer); }
}
