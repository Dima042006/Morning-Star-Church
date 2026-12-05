// «Читає з Біблії»: як би не назвали місце (або не назвали зовсім), щойно проповідник
// починає читати текст — шукаємо, який це вірш, за самими словами.
// Рідкісні слова важать більше («покликав», «поводженні»), часті майже нічого («Бог», «Господь»).
// Порівнюємо за основами (перші 5 літер), тож інший переклад чи відмінок здебільшого не заважає.

import { stems } from './follow.js';

export function makeReadingIndex(bible) {
  const index = new Map();      // основа -> [id]
  const refs = [];              // id -> { book, chapter, verse, w: вага вірша }
  const verseStems = [];
  bible.books.forEach((b, bi) => b.chapters.forEach((ch, ci) => ch.forEach((t, vi) => {
    if (!t) return;
    const id = refs.push({ book: bi, chapter: ci + 1, verse: vi + 1 }) - 1;
    const set = [...new Set(stems(t))];
    verseStems.push(set);
    for (const s of set) { let l = index.get(s); if (!l) index.set(s, (l = [])); l.push(id); }
  })));
  const N = refs.length;
  const idf = new Map();
  for (const [s, l] of index) idf.set(s, Math.log(N / l.length));
  refs.forEach((r, id) => { r.w = verseStems[id].reduce((a, s) => a + idf.get(s), 0); });

  /**
   * spoken — останні слова проповідника (рядок). hintBooks — книги, названі нещодавно (їм перевага).
   * Повертає { book, chapter, verse, confidence } або null, якщо впевненості немає.
   */
  return function findReading(spoken, hintBooks = []) {
    const said = [...new Set(stems(spoken))].filter((s) => (idf.get(s) || 0) >= 2);   // надто часті слова — не показник
    if (said.length < 4) return null;
    const saidW = said.reduce((a, s) => a + idf.get(s), 0);
    const score = new Map(), hits = new Map();
    for (const s of said) {
      const w = idf.get(s);
      for (const id of index.get(s)) { score.set(id, (score.get(id) || 0) + w); hits.set(id, (hits.get(id) || 0) + 1); }
    }
    let best = null, second = 0, secondId = -1;
    for (const [id, sc] of score) {
      const r = refs[id];
      if (hits.get(id) < 4) continue;
      // наскільки сказане й вірш перекриваються (з урахуванням довжини обох) + бонус, якщо книгу щойно називали
      let cov = sc / Math.sqrt(r.w * saidW);
      if (hintBooks.includes(r.book)) cov *= 1.3;
      if (!best || cov > best.cov) { if (best) { second = best.cov; secondId = best.id; } best = { id, cov }; }
      else if (cov > second) { second = cov; secondId = id; }
    }
    if (typeof process !== 'undefined' && process.env.RD_DEBUG && best) console.log('   best', best.cov.toFixed(2), 'second', second.toFixed(2));
    if (!best) return null;
    let r = refs[best.id];
    // книгу щойно називали — досить і помірного збігу; інакше вимагаємо більше (менше хибних «за текстом»)
    if (best.cov < (hintBooks.includes(r.book) ? 0.45 : 0.6)) return null;
    const o = refs[secondId];
    // друге місце — сусідній вірш того ж розділу: читають кілька віршів поспіль, беремо перший з них
    const nb = o && o.book === r.book && o.chapter === r.chapter && Math.abs(o.verse - r.verse) === 1;
    if (!nb && best.cov - second < 0.08) return null;
    if (nb && o.verse < r.verse) r = o;
    return { book: r.book, chapter: r.chapter, verse: r.verse, confidence: Math.min(0.9, best.cov) };
  };
}
