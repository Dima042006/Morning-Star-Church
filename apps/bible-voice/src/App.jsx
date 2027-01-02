import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import StarMark from './StarMark.jsx';
import { loadBible } from './lib/bible.js';
import { findReferences, normalize, mentionsBook, findBareRefs, lastBookMentioned, contextBook } from './lib/parser.js';
import { getTheme, setTheme as saveTheme } from './lib/theme.js';
import { startMeter, micErrorHint, isRealChrome } from './lib/micdiag.js';
import { askAI, askAIQuote, aiConfig, setAiKey, setAiEnabled, readKeyFromHash } from './lib/ai.js';
import { makeSearch } from './lib/search.js';
import { BOOKS } from './lib/books.js';
import { stems, matchNext, pickTranslation } from './lib/follow.js';
import { makeReadingIndex } from './lib/reading.js';
import { expandRef, toManual, SPEAKERS_SEED, SCHEDULE, SEED_VERSES, SUPPER } from './lib/speakers.js';
import { server } from './lib/ai.js';
import { CloudRecognition, getEngine, setEngine, getCloudKey, setCloudKey } from './lib/cloud-stt.js';
import { listTranslations, saveTranslation, deleteTranslation, importFile } from './lib/translations.js';

const LIVE_KEY = 'bible-voice-live';
const KEYS_KEY = 'bv-keys2';   // v2: PageDown/PageUp тепер — вірші (як у презентера)
const KEYS_CHANNEL = 'bible-voice-keys';
const DEFAULT_KEYS = { next: 'PageDown', prev: 'PageUp', publish: 'Enter', clear: 'Period', start: 'KeyL', stop: 'KeyK' };
// стрілки теж гортають вірші, якщо їх не призначено на інше
const ARROWS = { ArrowRight: 'next', ArrowDown: 'next', ArrowLeft: 'prev', ArrowUp: 'prev' };
const KEY_LABELS = { next: 'Наступний вірш', prev: 'Попередній вірш', publish: 'Показати у LIVE', clear: 'Очистити LIVE', start: 'Почати слухати', stop: 'Завершити слухати' };
const keyName = (c) => ({ PageDown: 'PgDn', PageUp: 'PgUp', Period: '.', ArrowRight: '→', ArrowLeft: '←', Escape: 'Esc' }[c] || c.replace(/^Key|^Digit/, ''));

const getStore = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };

/** Повний запис для показу: посилання + текст. */
function toVerse(bible, r, confidence = r.confidence ?? 1) {
  const name = BOOKS[r.book].name;
  const label = r.verse != null && r.label ? r.label :
    `${name === 'Псалми' ? 'Псалом' : name} ${r.chapter}:${r.verse ?? 1}${r.verseEnd ? '–' + r.verseEnd : ''}`;
  return { label, ai: !!r.ai, book: r.book, chapter: r.chapter, verse: r.verse ?? 1, verseEnd: r.verseEnd || null,
    text: bible.text(r.book, r.chapter, r.verse ?? 1, r.verseEnd), confidence, chapterOnly: r.verse == null };
}

/** Сусідній вірш: dir = 1 / -1. Переходить через межу розділу; діапазон 12:1–2 → далі 12:3. */
function stepVerse(bible, v, dir) {
  let { book, chapter } = v;
  let verse = dir > 0 ? (v.verseEnd || v.verse) + 1 : v.verse - 1;
  if (verse > bible.verseCount(book, chapter)) {
    if (chapter >= bible.chapterCount(book)) return null;
    chapter += 1; verse = 1;
  } else if (verse < 1) {
    if (chapter <= 1) return null;
    chapter -= 1; verse = bible.verseCount(book, chapter);
  }
  return toVerse(bible, { book, chapter, verse, confidence: 1 });
}

/** Ручне введення зі скороченнями: «ів 3 16», «1 кор 13:4», «пс 23». */
function manualReference(input, bible) {
  const m = normalize(input).match(/^([123])?\s*([а-яіїєґa-z]{2,})\s+(\d+)(?:\s+(\d+))?(?:\s+по\s+(\d+))?$/);
  if (!m) return null;
  const prefix = m[2];
  const candidates = BOOKS.map((b, i) => ({ i, name: normalize(b.name) }))
    .filter(({ name }) => (m[1] ? name.startsWith(m[1] + ' ') : !/^\d/.test(name)))
    .filter(({ name }) => name.replace(/^\d /, '').startsWith(prefix));
  if (!candidates.length) return null;
  const book = candidates[0].i;
  const single = ['Овдія', 'Филимона', '2 Івана', '3 Івана', 'Юди'].includes(BOOKS[book].name);
  let chapter = +m[3], verse = m[4] ? +m[4] : null, verseEnd = m[5] ? +m[5] : null;
  if (single && verse == null) { verse = chapter; chapter = 1; }
  if (chapter > bible.chapterCount(book)) return null;
  if (verse != null && verse > bible.verseCount(book, chapter)) return null;
  return { book, chapter, verse, verseEnd, confidence: 1 };
}

/* ======================= ПРОЄКТОР (другий екран) ======================= */
const SCREEN_KEY = 'bv-screen';
const screenName = (s, i) => `${s.label || 'Екран ' + (i + 1)} — ${s.width}×${s.height}${s.isPrimary ? ' (основний)' : ''}`;

/** Список екранів (Chrome: дозвіл «Керування вікнами»). null — браузер не вміє. */
async function getScreens() {
  if (!('getScreenDetails' in window)) return null;
  const d = await window.getScreenDetails();
  return { screens: d.screens, current: d.currentScreen };
}

/** Відкриває вікно LIVE на весь вибраний екран (за замовчуванням — не той, де оператор). */
async function openOnProjector(layout = '') {
  const q = layout ? '&layout=' + layout : '';
  const name = layout ? 'biblevoice_' + layout : 'biblevoice_output';
  let info = null;
  try { info = await getScreens(); } catch { info = null; }
  if (!info || info.screens.length < 2) {
    window.open('?output=1' + q, name, 'popup,width=1280,height=720');
    return info ? 'Другий екран не знайдено. Підключіть проєктор (режим «Розширити», не «Дублювати») і натисніть ще раз.'
      : 'Браузер не бачить екранів — перетягніть вікно LIVE на проєктор і двічі клацніть по ньому.';
  }
  const saved = localStorage.getItem(SCREEN_KEY);
  const target = info.screens.find((s, i) => screenName(s, i) === saved && s !== info.current)
    || info.screens.find((s) => s !== info.current && !s.isPrimary)
    || info.screens.find((s) => s !== info.current);
  const w = window.open('?output=1&fs=1' + q, name,
    `popup,fullscreen,left=${target.left},top=${target.top},width=${target.width},height=${target.height}`);
  if (!w) return 'Chrome заблокував вікно — дозвольте спливаючі вікна для цього сайту.';
  return `${layout ? 'Нижню третину' : 'LIVE'} відкрито на «${target.label || 'другому екрані'}». Якщо видно рамку вікна — двічі клацніть по ньому.`;
}

/* ======================= ВІКНО LIVE (для проєктора / OBS) ======================= */
export function Output() {
  // layout=lower — «нижня третина» для накладання на камеру через ATEM (хромакей по зеленому фону)
  const lower = new URLSearchParams(location.search).get('layout') === 'lower';
  const [live, setLive] = useState(() => getStore(LIVE_KEY, null));
  const textRef = useRef(null), boxRef = useRef(null), stageRef = useRef(null), refRef = useRef(null);

  useEffect(() => {
    const bc = new BroadcastChannel(LIVE_KEY);
    bc.onmessage = (e) => setLive(e.data);
    const onStorage = (e) => { if (e.key === LIVE_KEY) setLive(getStore(LIVE_KEY, null)); };
    window.addEventListener('storage', onStorage);
    return () => { bc.close(); window.removeEventListener('storage', onStorage); };
  }, []);

  // Слайд як у Стандартизаторі: 21:9, відступи 3% / 3%, текст до 48 pt на висоту 5.714″ (11.7% висоти),
  // підпис праворуч унизу — 20 pt (4.9% висоти). Підбираємо найбільший розмір, за якого вірш вміщається.
  const fit = useCallback(() => {
    const t = textRef.current, box = boxRef.current, stage = stageRef.current;
    if (!t || !box || !stage) return;
    if (lower) {
      // плашка внизу: текст до 5.2% висоти екрана, сама плашка — не вище ~30% кадру
      const vh = window.innerHeight;
      if (refRef.current) refRef.current.style.fontSize = Math.round(vh * 0.032) + 'px';
      const maxH = vh * 0.24;
      let lo = 10, hi = Math.max(12, Math.round(vh * 0.052)) + 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        t.style.fontSize = mid + 'px';
        if (t.scrollHeight <= maxH && t.scrollWidth <= box.clientWidth) lo = mid; else hi = mid;
      }
      t.style.fontSize = lo + 'px';
      return;
    }
    const sh = stage.clientHeight;
    if (refRef.current) refRef.current.style.fontSize = Math.round(sh * 0.0486) + 'px';
    let lo = 10, hi = Math.max(12, Math.round(sh * 0.1167)) + 1;   // 48 pt на висоту 5.714″ — як пісні
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      t.style.fontSize = mid + 'px';
      if (t.scrollHeight <= box.clientHeight * 0.9 && t.scrollWidth <= box.clientWidth) lo = mid; else hi = mid;
    }
    t.style.fontSize = lo + 'px';
  }, []);
  useEffect(() => { fit(); document.fonts?.ready.then(fit); }, [live, fit]);
  useEffect(() => {
    // перераховуємо, коли змінився розмір вікна і коли довантажився шрифт Mariupol (він ширший за запасний)
    window.addEventListener('resize', fit);
    const fonts = document.fonts;
    fonts?.ready.then(fit);
    fonts?.addEventListener?.('loadingdone', fit);
    const ro = 'ResizeObserver' in window ? new ResizeObserver(() => fit()) : null;
    if (ro && stageRef.current) ro.observe(stageRef.current);
    return () => { window.removeEventListener('resize', fit); fonts?.removeEventListener?.('loadingdone', fit); ro?.disconnect(); };
  }, [fit]);

  // підказка, поки вікно не на весь екран; F / подвійний клік — повний екран
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const onFs = () => { setFull(!!document.fullscreenElement); setTimeout(fit, 50); };
    // презентер натискає, коли активне вікно LIVE — передаємо клавіші панелі оператора
    const keysBc = new BroadcastChannel(KEYS_CHANNEL);
    const onKey = (e) => {
      if (e.code === 'KeyF') { toggleFs(); return; }
      if (e.repeat) return;
      if (/^(Page|Arrow|Enter|Period|Space|Key|Digit|F\d)/.test(e.code) || e.code === 'Escape') { e.preventDefault(); keysBc.postMessage(e.code); }
    };
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('keydown', onKey);
    document.title = lower ? 'Нижня третина — Біблія' : 'LIVE — Біблія';
    return () => { keysBc.close(); document.removeEventListener('fullscreenchange', onFs); window.removeEventListener('keydown', onKey); };
  }, [fit]);
  const toggleFs = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}));

  if (lower) return (
    <div className="screen lower" onDoubleClick={toggleFs}>
      {!full ? <div className="screen-hint">Двічі клацніть (або F) — на весь екран · зелений фон вирізає ATEM</div> : null}
      {live ? (
        <div className="lt" ref={stageRef}>
          <div className="lt-ref" ref={refRef}>{live.label}</div>
          <div className="lt-box" ref={boxRef}><div className="lt-text" ref={textRef}>{live.text}</div></div>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="screen" onDoubleClick={toggleFs}>
      {!full ? <div className="screen-hint">Двічі клацніть (або F) — на весь екран</div> : null}
      <div className={live ? "stage" : "stage stage--empty"} ref={stageRef}>
        {live ? (
          <>
            <div className="screen-inner" ref={boxRef}>
              <div className="screen-text" ref={textRef}>{live.text}</div>
            </div>
            <div className="screen-ref" ref={refRef}>{live.label}</div>
          </>
        ) : null}
      </div>
    </div>
  );
}

// Додаткові переклади: додаються з файлу в налаштуваннях (лише в цьому браузері). За кожним проповідником закріплено свій переклад.
const EXTRA_TRANSLATIONS = true;
/** «Наумчик В», «Наумчик Віктор Іванович» → «наумчик в» (прізвище + перша літера імені) */
const personKey = (n) => { const w = String(n || '').toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean); return (w[0] || '') + ' ' + ((w[1] || '')[0] || ''); };
const keyId = (n) => 'p_' + personKey(n).trim().replace(/\s+/g, '_');
const SVC_DAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const svcLabel = (x) => { const d = new Date(x.date + 'T12:00:00'); return SVC_DAYS[d.getDay()] + ' ' + x.date.slice(8, 10) + '.' + x.date.slice(5, 7) + (x.part ? ' · ' + x.part : '') + (x.note ? ' · ' + x.note : ''); };


/* ======================= ПАНЕЛЬ ОПЕРАТОРА ======================= */
/** Адмін-режим: ?admin — увімкнути (запам'ятовується), ?admin=0 — вимкнути. Без нього — лише ручний пошук. */
function readAdmin() {
  readKeyFromHash();   // посилання з #dg=… має спрацювати раніше, ніж читаємо ключі й адмін-режим
  try {
    const q = new URLSearchParams(location.search);
    if (q.has('admin')) {
      if (q.get('admin') === '0') localStorage.removeItem('bv-admin'); else localStorage.setItem('bv-admin', '1');
      q.delete('admin'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    }
    return localStorage.getItem('bv-admin') === '1';
  } catch { return false; }
}

export default function App() {
  const [admin] = useState(readAdmin);
  const [bible, setBible] = useState(null);
  // рушій розпізнавання: вбудований у Chrome (безкоштовно) або Gladia (точніше на швидкій мові й суржику)
  const [engine, setEngineState] = useState(getEngine);
  const [cloudKeys, setCloudKeys] = useState(() => ({ gladia: getCloudKey('gladia'), deepgram: getCloudKey('deepgram') }));
  const readingRef = useRef(null);         // пошук вірша за прочитаним текстом
  const ambiguous = useRef(null);          // { label, alt, at } — злите число з двома прочитаннями
  const shown = useRef([]);                // нещодавно знайдені місця { book, chapter, from, to, at } — щоб «за текстом» не дублювало
  const readingAt = useRef(0);
  const searchRef = useRef(null);
  const [query, setQuery] = useState('');
  const [transcript, setTranscript] = useState({ f: '', i: '' });   // f — остаточно розпізнане, i — ще «на льоту»
  const [results, setResults] = useState([]);
  const [preview, setPreview] = useState(null);
  const [live, setLive] = useState(() => getStore(LIVE_KEY, null));
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState('Завантажую Біблію…');
  const [keys, setKeys] = useState(() => ({ ...DEFAULT_KEYS, ...getStore(KEYS_KEY, {}) }));
  const [capture, setCapture] = useState(null);
  const [tab, setTab] = useState('search');
  const [theme, setThemeState] = useState(getTheme);
  const chooseTheme = (t) => { setThemeState(t); saveTheme(t); };
  // режим пошуку: голос або ручний вибір книга → розділ → вірш
  const [modeSaved, setMode] = useState(() => localStorage.getItem('bv-mode') || 'voice');
  const mode = modeSaved;   // голос і ручний — для всіх; адміну додатково камера й налаштування
  const switchMode = (m) => { setMode(m); localStorage.setItem('bv-mode', m); };
  const [notes, setNotes] = useState(() => { try { return localStorage.getItem('bv-notes') || ''; } catch (e) { return ''; } });
  // Спікери: заготовлені вірші кожного проповідника (зберігаються на цьому комп'ютері; нові заготовки з сайту додаються один раз)
  const [speakers, setSpeakers] = useState(() => {
    let list = [];
    try { list = JSON.parse(localStorage.getItem('bv-speakers') || '[]'); } catch (e) {}
    try {
      const seen = (localStorage.getItem('bv-speakers-seed') || '').split(',');
      if (seen.indexOf(SPEAKERS_SEED.id) < 0) {
        SPEAKERS_SEED.list.forEach((x) => { const ex = list.find((y) => personKey(y.name) === personKey(x.name)); if (!ex) list.push({ id: Math.random().toString(36).slice(2), tr: 'ogienko', ...x }); else if (x.name.length > ex.name.length) ex.name = x.name; });
        localStorage.setItem('bv-speakers-seed', seen.concat(SPEAKERS_SEED.id).filter(Boolean).join(','));
        localStorage.setItem('bv-speakers', JSON.stringify(list));
      }
    } catch (e) {}
    try {
      const seenV = (localStorage.getItem('bv-verses-seed') || '').split(',');
      if (seenV.indexOf(SEED_VERSES.id) < 0) {
        SEED_VERSES.list.forEach((v) => {
          const sp = list.find((y) => !y.deleted && personKey(y.name) === personKey(v.person));
          if (sp && !v.key && v.trShort) { sp.trShort = v.trShort; sp.upd = Date.now(); }
          else if (sp && (v.force || !(sp.byDate && sp.byDate[v.key]))) { sp.byDate = { ...(sp.byDate || {}), [v.key]: v.text }; if (v.trShort) sp.trShort = v.trShort; sp.upd = Date.now(); }
        });
        localStorage.setItem('bv-verses-seed', seenV.concat(SEED_VERSES.id).filter(Boolean).join(','));
        localStorage.setItem('bv-speakers', JSON.stringify(list));
      }
    } catch (e) {}
    // однакові id на всіх пристроях (за прізвищем та ім'ям) — щоб синхронізація не плодила дублікатів
    list.forEach((x) => { if (!x.deleted && personKey(x.name).trim() && !/^p_/.test(x.id)) x.id = keyId(x.name); });
    return list;
  });
  const schedule = SCHEDULE;
  const isoOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const todayIso = isoOf(new Date());
  const firstSvc = (schedule.find((x) => x.date >= todayIso) || {}).date || todayIso;
  const [calDate, setCalDate] = useState(firstSvc);                 // обраний день у календарі
  const [calMonth, setCalMonth] = useState(firstSvc.slice(0, 7));   // показаний місяць 'YYYY-MM'
  const [showAll, setShowAll] = useState(false);
  const daySvcs = schedule.filter((x) => x.date === calDate);
  const findSpeaker = (n) => speakers.find((y) => !y.deleted && personKey(y.name) === personKey(n));
  const [spkEdit, setSpkEdit] = useState(null);
  const [spkView, setSpkView] = useState('calendar');   // 'calendar' | 'people'
  const [spkOpen, setSpkOpen] = useState(null);         // id відкритого профілю
  const [spkSync, setSpkSync] = useState('');
  const liveSpeakers = speakers.filter((x) => !x.deleted);
  const speakersRef = useRef(speakers); speakersRef.current = speakers;
  const saveSpeakers = (l) => { setSpeakers(l); speakersRef.current = l; try { localStorage.setItem('bv-speakers', JSON.stringify(l)); } catch (e) {} };
  const updSpeaker = (id, patch) => saveSpeakers(speakersRef.current.map((x) => x.id === id ? { ...x, ...patch, upd: Date.now() } : x));
  // переклад профілю зберігається назвою (на кожному ноутбуці свій id імпортованого перекладу)
  const trIdOf = (sp) => { if (!sp || !sp.trShort || sp.trShort === 'Огієнко') return sp && sp.tr && trsRef.current.some((t) => t.id === sp.tr) ? sp.tr : 'ogienko';
    const t = trsRef.current.find((x) => x.short === sp.trShort || x.name === sp.trShort); return t ? t.id : 'ogienko'; };
  // Синхронізація проповідників між пристроями: спільний файл у Drive (через Стандартизатор)
  const SPK_STORE = '2000-01-01';
  const lastSynced = useRef('');
  const mergeSpeakers = (a, b) => {
    const m = new Map();
    [...a, ...b].forEach((x) => { const o = m.get(x.id); if (!o || (x.upd || 0) > (o.upd || 0)) m.set(x.id, x); });
    let list = [...m.values()];
    const byKey = new Map();
    list.forEach((x) => { if (x.deleted || !personKey(x.name).trim()) return; const k = personKey(x.name), o = byKey.get(k); if (!o || (x.upd || 0) > (o.upd || 0)) byKey.set(k, x); });
    list = list.filter((x) => x.deleted || !personKey(x.name).trim() || byKey.get(personKey(x.name)) === x);
    return list.sort((x, y) => x.name.localeCompare(y.name, 'uk'));
  };
  const syncSpeakers = async () => {
    try {
      const remote = await server('getProgram', [SPK_STORE]);
      const rlist = (remote && remote.preachers) || [];
      const merged = mergeSpeakers(speakersRef.current, rlist);
      const mj = JSON.stringify(merged);
      if (mj !== JSON.stringify(speakersRef.current)) saveSpeakers(merged);
      if (mj !== JSON.stringify(mergeSpeakers(rlist, []))) await server('saveProgram', [{ date: SPK_STORE, kind: 'preachers', preachers: merged }, false]);
      lastSynced.current = mj;
      setSpkSync('Синхронізовано ' + new Date().toLocaleTimeString('uk', { hour: '2-digit', minute: '2-digit' }));
    } catch (e) { setSpkSync('Не синхронізовано: ' + e.message); }
  };
  useEffect(() => { syncSpeakers(); const t = setInterval(syncSpeakers, 90000); return () => clearInterval(t); }, []);
  useEffect(() => {   // зміни на цьому пристрої — відправити іншим за 2 с після останнього натискання
    if (!lastSynced.current || JSON.stringify(speakers) === lastSynced.current) return;
    setSpkSync('Зберігаю…');
    const t = setTimeout(syncSpeakers, 2000); return () => clearTimeout(t);
  }, [speakers]);
  const [spkDay, setSpkDay] = useState(null);          // відкритий день календаря (календар ховається)
  const [vpick, setVpick] = useState(null);            // вікно вибору вірша: { id, key } — кому й на яке служіння
  const svcKey = (svc) => svc.date + '|' + (svc.part || '');
  const svcLines = (sp, key) => String((sp.byDate || {})[key] || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const setSvcLines = (sp, key, lines) => updSpeaker(sp.id, { byDate: { ...(sp.byDate || {}), [key]: lines.join('\n') } });
  // Вірш з контекстом: клік — у перегляд лише ПЕРШИЙ вірш діапазону, під ним увесь розділ (решта діапазону підсвічена)
  const [ctxKey, setCtxKey] = useState(null);
  const oneVerse = (v, n) => toVerse(bible, { book: v.book, chapter: v.chapter, verse: n || v.verse, confidence: 1 });
  const renderCtx = (v, trId) => {
    const cnt = bible.verseCount(v.book, v.chapter), a = v.verse, b = v.verseEnd || v.verse;
    let scrolled = false;
    return <ol className="ctx-list" ref={(el) => { if (el && !el.dataset.done) { const f = el.querySelector('.in'); if (f) el.scrollTop = Math.max(0, f.offsetTop - el.offsetTop - 50); el.dataset.done = '1'; } }}>
      <li className="ctx-h">{BOOKS[v.book].name} {v.chapter} · увесь розділ</li>
      {Array.from({ length: cnt }, (_, k) => {
        const n = k + 1, vv = oneVerse(v, n), shown = inTr(vv, trId);
        const isLive = live && live.book === v.book && live.chapter === v.chapter && live.verse === n && !live.verseEnd;
        const isPrev = preview && preview.book === v.book && preview.chapter === v.chapter && preview.verse === n && !preview.verseEnd;
        return <li key={n} className={'ctx-v' + (n >= a && n <= b ? ' in' : '') + (isPrev ? ' on' : '') + (isLive ? ' live' : '')}>
          <button onClick={() => setPreview(vv)} onDoubleClick={() => { setPreview(vv); publish(vv); }} title="Клік — перегляд · подвійний — у LIVE">
            <i>{n}</i>{shown.text}</button></li>;
      })}
    </ol>;
  };
  // рядок заготовленого вірша; before — що зробити перед показом (напр. обрати проповідника)
  const verseRow = (v0, trId, key, before, extra) => {
    const v = inTr(v0, trId), first = oneVerse(v0);
    const open = ctxKey === key;
    const cls = (live && live.book === v0.book && live.chapter === v0.chapter && live.verse >= v0.verse && live.verse <= (v0.verseEnd || v0.verse) ? ' live' : '') + (open ? ' on' : '');
    return <li key={key} className={'spk-row' + cls}>
      <div className="spk-line">
        <button onClick={() => { before && before(); setCtxKey(key); setPreview(first); }}
          onDoubleClick={() => { before && before(); setCtxKey(key); setPreview(first); publish(first); }} title="Клік — перший вірш у перегляд · подвійний — у LIVE">
          <b>{v.label}</b><span>{v.text}</span></button>
        {open ? <button className="spk-x" title="Згорнути" onClick={() => setCtxKey(null)}>▴</button> : null}
        {extra}
      </div>
      {open ? renderCtx(v0, trId) : null}
    </li>;
  };
  // Спомин смерті: швидкий доступ — перемикач «Книги / Вірші»
  const [supMode, setSupMode] = useState(() => localStorage.getItem('bv-sup-mode') || 'books');
  const renderSupper = () => {
    const tid = activeTr;
    const setMode = (m) => { setSupMode(m); try { localStorage.setItem('bv-sup-mode', m); } catch (e) {} };
    const group = (title, list, pre) => <div className="sup-group"><h4>{title}</h4><ol className="spk-list">
      {list.map((l, i) => { const v0 = spkLine(l); return v0 ? verseRow(v0, tid, pre + i) : <li key={i} className="spk-row bad"><span>{l}</span></li>; })}</ol></div>;
    return <div className="spk-card sup">
      <div className="spk-head"><b className="spk-name">Спомин смерті · швидкий доступ</b>
        <div className="seg"><button className={supMode === 'books' ? 'on' : ''} onClick={() => setMode('books')}>Книги</button><button className={supMode === 'verses' ? 'on' : ''} onClick={() => setMode('verses')}>Вірші</button></div>
      </div>
      {supMode === 'books' ? <div className="sup-books">
        {supBooks.map((x) => <button key={x.book} className="outline small" title={x.n ? 'Цитували ' + x.n + ' раз(и)' : ''}
          onClick={() => setVpick({ browse: true, q: '', book: x.book, chapter: x.chapter, from: x.verse ? { a: x.verse, b: x.verse } : null, scroll: Date.now() })}>{BOOKS[x.book].name}</button>)}
      </div> : <>
        {group('Класичні місця', SUPPER.classic, 'sc')}
        {group('Цитували на останніх Споминах', SUPPER.recent, 'sr')}
      </>}
    </div>;
  };
  // профіль проповідника: ім'я, переклад (і завантаження перекладу з файлу), видалення
  const renderProfile = (sp) => {
    const trId = trIdOf(sp);
    const mine = schedule.filter((x) => x.date >= todayIso && x.people.some((n) => personKey(n) === personKey(sp.name)));
    return <div className={'spk-card' + (preacher === sp.id ? ' active' : '')} key={sp.id}>
      <div className="spk-head">
        <input className="spk-name" value={sp.name} onChange={(e) => updSpeaker(sp.id, { name: e.target.value })} placeholder="Ім'я проповідника" />
        {preacher === sp.id ? <span className="spk-on">● зараз</span>
          : <button className="ghost small" onClick={() => pickPreacher(sp.id)}>Обрати</button>}
      </div>
      <div className="prof-body">
        <label className="prof-row"><span>Переклад Біблії</span>
          <select className="spk-tr" value={trId} onChange={(e) => { const id = e.target.value; updSpeaker(sp.id, { tr: id, trShort: trName(id) }); if (preacher === sp.id) chooseTr(id, `Проповідник: ${sp.name} — переклад ${trName(id)}`); }}>
            {[{ id: 'ogienko', short: 'Огієнко' }, ...trs].map((t) => <option key={t.id} value={t.id}>{t.short}</option>)}
          </select></label>
        {sp.trShort && sp.trShort !== 'Огієнко' && trId === 'ogienko' ? <p className="spk-warn">Переклад «{sp.trShort}» не додано на цьому комп’ютері, поки показую Огієнка. Завантажте файл перекладу нижче.</p> : null}
        <label className="outline small prof-upload">Завантажити переклад з файлу
          <input type="file" accept=".sqlite3,.SQLite3,.sqlite,.db,.xml,.json" hidden onChange={async (e) => {
            const f = e.target.files[0]; e.target.value = '';
            const t = await addTranslation(f);
            if (t) { updSpeaker(sp.id, { tr: t.id, trShort: t.short }); if (preacher === sp.id) chooseTr(t.id); }
          }} /></label>
        {trBusy ? <p className="hint">{trBusy}</p> : <p className="hint">Підходять модулі MyBible (.SQLite3), Zefania XML, OSIS XML. Файл зберігається лише на цьому комп’ютері.</p>}
        {mine.length ? <div className="prof-row prof-svcs"><span>Найближчі служіння</span>
          <div>{mine.slice(0, 4).map((x, i) => <button key={i} className="ghost small" onClick={() => { setSpkOpen(null); setSpkView('calendar'); setCalDate(x.date); setCalMonth(x.date.slice(0, 7)); setSpkDay(x.date); }}>{svcLabel(x)}</button>)}</div></div> : null}
        <button className="ghost small prof-del" onClick={() => { if (confirm('Видалити «' + sp.name + '» на всіх пристроях?')) { updSpeaker(sp.id, { deleted: true }); if (preacher === sp.id) pickPreacher(''); setSpkOpen(null); } }}>Видалити проповідника</button>
      </div>
    </div>;
  };
  // проповідник у дні служіння: переклад, вірші на це служіння, «Обрати вірш»
  const renderSvcPerson = (sp, n, svc, num) => {
    const key = svcKey(svc);
    if (!sp) return <div key={n} className="spk-card"><div className="spk-head"><span className="svc-n">{num}</span><b className="spk-name">{n}</b></div></div>;
    const trId = trIdOf(sp), lines = svcLines(sp, key);
    return <div key={sp.id} className={'spk-card' + (preacher === sp.id ? ' active' : '')}>
      <div className="spk-head">
        <span className="svc-n">{num}</span>
        <button className="prow-open" onClick={() => setSpkOpen(sp.id)} title="Профіль проповідника"><b>{sp.name}</b><span className="prow-meta">{trName(trId)}</span></button>
        {preacher === sp.id ? <span className="spk-on">● зараз</span> : <button className="ghost small" onClick={() => pickPreacher(sp.id)}>Обрати</button>}
      </div>
      {lines.length ? <ol className="spk-list">
        {lines.map((l, li) => {
          const v0 = spkLine(l);
          if (!v0) return <li key={li} className="spk-row bad"><span>Не зрозумів: «{l}»</span></li>;
          return verseRow(v0, trId, sp.id + '|' + key + '|' + li, () => { if (preacher !== sp.id) pickPreacher(sp.id); },
            <button className="spk-x" title="Прибрати" onClick={() => setSvcLines(sp, key, lines.filter((_, k) => k !== li))}>✕</button>);
        })}
      </ol> : null}
      <div className="spk-foot"><button className="outline small" onClick={() => setVpick({ id: sp.id, key, q: '', book: null, chapter: null, from: null })}>+ Обрати вірш</button></div>
    </div>;
  };
  // рядок у списку проповідників — клік відкриває профіль
  const personRow = (sp) => <div key={sp.id} className={'prow' + (preacher === sp.id ? ' on' : '')}>
    <button className="prow-open" onClick={() => setSpkOpen(sp.id)}><b>{sp.name || 'Без імені'}</b><span className="prow-meta">{sp.trShort && trIdOf(sp) === 'ogienko' ? sp.trShort : trName(trIdOf(sp))}</span></button>
    {preacher === sp.id ? <span className="spk-on">● зараз</span> : <button className="ghost small" onClick={() => pickPreacher(sp.id)}>Обрати</button>}
  </div>;
  // вікно вибору вірша: вписати посилання або вибрати книгу → розділ → вірш(і)
  const addPicked = (label) => {
    const sp = speakersRef.current.find((x) => x.id === vpick.id);
    if (sp && label) setSvcLines(sp, vpick.key, [...svcLines(sp, vpick.key), label]);
  };
  const renderVpick = () => {
    if (!vpick || !bible) return null;
    const sp = vpick.browse ? null : speakers.find((x) => x.id === vpick.id);
    const typed = vpick.q.trim() ? spkLine(vpick.q) : null;
    const set = (patch) => setVpick({ ...vpick, ...patch });
    return <div className="vp-back" onClick={(e) => { if (e.target === e.currentTarget) setVpick(null); }}>
      <div className="vp">
        <div className="vp-head"><b>{vpick.browse ? 'Перегляд: клік — у перегляд, подвійний — у LIVE' : 'Вірш для: ' + (sp ? sp.name : '')}</b><button className="ghost small" onClick={() => setVpick(null)}>Готово</button></div>
        <form className="vp-type" onSubmit={(e) => { e.preventDefault(); if (typed) { if (vpick.browse) { setPreview(typed); } else addPicked(typed.label); set({ q: '' }); } }}>
          <input autoFocus value={vpick.q} onChange={(e) => set({ q: e.target.value })} placeholder="Вписати: Рим 8:28, Луки 21:34-37, Ів 3 16…" />
          <button className="outline small" disabled={!typed}>{vpick.browse ? 'Показати' : 'Додати'}</button>
        </form>
        {vpick.q.trim() ? <p className="vp-hint">{typed ? <><b>{typed.label}</b> — {typed.text.slice(0, 110)}{typed.text.length > 110 ? '…' : ''}</> : 'Не розпізнав посилання'}</p> : null}
        <div className="vp-cols" key={vpick.scroll || 0} ref={(el) => { if (!el || el.dataset.done) return; el.dataset.done = '1';
          requestAnimationFrame(() => el.querySelectorAll('.vp-col').forEach((col) => { const on = col.querySelector('button.on'); if (on) col.scrollTop = Math.max(0, on.offsetTop - col.offsetTop - col.clientHeight / 2 + on.offsetHeight / 2); })); }}>
          <div className="vp-col">{bible.books.map((b, i) => <button key={i} className={vpick.book === i ? 'on' : ''} onClick={() => set({ book: i, chapter: null, from: null })}>{b.name}</button>)}</div>
          <div className="vp-col vp-num">{vpick.book != null ? Array.from({ length: bible.chapterCount(vpick.book) }, (_, c) => <button key={c} className={vpick.chapter === c + 1 ? 'on' : ''} onClick={() => set({ chapter: c + 1, from: null })}>{c + 1}</button>) : <span className="vp-empty">книга</span>}</div>
          <div className="vp-col vp-verses">{vpick.book != null && vpick.chapter ? Array.from({ length: bible.verseCount(vpick.book, vpick.chapter) }, (_, k) => {
            const vn = k + 1, inRange = vpick.from && vn >= vpick.from.a && vn <= vpick.from.b;
            return <button key={vn} className={inRange ? 'on' : ''} title="Клік — вірш; Shift+клік — до цього вірша"
              onClick={(e) => { if (vpick.browse) { set({ from: { a: vn, b: vn } }); setPreview(toVerse(bible, { book: vpick.book, chapter: vpick.chapter, verse: vn, confidence: 1 })); return; }
                if (e.shiftKey && vpick.from) set({ from: { a: Math.min(vpick.from.a, vn), b: Math.max(vpick.from.a, vn) } }); else set({ from: { a: vn, b: vn } }); }}
              onDoubleClick={() => { if (vpick.browse) { const vv = toVerse(bible, { book: vpick.book, chapter: vpick.chapter, verse: vn, confidence: 1 }); setPreview(vv); publish(vv); } }}>
              <i>{vn}</i> {bible.text(vpick.book, vpick.chapter, vn)}</button>;
          }) : <span className="vp-empty">розділ</span>}</div>
        </div>
        {vpick.browse ? null : <div className="vp-foot">
          <span>{vpick.from ? bible.books[vpick.book].name + ' ' + vpick.chapter + ':' + vpick.from.a + (vpick.from.b > vpick.from.a ? '–' + vpick.from.b : '') : 'Оберіть вірш (Shift+клік — кілька віршів)'}</span>
          <button className="small primary-btn" disabled={!vpick.from} onClick={() => { addPicked(bible.books[vpick.book].name + ' ' + vpick.chapter + ':' + vpick.from.a + (vpick.from.b > vpick.from.a ? '-' + vpick.from.b : '')); set({ from: null }); }}>Додати вірш</button>
        </div>}
      </div>
    </div>;
  };
  const spkLine = (line) => {
    if (!bible || !line.trim()) return null;
    const r = findReferences(toManual(line), bible).filter((x) => x.verse != null)[0] || findReferences(expandRef(line), bible)[0];
    return r ? toVerse(bible, { ...r, confidence: 1 }) : null;
  };
  const supBooks = useMemo(() => {
    if (!bible) return [];
    const m = new Map();
    [...SUPPER.classic, ...SUPPER.recent].forEach((l) => { const v = spkLine(l); if (!v) return;
      const o = m.get(v.book) || { book: v.book, n: 0, chapter: v.chapter, verse: v.verse }; o.n++; m.set(v.book, o); });
    SUPPER.books.forEach((n) => { const bi = BOOKS.findIndex((x) => x.name === n); if (bi >= 0 && !m.has(bi)) m.set(bi, { book: bi, n: 0, chapter: 1 }); });
    return [...m.values()].sort((x, y) => y.n - x.n || x.book - y.book);
  }, [bible]);
  const saveNotes = (v) => { setNotes(v); try { localStorage.setItem('bv-notes', v); } catch (e) {} };
  // підпис посилання: текст у рядку перед ним, якщо це не інше посилання
  const noteLabel = (all, u) => { const ls = all.split('\n').map((l) => l.trim()); const i = ls.indexOf(u); const prev = i > 0 ? ls[i - 1] : ''; return prev && !/^https?:/.test(prev) ? prev : ''; };
  // Спільна програма служіння (пісні/презентації): зберігається в Google Drive через Стандартизатор — однакова на всіх ноутбуках
  const nextService = () => { const d = new Date(); while ([0, 3].indexOf(d.getDay()) < 0) d.setDate(d.getDate() + 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const [progDate, setProgDate] = useState(nextService);
  const [shared, setShared] = useState(() => { try { return JSON.parse(localStorage.getItem('bv-shared-prog') || 'null'); } catch (e) { return null; } });
  const [sharedMsg, setSharedMsg] = useState('');
  const [sharedEdit, setSharedEdit] = useState(null);   // текст редактора або null
  const loadShared = async (date = progDate, quiet) => {
    if (!quiet) setSharedMsg('Завантажую програму…');
    try {
      const p = (await server('getProgram', [date])) || { date, items: [] };
      setShared(p); try { localStorage.setItem('bv-shared-prog', JSON.stringify(p)); } catch (e) {}
      setSharedMsg(p.items && p.items.length ? 'Оновлено ' + new Date().toLocaleTimeString('uk', { hour: '2-digit', minute: '2-digit' }) : 'На цю дату програми ще немає');
    } catch (e) { setSharedMsg('Не вдалося завантажити: ' + e.message); }
  };
  useEffect(() => {
    if (mode !== 'notes') return;
    loadShared(progDate);
    const t = setInterval(() => loadShared(progDate, true), 60000);   // інші ноутбуки підхоплюють зміни щохвилини
    return () => clearInterval(t);
  }, [mode, progDate]);
  const linkOf = (it) => it.type === 'song' && it.id ? 'https://docs.google.com/presentation/d/' + it.id + '/edit'
    : (String(it.url || it.text || '').match(/https?:\/\/\S+/) || [''])[0];
  const itemsToText = (items) => (items || []).map((it) => { const u = linkOf(it); const n = it.name || (it.type === 'song' ? '' : '');
    return u ? (n ? n + ' | ' + u : u) : (it.text || ''); }).join('\n');
  const textToItems = (txt) => {
    const out = []; let label = '';
    txt.split('\n').map((l) => l.trim()).forEach((l, i, all) => {
      if (!l) { label = ''; return; }
      const m = l.match(/https?:\/\/\S+/);
      if (m) {
        let u = m[0];
        const slides = u.match(/docs\.google\.com\/presentation\/d\/([\w-]+)/);
        if (slides) u = 'https://docs.google.com/presentation/d/' + slides[1] + '/edit';
        const name = l.slice(0, m.index).replace(/[\s|:—–-]+$/, '').trim() || label;
        out.push({ type: 'note', text: u, name });
        label = '';
      } else if (all[i + 1] && /https?:\/\//.test(all[i + 1]) && !/https?:\/\//.test(all[i + 1].split('http')[0])) label = l;
      else out.push({ type: 'note', text: l });
    });
    return out;
  };
  const saveShared = async () => {
    setSharedMsg('Зберігаю для всіх…');
    try {
      const p = { ...(shared && shared.date === progDate ? shared : {}), date: progDate, items: textToItems(sharedEdit || '') };
      await server('saveProgram', [p, false]);
      setSharedEdit(null); await loadShared(progDate, true); setSharedMsg('Збережено — інші ноутбуки побачать за хвилину');
    } catch (e) { setSharedMsg('Не вдалося зберегти: ' + e.message); }
  };
  const [pick, setPick] = useState({ book: 0, chapter: 1 });
  const recognition = useRef(null);
  const listeningRef = useRef(false);
  const finalText = useRef('');
  const seen = useRef(new Map());
  const channel = useRef(null);
  const [ai, setAi] = useState(() => { readKeyFromHash(); return aiConfig(); });
  const [aiState, setAiState] = useState('');          // '', 'думає', текст помилки
  const quoteSeq = useRef(0);
  // діагностика мікрофона: пристрій, рівень, етапи «мікрофон → звук → мова», підказка
  const EMPTY_DIAG = { device: '', mic: false, sound: false, speech: false, hint: '' };
  const [diag, setDiag] = useState(EMPTY_DIAG);
  const [level, setLevel] = useState(0);
  const meter = useRef(null), peak = useRef(0), lastResultAt = useRef(0), soundSince = useRef(0);
  const patchDiag = (p) => setDiag((d) => ({ ...d, ...p }));
  const aiBusy = useRef(false), aiPending = useRef(false), aiRef = useRef(ai);
  aiRef.current = ai;
  const previewRef = useRef(null);
  previewRef.current = preview;
  // Режим спікера: презентер на кафедрі. «Вперед» — показати останній знайдений вірш (або наступний),
  // «назад» — прибрати з екрана. Слухання вмикається саме.
  const [bibleReady, setBibleReady] = useState(false);
  const [speakerMode, setSpeakerMode] = useState(() => localStorage.getItem('bv-speaker') === 'on');
  const speakerRef = useRef(speakerMode); speakerRef.current = speakerMode;
  // «Стежити за читанням»: слухаємо завжди і самі перемикаємо на наступний вірш, коли його читають
  const [followMode, setFollowMode] = useState(() => localStorage.getItem('bv-follow') !== 'off');
  const followRef = useRef(followMode); followRef.current = followMode;
  const followBuf = useRef([]);                 // основи слів, сказаних після останнього виводу
  const [followHint, setFollowHint] = useState(null);   // мітка вірша, який, схоже, читають
  // Переклади: Огієнко вбудований, інші додаються з файлу і живуть лише в браузері цього комп'ютера
  const [trs, setTrs] = useState([]);                    // [{ id, name, short, bible }]
  const trsRef = useRef(trs); trsRef.current = trs;
  // Екран змінюється лише тоді, коли переклад обрав оператор. Почуте — тільки підказка.
  const [trHint, setTrHint] = useState(null);           // id перекладу, з якого, схоже, читають
  const trIgnore = useRef(null);                         // «Ні» — більше не пропонувати цей переклад (до зміни проповідника)
  const [activeTr, setActiveTr] = useState(() => localStorage.getItem('bv-tr') || 'ogienko');
  const activeTrRef = useRef(activeTr); activeTrRef.current = activeTr;
  const [trBusy, setTrBusy] = useState('');
  useEffect(() => { if (EXTRA_TRANSLATIONS) listTranslations().then(setTrs); }, []);
  const trName = (id) => (id === 'ogienko' ? 'Огієнко' : trsRef.current.find((t) => t.id === id)?.short || 'Огієнко');
  /** той самий вірш у потрібному перекладі (якщо там його нема — Огієнко) */
  const inTr = (v, id = activeTrRef.current) => {
    if (!v || !bible) return v;
    const t = id !== 'ogienko' && trsRef.current.find((x) => x.id === id);
    const text = t ? t.bible.text(v.book, v.chapter, v.verse, v.verseEnd) : '';
    return { ...v, text: text || bible.text(v.book, v.chapter, v.verse, v.verseEnd), tr: text ? id : 'ogienko' };
  };
  const chooseTr = (id, why) => {
    setActiveTr(id); activeTrRef.current = id; localStorage.setItem('bv-tr', id);
    const cur = liveRef.current;
    if (cur) { const v = inTr(cur, id); setLive(v); localStorage.setItem(LIVE_KEY, JSON.stringify(v)); channel.current?.postMessage(v); }
    setTrHint(null);
    if (why) setStatus(why);
  };
  // Проповідники: у кожного свій переклад. Обрав проповідника — показуємо його переклад.
  // проповідники = картки у вкладці «Проповідники» (ім'я, переклад, заготовлені вірші)
  const preachers = speakers.filter((x) => !x.deleted);
  const [preacher, setPreacherId] = useState(() => localStorage.getItem('bv-preacher') || '');
  const savePreachers = saveSpeakers;
  const pickPreacher = (id) => {
    setPreacherId(id); localStorage.setItem('bv-preacher', id); trIgnore.current = null;
    const p = preachers.find((x) => x.id === id);
    const tid = p ? trIdOf(p) : 'ogienko';
    chooseTr(tid, p ? `Проповідник: ${p.name || 'без імені'} — переклад ${trName(tid)}` : 'Переклад церкви: Огієнко');
  };
  /** обрати переклад; якщо обрано проповідника — запам'ятати цей переклад за ним */
  const setTrFor = (id) => {
    chooseTr(id, `На екрані тепер переклад: ${trName(id)}`);
    if (preacher) updSpeaker(preacher, { tr: id, trShort: trName(id) });
  };
  // з якого перекладу читає проповідник: порівнюємо сказане з віршем на екрані (і наступним) у всіх перекладах
  const trCheck = (interim) => {
    const cur = liveRef.current;
    if (!cur || !trsRef.current.length) return;
    const nxt = stepVerse(bible, cur, 1);
    const ids = ['ogienko', ...trsRef.current.map((t) => t.id)];
    const cands = ids.map((id) => ({ id, text: inTr(cur, id).text + ' ' + (nxt ? inTr(nxt, id).text : '') }));
    const win = pickTranslation(followBuf.current.concat(stems(interim || '')), cands);
    if (win && win === trIgnore.current) return;
    setTrHint(win && win !== activeTrRef.current ? win : null);
  };
  const addTranslation = async (file) => {
    if (!file || !bible) return;
    setTrBusy('Читаю ' + file.name + '…');
    try {
      const t = await importFile(file, bible.books.map((b) => b.name));
      await saveTranslation(t);
      setTrs(await listTranslations());
      setTrBusy(`Додано: ${t.name} (${t.verses.toLocaleString('uk')} віршів)`);
      return t;
    } catch (e) { setTrBusy('Не вийшло: ' + e.message); }
  };
  // Переклади з Google Drive («Стандартизатор презентацій / Переклади») — кожен ноутбук підтягує їх сам, один раз
  const driveTrDone = useRef(false);
  useEffect(() => {
    if (!bible || !EXTRA_TRANSLATIONS || driveTrDone.current) return;
    driveTrDone.current = true;
    (async () => {
      let files;
      try { files = await server('listTranslationFiles', []); } catch (e) { return; }   // старий Code.gs — мовчки пропускаємо
      let done = {}; try { done = JSON.parse(localStorage.getItem('bv-tr-drive') || '{}'); } catch (e) {}
      for (const f of files || []) {
        const stamp = f.id + ':' + f.updated;
        if (done[f.id] === stamp) continue;
        try {
          setTrBusy('Завантажую переклад з Drive: ' + f.name + '…');
          const r = await server('getFileBase64', [f.id], 180000);
          const bin = atob(r.data), u8 = new Uint8Array(bin.length);
          for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
          const t = await addTranslation(new File([u8], f.name));
          if (t) { done[f.id] = stamp; localStorage.setItem('bv-tr-drive', JSON.stringify(done)); }
        } catch (e) { setTrBusy('Не вдалося завантажити ' + f.name + ': ' + e.message); }
      }
    })();
  }, [bible]);
  const removeTranslation = async (id) => {
    await deleteTranslation(id);
    setTrs(await listTranslations());
    if (activeTrRef.current === id) chooseTr('ogienko');
    savePreachers(preachers.map((p) => (p.tr === id ? { ...p, tr: 'ogienko' } : p)));
  };
  const liveRef = useRef(null);
  liveRef.current = live;

  /* ---- Програма: вірші, підготовлені заздалегідь ---- */
  const [program, setProgram] = useState(() => getStore('bv-program', []));
  const [progInput, setProgInput] = useState('');
  const [progMsg, setProgMsg] = useState('');
  const saveProgram = (p) => { setProgram(p); localStorage.setItem('bv-program', JSON.stringify(p)); };
  const progItem = (v) => ({ book: v.book, chapter: v.chapter, verse: v.verse, verseEnd: v.verseEnd || null, label: v.label });
  const addToProgram = (v) => {
    if (!v) return;
    if (program.some((x) => x.label === v.label)) { setProgMsg(v.label + ' вже є в програмі'); return; }
    saveProgram([...program, progItem(v)]); setProgMsg('');
  };
  const addProgramText = (text) => {
    if (!bible || !text.trim()) return;
    const parts = text.split(/\s*;\s*|\n+|,\s+(?=[1-3]?\s*[а-яіїєґa-z])/i).filter((x) => x.trim());
    const added = [], bad = [];
    for (const part of parts) {
      const r = manualReference(part, bible) || findReferences(part, bible)[0];
      if (!r) { bad.push(part.trim()); continue; }
      const v = toVerse(bible, r);
      if (!program.some((x) => x.label === v.label) && !added.some((x) => x.label === v.label)) added.push(progItem(v));
    }
    if (added.length) saveProgram([...program, ...added]);
    setProgMsg(bad.length ? 'Не зрозумів: ' + bad.join(', ') : added.length ? '' : 'Ці вірші вже є в програмі');
    if (!bad.length) setProgInput('');
  };
  const moveProgram = (i, d) => {
    const j = i + d; if (j < 0 || j >= program.length) return;
    const p = program.slice(); [p[i], p[j]] = [p[j], p[i]]; saveProgram(p);
  };
  const programVerse = (x) => toVerse(bible, { ...x, confidence: 1 });

  /* ---- Історія: які вірші вже виводились у LIVE (новіші зверху) ---- */
  const [hist, setHist] = useState(() => getStore('bv-history', []));
  const saveHist = (h) => { setHist(h); try { localStorage.setItem('bv-history', JSON.stringify(h)); } catch (e) {} };
  const pushHist = (v) => setHist((h) => {
    const it = { ...progItem(v), t: Date.now() };
    const nh = (h[0] && h[0].label === v.label ? [it, ...h.slice(1)] : [it, ...h]).slice(0, 150);
    try { localStorage.setItem('bv-history', JSON.stringify(nh)); } catch (e) {}
    return nh;
  });
  const histTime = (t) => {
    const d = new Date(t), now = new Date(), hm = d.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === now.toDateString() ? hm : d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' }) + ' ' + hm;
  };
  const [progOpen, setProgOpen] = useState(false);
  const programNext = () => {
    const i = program.findIndex((x) => live && x.label === live.label);
    const nx = program[i + 1] || (i < 0 ? program[0] : null);
    if (nx) { const v = programVerse(nx); setPreview(v); publish(v); }
  };

  useEffect(() => {
    channel.current = new BroadcastChannel(LIVE_KEY);
    loadBible('./ogienko.json')
      .then((b) => { setBible(b); searchRef.current = makeSearch(b); setTimeout(() => { readingRef.current = makeReadingIndex(b); }, 500); setStatus('Готово. Біблія Огієнка: 66 книг'); setBibleReady(true); })
      .catch((e) => setStatus('Помилка: ' + e.message));
    return () => channel.current?.close();
  }, []);

  /** Новий знайдений вірш з мовлення — зверху списку, одразу в попередній перегляд. */
  const addDetected = useCallback((refs) => {
    if (!bible || !refs.length) return;
    // «Івана 1416»: це 14:16 чи 14:1–6? Показуємо обидва варіанти (другий — одразу під першим),
    // а щойно пастор почне читати, зайвий варіант зникне сам
    refs.filter((r) => r.alt).forEach((a) => {
      const main = refs.find((r) => !r.alt && r.from === a.from);
      if (main) ambiguous.current = { label: main.label, main, alt: a, at: Date.now() };
    });
    // той самий вірш, почутий знову протягом хвилини, не дублюємо
    const now = Date.now();
    const fresh = refs.filter((r) => !(seen.current.get(r.label) > now - 60000));
    if (!fresh.length) return;
    fresh.forEach((r) => seen.current.set(r.label, now));
    const verses = fresh.map((r) => ({ ...toVerse(bible, r), ai: r.ai, at: now, src: r.ai ? 'ШІ' : r.alt ? 'або так' : r.read ? 'за текстом' : r.ctx ? 'з контексту' : 'голос' }));
    // найновіше зверху, але варіант «або так» — одразу під основним
    const list = verses.slice().reverse().sort((a, b) => (a.src === 'або так') - (b.src === 'або так'));
    verses.forEach((v) => shown.current.push({ book: v.book, chapter: v.chapter, from: v.verse, to: v.verseEnd || v.verse, at: now }));
    shown.current = shown.current.filter((x) => now - x.at < 300000);
    setResults((prev) => {
      const next = [...list, ...prev.filter((p) => !verses.some((v) => v.label === p.label))];
      return next.slice(0, 30);
    });
    setPreview(list[0]);
    setStatus(`Почуто: ${verses.map((v) => v.label).join(', ')}`);
  }, [bible]);

  /** Один запит до ШІ за раз; якщо поки чекали прийшов новий текст — ще один після. */
  const runAI = useCallback(async (text) => {
    const cfg = aiRef.current;
    if (!cfg.enabled || !cfg.key || !bible) return;
    if (aiBusy.current) { aiPending.current = text; return; }
    aiBusy.current = true; setAiState('думає');
    try {
      const refs = await askAI(text, bible);
      setAiState('');
      if (refs.length) addDetected(refs);
    } catch (e) { setAiState(e.message); }
    aiBusy.current = false;
    if (aiPending.current) { const t = aiPending.current; aiPending.current = false; runAI(t); }
  }, [bible, addDetected]);

  // результати пошуку з клавіатури додаються зверху стрічки, а не стирають знайдене з голосу
  const pushResults = (list, src) => {
    const now = Date.now();
    const l = list.map((v) => ({ ...v, at: now, src: v.ai ? 'ШІ' : src }));
    setResults((prev) => [...l, ...prev.filter((p) => !l.some((v) => v.label === p.label))].slice(0, 30));
  };
  const runSearch = (text) => {
    if (!bible) return;
    const q = text.trim();
    if (!q) return;
    const manual = manualReference(q, bible);
    const refs = manual ? [manual] : findReferences(q, bible);
    let list = refs.map((r) => toVerse(bible, r));
    if (!list.length && ai.enabled && ai.key && mentionsBook(q)) {   // «як Павло писав Тимофію в третьому…»
      setStatus('Питаю ШІ…');
      askAI(q, bible).then((refs) => {
        const l = refs.map((r) => toVerse(bible, r));
        if (!l.length) { setStatus('ШІ теж не знайшов посилання'); return; }
        pushResults(l.map((v) => ({ ...v, ai: true })), 'ШІ'); setPreview(l[0]); setStatus(`ШІ знайшов: ${l.map((v) => v.label).join(', ')}`);
      }).catch((e) => setStatus('ШІ: ' + e.message));
      return;
    }
    if (!list.length) list = searchRef.current(q).map((r) => toVerse(bible, r, r.confidence));
    if (list.length) pushResults(list, 'пошук');
    if (list.length) setPreview(list[0]);
    setStatus(list.length ? `Знайдено: ${list.length}` : 'Нічого не знайдено. Спробуйте «Івана 3 16» або кілька слів з вірша.');
    // уривок без посилання: ШІ впізнає вірш навіть за переказом чи іншим перекладом
    if (!refs.length && ai.enabled && ai.key && q.split(/\s+/).length >= 3) {
      const seq = ++quoteSeq.current;
      setStatus((list.length ? `Знайдено: ${list.length} · ` : '') + 'ШІ шукає за змістом…');
      askAIQuote(q, bible).then((found) => {
        if (seq !== quoteSeq.current) return;
        const aiList = found.map((r) => ({ ...toVerse(bible, r), ai: true }));
        if (!aiList.length) { setStatus(list.length ? `Знайдено: ${list.length} · ШІ нічого не додав` : 'Ні пошук, ні ШІ не знайшли цей уривок'); return; }
        const seen = new Set(aiList.map((v) => v.label));
        const merged = aiList.concat(list.filter((v) => !seen.has(v.label)));
        pushResults(merged, 'пошук'); setPreview(merged[0]);
        setStatus(`ШІ впізнав: ${aiList.map((v) => v.label).join(', ')}`);
      }).catch((e) => setStatus((list.length ? `Знайдено: ${list.length} · ` : '') + 'ШІ: ' + e.message));
    }
  };

  const stop = () => {
    if (!listeningRef.current) return;
    listeningRef.current = false;
    setListening(false);
    try { recognition.current?.stop(); } catch {}
    meter.current?.stop(); meter.current = null; setLevel(0);
    setStatus('Слухання завершено');
  };

  const start = () => {
    if (listeningRef.current || !bible) return;
    const useCloud = engine !== 'chrome' && cloudKeys[engine] ? engine : null;
    const SR = useCloud ? function Cloud() { return new CloudRecognition(useCloud); } : (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) { setStatus('Тут немає розпізнавання мови. Відкрийте в Google Chrome.'); return; }
    finalText.current = '';
    seen.current = new Map();
    setTranscript({ f: '', i: '' });
    setDiag({ ...EMPTY_DIAG, hint: useCloud || isRealChrome() ? '' : 'Це не Google Chrome — розпізнавання може не працювати. Відкрийте сторінку в Chrome.' });
    peak.current = 0; lastResultAt.current = Date.now(); soundSince.current = 0;
    meter.current?.stop();
    startMeter((v) => {
      setLevel(v);
      peak.current = Math.max(peak.current * 0.97, v);
      // довго є звук, але немає жодного слова — підказуємо
      const now = Date.now();
      if (v > 0.35) { if (!soundSince.current) soundSince.current = now; } else if (v < 0.1) soundSince.current = 0;
      if (listeningRef.current && soundSince.current && now - soundSince.current > 8000 && now - lastResultAt.current > 8000)
        setDiag((d) => (d.hint ? d : { ...d, hint: 'Звук є, але слів не розпізнано. Можливо, це музика, луна або загальний мікс — краще окремий канал мікрофона спікера.' }));
    }).then((m) => {
      meter.current = m;
      patchDiag({ device: m.label });
      if (!listeningRef.current) { m.stop(); meter.current = null; }
    }).catch((e) => patchDiag({ hint: micErrorHint(e.name) }));
    const launch = () => {
      const r = new SR();
      recognition.current = r;
      r.lang = 'uk-UA';
      r.continuous = true;
      r.interimResults = true;
      r.onaudiostart = () => patchDiag({ mic: true });
      r.onsoundstart = () => patchDiag({ sound: true });
      r.onspeechstart = () => patchDiag({ speech: true });
      r.onresult = (e) => {
        lastResultAt.current = Date.now(); soundSince.current = 0;
        setDiag((d) => (d.speech && !d.hint ? d : { ...d, speech: true, sound: true, mic: true, hint: '' }));
        let interim = '', newFinal = '', hasFinal = false;
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) { finalText.current += t + ' '; newFinal += t + ' '; hasFinal = true; }
          else interim += t;
        }
        if (newFinal) followBuf.current = followBuf.current.concat(stems(newFinal)).slice(-60);
        trCheck(interim);
        followCheck(interim);
        readingCheck(interim);
        // попереднє речення теж — назва книги могла бути там, а числа тут
        newFinal = finalText.current.slice(-(newFinal.length + 80));
        finalText.current = finalText.current.slice(-1500);
        const all = (finalText.current + interim).trim();
        setTranscript({ f: finalText.current.slice(-1400), i: interim });
        if (!hasFinal) {
          // Chrome інколи довго не «закриває» фразу (пастор говорить без пауз) — шукаємо й у проміжному тексті.
          // Беремо лише посилання, які не змінюються, якщо відкинути останні 2 слова: «11 розділ 2…» ще може стати «28».
          const words = interim.trim().split(/\s+/);
          if (words.length >= 3) {
            const base = finalText.current.slice(-160) + ' ';
            const full = findReferences((base + words.join(' ')).slice(-300), bible).filter((x) => x.verse != null);
            const cut = new Set(findReferences((base + words.slice(0, -2).join(' ')).slice(-300), bible).map((x) => x.label));
            // фраза закінчилась словом «вірш/вірша» — посилання вже повне, не чекаємо наступних слів
            const done = /^вірш/.test(normalize(words[words.length - 1]));
            const stable = full.filter((x) => done || cut.has(x.label));
            if (stable.length) addDetected(stable);
            {
              // без назви книги поруч: «книга Буття… (довго говорить)… 21 розділ 28 вірш» — книга з контексту.
              // Шукаємо й тоді, коли поруч є «Буття 21» без вірша — інакше 21:28 чекав би кінця фрази
              const key = (r) => `${r.chapter}:${r.verse}`;
              const have = new Set(full.map(key));
              const tailText = (base + words.join(' ')).slice(-200);
              const cutBare = new Set(findBareRefs((base + words.slice(0, -2).join(' ')).slice(-200)).map(key));
              const bare = findBareRefs(tailText).filter((r) => !have.has(key(r)) && (done || cutBare.has(key(r))));
              const ok = bare.map((r) => ({ ...r, book: contextBook(finalText.current + ' ' + interim, r, bible, [liveRef.current?.book, previewRef.current?.book]), confidence: 0.7 }))
                .filter((r) => r.book != null)
                .map((r) => ({ ...r, label: toVerse(bible, r).label, ctx: true }));
              if (ok.length) addDetected(ok);
            }
          }
          return;
        }
        const refs = findReferences(finalText.current.slice(-300), bible);   // лише остаточно розпізнаний текст
        addDetected(refs);
        // «у 12-му розділі, 14-му вірші» без назви книги — беремо книгу з контексту:
        // остання названа в проповіді книга, інакше книга вірша, що зараз на екрані / знайдений останнім
        const finalRefs = findReferences(newFinal, bible);
        {
          const have = new Set(finalRefs.filter((x) => x.verse != null).map((x) => `${x.chapter}:${x.verse}`));
          const bare = findBareRefs(newFinal.slice(-160)).filter((b) => !have.has(`${b.chapter}:${b.verse}`));
          if (bare.length) {
            const ok = bare.map((b) => ({ ...b, book: contextBook(finalText.current, b, bible, [liveRef.current?.book, previewRef.current?.book]), confidence: 0.7 }))
              .filter((b) => b.book != null)
              .map((b) => ({ ...b, label: toVerse(bible, b).label, ctx: true }));
            if (ok.length) { addDetected(ok); setStatus(`Почуто без назви книги — взяв з контексту: ${ok.map((v) => v.label).join(', ')}. Перевірте!`); }
            if (!finalRefs.some((x) => x.verse != null)) { runAI(finalText.current.slice(-600)); return; }   // ШІ (якщо ввімкнено) уточнить книгу за змістом
          }
        }
        // ШІ підстраховує: назвали книгу, а ми нічого не знайшли або вгадували «1/2 Тимофія»
        const tail = finalText.current.slice(-220);
        if (refs.some((r) => r.guessed) || (!findReferences(newFinal, bible).length && mentionsBook(newFinal))) runAI(tail);
      };
      r.onerror = (e) => {
        if (e.error === 'aborted') return;
        if (e.error === 'no-speech') {          // слухаємо далі, але пояснюємо, що відбувається
          setDiag((d) => ({ ...d, hint: peak.current > 0.25
            ? 'Звук є, але мови не чути. Говоріть ближче до мікрофона або перевірте, що на вхід іде голос, а не музика.'
            : `На вході ${d.device ? '«' + d.device + '»' : ''} тиша. Chrome слухає не той мікрофон або він вимкнений: значок 🎤 в адресному рядку → «Керувати» → вибрати потрібний вхід.` }));
          return;
        }
        // збої зв'язку з розпізнаванням (network тощо) під час довгого служіння — не зупиняємось, onend перезапустить
        if (!['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error)) {
          setStatus(e.message ? `⚠ ${e.message}` : `Розпізнавання перервалось (${e.error}) — продовжую слухати`);
          return;
        }
        setDiag((d) => ({ ...d, hint: e.message || micErrorHint(e.error, d.device) }));
        setStatus(e.message || 'Мікрофон: ' + micErrorHint(e.error));
        listeningRef.current = false; setListening(false);
        meter.current?.stop(); meter.current = null; setLevel(0);
      };
      r.onend = () => { if (listeningRef.current) setTimeout(() => { if (listeningRef.current) { try { launch(); } catch { setTimeout(() => listeningRef.current && launch(), 1000); } } }, 300); };   // Chrome сам зупиняється — перезапускаємо
      r.start();
    };
    try {
      launch();
      listeningRef.current = true;
      setListening(true);
      setStatus(useCloud ? `Слухаю через ${useCloud === 'deepgram' ? 'Deepgram' : 'Gladia'}. Знайдені вірші з’являтимуться в списку` : 'Слухаю. Знайдені вірші з’являтимуться в списку');
    } catch (e) { setStatus('Не вдалося ввімкнути мікрофон: ' + e.message); }
  };

  const publish = (v) => {
    if (!v) return;
    followBuf.current = []; setFollowHint(null);
    v = inTr(v);
    setLive(v);
    localStorage.setItem(LIVE_KEY, JSON.stringify(v));
    channel.current?.postMessage(v);
    pushHist(v);
    setStatus(`У LIVE: ${v.label}`);
  };
  // слухання НЕ вмикається само при завантаженні сторінки — лише кнопкою «Слухати» (або педаллю спікера)
  // Проповідник читає текст Біблії — знаходимо вірш за самими словами, як би (і чи) не назвали місце.
  const readingCheck = (interim) => {
    const find = readingRef.current, now = Date.now();
    if (!find || now - readingAt.current < 700) return;
    readingAt.current = now;
    const words = (finalText.current + ' ' + (interim || '')).trim().split(/\s+/);
    const window = words.slice(-16).join(' ');
    const hints = [lastBookMentioned(words.slice(-80).join(' ')), liveRef.current?.book].filter((x) => x != null);
    const r = find(window, hints);
    if (!r) return;
    // злите «1416» уточнилось за прочитаним текстом: лишаємо правильний варіант, зайвий прибираємо
    const amb = ambiguous.current;
    if (amb && Date.now() - amb.at < 180000 && r.book === amb.alt.book && r.chapter === amb.alt.chapter) {
      const isAlt = r.verse >= amb.alt.verse && r.verse <= amb.alt.verseEnd && r.verse !== amb.main.verse;
      const isMain = r.verse === amb.main.verse;
      if (isAlt || isMain) {
        ambiguous.current = null;
        const keep = isAlt ? amb.alt : amb.main, drop = isAlt ? amb.main : amb.alt;
        const v = { ...toVerse(bible, keep), at: Date.now(), src: 'уточнено за текстом' };
        setResults((prev) => [v, ...prev.filter((p) => p.label !== drop.label && p.label !== v.label)]);
        setPreview((p) => (!p || p.label === drop.label || p.label === keep.label ? v : p));
        seen.current.set(v.label, Date.now());
        shown.current.push({ book: v.book, chapter: v.chapter, from: v.verse, to: v.verseEnd || v.verse, at: Date.now() });
        setStatus(`Уточнено за текстом: ${v.label}`);
        return;
      }
    }
    // цей вірш уже є в списку (як частина знайденого діапазону) — не дублюємо
    if (shown.current.some((x) => Date.now() - x.at < 300000 && x.book === r.book && x.chapter === r.chapter && r.verse >= x.from && r.verse <= x.to)) return;
    const cur = liveRef.current;
    // це поточний вірш або кілька наступних — тим займається «Стежити за читанням»
    if (cur && r.book === cur.book && r.chapter === cur.chapter && r.verse >= cur.verse && r.verse <= (cur.verseEnd || cur.verse) + 4) return;
    addDetected([{ ...r, verseEnd: null, label: toVerse(bible, r).label, read: true }]);
  };
  // порівнюємо сказане з кількома наступними віршами; впевнено — перемикаємо, сумнівно — підсвічуємо в «Поруч»
  const followCheck = (interim) => {
    const cur = liveRef.current;
    if (!followRef.current || !cur || !bible) return;
    const spoken = followBuf.current.concat(stems(interim || ''));
    const m = matchNext(bible, cur, spoken, (b, v, d) => inTr(stepVerse(b, v, d)));
    if (!m) return;
    if (m.kind === 'go') {
      publish(m.verse); setPreview(m.verse);
      setStatus(`Читає далі → ${m.verse.label} (збіг ${m.hits} з ${m.total} слів)`);
    } else setFollowHint((h) => (h === m.verse.label ? h : m.verse.label));
  };

  const clear = () => {
    setLive(null);
    localStorage.setItem(LIVE_KEY, 'null');
    channel.current?.postMessage(null);
    setStatus('LIVE очищено');
  };
  // ◀ ▶ — якщо щось в ефірі, гортаємо LIVE; інакше — попередній перегляд
  const step = (dir) => {
    if (!bible) return;
    const cur = liveRef.current || previewRef.current;
    if (!cur) return;
    const n = stepVerse(bible, cur, dir);
    if (!n) { setStatus(dir > 0 ? 'Це останній вірш книги' : 'Це перший вірш книги'); return; }
    setPreview(n);
    if (liveRef.current) publish(n);
  };
  // сусідні вірші: увесь попередній розділ, поточний і наступний (навколо того, що в ефірі, або в перегляді)
  const aroundCur = live || preview;
  const around = useMemo(() => {
    // список тримається навколо того, що в ефірі, — щоб від одного кліку (перегляд) рядки не стрибали
    const cur = aroundCur;
    if (!bible || !cur) return [];
    const { book } = cur, out = [];
    for (const c of [cur.chapter - 1, cur.chapter, cur.chapter + 1]) {
      if (c < 1 || c > bible.chapterCount(book)) continue;
      for (let v = 1; v <= bible.verseCount(book, c); v++) {
        const chStart = v === 1 ? c : null;
        if (c === cur.chapter && v === cur.verse) { out.push({ ...inTr(cur), current: true, chStart }); continue; }
        if (c === cur.chapter && cur.verseEnd && v > cur.verse && v <= cur.verseEnd) continue;
        out.push({ ...inTr(toVerse(bible, { book, chapter: c, verse: v, confidence: 1 })), chStart });
      }
    }
    return out;
  }, [bible, aroundCur?.label, aroundCur?.book, activeTr, trs]);
  // список не стрибає: після кліку рядок лишається там, де був під мишкою;
  // прокручуємо лише якщо вірш в ефірі опинився поза видимою частиною (напр., знайдений голосом)
  const aroundBox = useRef(null);
  const aroundAnchor = useRef(null);
  const anchorRow = (e, label) => {
    const box = aroundBox.current; if (!box) return;
    aroundAnchor.current = { label, offset: e.currentTarget.offsetTop - box.scrollTop };
  };
  useLayoutEffect(() => {
    const box = aroundBox.current; if (!box) return;
    const a = aroundAnchor.current;
    if (a) {
      const el = [...box.querySelectorAll('.around-row')].find((x) => x.dataset.label === a.label);
      if (el) box.scrollTop = el.offsetTop - a.offset;
      aroundAnchor.current = null;
      return;
    }
    const el = box.querySelector('.around-row.current'); if (!el) return;
    const top = el.offsetTop - box.scrollTop, bottom = top + el.offsetHeight;
    if (top < 0 || bottom > box.clientHeight) box.scrollTop = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2;
  }, [around]);
  const openLive = async () => setStatus(await openOnProjector());
  const openLower = async () => setStatus(await openOnProjector('lower'));
  const [screens, setScreens] = useState(null);
  const [screenSel, setScreenSel] = useState(() => localStorage.getItem(SCREEN_KEY) || '');
  const loadScreens = async () => {
    try { const i = await getScreens(); setScreens(i ? i.screens.map(screenName) : []); }
    catch { setScreens([]); }
  };

  // гарячі клавіші / пульт
  useEffect(() => {
    const handler = (e) => {
      if (capture) {
        e.preventDefault();
        const next = { ...keys, [capture]: e.code };
        setKeys(next); localStorage.setItem(KEYS_KEY, JSON.stringify(next)); setCapture(null);
        return;
      }
      if (e.repeat) return;
      // у полі пошуку звичайні клавіші — для тексту, але кнопки презентера (PageDown/PageUp) працюють завжди
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (typing && !['PageDown', 'PageUp', 'F5', 'Escape'].includes(e.code)) return;
      const ok = runKey(e.code);
      if (ok) e.preventDefault();
      if (ok || !/^(Key|Digit|Shift|Control|Alt|Meta|Tab|CapsLock)/.test(e.code))
        if (admin) setStatus('Кнопка ' + e.code + (ok ? ' — виконано' : ' — не призначена (⚙ → Кнопки)'));
    };
    const speakerNext = () => {
      if (!listeningRef.current) start();
      const p = previewRef.current, l = liveRef.current;
      if (p && (!l || p.label !== l.label)) publish(p);      // новий знайдений вірш — на екран
      else if (l) step(1);                                   // уже показаний — наступний вірш
    };
    const runKey = (code) => {
      const sp = admin && speakerRef.current;
      const acts = { start, stop, publish: () => publish(previewRef.current), clear,
        next: sp ? speakerNext : () => step(1), prev: sp ? () => { clear(); stop(); } : () => step(-1) };
      const name = Object.keys(keys).find((k) => keys[k] === code) || (!Object.values(keys).includes(code) && ARROWS[code]);
      if (!name || !acts[name]) return false;
      acts[name]();
      return true;
    };
    const bc = new BroadcastChannel(KEYS_CHANNEL);
    bc.onmessage = (e) => runKey(e.data);
    window.addEventListener('keydown', handler);
    return () => { bc.close(); window.removeEventListener('keydown', handler); };
  });

  const total = bible ? bible.books.reduce((n, b) => n + b.chapters.reduce((m, c) => m + c.length, 0), 0) : 0;

  return (
    <div className="app">
      <main className="main">
        <header className="topbar">
          <div className="top-status"><span className="top-dot" /> {bible ? 'Біблія завантажена' : 'Завантаження…'}
            {admin ? <span className="speaker-chip admin-chip" title="Адмін-режим: голос, камера, налаштування">Адмін</span> : null}
            {admin && followMode ? <span className="speaker-chip follow-chip" title="Коли проповідник читає наступний вірш, він сам з’являється на екрані">● Стежу за читанням</span> : null}
            {admin && speakerMode ? <span className="speaker-chip" title="«Вперед» на презентері — показати вірш, «назад» — прибрати і перестати слухати">● Режим спікера</span> : null}
          </div>
          <div className="top-actions">
            {preachers.length ? <select className="preacher-pick" value={preacher} onChange={(e) => pickPreacher(e.target.value)} title="Хто проповідує — від цього залежить переклад на екрані">
              <option value="">Проповідник: —  (Огієнко)</option>
              {preachers.map((p) => <option key={p.id} value={p.id}>{p.name || 'Без імені'} · {trName(trIdOf(p))}</option>)}
            </select> : null}
            <span className="prog-btns">
              <button className={'outline small' + (progOpen ? ' on' : '')} onClick={() => setProgOpen(!progOpen)} title="Вірші, підготовлені заздалегідь">☰ Програма{program.length ? ' · ' + program.length : ''}</button>
              {program.length ? <button className="outline small" onClick={programNext} title="Наступний вірш програми — в LIVE">▶</button> : null}
            </span>
            <button className="outline small" onClick={openLive}>▣ На проєктор</button>
            {admin ? <><button className="outline small" onClick={openLower} title="Вірш плашкою внизу на зеленому фоні — для накладання на камеру спікера (ATEM → Chroma Key)">▭ На камеру</button>
            <button className={'gear' + (tab === 'settings' ? ' on' : '')} onClick={() => setTab(tab === 'settings' ? 'search' : 'settings')}
              title={tab === 'settings' ? 'Назад до пошуку' : 'Пульт і налаштування'} aria-label="Налаштування">⚙</button></> : null}</div>
        </header>
        {progOpen && bible ? <div className="prog-overlay" onClick={() => setProgOpen(false)}>
                <div className="program prog-pop" onClick={(e) => e.stopPropagation()}>
                  <div className="program-head"><h3>Програма <span>{program.length || ''}</span></h3>
                    {program.length ? <>
                      <button className="outline small" onClick={programNext} title="Показати наступний вірш програми">▶ Наступний</button>
                      <button className="ghost small" onClick={() => { if (confirm('Очистити програму?')) saveProgram([]); }}>Очистити</button></> : null}
                    <button className="ghost small" onClick={() => setProgOpen(false)} aria-label="Закрити">✕</button>
                  </div>
                  <form className="program-add" onSubmit={(e) => { e.preventDefault(); addProgramText(progInput); }}>
                    <input value={progInput} onChange={(e) => setProgInput(e.target.value)} placeholder="Додати: ів 3 16; рим 8 28; пс 23" />
                    <button className="outline small" disabled={!progInput.trim()}>Додати</button>
                  </form>
                  {progMsg ? <div className="program-msg">{progMsg}</div> : null}
                  {program.length ? <ol className="program-list">
                    {program.map((x, i) => {
                      const v = programVerse(x);
                      const cls = (live && live.label === x.label ? ' live' : '') + (preview && preview.label === x.label ? ' on' : '');
                      return <li key={x.label} className={'program-row' + cls}>
                        <button className="program-main" onClick={() => setPreview(v)} onDoubleClick={() => { setPreview(v); publish(v); }} title="Клік — перегляд · подвійний — у LIVE">
                          <i>{i + 1}</i><b>{x.label}</b><span>{v.text}</span></button>
                        <span className="program-tools">
                          <button onClick={() => moveProgram(i, -1)} disabled={!i} aria-label="Вище">↑</button>
                          <button onClick={() => moveProgram(i, 1)} disabled={i === program.length - 1} aria-label="Нижче">↓</button>
                          <button onClick={() => saveProgram(program.filter((_, k) => k !== i))} aria-label="Прибрати">✕</button>
                        </span></li>;
                    })}
                  </ol> : null}
                </div>
        </div> : null}

        <div className="content">
          {admin && tab === 'settings' ? <button className="back-link" onClick={() => setTab('search')}>← Назад до пошуку</button> : null}

          {tab === 'search' || !admin ? (
            <div className="workspace wide">
              <section className="panel search-panel">
                {<div className="mode-tabs">
                  <button className={mode === 'voice' ? 'on' : ''} onClick={() => switchMode('voice')}>◉ Голос</button>
                  <button className={mode === 'manual' ? 'on' : ''} onClick={() => {
                    const cur = preview || live;
                    if (cur) setPick({ book: cur.book, chapter: cur.chapter });
                    switchMode('manual');
                  }}>☰ Вручну</button>
                  <button className={mode === 'speakers' ? 'on' : ''} onClick={() => switchMode('speakers')}>◈ Проповідники</button>
                  <button className={mode === 'notes' ? 'on' : ''} onClick={() => switchMode('notes')}>✎ Нотатки</button>
                </div>}
                {mode === 'speakers' ? <div className="spk">
                  <div className="spk-tabs">
                    <button className={spkView === 'calendar' ? 'on' : ''} onClick={() => { setSpkView('calendar'); setSpkOpen(null); }}>Календар</button>
                    <button className={spkView === 'people' ? 'on' : ''} onClick={() => { setSpkView('people'); setSpkOpen(null); }}>Проповідники · {liveSpeakers.length}</button>
                    <button className={spkView === 'supper' ? 'on' : ''} onClick={() => { setSpkView('supper'); setSpkOpen(null); }}>Спомин смерті</button>
                    <span className="spk-sync">{spkSync}</span>
                  </div>
                  {spkOpen && speakers.find((x) => x.id === spkOpen && !x.deleted) ? <>
                    <button className="ghost small spk-back" onClick={() => setSpkOpen(null)}>‹ Назад</button>
                    {renderProfile(speakers.find((x) => x.id === spkOpen && !x.deleted))}
                  </> : spkView === 'supper' ? renderSupper() : spkView === 'people' ? <>
                    <div className="plist">{liveSpeakers.map((sp) => personRow(sp))}</div>
                    <button className="outline spk-add" onClick={() => { const id = 'p_' + Math.random().toString(36).slice(2); saveSpeakers([...speakersRef.current, { id, name: '', tr: 'ogienko', trShort: 'Огієнко', text: '', upd: Date.now() }]); setSpkOpen(id); }}>+ Додати проповідника</button>
                  </> : spkDay ? <>
                    <div className="day-head">
                      <button className="ghost small" onClick={() => setSpkDay(null)}>‹ Календар</button>
                      <b>{(() => { const d = new Date(spkDay + 'T12:00:00'); return ['Неділя', 'Понеділок', 'Вівторок', 'Середа', 'Четвер', "П'ятниця", 'Субота'][d.getDay()] + ', ' + spkDay.slice(8, 10) + '.' + spkDay.slice(5, 7); })()}</b>
                    </div>
                    {schedule.filter((x) => x.date === spkDay).map((svc, k) => <div key={k} className="svc-block">
                      <h3 className="svc-title">{svc.part || 'Служіння'}{svc.note ? <span> · {svc.note}</span> : null}</h3>
                      {svc.people.map((n, i) => renderSvcPerson(findSpeaker(n), n, svc, i + 1))}
                      {/Спомин/.test(svc.note || '') ? renderSupper() : null}
                    </div>)}
                  </> : <>
                  <div className="cal">
                    <div className="cal-head">
                      <button className="ghost small" onClick={() => { const [y, m] = calMonth.split('-').map(Number); const d = new Date(y, m - 2, 1); setCalMonth(isoOf(d).slice(0, 7)); }}>‹</button>
                      <b>{['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'][+calMonth.slice(5) - 1]} {calMonth.slice(0, 4)}</b>
                      <button className="ghost small" onClick={() => { const [y, m] = calMonth.split('-').map(Number); const d = new Date(y, m, 1); setCalMonth(isoOf(d).slice(0, 7)); }}>›</button>
                    </div>
                    <div className="cal-grid">
                      {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'].map((w) => <span key={w} className="cal-w">{w}</span>)}
                      {(() => {
                        const [y, m] = calMonth.split('-').map(Number);
                        const first = new Date(y, m - 1, 1), pad = (first.getDay() + 6) % 7, days = new Date(y, m, 0).getDate();
                        const cells = [];
                        for (let i = 0; i < pad; i++) cells.push(<span key={'p' + i} />);
                        for (let d = 1; d <= days; d++) {
                          const iso = isoOf(new Date(y, m - 1, d)), has = schedule.some((x) => x.date === iso);
                          cells.push(<button key={iso} className={'cal-d' + (has ? ' has' : '') + (iso === calDate ? ' on' : '') + (iso === todayIso ? ' today' : '')}
                            onClick={() => { setCalDate(iso); if (has) setSpkDay(iso); }}>{d}</button>);
                        }
                        return cells;
                      })()}
                    </div>
                  </div>
                    <p className="spk-empty">Оберіть дату служіння (позначені крапкою) — відкриється список проповідників.</p>
                  </>}
                  {renderVpick()}
                </div> : null}
                {mode === 'notes' ? <div className="notes">
                  <div className="prog-shared">
                    <div className="prog-shared-head">
                      <b>Програма служіння</b>
                      <input type="date" value={progDate} onChange={(e) => setProgDate(e.target.value)} />
                      <button className="ghost small" onClick={() => loadShared(progDate)}>⟳ Оновити</button>
                      {sharedEdit == null
                        ? <button className="outline small" onClick={() => setSharedEdit(itemsToText(shared && shared.date === progDate ? shared.items : []))}>Редагувати</button>
                        : <><button className="small primary-btn" onClick={saveShared}>Зберегти для всіх</button><button className="ghost small" onClick={() => setSharedEdit(null)}>Скасувати</button></>}
                    </div>
                    {sharedEdit != null ? <textarea className="notes-text" value={sharedEdit} onChange={(e) => setSharedEdit(e.target.value)} autoFocus
                      placeholder={'Кожна пісня з нового рядка: назва | посилання, напр.:\nНова радість стала | https://docs.google.com/presentation/d/…\nабо просто посилання'} /> : null}
                    <div className="notes-links">
                      {(shared && shared.date === progDate ? shared.items || [] : []).map((it, i) => {
                        const u = linkOf(it);
                        return u ? <a key={i} className="note-link" href={u} target="_blank" rel="noopener noreferrer"><b>{i + 1}. {it.name || 'Презентація ' + (i + 1)}</b><span>{it.type === 'song' ? 'зі Стандартизатора' : u.replace(/^https?:\/\//, '').slice(0, 50)}</span></a>
                          : <div key={i} className="note-text-item">— {it.text}</div>;
                      })}
                    </div>
                    <p className="notes-label">{sharedMsg} · Одна програма для всіх ноутбуків: змінили на одному — на інших оновиться протягом хвилини.</p>
                  </div>
                  <label className="notes-label">Мої нотатки (лише цей комп’ютер) — посилання стають кнопками:</label>
                  <div className="notes-links">
                    {notes.split('\n').map((l) => l.trim()).filter((l) => /^https?:\/\//.test(l)).map((u, i) => (
                      <a key={i} className="note-link" href={u} target="_blank" rel="noopener noreferrer"><b>{noteLabel(notes, u) || 'Посилання ' + (i + 1)}</b><span>{u.replace(/^https?:\/\//, '').slice(0, 50)}</span></a>))}
                  </div>
                  <textarea className="notes-text small-notes" value={notes} onChange={(e) => saveNotes(e.target.value)} placeholder="Особисті нотатки, посилання, оголошення…" />
                </div> : null}
                {mode === 'manual' ? (bible ? (
                  <div className="picker" ref={(el) => { if (el && !el.dataset.done) { el.dataset.done = 1; setTimeout(() => el.querySelectorAll('.books .on, .chapters .on, .verses .on').forEach((x) => x.scrollIntoView({ block: 'center' })), 0); } }}>
                    <div className="pick-col books">
                      {bible.books.map((b, i) => (
                        <button key={i} className={pick.book === i ? 'on' : ''} onClick={() => setPick({ book: i, chapter: 1 })}>
                          <i>{i + 1}</i>{b.name}</button>))}
                    </div>
                    <div className="pick-col chapters">
                      {bible.books[pick.book].chapters.map((_, c) => (
                        <button key={c} className={pick.chapter === c + 1 ? 'on' : ''} onClick={() => setPick({ book: pick.book, chapter: c + 1 })}>{c + 1}</button>))}
                    </div>
                    <div className="pick-col verses" key={pick.book + '-' + pick.chapter + '-' + activeTr}>
                      {(bible.books[pick.book].chapters[pick.chapter - 1] || []).map((t0, v) => {
                        const trB = activeTr !== 'ogienko' && trs.find((x) => x.id === activeTr);
                        const t = (t0 && trB && trB.bible.text(pick.book, pick.chapter, v + 1)) || t0;
                        const label = toVerse(bible, { book: pick.book, chapter: pick.chapter, verse: v + 1, confidence: 1 }).label;
                        const cls = (live && live.label === label ? ' live' : '') + (preview && preview.label === label ? ' on' : '');
                        const make = () => toVerse(bible, { book: pick.book, chapter: pick.chapter, verse: v + 1, confidence: 1 });
                        return t ? (
                          <button key={v} className={cls} onClick={() => setPreview(make())} onDoubleClick={() => { const x = make(); setPreview(x); publish(x); }}>
                            <i>{v + 1}</i><span>{t}</span></button>) : null;
                      })}
                    </div>
                  </div>) : <div className="empty-results">Завантажую Біблію…</div>) : null}
                
                {mode === 'voice' ? <div className="voice">
                  {/* рядок слухання: одна велика кнопка + стан мікрофона */}
                  <div className={'listen-bar' + (listening ? ' on' : '')}>
                    <button className="mic-btn" disabled={!bible} onClick={listening ? stop : start}
                      title={listening ? `Зупинити (${keyName(keys.stop)})` : `Почати слухати (${keyName(keys.start)})`}
                      aria-label={listening ? 'Зупинити' : 'Почати слухати'}>
                      {listening ? <span className="mic-stop" /> : <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"/></svg>}
                    </button>
                    <div className="listen-info">
                      <b>{listening ? 'Слухаю' : 'Не слухаю'}</b>
                      <small>{(engine !== 'chrome' && cloudKeys[engine] ? (engine === 'deepgram' ? 'Deepgram' : 'Gladia') : 'Chrome') + ' · '}{listening ? (diag.device || 'мікрофон') : `Натисніть кнопку або ${keyName(keys.start)}`}</small>
                    </div>
                    <div className="wave" aria-label="Рівень звуку">
                      {Array.from({ length: 28 }, (_, k) => {
                        const h = listening ? Math.max(0.08, Math.min(1, level * (0.55 + 0.45 * Math.abs(Math.sin(k * 1.7 + level * 9))))) : 0.08;
                        return <i key={k} style={{ height: Math.round(h * 100) + '%' }} />;
                      })}
                    </div>
                    <div className="listen-chips">
                      <i className={diag.mic ? 'on' : ''}>Мікрофон</i>
                      <i className={diag.sound || level > 0.2 ? 'on' : ''}>Звук</i>
                      <i className={diag.speech ? 'on' : ''}>Мова</i>
                    </div>
                  </div>
                  {diag.hint ? <div className="listen-warn">⚠ {diag.hint}</div> : null}

                  {/* пошук як Spotlight */}
                  <form onSubmit={(e) => { e.preventDefault(); runSearch(query); }} className="spot">
                    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M10 4a6 6 0 1 0 3.87 10.59l4.27 4.27 1.41-1.41-4.27-4.27A6 6 0 0 0 10 4Zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z"/></svg>
                    <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Знайти вірш: ів 3 16 · пс 23 · або кілька слів з тексту" />
                    {query ? <button type="button" className="spot-clear" onClick={() => setQuery('')} aria-label="Очистити">✕</button> : null}
                  </form>

                  {/* дві колонки: що чує програма → що знайшла */}
                  <div className="voice-cols">
                    <div className="vcol">
                      <div className="vcol-head">Що чути</div>
                      <div className="transcript" ref={(el) => { if (el) el.scrollTop = el.scrollHeight; }}>
                        {transcript.f || transcript.i ? <p>{transcript.f}<span className="interim">{transcript.i}</span></p>
                          : <div className="vempty">{listening ? 'Чекаю на мову…' : <>Тут з’являтиметься текст проповіді.<br /><small>Програма сама помітить «Івана три шістнадцять», «Римлян, восьмий розділ…»</small></>}</div>}
                      </div>
                    </div>
                    <div className="vcol">
                      <div className="vcol-head">Знайдені вірші <span>{results.length || ''}</span></div>
                      <div className="feed">
                        {results.length ? results.map((v, i) => {
                          const isLive = live && live.label === v.label;
                          return (
                            <button key={v.label + i} className={'fcard' + (preview && preview.label === v.label ? ' on' : '') + (isLive ? ' live' : '') + (i === 0 ? ' newest' : '')}
                              onClick={() => setPreview(v)} onDoubleClick={() => { setPreview(v); publish(v); }} title="Клік — у перегляд · Подвійний клік — одразу в LIVE">
                              <div className="fcard-top">
                                <strong>{v.label}</strong>
                                {isLive ? <em className="tag live">LIVE</em> : null}
                                <em className="tag">{v.src || (v.ai ? 'ШІ' : 'голос')}{!v.ai && v.confidence < 0.9 ? ` · ${Math.round(v.confidence * 100)}%` : ''}</em>
                                <time>{v.at ? new Date(v.at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }) : ''}</time>
                              </div>
                              <p>{v.text}</p>
                            </button>);
                        }) : <div className="vempty">Знайдені вірші з’являться тут — найновіший зверху.<br /><small>Біблія Огієнка: {total.toLocaleString('uk-UA')} віршів</small></div>}
                      </div>
                    </div>
                  </div>
                  <div className="pick-hint">Один клік — у перегляд · Подвійний клік — одразу в LIVE</div>
                </div> : null}
              </section>

              <section className={'panel preview-panel' + (mode !== 'voice' ? ' manual' : '')}>
                <>
                <div className="panel-head"><div><h2>Попередній перегляд</h2></div></div>
                <div className="verse-card">
                  {preview ? <><div className="verse-reference">{preview.label}</div><blockquote>«{inTr(preview).text}»</blockquote></>
                    : null}
                </div>
                <div className="pv-actions">
                  <button className="publish" disabled={!preview} onClick={() => publish(preview)}>Показати у LIVE <span>↗ {keyName(keys.publish)}</span></button>
                  <button className="outline add-prog" disabled={!preview} onClick={() => addToProgram(preview)} title="Додати цей вірш у програму служіння">+ У програму</button>
                </div>
                </>

                <div className="live-section">
                  <div className="panel-head"><div><h2>Зараз в ефірі</h2></div></div>
                  {trHint ? <div className="tr-hint">Схоже, читає з перекладу <b>{trName(trHint)}</b>
                    <button onClick={() => setTrFor(trHint)}>Перемкнути</button><button className="ghost" onClick={() => { trIgnore.current = trHint; setTrHint(null); }}>Ні</button></div> : null}
                  <div className="live-card">{live ? <><strong>{live.label}{trs.length ? <em className="tr-tag" title="Переклад на екрані">{trName(live.tr || 'ogienko')}</em> : null}</strong><p>{live.text}</p></> : null}</div>
                  {around.length && mode === 'voice' ? <div className="around">
                    <div className="around-head">{followHint ? <>Схоже, читає <b>{followHint.replace(/^.* (?=\d+:\d+$)/, '')}</b> · подвійний клік — показати</> : <>Поруч · клік — перегляд · <b>подвійний — у LIVE</b></>}</div>
                    <div className="around-list" ref={aroundBox}>
                    {around.map((v) => (<React.Fragment key={v.label}>
                      {v.chStart ? <div className="around-ch">Розділ {v.chStart}</div> : null}
                      <button className={'around-row' + (v.current ? ' current' : '') + (v.label === followHint ? ' hint' : '') + (!v.current && preview && v.label === preview.label ? ' pv' : '')}
                        data-label={v.label}
                        onClick={(e) => { anchorRow(e, v.label); setPreview(v); }} onDoubleClick={(e) => { anchorRow(e, v.label); setPreview(v); publish(v); }} title={v.text}>
                        <b>{v.label.replace(/^.* (?=\d+:\d+$)/, '')}</b><span>{v.text}</span>
                      </button></React.Fragment>))}
                    </div>
                  </div> : null}
                  <div className="live-controls">
                    {mode === 'voice' ? <button className="outline" onClick={openLive}>▣ Вивести на проєктор</button> : null}
                    <button className="outline" onClick={clear}>Очистити LIVE <kbd>{keyName(keys.clear)}</kbd></button>
                  </div>
                </div>
                {/* історія — лише в ручному режимі, під «Зараз в ефірі» */}
                {hist.length && mode !== 'voice' ? <div className="hist-box">
                  <div className="hist-head">Історія · виводилось у LIVE <span>{hist.length}</span>
                    <button className="ghost small" onClick={() => { if (confirm('Очистити історію?')) saveHist([]); }}>Очистити</button></div>
                  <ol className="hist-list">
                    {bible ? hist.map((x, i) => {
                      const v = programVerse(x);
                      const cls = (live && live.label === x.label && i === 0 ? ' live' : '') + (preview && preview.label === x.label ? ' on' : '');
                      return <li key={x.t + '-' + i} className={'hist-row' + cls}>
                        <button onClick={() => setPreview(v)} onDoubleClick={() => { setPreview(v); publish(v); }} title="Клік — перегляд · подвійний — знову в LIVE">
                          <i>{histTime(x.t)}</i><b>{x.label}</b><span>{v.text}</span></button></li>;
                    }) : null}
                  </ol>
                </div> : null}
              </section>
            </div>
          ) : (
            <div className="settings-grid">
              <section className="panel"><h2>Адмін-режим</h2>
                <p className="settings-copy">Звичайні користувачі мають голосовий і ручний пошук та «На проєктор». «На камеру» й налаштування — тільки тут. Увімкнути на іншому комп’ютері: додайте <code>?admin</code> до адреси.</p>
                <button className="outline" onClick={() => { localStorage.removeItem('bv-admin'); location.reload(); }}>Вийти з адмін-режиму</button></section>
              <section className="panel"><h2>Кнопки</h2>
                <p className="settings-copy">Натисніть «Призначити», потім потрібну кнопку на пульті чи клавіатурі.</p>
                {Object.keys(KEY_LABELS).map((k) => (
                  <div className="key-line" key={k}><div><b>{KEY_LABELS[k]}</b><small>{keyName(keys[k])}</small></div>
                    <button className="outline" onClick={() => setCapture(k)}>{capture === k ? 'Натисніть кнопку…' : 'Призначити'}</button></div>))}
                <p className="hint">Презентер: «вперед/назад» = PgDn/PgUp — гортають вірші; кнопка «чорний екран» (.) — очищає LIVE. Працює і коли активне вікно LIVE на проєкторі. Стрілки ← → теж гортають. Кнопки не спрацьовують, поки курсор у полі введення.</p>
              </section>
              <section className="panel"><h2>Вигляд</h2>
                <p className="settings-copy">Тема панелі оператора. Екран на проєкторі не змінюється.</p>
                <div className="theme-seg">
                  {[['system', 'Як у системі'], ['light', 'Світла'], ['dark', 'Темна']].map(([k, n]) => (
                    <button key={k} className={theme === k ? 'on' : ''} onClick={() => chooseTheme(k)}>{n}</button>))}
                </div>
              </section>
              {EXTRA_TRANSLATIONS ? <><section className="panel"><h2>Переклади</h2>
                <p className="settings-copy">Огієнко вбудований. Інші переклади додаються з файлу й зберігаються лише в браузері цього комп’ютера — на сайт вони не потрапляють. Підходять модулі MyBible (.SQLite3), Zefania XML, OSIS XML.</p>
                <div className="theme-seg tr-seg">
                  {[{ id: 'ogienko', short: 'Огієнко' }, ...trs].map((t) => (
                    <button key={t.id} className={activeTr === t.id ? 'on' : ''} onClick={() => setTrFor(t.id)}>{t.short}</button>))}
                </div>
                <p className="hint">На екрані: {trName(activeTr)}. Сам переклад посеред читання не змінюється — якщо пастор читає з іншого, з’явиться підказка «Перемкнути?».</p>
                {trs.map((t) => (
                  <div className="key-line" key={t.id}><div><b>{t.short}</b><small>{t.name}</small></div>
                    <button className="outline" onClick={() => removeTranslation(t.id)}>Видалити</button></div>))}
                <label className="outline tr-add">＋ Додати переклад з файлу
                  <input type="file" accept=".sqlite3,.SQLite3,.sqlite,.db,.xml,.json" hidden onChange={(e) => { addTranslation(e.target.files[0]); e.target.value = ''; }} /></label>
                {trBusy ? <p className="hint">{trBusy}</p> : null}
              </section>
              <section className="panel"><h2>Проповідники</h2>
                <p className="settings-copy">Проповідники, їхні переклади й заготовлені вірші — у вкладці «Проповідники» на головному екрані.</p>
              </section></> : null}
              <section className="panel"><h2>Розпізнавання мови</h2>
                <p className="settings-copy">Chrome — безкоштовно, добре для звичайної мови. Deepgram і Gladia — точніше на швидкій мові й суржику, платно (на старті безкоштовний кредит). Ключі зберігаються лише в цьому браузері.</p>
                <div className="theme-seg">
                  {[['chrome', 'Chrome'], ['deepgram', 'Deepgram'], ['gladia', 'Gladia']].map(([id, label]) => (
                    <button key={id} className={engine === id ? 'on' : ''} onClick={() => { setEngine(id); setEngineState(id); if (listeningRef.current) { stop(); setTimeout(start, 400); } }}>{label}</button>))}
                </div>
                {engine !== 'chrome' ? <label className="key-line"><div><b>Ключ {engine === 'deepgram' ? 'Deepgram' : 'Gladia'}</b><small>{cloudKeys[engine] ? 'збережено ✓' : engine === 'deepgram' ? 'console.deepgram.com → API Keys → Create → вставте сюди' : 'gladia.io → API keys → скопіюйте і вставте сюди'}</small></div>
                  <input key={engine} type="password" className="gl-key" placeholder="вставте ключ" defaultValue={cloudKeys[engine]}
                    onChange={(e) => { setCloudKey(engine, e.target.value); setCloudKeys((k) => ({ ...k, [engine]: e.target.value.trim() })); }} /></label> : null}
                {engine !== 'chrome' && !cloudKeys[engine] ? <p className="hint">Без ключа слухатиму через Chrome.</p> : null}
                {engine === 'deepgram' && cloudKeys.deepgram ? <div className="key-line"><div><b>Посилання для іншого ноутбука</b><small>Відкрийте його на ноутбуці служіння — ключ Deepgram і адмін-режим увімкнуться самі. Надсилайте лише своїм, у приватному повідомленні</small></div>
                  <button className="outline small" onClick={() => {
                    const url = location.origin + location.pathname + '#dg=' + encodeURIComponent(cloudKeys.deepgram);
                    navigator.clipboard?.writeText(url).then(() => setStatus('Посилання з ключем скопійовано — відкрийте його на іншому ноутбуці'), () => prompt('Скопіюйте посилання:', url));
                  }}>Скопіювати</button></div> : null}
                {engine === 'deepgram' ? <label className="key-line"><div><b>Ключові слова (експеримент)</b><small>Підказує Deepgram назви книг, «розділ», «вірш». Може погіршити розпізнавання — за замовчуванням вимкнено</small></div>
                  <input type="checkbox" defaultChecked={localStorage.getItem('bv-dg-terms') === '1'} onChange={(e) => { localStorage.setItem('bv-dg-terms', e.target.checked ? '1' : '0'); if (listeningRef.current) { stop(); setTimeout(start, 400); } }} /></label> : null}
              </section>
              <section className="panel"><h2>Презентер на кафедрі</h2>
                <p className="settings-copy">Спікер сам керує віршами бездротовим презентером. Слухання вмикається саме, щойно відкрилась сторінка.</p>
                <label className="key-line"><div><b>Стежити за читанням</b><small>{followMode ? 'слухаю завжди; коли читають наступний вірш — показую його сам' : 'вимкнено — вірші перемикає оператор'}</small></div>
                  <input type="checkbox" checked={followMode} onChange={(e) => { const on = e.target.checked; setFollowMode(on); localStorage.setItem('bv-follow', on ? 'on' : 'off'); setFollowHint(null); if (on && !listeningRef.current && bible) start(); }} /></label>
                <label className="key-line"><div><b>Увімкнути режим спікера</b><small>{speakerMode ? 'увімкнено' : 'вимкнено — презентер гортає вірші як звичайно'}</small></div>
                  <input type="checkbox" checked={speakerMode} onChange={(e) => { const on = e.target.checked; setSpeakerMode(on); localStorage.setItem('bv-speaker', on ? 'on' : 'off'); if (on && !listeningRef.current && bible) start(); }} /></label>
                <div className="format"><b>Кнопки презентера в цьому режимі</b>
                  <code>«Вперед» — показати щойно названий вірш; ще раз — наступний вірш · «Назад» — прибрати з екрана і перестати слухати</code></div>
              </section>
              <section className="panel"><h2>Екран для LIVE</h2>
                <p className="settings-copy">Chrome спитає дозвіл «Керувати вікнами на всіх екранах» — дозвольте. Тоді кнопка «На проєктор» сама відкриває вірш на другому екрані.</p>
                <button className="outline" onClick={loadScreens}>Знайти екрани</button>
                {screens && !screens.length ? <p className="hint">Браузер не дав список екранів. Перевірте, що це Chrome і проєктор підключено в режимі «Розширити».</p> : null}
                {screens && screens.length ? screens.map((n) => (
                  <label className="key-line" key={n}><div><b>{n}</b></div>
                    <input type="radio" name="scr" checked={screenSel ? screenSel === n : !n.endsWith('(основний)')} onChange={() => { setScreenSel(n); localStorage.setItem(SCREEN_KEY, n); }} /></label>)) : null}
                <button className="publish" onClick={openLive}>Вивести на проєктор <span>▣</span></button>
              </section>
              <section className="panel"><h2>Помічник Gemini</h2>
                <p className="settings-copy">Коли проповідник називає книгу, а програма не розібрала числа, або каже «Тимофію» без «перше/друге», — останні речення йдуть у Gemini, і він підказує вірш. Позначка «✦ ШІ» у результатах.</p>
                <label className="key-line"><div><b>Використовувати ШІ</b><small>{ai.key ? 'ключ доступу є' : 'потрібен ключ доступу'}</small></div>
                  <input type="checkbox" checked={ai.enabled} onChange={(e) => { setAiEnabled(e.target.checked); setAi(aiConfig()); }} /></label>
                <form className="search-form" onSubmit={(e) => { e.preventDefault(); setAiKey(e.target.k.value); setAi(aiConfig()); e.target.k.value = ''; }}>
                  <input name="k" placeholder={ai.key ? 'Ключ збережено. Новий ключ…' : 'Ключ доступу (той самий, що у Стандартизаторі)'} />
                  <button type="submit">Зберегти</button>
                </form>
                <button className="outline" disabled={!ai.key || !bible} onClick={() => {
                  setAiState('думає');
                  askAI('як писав апостол Павло Тимофію в третьому розділі, шістнадцятий вірш', bible)
                    .then((r) => setAiState(r.length ? 'працює: ' + r.map((x) => toVerse(bible, x).label).join(', ') : 'відповів, але нічого не знайшов'))
                    .catch((e) => setAiState(e.message));
                }}>Перевірити ШІ</button>
                {aiState && aiState !== 'думає' ? <p className="hint">{aiState}</p> : aiState ? <p className="hint">Чекаю відповідь…</p> : null}
              </section>
              <section className="panel"><h2>Текст для пошуку</h2>
                <p className="settings-copy">Вбудовано повний переклад Івана Огієнка (суспільне надбання). Нумерація псалмів — як у виданнях Огієнка: «Господь — то мій Пастир» = Псалом 23.</p>
                <div className="db-number">{total.toLocaleString('uk-UA')} <span>віршів у базі</span></div>
                <div className="format"><b>Як відкрити екран для проєктора</b>
                  <code>Проєктор у режимі «Розширити» → «На проєктор» → вікно саме стане на другий екран. Рамка? Подвійний клік або F</code></div>
              </section>
            </div>
          )}
        </div>
        <div className="status-bar" title={status}>↗ {status}{admin && ai.enabled && ai.key ? <span className="ai-state"> · ШІ {aiState === 'думає' ? 'думає…' : aiState ? '— ' + aiState : 'на підхваті'}</span> : null}</div>
      </main>
    </div>
  );
}
