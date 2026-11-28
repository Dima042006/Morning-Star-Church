// Діагностика мікрофона: яку назву має вхід, чи доходить звук (рівень 0…1).
// Chrome бере для розпізнавання той самий мікрофон, що й getUserMedia за замовчуванням для сайту.

export async function startMeter(onLevel) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const track = stream.getAudioTracks()[0];
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser();
  an.fftSize = 1024;
  src.connect(an);
  const buf = new Float32Array(an.fftSize);
  const timer = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    // −60 дБ → 0, −10 дБ → 1
    const db = 20 * Math.log10(rms || 1e-8);
    onLevel(Math.max(0, Math.min(1, (db + 60) / 50)));
  }, 100);
  return {
    label: track?.label || 'мікрофон за замовчуванням',
    stop() { clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); },
  };
}

/** Зрозуміла причина помилки getUserMedia / розпізнавання. */
export function micErrorHint(code, deviceLabel) {
  const dev = deviceLabel ? `«${deviceLabel}»` : 'мікрофон';
  return ({
    'not-allowed': 'Доступ до мікрофона заблоковано. Значок 🎤 ліворуч в адресному рядку → «Дозволити», потім F5.',
    NotAllowedError: 'Доступ до мікрофона заблоковано. Значок 🎤 ліворуч в адресному рядку → «Дозволити», потім F5.',
    'service-not-allowed': 'Браузер не дозволяє розпізнавання мови. Відкрийте сторінку в Google Chrome.',
    'audio-capture': `Мікрофон не знайдено або його зайняла інша програма. Windows: Параметри звуку → ${dev} → Властивості → Додатково → зняти «монопольний режим».`,
    NotReadableError: `Мікрофон ${dev} зайнятий іншою програмою (OBS, трансляція). Зніміть «монопольний режим» у властивостях пристрою Windows.`,
    NotFoundError: 'Комп’ютер не бачить жодного мікрофона. Перевірте кабель або USB-звукову карту.',
    network: 'Немає зв’язку з сервером розпізнавання Google. Перевірте інтернет.',
    'language-not-supported': 'Українська мова недоступна в цьому браузері. Потрібен Google Chrome.',
  })[code] || `Помилка мікрофона: ${code}`;
}

export function isRealChrome() {
  // попереджаємо лише про браузери, де розпізнавання відоме як ненадійне
  const brands = (navigator.userAgentData?.brands || []).map((b) => b.brand).join(' ');
  return !/Edge|Opera|Brave|Yandex/i.test(brands) && !/Edg\/|OPR\/|YaBrowser/.test(navigator.userAgent);
}
