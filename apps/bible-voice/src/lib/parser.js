// Пошук посилань на Біблію в розпізнаному мовленні.
// «Івана три шістнадцять», «до Римлян, восьмий розділ, двадцять восьмий вірш»,
// «перше послання до коринтян тринадцять чотири», «двадцять третій псалом», «Івана 3:16»,
// «Івана 316» (Chrome інколи склеює «3:16» в одне число).

import { BOOKS, NUMBERED, SINGLE_CHAPTER, BOOK_INDEX } from './books.js';
import { foldNumbers } from './numbers.js';

function roman(r) {
  if (!/^(xl|l?x{0,3})(ix|iv|v?i{0,3})$/.test(r)) return 0;
  const v = { i: 1, v: 5, x: 10, l: 50 }; let n = 0;
  for (let k = 0; k < r.length; k++) { const a = v[r[k]], b = v[r[k + 1]] || 0; n += a < b ? -a : a; }
  return n;
}

export function normalize(text) {
  return (text || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[́]/g, '')
    .replace(/[’'ʼ`´]/g, '')
    .replace(/ё/g, 'е')
    // «12-ий», «12-го», «1-й» → 12, 1
    .replace(/(\d)[-–]?(ий|ій|й|го|ого|му|ому|им|ім|их|іх|ими|ая|а|я|е|є|ої|ою|ї|і|у|ю)(?![а-яіїєґa-z0-9])/g, '$1')
    .replace(/(\d)\s*[-–—]\s*(\d)/g, '$1 по $2')     // «16-18» → «16 по 18»
    .replace(/(\d)\s*[:.,]\s*(\d)/g, '$1 $2')        // «3:16» → «3 16»
    // Chrome інколи пише номер вірша римськими: «XIII віршеві» → 13
    .replace(/(^|[^a-z])([ivxl]{1,7})(?![a-z])/g, (m, p, r) => { const n = roman(r); return n ? p + n : m; })
    .replace(/[^a-zа-яіїєґ0-9]+/gi, ' ')
    // апостроф, який Chrome записав пробілом: «Филип ян», «Об явлення»
    .replace(/(^| )(филип|філіп|філип|пилип) (ян)/g, '$1$2$3')
    .replace(/(^| )об (явлен)/g, '$1об$2')
    // ім'я пророка, розірване на два слова: «Іса я», «Єремі я», «Осі я» (неділя 28.12)
    .replace(/(^| )(ісай|іса|исай|иса|єремі|ієремі|осі|софоні|захарі|авді) (я|ї|ії|ю|єю)(?= |$)/g, '$1$2$3')
    // «Ісая написав у 9 розділі» — дієслово між книгою і розділом не заважає (лише коли далі «розділ/глава»)
    .replace(/ (написав|писав|пише|каже|говорить|сказав|говорив|пророкував)(?= (у |в )?\d+ (розділ|глав))/g, '')
    // «пророк Іса» без закінчення — теж Ісая
    .replace(/(^| )(пророк|пророка|пророку|пророком) (іса|иса)(?= |$)/g, '$1$2 ісая')
    .trim();
}

const matchStem = (word, stem) => (stem.length >= 5 ? word.startsWith(stem) : word === stem);

// слова, які можуть стояти між номером книги і назвою: «перше послання апостола Павла до коринтян»
const BOOK_PREFIX_FILLER = new Set(['послання', 'посланні', 'послань', 'соборне', 'соборному', 'апостола',
  'апостол', 'павла', 'святого', 'до', 'від', 'книга', 'книзі', 'книги', 'книгу', 'в', 'у', 'з', 'із', 'євангеліє',
  'євангелії', 'євангелія', 'евангелие', 'від', 'пророка', 'пророк', 'петра', 'івана']);
// слова між назвою книги і числами
const REF_FILLER = new Set(['розділ', 'розділі', 'розділу', 'розділом', 'глава', 'главі', 'глави', 'главу', 'гл',
  'вірш', 'вірші', 'віршах', 'вірша', 'віршу', 'вірш', 'вiрш', 'стих', 'стихи', 'стиха', 'ст',
  'з', 'із', 'зі', 'і', 'й', 'та', 'в', 'у', 'на', 'а', 'це', 'то', 'там', 'читаємо', 'написано', 'сказано',
  'кома', 'двокрапка', 'апостола', 'павла', 'послання', 'книги', 'книзі', 'пророка', 'до', 'від',
  'святе', 'святого', 'євангелія', 'євангеліє']);
const CHAPTER_WORD = /^(розділ|глав|гл$)/;
const VERSE_WORD = /^(вірш|вiрш|стих|ст$)/;
const RANGE_WORD = new Set(['по', 'до']);

// як Chrome неправильно чує «розділі» / «віршеві» (з реальних проповідей)
const MISHEARD_CH = new Set(['руселі', 'руслі', 'разділі', 'раздєлі', 'роздлі', 'роздилі', 'розділи', 'раздели', 'разделе', 'розділлі', 'роз ділі']);
const MISHEARD_V = new Set(['мишеві', 'ришеві', 'віршові', 'віршеві', 'вершеві', 'вершині', 'ширші', 'верші', 'вірщі', 'віршік']);
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** Розпізнані числа + виправлені слова «розділ/вірш», які Chrome почув інакше. */
function tokenize(text) {
  const tokens = foldNumbers(normalize(text).split(' ').filter(Boolean));
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (t.num !== undefined || CHAPTER_WORD.test(t.word) || VERSE_WORD.test(t.word)) continue;
    const afterNum = k > 0 && tokens[k - 1].num !== undefined;
    if (MISHEARD_CH.has(t.word) || (afterNum && t.word.length >= 5 && ['розділі', 'розділ', 'розділу'].some((f) => lev(t.word, f) <= 2))) t.word = 'розділі';
    else if (MISHEARD_V.has(t.word) || (afterNum && t.word.length >= 5 && ['віршеві', 'вірші', 'вірша'].some((f) => lev(t.word, f) <= 2))) t.word = 'вірші';
  }
  return tokens;
}

/** Яка книга починається зі слова words[i]? → { book, len } або null */
function bookAt(words, i) {
  // кілька слів підряд
  for (let b = 0; b < BOOKS.length; b++) {
    for (const ph of BOOKS[b].phrases || []) {
      const parts = ph.replace(/[’'ʼ]/g, '').split(' ');
      if (parts.every((p, k) => words[i + k] && (k === parts.length - 1 ? matchStem(words[i + k], p) || words[i + k].startsWith(p.slice(0, -1)) : words[i + k] === p)))
        return { book: b, len: parts.length };
    }
  }
  const w = words[i];
  for (const [base, stems] of Object.entries(NUMBERED))
    if (stems.some((s) => matchStem(w, s))) return { numbered: base, len: 1, word: w };
  for (let b = 0; b < BOOKS.length; b++)
    if ((BOOKS[b].stems || []).some((s) => matchStem(w, s))) return { book: b, len: 1 };
  // «вкоринтянам», «уримлян» — Chrome приклеїв прийменник; лише довгі основи
  if (/^[ву]/.test(w) && w.length >= 7) {
    const v = w.slice(1), long = (s) => s.length >= 5 && v.startsWith(s);
    for (const [base, stems] of Object.entries(NUMBERED)) if (stems.some(long)) return { numbered: base, len: 1, word: v };
    for (let b = 0; b < BOOKS.length; b++) if ((BOOKS[b].stems || []).some(long)) return { book: b, len: 1 };
  }
  return null;
}

/** Номер книги (1/2/3) зі слів перед назвою. */
function numberBefore(tokens, idx) {
  for (let k = idx - 1, steps = 0; k >= 0 && steps < 7; k--, steps++) {   // «друге послання апостола Павла до солунян»
    const t = tokens[k];
    if (t.num !== undefined) return t.num >= 1 && t.num <= 4 ? { n: t.num, at: k } : null;
    if (!BOOK_PREFIX_FILLER.has(t.word)) return null;
  }
  return null;
}

function resolveNumbered(base, n, word) {
  if (base === 'sam' && word.startsWith('царств')) {      // синодальні 1–4 Царств
    if (n === 3 || n === 4) return BOOK_INDEX[`${n - 2} Царів`];
    return BOOK_INDEX[`${n || 1} Самуїлова`];
  }
  if (base === 'john') return n >= 1 && n <= 3 ? BOOK_INDEX[`${n} Івана`] : BOOK_INDEX['Івана'];
  const name = BOOKS.find((b) => b.numbered === base && b.n === (n || 1));
  return name ? BOOK_INDEX[name.name] : null;
}

/**
 * Знаходить усі посилання в тексті.
 * bible — { chapterCount(book), verseCount(book, chapter) } для перевірки, що такий вірш існує.
 * Повертає [{ book, chapter, verse, verseEnd, label, confidence, from, to }].
 */
export function findReferences(text, bible) {
  const tokens = tokenize(text);
  const tw = tokens.map((t) => t.word);
  const refs = [];

  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].num !== undefined) continue;
    let hit = bookAt(tw, i);
    // «як і в четвертому розділі» — так Chrome чує «Якова, четвертий розділ»
    if (!hit && tw[i] === 'як' && tw[i + 1] === 'і') {
      let k = i + 2; if (tw[k] === 'в' || tw[k] === 'у') k++;
      if (tokens[k]?.num !== undefined && CHAPTER_WORD.test(tw[k + 1] || '')) hit = { book: BOOK_INDEX['Якова'], len: 2, heard: true };
    }
    if (!hit) continue;
    let book = hit.book, start = i;
    if (hit.numbered) {
      const nb = numberBefore(tokens, i);
      book = resolveNumbered(hit.numbered, nb ? nb.n : 0, hit.word);
      if (book == null) continue;
      if (nb) start = nb.at;
    } else if (BOOKS[book].name.match(/^\d/)) {
      continue;
    }
    // числа після назви
    const nums = [];
    let j = i + hit.len, lastMarker = null, sawRange = false, skipped = 0;
    for (let steps = 0; j < tokens.length && steps < 12 && nums.length < 3; j++, steps++) {
      const t = tokens[j];
      if (t.num !== undefined) { nums.push({ n: t.num, marker: lastMarker, range: sawRange }); lastMarker = null; sawRange = false; continue; }
      if (CHAPTER_WORD.test(t.word)) { if (nums.length && !nums[nums.length - 1].marker && !nums[nums.length - 1].after) nums[nums.length - 1].after = 'ch'; lastMarker = 'ch'; continue; }
      if (VERSE_WORD.test(t.word)) { if (nums.length && !nums[nums.length - 1].marker && !nums[nums.length - 1].after) nums[nums.length - 1].after = 'v'; lastMarker = 'v'; continue; }
      if (RANGE_WORD.has(t.word) && nums.length) { sawRange = true; continue; }
      if (REF_FILLER.has(t.word)) continue;
      // «Якова перший розділ, будемо читати з 21 по 25 вірш» — розділ уже є, вірш ще попереду:
      // пропускаємо кілька звичайних слів (але не назву іншої книги)
      const hasCh = nums.some((x) => x.marker === 'ch' || x.after === 'ch');
      if (hasCh && nums.length === 1 && skipped < 4 && !bookAt(tw, j)) { skipped++; continue; }
      break;
    }
    // «двадцять третій псалом» — число перед назвою
    const before = [];
    if (BOOKS[book].name === 'Псалми' && i > 0 && tokens[i - 1].num !== undefined) {
      before.push({ n: tokens[i - 1].num });
      start = i - 1;
    }
    // «26 розділ, Євангеліє від Матвія, у 26 вірші» — розділ назвали ДО книги
    const hasChapter = nums.some((x) => x.marker === 'ch' || x.after === 'ch' || (!x.marker && !x.after && !x.range));
    if (!hasChapter && nums.some((x) => x.marker === 'v' || x.after === 'v')) {
      for (let k = start - 1, steps = 0; k >= 1 && steps < 6; k--, steps++) {
        const a = tokens[k - 1], b = tokens[k];
        if (a.num !== undefined && CHAPTER_WORD.test(b.word)) { before.push({ n: a.num, marker: 'ch' }); start = k - 1; break; }
        if (CHAPTER_WORD.test(a.word) && b.num !== undefined) { before.push({ n: b.num, marker: 'ch' }); start = k - 1; break; }
        if (b.num !== undefined || !(BOOK_PREFIX_FILLER.has(b.word) || REF_FILLER.has(b.word))) break;
      }
    }
    const all = before.concat(mergeTens(nums));
    let ref = interpret(book, all, bible);
    if (!ref) continue;
    // «буття», «дії», «числа» — звичайні слова; лише розділ без вірша приймаємо, якщо сказали «книга …» або «розділ»
    if (BOOKS[book].weak && ref.verse == null && !(KNIGA.has(tw[i - 1]) || all.some((x) => x.marker === 'ch' || x.after === 'ch'))) continue;
    // «Тимофію 3 16» без «перше/друге» — вгадали 1-шу книгу; ШІ може уточнити
    if (hit.numbered && hit.numbered !== 'john' && !numberBefore(tokens, i)) { ref.guessed = true; ref.confidence = Math.min(ref.confidence, 0.7); }
    if (hit.heard) ref.confidence = Math.min(ref.confidence, 0.75);
    // доповнюємо за змістом: проповідник далі читає вірш — звіряємо слова з текстом Біблії
    if (bible.text && (ref.guessed || ref.verse == null)) {
      const follow = tw.slice(j, j + 60);
      const other = ref.guessed ? resolveNumbered(hit.numbered, BOOKS[book].n === 1 ? 2 : 1, hit.word) : null;
      const better = refineByText(ref, other, follow, bible);
      if (better) { better.from = ref.from; better.to = ref.to; ref = better; }
    }
    ref.from = tokens[start].from;
    ref.to = tokens[Math.max(i + hit.len - 1, j - 1)].to;
    refs.push(ref);
    if (ref.alt) { const a = ref.alt; delete ref.alt; refs.push({ ...a, from: ref.from, to: ref.to, alt: true }); }
    i = Math.max(i, j - 1);
  }
  // «Якова 1:21–25 … Якова перший розділ» — повтор розділу без вірша не потрібен
  return refs.filter((r) => r.verse != null || !refs.some((o) => o !== r && o.verse != null && o.book === r.book && o.chapter === r.chapter));
}

// Chrome інколи пише «двадцять два» як «20 2»: «Івана 20 2 1» → 22:1.
// Зливаємо лише коли чисел три, без «розділ/вірш/по» — тоді третє число однозначно зайве.
function mergeTens(nums) {
  if (nums.length !== 3 || nums.some((x) => x.marker || x.after || x.range)) return nums;
  const tens = (x) => x.n >= 20 && x.n <= 90 && x.n % 10 === 0;
  const unit = (x) => x.n >= 1 && x.n <= 9;
  if (tens(nums[0]) && unit(nums[1])) return [{ n: nums[0].n + nums[1].n }, nums[2]];
  if (tens(nums[1]) && unit(nums[2])) return [nums[0], { n: nums[1].n + nums[2].n }];
  return nums;
}

// «Йоіла 2:28» (синодальна/англ. нумерація) = «Йоіла 3:1» в Огієнка
const ALT_NUMBERING = {
  'Йоіла 2': { from: 28, ch: 3 },
};

function interpret(book, nums, bible) {
  if (!nums.length) return null;
  const single = SINGLE_CHAPTER.has(BOOKS[book].name);
  // хто розділ, хто вірш — за словами «розділ»/«вірш», якщо вони були
  let ch = null, vs = [];
  for (const x of nums) {
    const role = x.marker || x.after;
    if (role === 'ch' && ch == null) ch = x.n;
    else if (role === 'v') vs.push(x);
    else if (x.range && vs.length) vs.push(x);
    else if (ch == null && !single) ch = x.n;
    else vs.push(x);
  }
  if (single) {                                  // «Юди 3» — це вірш 3; «Юди 1 3» — теж вірш 3
    const marked = nums.filter((x) => (x.marker || x.after) !== 'ch');
    vs = marked.length > 1 && marked[0].n === 1 ? marked.slice(1) : marked;
    ch = 1;
  }
  let verse = vs[0] ? vs[0].n : null;
  let verseEnd = vs[1] && vs[1].n > verse ? vs[1].n : null;

  const make = (c, v, ve, confidence) => {
    if (!(c >= 1 && c <= bible.chapterCount(book))) return null;
    if (v != null && !(v >= 1 && v <= bible.verseCount(book, c))) return null;
    if (ve != null && !(ve > v && ve <= bible.verseCount(book, c))) ve = null;
    const name = BOOKS[book].name;
    const label = v == null ? (name === 'Псалми' ? `Псалом ${c}` : `${name} ${c}`) :
      `${name === 'Псалми' ? 'Псалом' : name} ${c}:${v}${ve ? '–' + ve : ''}`;
    return { book, bookName: name, chapter: c, verse: v, verseEnd: ve, label, confidence };
  };

  // поширені посилання за іншою (синодальною/англійською) нумерацією → нумерація Огієнка
  const alt = ALT_NUMBERING[`${BOOKS[book].name} ${ch}`];
  if (alt && verse != null && verse >= alt.from) {
    const r = make(alt.ch, verse - alt.from + 1, verseEnd ? verseEnd - alt.from + 1 : null, 0.85);
    if (r && !make(ch, verse, null, 1)) {
      r.label += ` (${ch}:${verse}${verseEnd ? '–' + verseEnd : ''})`;   // щоб було видно, звідки 3:1
      return r;
    }
  }
  let ref = make(ch, verse, verseEnd, verse == null ? 0.6 : 0.95);
  if (ref) return ref;
  // «Івана 316» → 3:16 (або 31:6); беремо перший варіант, що існує
  if (verse == null && ch >= 10) {
    const s = String(ch);
    for (let k = 1; k < s.length; k++) {
      if (s[k] === '0') continue;
      ref = make(Number(s.slice(0, k)), Number(s.slice(k)), null, 0.75);
      if (ref) {
        // «1416» могло бути й «14, з 1 по 6» — показуємо обидва варіанти, текст підкаже, який правильний
        const vs = String(ref.verse);
        if (s.length >= 4 && vs.length === 2 && vs[0] !== '0' && Number(vs[1]) > Number(vs[0])) {   // лише явне злиття на зразок «1416»
          const alt = make(ref.chapter, Number(vs[0]), Number(vs[1]), 0.7);
          if (alt) ref.alt = alt;
        }
        return ref;
      }
    }
  }
  // «Івана 3 162»? — вірш склеївся з наступним числом: пробуємо обрізати (лише тризначні)
  if (verse != null && verse >= 100) {
    const s = String(verse);
    for (let k = s.length - 1; k >= 1; k--) {
      ref = make(ch, Number(s.slice(0, k)), null, 0.6);
      if (ref) return ref;
    }
  }
  return make(ch, null, null, 0.5);
}

/** Чи є в тексті назва книги Біблії (навіть без чисел) — тоді є сенс спитати ШІ. */
export function mentionsBook(text) {
  const words = normalize(text).split(' ').filter(Boolean);
  const tw = foldNumbers(words).map((t) => t.word);
  for (let i = 0; i < tw.length; i++) {
    const hit = bookAt(tw, i);
    if (hit && !(hit.book != null && BOOKS[hit.book].weak)) return true;
  }
  return /(розділ|вірш)/.test(words.join(' '));
}

/**
 * Посилання без назви книги: «у 12-му розділі, 14-му вірші», «глава 5 вірш 3».
 * Потрібні обидва слова — «розділ/глава» і «вірш», інакше це просто числа в мові.
 * Повертає [{ chapter, verse, verseEnd }]; книгу підставляє той, хто викликає (з контексту).
 */
export function findBareRefs(text) {
  const tokens = tokenize(text);
  const out = [];
  const numAt = (k) => (k >= 0 && k < tokens.length && tokens[k].num !== undefined ? tokens[k].num : null);
  for (let i = 0; i < tokens.length; i++) {
    if (!CHAPTER_WORD.test(tokens[i].word) || /^(розділів|глав)$/.test(tokens[i].word)) continue;   // «12 розділів» — не посилання
    // число розділу: перед словом («12-му розділі») або одразу після («розділ 12»)
    let ch = numAt(i - 1), after = i + 1;
    if (ch == null) { ch = numAt(i + 1); after = i + 2; }
    if (ch == null) continue;
    // далі в межах кількох слів — вірш
    for (let j = after; j < Math.min(tokens.length, after + 5); j++) {
      if (!VERSE_WORD.test(tokens[j].word)) continue;
      let v = numAt(j - 1);
      if (v == null || j - 1 < after) v = numAt(j + 1);
      if (v == null) break;
      let ve = null;
      const k = tokens.findIndex((t, idx) => idx > j && idx <= j + 3 && RANGE_WORD.has(t.word));
      if (k > 0 && numAt(k + 1) != null) ve = numAt(k + 1);
      out.push({ chapter: ch, verse: v, verseEnd: ve && ve > v ? ve : null });
      break;
    }
  }
  // зворотний порядок: «прочитаємо з 15 вірша, написано так, перший розділ»
  for (let i = 0; i < tokens.length; i++) {
    if (!VERSE_WORD.test(tokens[i].word) || /^віршів$/.test(tokens[i].word)) continue;
    let v = numAt(i - 1), after = i + 1;
    if (v == null) { v = numAt(i + 1); after = i + 2; }
    if (v == null) continue;
    // «з 15 по 16 вірш» — діапазон перед словом «вірш»
    let ve = null;
    if (numAt(i - 1) != null && RANGE_WORD.has(tokens[i - 2]?.word) && numAt(i - 3) != null) { ve = v; v = numAt(i - 3); }
    for (let j = after; j < Math.min(tokens.length, after + 6); j++) {
      if (!CHAPTER_WORD.test(tokens[j].word) || /^(розділів|глав)$/.test(tokens[j].word)) continue;
      let ch = numAt(j - 1);
      if (ch == null || j - 1 < after) ch = numAt(j + 1);
      if (ch == null) break;
      if (!out.some((o) => o.chapter === ch && o.verse === v)) out.push({ chapter: ch, verse: v, verseEnd: ve && ve > v ? ve : null });
      break;
    }
  }
  return out;
}

/** Остання книга, названа в тексті (навіть без чисел): «…Самуїл передавав владу Саулу… у першій Самуїловій» → індекс книги. */
const KNIGA = new Set(['книга', 'книги', 'книзі', 'книгу', 'книжка', 'книжки']);
/** Усі названі книги, найсвіжіша — перша (без повторів). Слабкі назви («Буття») — лише з «книга …» або з розділом поруч. */
export function booksMentioned(text) {
  const tokens = tokenize(text);
  const tw = tokens.map((t) => t.word);
  const found = [], maybe = [];
  for (let i = 0; i < tw.length; i++) {
    const hit = bookAt(tw, i);
    if (!hit) continue;
    let book = hit.book;
    if (hit.numbered) { const nb = numberBefore(tokens, i); book = resolveNumbered(hit.numbered, nb ? nb.n : 0, hit.word); }
    if (book == null) continue;
    // «буття», «дії», «вихід» — теж книги; але без «книга …»/розділу поруч вони лише запасний варіант,
    // після книг, названих напевно (бо «наше буття», «вихід є» трапляються в мові)
    let sure = true;
    if (BOOKS[book].weak) {
      const near = tw.slice(i + hit.len, i + hit.len + 4);
      sure = KNIGA.has(tw[i - 1]) || near.some((w) => CHAPTER_WORD.test(w) || /^\d/.test(w));
    }
    for (const list of [found, maybe]) { const k = list.indexOf(book); if (k >= 0) list.splice(k, 1); }
    (sure ? found : maybe).unshift(book);
  }
  return found.concat(maybe.filter((b) => !found.includes(b)));
}
export function lastBookMentioned(text) { return booksMentioned(text)[0] ?? null; }

/** Книга для «45 розділ, 8 вірш» без назви: найсвіжіша згадана, в якій таке місце існує. */
export function contextBook(text, ref, bible, extra = []) {
  for (const b of [...booksMentioned(text), ...extra]) {
    if (b == null) continue;
    if (ref.chapter <= bible.chapterCount(b) && (ref.verse == null || ref.verse <= bible.verseCount(b, ref.chapter))) return b;
  }
  return null;
}

// ---- доповнення за змістом ----
const STOPW = new Set(['і', 'й', 'та', 'а', 'але', 'що', 'як', 'бо', 'в', 'у', 'на', 'з', 'із', 'до', 'від', 'не', 'ні', 'він', 'вона',
  'вони', 'ми', 'ви', 'я', 'ти', 'це', 'той', 'то', 'же', 'ж', 'його', 'її', 'їх', 'для', 'по', 'за', 'про', 'так', 'брати', 'сестри',
  'написано', 'читаємо', 'каже', 'дивіться', 'господь', 'бога', 'бог']);
const keys4 = (words) => new Set(words.filter((w) => w.length > 2 && !STOPW.has(w) && !/^\d/.test(w)).map((w) => w.slice(0, 4)));
const overlap = (a, txt) => { const b = keys4(normalize(txt).split(' ')); let n = 0; for (const k of a) if (b.has(k)) n++; return n; };

/**
 * Посилання почуто не повністю (немає вірша, або «Коринтян» без «перше/друге»),
 * а слідом проповідник читає сам вірш — шукаємо, який вірш найкраще збігається з почутими словами.
 */
function refineByText(ref, otherBook, follow, bible) {
  const heard = keys4(follow);
  if (heard.size < 4) return null;
  const cands = [];
  const books = [ref.book].concat(otherBook != null ? [otherBook] : []);
  for (const b of books) {
    if (!(ref.chapter <= bible.chapterCount(b))) continue;
    if (ref.verse != null) { if (ref.verse <= bible.verseCount(b, ref.chapter)) cands.push([b, ref.verse]); }
    else for (let v = 1; v <= bible.verseCount(b, ref.chapter); v++) cands.push([b, v]);
  }
  let best = null, cur = 0;
  for (const [b, v] of cands) {
    const n = overlap(heard, bible.text(b, ref.chapter, v));
    if (b === ref.book && v === ref.verse) cur = n;
    if (!best || n > best.n) best = { b, v, n };
  }
  if (!best || best.n < 3 || best.n <= cur + 1) return null;
  const name = BOOKS[best.b].name;
  return { book: best.b, bookName: name, chapter: ref.chapter, verse: best.v, verseEnd: null,
    label: `${name === 'Псалми' ? 'Псалом' : name} ${ref.chapter}:${best.v}`, confidence: 0.8, byText: true };
}
