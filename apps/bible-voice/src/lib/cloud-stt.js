// Хмарне розпізнавання мови (сильніше за вбудоване в Chrome: швидка мова, суржик).
// Підтримуються Deepgram і Gladia. Клас повторює інтерфейс Web Speech API
// (start/stop, onresult/onerror/onend…), тож решта програми працює з ним так само, як із Chrome.
// Ключ Deepgram вшитий за рішенням адміністратора (щоб працювало на будь-якому ноутбуці без налаштувань);
// власний ключ, вставлений у налаштуваннях, має перевагу.

const ls = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const ENGINES = ['chrome', 'gladia', 'deepgram'];
const BUILTIN = { deepgram: '4dd892bcb89793958fb978be43a63ddb96975e61' };
export const getEngine = () => (ENGINES.includes(ls('bv-engine')) ? ls('bv-engine') : 'deepgram');
export const setEngine = (e) => { try { localStorage.setItem('bv-engine', e); } catch {} };
// старі ключі, вставлені до вшитого, не перебивають його; власний ключ — лише вставлений вручну після цього
export const getCloudKey = (engine) => (ls(`bv-${engine}-own`) === '1' ? ls(`bv-${engine}-key`) : '') || BUILTIN[engine] || ls(`bv-${engine}-key`);
export const setCloudKey = (engine, k) => { try { localStorage.setItem(`bv-${engine}-key`, k.trim()); localStorage.setItem(`bv-${engine}-own`, k.trim() ? '1' : '0'); } catch {} };

const RATE = 16000;
const err = (message, code) => Object.assign(new Error(message), code ? { code } : {});

/* ---------- Gladia: спершу POST /v2/live → адреса WebSocket із токеном ---------- */
async function gladiaUrl(key) {
  const base = { encoding: 'wav/pcm', sample_rate: RATE, bit_depth: 16, channels: 1 };
  const post = (body) => fetch('https://api.gladia.io/v2/live', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-gladia-key': key }, body: JSON.stringify(body),
  });
  let res = await post({ ...base, model: 'solaria-1', language_config: { languages: ['uk', 'ru'], code_switching: true }, messages_config: { receive_partial_transcripts: true } });
  if (res.status === 400) res = await post({ ...base, language_config: { languages: ['uk', 'ru'], code_switching: true } });
  if (!res.ok) {
    let why = ''; try { const t = await res.text(); try { const j = JSON.parse(t); why = j.message || j.error || t; } catch { why = t; } } catch {}
    why = String(why).replace(/\s+/g, ' ').slice(0, 160);
    const head = res.status === 401 || res.status === 403 ? 'Gladia не прийняла ключ' : res.status === 402 || res.status === 429 ? 'Gladia: закінчився кредит або забагато запитів' : 'Gladia: помилка';
    throw err(`${head} (${res.status}${why ? ': ' + why : ''})`, [401, 402, 403, 429].includes(res.status) ? 'not-allowed' : null);
  }
  return (await res.json()).url;
}

/* ---------- Deepgram: одразу WebSocket, ключ передається через Sec-WebSocket-Protocol ---------- */
// language=uk: російські слова суржику записуються українськими літерами — так наш пошук віршів їх і розуміє
const DG_PARAMS = {
  model: 'nova-3', language: 'uk', encoding: 'linear16', sample_rate: String(RATE), channels: '1',
  interim_results: 'true', punctuate: 'true', endpointing: '300',   // без smart_format: він зливає «один шість» у «16»
};
// Keyterm prompting (Nova-3): слова, які Deepgram має чути особливо уважно —
// інакше «розділі» стає «руселі», «Якова» — «як і», «віршеві» — «мишеві»
const DG_KEYTERMS = ['розділ', 'розділі', 'вірш', 'віршеві', 'послання', 'Євангеліє', 'Коринтян', 'Якова', 'Римлян', 'Галатів',
  'Ефесян', 'Филип\'ян', 'Колоссян', 'Солунян', 'Тимофія', 'Євреїв', 'Петра', 'Івана', 'Матвія', 'Марка', 'Луки', 'Буття',
  'Ісаї', 'Ісая', 'пророк Ісая', 'Єремії', 'Єремія', 'Псалом', 'Приповістей', 'Об\'явлення', 'Дії апостолів', 'Йова', 'Даниїла', 'Тита', 'Юди', 'Екклезіяста'];
const dgUrl = (withTerms) => {
  const q = new URLSearchParams(DG_PARAMS);
  if (withTerms) DG_KEYTERMS.forEach((t) => q.append('keyterm', t));
  return 'wss://api.deepgram.com/v1/listen?' + q;
};
// ключові слова — лише якщо їх явно увімкнули в налаштуваннях (за замовчуванням вимкнено: на українській вони заважали)
const noTerms = () => { try { return localStorage.getItem('bv-dg-terms') !== '1'; } catch { return true; } };

export class CloudRecognition {
  constructor(engine) {
    this.engine = engine;
    this.lang = 'uk-UA'; this.continuous = true; this.interimResults = true;
    this.onresult = this.onerror = this.onend = this.onaudiostart = this.onsoundstart = this.onspeechstart = null;
    this._stopped = false;
  }

  _emit(text, isFinal) {
    if (!text || !this.onresult) return;
    this.onresult({ resultIndex: 0, results: [{ 0: { transcript: text }, isFinal, length: 1 }] });
  }
  _fail(e) {
    if (this._stopped) return;
    this.onerror?.({ error: e.code || 'network', message: e.message });
    this._cleanup();
    setTimeout(() => this.onend?.(), 2000);         // не смикати сервер щосекунди, якщо немає зв'язку
  }

  start() { this._run().catch((e) => this._fail(e)); }

  async _run() {
    const name = this.engine === 'deepgram' ? 'Deepgram' : 'Gladia';
    const key = getCloudKey(this.engine);
    if (!key) throw err(`Немає ключа ${name} — вставте його в налаштуваннях`, 'not-allowed');
    this._stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } })
      .catch((e) => { throw Object.assign(e, { code: 'audio-capture' }); });
    if (this._stopped) return this._cleanup();
    this.onaudiostart?.();
    if (this.engine === 'deepgram') this._open(dgUrl(!noTerms()), ['token', key]);
    else this._open(await gladiaUrl(key));
    if (this._stopped) return this._cleanup();
    // мікрофон → 16 кГц, 16 біт → WebSocket
    const ctx = (this._ctx = new AudioContext({ sampleRate: RATE }));
    const src = ctx.createMediaStreamSource(this._stream);
    const proc = (this._proc = ctx.createScriptProcessor(4096, 1, 1));
    proc.onaudioprocess = (ev) => {
      const ws = this._ws;
      if (!ws || ws.readyState !== 1) return;
      const f = ev.inputBuffer.getChannelData(0);
      const pcm = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) { const s = Math.max(-1, Math.min(1, f[i])); pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff; }
      ws.send(pcm.buffer);
    };
    src.connect(proc); proc.connect(ctx.destination);
  }

  _open(url, protocols, retry = 0) {
    const ws = (this._ws = protocols ? new WebSocket(url, protocols) : new WebSocket(url));
    let opened = false;
    ws.onopen = () => {
      opened = true;
      // без ключових слів з'єдналось, а з ними — ні: отже, справа в них, а не в ключі
      if (this._termFallback) { this._termFallback = false; try { localStorage.setItem('bv-dg-noterms', '1'); } catch {} }
    };
    ws.onmessage = (m) => {
      let msg; try { msg = JSON.parse(m.data); } catch { return; }
      if (this.engine === 'deepgram') {
        if (msg.type === 'SpeechStarted') { this.onsoundstart?.(); this.onspeechstart?.(); }
        if (msg.type !== 'Results') return;
        this._emit((msg.channel?.alternatives?.[0]?.transcript || '').trim(), !!msg.is_final);
      } else {
        if (msg.type === 'speech_start') { this.onsoundstart?.(); this.onspeechstart?.(); }
        if (msg.type !== 'transcript' || !msg.data) return;
        this._emit((msg.data.utterance?.text || '').trim(), !!msg.data.is_final);
      }
    };
    ws.onclose = (e) => {
      if (this._stopped) return;
      // Deepgram закриває з'єднання ще до відкриття, якщо ключ не підійшов
      if (this.engine === 'deepgram' && !opened) {
        // якщо Deepgram не прийняв список ключових слів — пробуємо без нього (і запам'ятовуємо)
        if (url.includes('keyterm=') && retry === 0) {
          this._termFallback = true;
          this._open(dgUrl(false), protocols, 1); return;
        }
        this._fail(err(`Deepgram не прийняв ключ або немає зв'язку (код ${e.code}) — перевірте ключ у налаштуваннях`));
        return;
      }
      // обрив зв'язку — пробуємо знову (у Gladia та сама сесія продовжується за тією ж адресою)
      if (e.code !== 1000 && retry < 5) { setTimeout(() => !this._stopped && this._open(url, protocols, retry + 1), 500 * (retry + 1)); return; }
      this._cleanup(); this.onend?.();                // сесія завершилась — програма запустить нову
    };
  }

  _cleanup() {
    try { this._proc?.disconnect(); } catch {}
    try { this._ctx?.close(); } catch {}
    this._stream?.getTracks().forEach((t) => t.stop());
    this._proc = this._ctx = this._stream = null;
  }

  stop() {
    this._stopped = true;
    const ws = this._ws;
    try { if (ws?.readyState === 1) ws.send(JSON.stringify(this.engine === 'deepgram' ? { type: 'CloseStream' } : { type: 'stop_recording' })); } catch {}
    setTimeout(() => { try { ws?.close(1000); } catch {} }, 1500);
    this._cleanup();
  }
  abort() { this.stop(); }
}
