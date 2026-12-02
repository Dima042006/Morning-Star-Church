// Біблія як книга: сторінки гортаються з анімацією (бібліотека page-flip).
// Текст — переклад Огієнка з public/bible/ogienko.json.
// Кожна книга Біблії розбивається на сторінки під поточний розмір екрана.
import { PageFlip } from 'page-flip/dist/js/page-flip.module.js';
import './biblia.css';

const $ = (id) => document.getElementById(id);
const bookSel = $('book'), chapSel = $('chapter'), info = $('pageInfo');
const root = $('book-root'), measure = $('measure');

let bible = null;
let flip = null;
let state = { book: 0, chapter: 1, chapterPages: [], pages: 0 };

// ── адреса: #Буття/3 ─────────────────────────────────────────
function readHash() {
  const [b, c] = decodeURIComponent(location.hash.slice(1)).split('/');
  const key = (s) => (s || '').toLowerCase().replace(/[^а-яіїєґa-z0-9]/g, '');
  let bi = bible.books.findIndex((x) => key(x.name) === key(b));
  if (bi < 0 && b) bi = bible.books.findIndex((x) => key(x.name).startsWith(key(b).slice(0, 4)));   // «Псалом» → «Псалми»
  return { book: bi >= 0 ? bi : 0, chapter: Math.max(1, parseInt(c, 10) || 1) };
}
function writeHash(book, chapter) {
  history.replaceState(null, '', `#${encodeURIComponent(bible.books[book].name)}/${chapter}`);
}

// ── розмір сторінки під екран ─────────────────────────────────
function pageSize() {
  const vw = window.innerWidth;
  const free = document.querySelector('.stage').clientHeight - 24;   // місце між верхньою і нижньою панеллю
  const h = Math.max(360, Math.min(820, free));
  let w = Math.round(h * 0.68);
  const spread = vw >= 2 * w + 80;                 // дві сторінки поруч
  if (!spread) w = Math.min(w, vw - 32);
  return { w, h, spread };
}

// ── розбиття книги на сторінки ────────────────────────────────
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function paginate(bookIndex, size) {
  const book = bible.books[bookIndex];
  measure.style.width = `${size.w}px`;
  measure.style.height = `${size.h}px`;
  measure.innerHTML = '';
  const page = el('div', 'page'); measure.appendChild(page);
  const body = el('div', 'page__body'); page.appendChild(body);
  page.appendChild(el('div', 'page__foot', '000'));

  const pages = [];            // масив масивів елементів
  const chapterPages = [];     // розділ → номер сторінки (від 0, враховуючи обкладинку)
  let cur = [];
  const fits = () => body.scrollHeight <= body.clientHeight + 1;
  const flush = () => { pages.push(cur); cur = []; body.innerHTML = ''; };
  const add = (node) => {
    body.appendChild(node);
    if (fits()) { cur.push(node); return; }
    body.removeChild(node);
    if (cur.length) flush();
    body.appendChild(node);
    if (fits()) { cur.push(node); return; }
    // дуже довгий вірш — ділимо за словами
    body.removeChild(node);
    splitLong(node);
  };
  const splitLong = (node) => {
    const words = node.dataset.text.split(' ');
    const num = node.dataset.num;
    let start = 0, first = true;
    while (start < words.length) {
      let lo = start + 1, hi = words.length, best = start + 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const part = verseNode(first ? num : '', words.slice(start, mid).join(' '));
        body.appendChild(part);
        if (fits()) { best = mid; lo = mid + 1; } else hi = mid - 1;
        body.removeChild(part);
      }
      const part = verseNode(first ? num : '', words.slice(start, best).join(' '));
      body.appendChild(part); cur.push(part);
      start = best; first = false;
      if (start < words.length) flush();
    }
  };

  book.chapters.forEach((verses, ci) => {
    const head = el('h2', 'ch', `Розділ ${ci + 1}`);
    // заголовок розділу не лишаємо самотнім унизу сторінки: перевіряємо разом з першим віршем
    const v0 = verseNode(1, verses[0] || '');
    body.appendChild(head); body.appendChild(v0);
    const ok = fits();
    body.removeChild(head); body.removeChild(v0);
    if (!ok && cur.length) flush();
    chapterPages[ci + 1] = pages.length + 1;       // +1 — обкладинка
    add(head);
    verses.forEach((t, vi) => { if (t) add(vi === 0 ? v0 : verseNode(vi + 1, t)); });
  });
  if (cur.length) flush();
  measure.innerHTML = '';
  return { pages, chapterPages };
}

function verseNode(num, text) {
  const p = el('p', 'v');
  p.dataset.num = num; p.dataset.text = text;
  if (num !== '') p.appendChild(el('sup', null, String(num)));
  p.appendChild(document.createTextNode(text));
  return p;
}

// ── збирання книги ───────────────────────────────────────────
function build(bookIndex, chapter, animateTo = false) {
  const size = pageSize();
  const { pages, chapterPages } = paginate(bookIndex, size);
  const book = bible.books[bookIndex];
  if (flip) { flip.destroy(); flip = null; }
  root.innerHTML = '';
  const holder = el('div', 'flip'); root.appendChild(holder);

  // обкладинка
  const cover = el('div', 'page page--cover');
  cover.dataset.density = 'hard';
  const ci = el('div', 'cover');
  ci.appendChild(el('small', null, `${bookIndex + 1} / ${bible.books.length}`));
  ci.appendChild(el('h1', null, book.name));
  ci.appendChild(el('p', null, `${book.chapters.length} ${plural(book.chapters.length, 'розділ', 'розділи', 'розділів')}`));
  ci.appendChild(el('span', 'cover__tr', 'Біблія · переклад Івана Огієнка'));
  cover.appendChild(ci); holder.appendChild(cover);

  pages.forEach((nodes, i) => {
    const pg = el('div', 'page');
    const body = el('div', 'page__body');
    nodes.forEach((n) => body.appendChild(n));
    pg.appendChild(body);
    pg.appendChild(el('div', 'page__foot', `${book.name} · ${i + 1}`));
    holder.appendChild(pg);
  });

  // остання сторінка: наступна книга
  if ((pages.length + 1) % 2 === 1 && size.spread) holder.appendChild(el('div', 'page page--blank'));
  const end = el('div', 'page page--cover page--end');
  end.dataset.density = 'hard';
  const ei = el('div', 'cover');
  ei.appendChild(el('small', null, 'Кінець книги'));
  ei.appendChild(el('h1', null, book.name));
  if (bookIndex < bible.books.length - 1) {
    const nx = el('button', 'cover__next', `Далі: ${bible.books[bookIndex + 1].name}`);
    nx.addEventListener('click', () => openBook(bookIndex + 1, 1));
    ei.appendChild(nx);
  }
  end.appendChild(ei); holder.appendChild(end);

  flip = new PageFlip(holder, {
    width: size.w, height: size.h, size: 'fixed',
    showCover: true, usePortrait: !size.spread,
    maxShadowOpacity: 0.35, flippingTime: 900,
    mobileScrollSupport: false, drawShadow: true, autoSize: true,
  });
  flip.loadFromHTML(holder.querySelectorAll('.page'));

  state = { book: bookIndex, chapter, chapterPages, pages: flip.getPageCount() };
  const target = chapter > 1 ? chapterPages[chapter] : 0;
  if (target) animateTo ? flip.flip(target) : flip.turnToPage(target);
  flip.on('flip', (e) => onPage(e.data));
  onPage(flip.getCurrentPageIndex());
}

function plural(n, one, few, many) {
  return n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many;
}

// поточна сторінка → який розділ показувати у списку
function onPage(index) {
  let ch = 1;
  const lastVisible = flip && flip.getOrientation && flip.getOrientation() === 'portrait' ? index : index + 1;
  state.chapterPages.forEach((p, c) => { if (p !== undefined && p <= lastVisible) ch = c; });
  if (index === 0) ch = 1;
  state.chapter = ch;
  chapSel.value = String(ch);
  info.textContent = index === 0 ? 'Обкладинка' : `с. ${index} з ${state.pages - 2}`;
  writeHash(state.book, ch);
}

function fillChapters(bookIndex) {
  chapSel.innerHTML = '';
  bible.books[bookIndex].chapters.forEach((_, i) => chapSel.appendChild(new Option(`Розділ ${i + 1}`, String(i + 1))));
}

function openBook(bookIndex, chapter) {
  bookSel.value = String(bookIndex);
  fillChapters(bookIndex);
  chapSel.value = String(chapter);
  build(bookIndex, chapter);
}

// ── старт ───────────────────────────────────────────────────
async function start() {
  const res = await fetch(`${import.meta.env.BASE_URL}bible/ogienko.json`);
  bible = await res.json();
  bible.books.forEach((b, i) => bookSel.appendChild(new Option(b.name, String(i))));
  await document.fonts.ready;
  $('loading').remove();
  const { book, chapter } = readHash();
  openBook(book, chapter);

  bookSel.addEventListener('change', () => openBook(+bookSel.value, 1));
  chapSel.addEventListener('change', () => {
    const p = state.chapterPages[+chapSel.value];
    if (p !== undefined) flip.flip(p);
  });
  $('prev').addEventListener('click', () => flip.flipPrev());
  $('next').addEventListener('click', () => flip.flipNext());
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'SELECT') return;
    if (e.key === 'ArrowRight') flip.flipNext();
    if (e.key === 'ArrowLeft') flip.flipPrev();
  });
  let t;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => { const ch = state.chapter; build(state.book, ch); }, 250);
  });
}
start().catch((e) => { $('loading').textContent = 'Не вдалося завантажити Біблію: ' + e.message; });
