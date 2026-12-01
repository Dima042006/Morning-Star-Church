import React, { useState, useEffect, useRef, useCallback } from 'react';
import StarMark from './StarMark.jsx';
import { loadBible } from './lib/bible.js';
import { findReferences, normalize, mentionsBook, findBareRefs, lastBookMentioned } from './lib/parser.js';
import { startMeter, micErrorHint, isRealChrome } from './lib/micdiag.js';
import { askAI, askAIQuote, aiConfig, setAiKey, setAiEnabled, readKeyFromHash } from './lib/ai.js';
import { makeSearch } from './lib/search.js';
import { BOOKS } from './lib/books.js';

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
async function openOnProjector() {
  let info = null;
  try { info = await getScreens(); } catch { info = null; }
  if (!info || info.screens.length < 2) {
    window.open('?output=1', 'biblevoice_output', 'popup,width=1280,height=720');
    return info ? 'Другий екран не знайдено. Підключіть проєктор (режим «Розширити», не «Дублювати») і натисніть ще раз.'
      : 'Браузер не бачить екранів — перетягніть вікно LIVE на проєктор і двічі клацніть по ньому.';
  }
  const saved = localStorage.getItem(SCREEN_KEY);
  const target = info.screens.find((s, i) => screenName(s, i) === saved && s !== info.current)
    || info.screens.find((s) => s !== info.current && !s.isPrimary)
    || info.screens.find((s) => s !== info.current);
  const w = window.open('?output=1&fs=1', 'biblevoice_output',
    `popup,fullscreen,left=${target.left},top=${target.top},width=${target.width},height=${target.height}`);
  if (!w) return 'Chrome заблокував вікно — дозвольте спливаючі вікна для цього сайту.';
  return `LIVE відкрито на «${target.label || 'другому екрані'}». Якщо видно рамку вікна — двічі клацніть по ньому.`;
}

/* ======================= ВІКНО LIVE (для проєктора / OBS) ======================= */
export function Output() {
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
    document.title = 'LIVE — Біблія';
    return () => { keysBc.close(); document.removeEventListener('fullscreenchange', onFs); window.removeEventListener('keydown', onKey); };
  }, [fit]);
  const toggleFs = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}));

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

/* ======================= ПАНЕЛЬ ОПЕРАТОРА ======================= */
export default function App() {
  const [bible, setBible] = useState(null);
  const searchRef = useRef(null);
  const [query, setQuery] = useState('');
  const [transcript, setTranscript] = useState('');
  const [results, setResults] = useState([]);
  const [preview, setPreview] = useState(null);
  const [live, setLive] = useState(() => getStore(LIVE_KEY, null));
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState('Завантажую Біблію…');
  const [keys, setKeys] = useState(() => ({ ...DEFAULT_KEYS, ...getStore(KEYS_KEY, {}) }));
  const [capture, setCapture] = useState(null);
  const [tab, setTab] = useState('search');
  // режим пошуку: голос або ручний вибір книга → розділ → вірш
  const [mode, setMode] = useState(() => localStorage.getItem('bv-mode') || 'voice');
  const switchMode = (m) => { setMode(m); localStorage.setItem('bv-mode', m); };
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
  const liveRef = useRef(null);
  liveRef.current = live;

  useEffect(() => {
    channel.current = new BroadcastChannel(LIVE_KEY);
    loadBible('./ogienko.json')
      .then((b) => { setBible(b); searchRef.current = makeSearch(b); setStatus('Готово. Біблія Огієнка: 66 книг'); setBibleReady(true); })
      .catch((e) => setStatus('Помилка: ' + e.message));
    return () => channel.current?.close();
  }, []);

  /** Новий знайдений вірш з мовлення — зверху списку, одразу в попередній перегляд. */
  const addDetected = useCallback((refs) => {
    if (!bible || !refs.length) return;
    // той самий вірш, почутий знову протягом хвилини, не дублюємо
    const now = Date.now();
    const fresh = refs.filter((r) => !(seen.current.get(r.label) > now - 60000));
    if (!fresh.length) return;
    fresh.forEach((r) => seen.current.set(r.label, now));
    const verses = fresh.map((r) => toVerse(bible, r));
    setResults((prev) => {
      const next = [...verses.reverse(), ...prev.filter((p) => !verses.some((v) => v.label === p.label))];
      return next.slice(0, 12);
    });
    setPreview(verses[0]);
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
        setResults(l); setPreview(l[0]); setStatus(`ШІ знайшов: ${l.map((v) => v.label).join(', ')}`);
      }).catch((e) => setStatus('ШІ: ' + e.message));
      return;
    }
    if (!list.length) list = searchRef.current(q).map((r) => toVerse(bible, r, r.confidence));
    setResults(list);
    setPreview(list[0] || null);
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
        setResults(merged); setPreview(merged[0]);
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
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setStatus('Тут немає розпізнавання мови. Відкрийте в Google Chrome.'); return; }
    finalText.current = '';
    seen.current = new Map();
    setTranscript('');
    setDiag({ ...EMPTY_DIAG, hint: isRealChrome() ? '' : 'Це не Google Chrome — розпізнавання може не працювати. Відкрийте сторінку в Chrome.' });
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
        // попереднє речення теж — назва книги могла бути там, а числа тут
        newFinal = finalText.current.slice(-(newFinal.length + 80));
        finalText.current = finalText.current.slice(-1500);
        const all = (finalText.current + interim).trim();
        setTranscript(all.slice(-400));
        if (!hasFinal) return;
        const refs = findReferences(finalText.current.slice(-300), bible);   // лише остаточно розпізнаний текст
        addDetected(refs);
        // «у 12-му розділі, 14-му вірші» без назви книги — беремо книгу з контексту:
        // остання названа в проповіді книга, інакше книга вірша, що зараз на екрані / знайдений останнім
        if (!findReferences(newFinal, bible).length) {
          const bare = findBareRefs(newFinal.slice(-160));
          if (bare.length) {
            const said = lastBookMentioned(finalText.current);
            const ctx = said ?? liveRef.current?.book ?? previewRef.current?.book;
            const ok = ctx != null ? bare.map((b) => ({ ...b, book: ctx, confidence: 0.7 }))
              .filter((b) => b.chapter <= bible.chapterCount(b.book) && b.verse <= bible.verseCount(b.book, b.chapter))
              .map((b) => ({ ...b, label: toVerse(bible, b).label, ctx: true })) : [];
            if (ok.length) { addDetected(ok); setStatus(`Почуто без назви книги — взяв з контексту: ${ok.map((v) => v.label).join(', ')}. Перевірте!`); }
            runAI(finalText.current.slice(-600));               // ШІ (якщо ввімкнено) уточнить книгу за змістом
            return;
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
        setDiag((d) => ({ ...d, hint: micErrorHint(e.error, d.device) }));
        setStatus('Мікрофон: ' + micErrorHint(e.error));
        listeningRef.current = false; setListening(false);
        meter.current?.stop(); meter.current = null; setLevel(0);
      };
      r.onend = () => { if (listeningRef.current) setTimeout(() => listeningRef.current && launch(), 150); };   // Chrome сам зупиняється — перезапускаємо
      r.start();
    };
    try {
      launch();
      listeningRef.current = true;
      setListening(true);
      setStatus('Слухаю. Знайдені вірші з’являтимуться в списку');
    } catch (e) { setStatus('Не вдалося ввімкнути мікрофон: ' + e.message); }
  };

  const publish = (v) => {
    if (!v) return;
    setLive(v);
    localStorage.setItem(LIVE_KEY, JSON.stringify(v));
    channel.current?.postMessage(v);
    setStatus(`У LIVE: ${v.label}`);
  };
  // у режимі спікера слухання вмикається саме, щойно завантажилась Біблія
  const autoStarted = useRef(false);
  useEffect(() => {
    if (speakerMode && bibleReady && !autoStarted.current && !listeningRef.current) { autoStarted.current = true; start(); }
  });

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
  // сусідні вірші: 5 до і 5 після того, що в ефірі (або в перегляді)
  const around = (() => {
    const cur = live || preview;
    if (!bible || !cur) return [];
    const before = [], after = [];
    for (let i = 0, v = cur; i < 5 && (v = stepVerse(bible, v, -1)); i++) before.unshift(v);
    for (let i = 0, v = cur; i < 5 && (v = stepVerse(bible, v, 1)); i++) after.push(v);
    return [...before, { ...cur, current: true }, ...after];
  })();
  const openLive = async () => setStatus(await openOnProjector());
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
      setStatus('Кнопка ' + e.code + (ok ? ' — виконано' : ' — не призначена (Пульт і налаштування → Кнопки)'));
    };
    const speakerNext = () => {
      if (!listeningRef.current) start();
      const p = previewRef.current, l = liveRef.current;
      if (p && (!l || p.label !== l.label)) publish(p);      // новий знайдений вірш — на екран
      else if (l) step(1);                                   // уже показаний — наступний вірш
    };
    const runKey = (code) => {
      const sp = speakerRef.current;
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
      <aside className="sidebar">
        <div className="brand"><StarMark size={38} dark /><div><strong>BIBLE VOICE</strong><small>ПИСАННЯ У ПРЯМОМУ ЕФІРІ</small></div></div>
        <div className="side-label">РОБОЧИЙ ПРОСТІР</div>
        <button className={'nav ' + (tab === 'search' ? 'active' : '')} onClick={() => setTab('search')}>✦ <span>Пошук і керування</span></button>
        <button className={'nav ' + (tab === 'settings' ? 'active' : '')} onClick={() => setTab('settings')}>⌘ <span>Пульт і налаштування</span></button>
        <div className="sidebar-bottom"><div className="sidebar-star"><StarMark size={92} dark /></div>
          <div className="side-foot">СТВОРЕНО ДЛЯ СЛУЖІННЯ<br /><b>СВІТАНКОВА ЗОРЯ</b></div></div>
      </aside>

      <main className="main">
        <header className="topbar">
          <span>ПАНЕЛЬ ОПЕРАТОРА <b>/ {tab === 'search' ? 'ПОШУК' : 'НАЛАШТУВАННЯ'}</b></span>
          <div className="top-status">
            {speakerMode ? <span className="speaker-chip" title="«Вперед» на презентері — показати вірш, «назад» — прибрати і перестати слухати">● Режим спікера</span> : null}
            <span className="status" title={status}>↗ {status}{ai.enabled && ai.key ? <span className="ai-state"> · ШІ {aiState === 'думає' ? 'думає…' : aiState ? '— ' + aiState : 'на підхваті'}</span> : null}</span>
          </div>
          <div className="top-actions"><span className="top-dot" /> {bible ? 'Біблія завантажена' : 'Завантаження…'}
            <button className="outline small" onClick={openLive}>▣ На проєктор</button></div>
        </header>

        <div className="content">
          <div className="eyebrow"><i /> BIBLE VOICE / {tab === 'search' ? '01 — ПОШУК ПИСАННЯ' : '02 — НАЛАШТУВАННЯ'}</div>
          <h1>{tab === 'search' ? 'СЛОВО.' : 'КЕРУВАННЯ.'}<br /><em>{tab === 'search' ? 'У ПОТРІБНИЙ МОМЕНТ.' : 'БЕЗ ЗАЙВОГО.'}</em></h1>
          <p className="intro">{tab === 'search'
            ? 'Увімкніть слухання — програма сама знайде вірші, які називає проповідник. Перевірте і покажіть у LIVE.'
            : 'Призначте кнопки пульта. Біблія Огієнка вже вбудована.'}</p>

          {tab === 'search' ? (
            <div className={'workspace' + (mode === 'manual' ? ' wide' : '')}>
              <section className="panel search-panel">
                <div className="mode-tabs">
                  <button className={mode === 'voice' ? 'on' : ''} onClick={() => switchMode('voice')}>◉ Голос</button>
                  <button className={mode === 'manual' ? 'on' : ''} onClick={() => {
                    const cur = preview || live;
                    if (cur) setPick({ book: cur.book, chapter: cur.chapter });
                    switchMode('manual');
                  }}>☰ Вручну</button>
                </div>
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
                    <div className="pick-col verses" key={pick.book + '-' + pick.chapter}>
                      {(bible.books[pick.book].chapters[pick.chapter - 1] || []).map((t, v) => {
                        const label = toVerse(bible, { book: pick.book, chapter: pick.chapter, verse: v + 1, confidence: 1 }).label;
                        const cls = (live && live.label === label ? ' live' : '') + (preview && preview.label === label ? ' on' : '');
                        const make = () => toVerse(bible, { book: pick.book, chapter: pick.chapter, verse: v + 1, confidence: 1 });
                        return t ? (
                          <button key={v} className={cls} onClick={() => setPreview(make())} onDoubleClick={() => { const x = make(); setPreview(x); publish(x); }}>
                            <i>{v + 1}</i><span>{t}</span></button>) : null;
                      })}
                    </div>
                  </div>) : <div className="empty-results">Завантажую Біблію…</div>) : null}
                {mode === 'manual' ? <div className="pick-hint">Один клік — у перегляд · Подвійний клік — одразу в LIVE</div> : null}
                {mode === 'voice' ? <>
                <div className="panel-head"><div><span className="step">01 / ВВЕДЕННЯ</span><h2>Голосовий пошук</h2></div>
                  <span className={'pill ' + (listening ? 'recording' : '')}>{listening ? '● СЛУХАЄ' : '● ОЧІКУЄ'}</span></div>
                <div className="mic-area"><div className={'mic-icon ' + (listening ? 'pulse' : '')}>◉</div>
                  <div><strong>{listening ? 'Слухаю проповідь' : 'Готовий до вашого голосу'}</strong>
                    <p>{transcript ? `…${transcript.slice(-160)}` : '«Івана три шістнадцять», «Римлян, восьмий розділ, двадцять восьмий вірш»'}</p></div></div>
                {(listening || diag.hint || diag.device) ? (
                  <div className="mic-diag" role="status">
                    <div className="mic-diag-top">
                      <span>Мікрофон: <b>{diag.device || '…'}</b></span>
                      <span className="mic-chips">
                        <i className={diag.mic ? 'on' : ''}>мікрофон</i>
                        <i className={diag.sound || level > 0.2 ? 'on' : ''}>звук</i>
                        <i className={diag.speech ? 'on' : ''}>мова</i>
                      </span>
                    </div>
                    <div className="mic-meter" aria-label="Рівень звуку"><span style={{ width: Math.round(level * 100) + '%' }} /></div>
                    {diag.hint ? <p className="mic-hint">⚠ {diag.hint}</p> : listening ? <p className="mic-ok">Змінити мікрофон: значок 🎤 в адресному рядку → «Керувати».</p> : null}
                  </div>
                ) : null}
                <div className="two-buttons">
                  <button className="primary" disabled={listening || !bible} onClick={start}>● Почати слухати <kbd>{keyName(keys.start)}</kbd></button>
                  <button className="dark" disabled={!listening} onClick={stop}>■ Завершити <kbd>{keyName(keys.stop)}</kbd></button>
                </div>
                <div className="divider-label">АБО ВВЕДІТЬ ВРУЧНУ</div>
                <form onSubmit={(e) => { e.preventDefault(); runSearch(query); }} className="search-form">
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ів 3 16 · пс 23 · або уривок своїми словами" />
                  <button type="submit" disabled={!bible}>Знайти ↗</button>
                </form>
                <div className="panel-head result-head"><div><span className="step">02 / РЕЗУЛЬТАТИ</span><h2>Знайдені вірші</h2></div>
                  <span className="count">{results.length.toString().padStart(2, '0')}</span></div>
                <div className="results">
                  {results.length ? results.map((v, i) => (
                    <button className={'result ' + (preview && preview.label === v.label ? 'selected' : '')} key={v.label + i} onClick={() => setPreview(v)}>
                      <div className="result-top"><strong>{v.label}</strong><span>{v.ai ? '✦ ШІ' : v.confidence >= 0.9 ? 'точно' : Math.round(v.confidence * 100) + '% збіг'}</span></div>
                      <p>{v.text}</p>
                    </button>)) :
                    <div className="empty-results">Результати з’являться тут.<br /><small>Біблія Огієнка: {total.toLocaleString('uk-UA')} віршів.</small></div>}
                </div>
                </> : null}
              </section>

              <section className={'panel preview-panel' + (mode === 'manual' ? ' manual' : '')}>
                {mode !== 'manual' ? <>
                <div className="panel-head"><div><span className="step">03 / ПЕРЕВІРКА</span><h2>Попередній перегляд</h2></div><span className="pill neutral">PREVIEW</span></div>
                <div className="verse-card">
                  <div className="verse-card-head"><StarMark size={25} dark /><span>СВЯТЕ ПИСЬМО</span></div>
                  {preview ? <><div className="verse-reference">{preview.label}</div><blockquote>«{preview.text}»</blockquote></>
                    : <div className="verse-placeholder">Оберіть вірш із результатів, щоб побачити його тут.</div>}
                  <div className="verse-card-bottom">ПЕРЕКЛАД ОГІЄНКА <span>✦</span></div>
                </div>
                <button className="publish" disabled={!preview} onClick={() => publish(preview)}>ПОКАЗАТИ У LIVE <span>↗ {keyName(keys.publish)}</span></button>
                </> : null}
                <div className="live-section">
                  <div className="panel-head"><div>{mode !== 'manual' ? <span className="step">04 / ТРАНСЛЯЦІЯ</span> : null}<h2>Зараз в ефірі</h2></div><span className="live-dot">● LIVE</span></div>
                  <div className="live-card">{live ? <><strong>{live.label}</strong><p>{live.text}</p></> : <span>На екрані поки немає вірша</span>}</div>
                  <div className="step-buttons">
                    <button className="dark" disabled={!live && !preview} onClick={() => step(-1)}>◀ Попередній вірш <kbd>{keyName(keys.prev)}</kbd></button>
                    <button className="dark" disabled={!live && !preview} onClick={() => step(1)}>Наступний вірш ▶ <kbd>{keyName(keys.next)}</kbd></button>
                  </div>
                  {around.length && mode !== 'manual' ? <div className="around">
                    <div className="around-head">Поруч · клік — одразу в LIVE</div>
                    {around.map((v) => (
                      <button key={v.label} className={'around-row' + (v.current ? ' current' : '')} onClick={() => { setPreview(v); publish(v); }} title={v.text}>
                        <b>{v.label.replace(/^.* (?=\d+:\d+$)/, '')}</b><span>{v.text}</span>
                      </button>))}
                  </div> : null}
                  <div className="live-controls">
                    {mode !== 'manual' ? <button className="outline" onClick={openLive}>▣ Вивести на проєктор</button> : null}
                    <button className="outline" onClick={clear}>Очистити LIVE <kbd>{keyName(keys.clear)}</kbd></button>
                  </div>
                </div>
              </section>
            </div>
          ) : (
            <div className="settings-grid">
              <section className="panel"><span className="step">01 / ПУЛЬТ</span><h2>Кнопки</h2>
                <p className="settings-copy">Натисніть «Призначити», потім потрібну кнопку на пульті чи клавіатурі.</p>
                {Object.keys(KEY_LABELS).map((k) => (
                  <div className="key-line" key={k}><div><b>{KEY_LABELS[k]}</b><small>{keyName(keys[k])}</small></div>
                    <button className="outline" onClick={() => setCapture(k)}>{capture === k ? 'Натисніть кнопку…' : 'Призначити'}</button></div>))}
                <p className="hint">Презентер: «вперед/назад» = PgDn/PgUp — гортають вірші; кнопка «чорний екран» (.) — очищає LIVE. Працює і коли активне вікно LIVE на проєкторі. Стрілки ← → теж гортають. Кнопки не спрацьовують, поки курсор у полі введення.</p>
              </section>
              <section className="panel"><span className="step">РЕЖИМ СПІКЕРА</span><h2>Презентер на кафедрі</h2>
                <p className="settings-copy">Спікер сам керує віршами бездротовим презентером. Слухання вмикається саме, щойно відкрилась сторінка.</p>
                <label className="key-line"><div><b>Увімкнути режим спікера</b><small>{speakerMode ? 'увімкнено' : 'вимкнено — презентер гортає вірші як звичайно'}</small></div>
                  <input type="checkbox" checked={speakerMode} onChange={(e) => { const on = e.target.checked; setSpeakerMode(on); localStorage.setItem('bv-speaker', on ? 'on' : 'off'); if (on && !listeningRef.current && bible) start(); }} /></label>
                <div className="format"><b>Кнопки презентера в цьому режимі</b>
                  <code>«Вперед» — показати щойно названий вірш; ще раз — наступний вірш · «Назад» — прибрати з екрана і перестати слухати</code></div>
              </section>
              <section className="panel"><span className="step">02 / ПРОЄКТОР</span><h2>Екран для LIVE</h2>
                <p className="settings-copy">Chrome спитає дозвіл «Керувати вікнами на всіх екранах» — дозвольте. Тоді кнопка «На проєктор» сама відкриває вірш на другому екрані.</p>
                <button className="outline" onClick={loadScreens}>Знайти екрани</button>
                {screens && !screens.length ? <p className="hint">Браузер не дав список екранів. Перевірте, що це Chrome і проєктор підключено в режимі «Розширити».</p> : null}
                {screens && screens.length ? screens.map((n) => (
                  <label className="key-line" key={n}><div><b>{n}</b></div>
                    <input type="radio" name="scr" checked={screenSel ? screenSel === n : !n.endsWith('(основний)')} onChange={() => { setScreenSel(n); localStorage.setItem(SCREEN_KEY, n); }} /></label>)) : null}
                <button className="publish" onClick={openLive}>ВИВЕСТИ НА ПРОЄКТОР <span>▣</span></button>
              </section>
              <section className="panel"><span className="step">03 / ШІ</span><h2>Помічник Gemini</h2>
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
              <section className="panel"><span className="step">04 / БІБЛІЯ</span><h2>Текст для пошуку</h2>
                <p className="settings-copy">Вбудовано повний переклад Івана Огієнка (суспільне надбання). Нумерація псалмів — як у виданнях Огієнка: «Господь — то мій Пастир» = Псалом 23.</p>
                <div className="db-number">{total.toLocaleString('uk-UA')} <span>віршів у базі</span></div>
                <div className="format"><b>Як відкрити екран для проєктора</b>
                  <code>Проєктор у режимі «Розширити» → «На проєктор» → вікно саме стане на другий екран. Рамка? Подвійний клік або F</code></div>
              </section>
            </div>
          )}
          <footer>© BIBLE VOICE <span>ДИЗАЙН НАТХНЕННИЙ «СВІТАНКОВА ЗОРЯ»</span></footer>
        </div>
      </main>
    </div>
  );
}
