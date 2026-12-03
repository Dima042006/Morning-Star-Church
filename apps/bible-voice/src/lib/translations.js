// Додаткові переклади Біблії. Зберігаються ЛИШЕ в браузері цього комп'ютера (IndexedDB),
// на сайт не потрапляють. Підтримувані файли:
//   • MyBible-модуль (.SQLite3 / .sqlite / .db) — таблиця verses(book_number, chapter, verse, text)
//   • Zefania XML (.xml) — <BIBLEBOOK bnumber><CHAPTER cnumber><VERS vnumber>
//   • OSIS XML (.xml) — <verse osisID="Gen.1.1">…</verse>
//   • JSON у форматі програми — { books: [{ name, chapters: [[…]] }] }
// Усе зводиться до 66 книг у порядку ogienko.json (Буття … Об'явлення).
import { makeBible } from './bible.js';

const DB = 'bible-voice', STORE = 'translations';

function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const tx = async (mode, fn) => {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode), s = t.objectStore(STORE);
    const out = fn(s);
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
  });
};

export async function listTranslations() {
  try {
    const all = await tx('readonly', (s) => s.getAll());
    return all.map((t) => ({ id: t.id, name: t.name, short: t.short, bible: makeBible(t) }));
  } catch { return []; }
}
export const saveTranslation = (t) => tx('readwrite', (s) => s.put(t));
export const deleteTranslation = (id) => tx('readwrite', (s) => s.delete(id));

// ── перетворення файлів ──────────────────────────────────────────────

// MyBible: номери книг у порядку Огієнка (Протестантський порядок)
const MYBIBLE = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 190, 220, 230, 240, 250, 260, 290, 300, 310, 330, 340,
  350, 360, 370, 380, 390, 400, 410, 420, 430, 440, 450, 460, 470, 480, 490, 500, 510, 590, 600, 610, 620, 630, 640, 650, 660, 670, 680, 690,
  700, 710, 720, 520, 530, 540, 550, 560, 570, 580, 730];
// OSIS-скорочення в тому ж порядку
const OSIS = 'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split(' ');

/** Прибрати розмітку: номери Стронга, примітки, теги */
export function cleanVerse(t) {
  return String(t || '')
    .replace(/<S>.*?<\/S>/g, '').replace(/<f>.*?<\/f>/g, '').replace(/<n>.*?<\/n>/g, '').replace(/<m>.*?<\/m>/g, '')
    .replace(/<note\b[\s\S]*?<\/note>/gi, '').replace(/<[^>]+>/g, '').replace(/\[\d+\]/g, '')
    .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

function emptyBooks() { return Array.from({ length: 66 }, () => ({ chapters: [] })); }
function put(books, b, c, v, text) {
  if (b < 0 || b > 65 || c < 1 || v < 1) return;
  const ch = (books[b].chapters[c - 1] ||= []);
  const t = cleanVerse(text);
  ch[v - 1] = ch[v - 1] ? ch[v - 1] + ' ' + t : t;
}
function finish(books, names) {
  let verses = 0;
  books.forEach((bk, i) => {
    bk.name = names[i];
    bk.chapters = Array.from(bk.chapters, (ch) => Array.from(ch || [], (x) => { if (x) verses++; return x || ''; }));
  });
  if (verses < 500) throw new Error('У файлі не знайшлося віршів Біблії. Підходять модулі MyBible (.SQLite3), Zefania XML або OSIS XML.');
  return { books, verses };
}

async function fromSQLite(buf) {
  const [{ default: initSqlJs }, { default: wasmUrl }] = await Promise.all([import('sql.js'), import('sql.js/dist/sql-wasm.wasm?url')]);
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const d = new SQL.Database(new Uint8Array(buf));
  try {
    let title = '';
    try { title = d.exec("select value from info where name='description'")[0]?.values[0][0] || ''; } catch {}
    const rows = d.exec('select book_number, chapter, verse, text from verses')[0]?.values || [];
    const books = emptyBooks();
    for (const [bn, c, v, t] of rows) put(books, MYBIBLE.indexOf(Number(bn)), Number(c), Number(v), t);
    return { title, books };
  } finally { d.close(); }
}

function fromXML(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Файл XML пошкоджений або це не Біблія');
  const books = emptyBooks();
  const zbooks = doc.getElementsByTagName('BIBLEBOOK');
  if (zbooks.length) {                                              // Zefania
    for (const bk of zbooks) {
      const b = Number(bk.getAttribute('bnumber')) - 1;
      for (const ch of bk.getElementsByTagName('CHAPTER'))
        for (const vs of ch.getElementsByTagName('VERS'))
          put(books, b, Number(ch.getAttribute('cnumber')), Number(vs.getAttribute('vnumber')), vs.textContent);
    }
    const title = doc.querySelector('INFORMATION > title, title')?.textContent || doc.documentElement.getAttribute('biblename') || '';
    return { title, books };
  }
  // OSIS: <verse osisID="John.3.16">…</verse> або «віхи» <verse sID/> … <verse eID/>
  const verses = doc.getElementsByTagName('verse');
  if (!verses.length) throw new Error('Не впізнав формат XML. Підходять Zefania і OSIS.');
  const ref = (id) => { const [bk, c, v] = String(id).split(' ')[0].split('.'); return [OSIS.indexOf(bk), Number(c), Number(v)]; };
  for (const vs of verses) {
    const id = vs.getAttribute('osisID');
    if (!id) continue;
    let content = vs.textContent;
    if (vs.getAttribute('sID')) {                                   // віха: текст до відповідного eID
      content = '';
      for (let n = vs.nextSibling ?? vs.parentNode?.nextSibling; n; n = n.nextSibling ?? n.parentNode?.nextSibling) {
        if (n.nodeType === 1 && n.nodeName === 'verse' && n.getAttribute('eID')) break;
        if (n.nodeType === 1 && n.nodeName === 'verse') break;
        if (n.nodeType === 1 && n.nodeName === 'note') continue;
        content += n.textContent;
      }
    }
    const [b, c, v] = ref(id);
    put(books, b, c, v, content);
  }
  const title = doc.querySelector('work title')?.textContent || '';
  return { title, books };
}

function fromJSON(text) {
  const j = JSON.parse(text);
  const src = Array.isArray(j) ? j : j.books;
  if (!Array.isArray(src) || src.length !== 66) throw new Error('JSON має містити 66 книг: { books: [{ chapters: [[…]] }] }');
  const books = src.map((b) => ({ chapters: (b.chapters || []).map((ch) => ch.map((t) => cleanVerse(typeof t === 'string' ? t : t?.text))) }));
  return { title: j.translation || j.name || '', books };
}

/** Скоротити назву для чипа: «Переклад І. Турконяка (1988)» → «Турконяк» */
export function shortName(name) {
  const L = "[а-яіїєґʼ'’]*";
  const m = name.match(new RegExp(`(Огієнк|Турконяк|Хоменк|Гиж|Куліш|Деркач|Сімаков|Морачевськ|Біблійн${L} товариств|Сучасн|Нов${L} переклад)${L}`, 'i'));
  if (m) {
    const k = m[1].toLowerCase();
    return ({ огієнк: 'Огієнко', турконяк: 'Турконяк', хоменк: 'Хоменко', гиж: 'Гижа', куліш: 'Куліш', деркач: 'Деркач', сімаков: 'Сімаков', морачевськ: 'Морачевський' })[k]
      || (k.startsWith('біблійн') ? 'УБТ' : k === 'сучасн' ? 'Сучасний' : 'Новий переклад');
  }
  return name.replace(/\.(sqlite3?|db|xml|json)$/i, '').replace(/[_-]+/g, ' ').slice(0, 24);
}

/** Прочитати файл, повернути готовий до збереження переклад */
export async function importFile(file, names) {
  const ext = file.name.toLowerCase().split('.').pop();
  let r;
  if (['sqlite3', 'sqlite', 'db', 'mybible'].includes(ext)) r = await fromSQLite(await file.arrayBuffer());
  else {
    const text = await file.text();
    if (text.startsWith('SQLite format')) r = await fromSQLite(await file.arrayBuffer());
    else if (text.trimStart().startsWith('<')) r = fromXML(text);
    else r = fromJSON(text);
  }
  const { books, verses } = finish(r.books, names);
  const name = (r.title || file.name.replace(/\.[^.]+$/, '')).trim();
  return { id: 'tr-' + Date.now(), name, short: shortName(name + ' ' + file.name), books, verses, added: Date.now() };
}
