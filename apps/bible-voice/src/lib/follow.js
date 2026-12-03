// «Стежити за читанням»: коли вірш уже на екрані, порівнюємо те, що читає проповідник,
// лише з кількома НАСТУПНИМИ віршами. Порівнюємо за основами слів (перші 5 літер),
// тому різні відмінки й навіть інший український переклад здебільшого теж збігаються.

const STOP = new Set(`і й та а але в у на до з із зі зо що як не ні би бо то це цей ця ці той та те ті ти ви ми він вона воно вони я мене мені тебе тобі його йому її їй їх їм нам вам нас вас
був була було були є буде будуть так від для по за при про через коли тоді тому хто все всі всіх весь свій своє свою свого своїх своїм мій моє моя мої твій твоє наш ваш оце ось ж же хай нехай
ще вже щоб аби або чи лише тільки також теж навіть бо адже отже там тут де куди звідки сам сама саме самі який яка яке які котрий себе собі нього неї них ним нею ними`.split(/\s+/));

const norm = (t) => t.toLowerCase().replace(/[ʼ’'`]/g, '').replace(/ї/g, 'і').replace(/є/g, 'е').replace(/ґ/g, 'г').replace(/[^a-zа-яіё\s]/g, ' ');

/** основи значущих слів тексту */
export function stems(text) {
  const out = [];
  for (const w of norm(text).split(/\s+/)) {
    if (w.length < 3 || STOP.has(w)) continue;
    out.push(w.length > 5 ? w.slice(0, 5) : w);
  }
  return out;
}

/**
 * spoken — основи слів, сказаних після того, як поточний вірш вивели на екран.
 * Повертає { verse, kind: 'go' | 'hint', hits, total } або null.
 *   go   — впевнено: можна перемикати самому;
 *   hint — схоже, але не точно: лише підсвітити.
 */
export function matchNext(bible, live, spoken, stepVerse, ahead = 4) {
  if (!live || spoken.length < 2) return null;
  const said = new Set(spoken);
  const curStems = new Set(stems(live.text || ''));
  let best = null;
  for (let k = 1, v = live; k <= ahead && (v = stepVerse(bible, v, 1)); k++) {
    // спільні з поточним віршем слова («Бог», «Син», «світ») рахуємо, але вимагаємо й кілька «нових» —
    // інакше, поки ще дочитують поточний вірш, ми б перескочили вперед
    const all = [...new Set(stems(v.text))];
    const fresh = all.filter((s) => !curStems.has(s));
    const total = all.length;
    if (!total) continue;
    const hits = all.filter((s) => said.has(s)).length;
    const freshHits = fresh.filter((s) => said.has(s)).length;
    const freshNeed = Math.min(2, fresh.length);
    const need = Math.max(3, Math.ceil(total * (k === 1 ? 0.4 : 0.55)));   // далі — суворіше
    const hint = Math.max(2, Math.ceil(total * 0.25));
    const kind = hits >= need && freshHits >= freshNeed ? 'go' : hits >= hint && freshHits >= 1 ? 'hint' : null;
    if (!kind) continue;
    const score = hits / total - (k - 1) * 0.05;
    if (!best || (kind === 'go' && best.kind !== 'go') || (kind === best.kind && score > best.score)) best = { verse: v, kind, hits, total, score };
  }
  return best;
}
