// Розпізнавання мови через Gladia (сильніше за вбудоване в Chrome: швидка мова, суржик).
// Клас повторює інтерфейс Web Speech API (start/stop, onresult/onerror/onend…),
// тож решта програми працює з ним так само, як із розпізнаванням Chrome.
// Ключ Gladia зберігається лише в браузері цього комп'ютера (localStorage), на сайт не потрапляє.

const ls = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
export const getEngine = () => (ls('bv-engine') === 'gladia' ? 'gladia' : 'chrome');
export const setEngine = (e) => { try { localStorage.setItem('bv-engine', e); } catch {} };
export const getGladiaKey = () => ls('bv-gladia-key');
export const setGladiaKey = (k) => { try { localStorage.setItem('bv-gladia-key', k.trim()); } catch {} };

const RATE = 16000;
const CONFIG = {
  encoding: 'wav/pcm', sample_rate: RATE, bit_depth: 16, channels: 1,
  model: 'solaria-1',
  language_config: { languages: ['uk', 'ru'], code_switching: true },   // суржик: українська впереміш з російською
  messages_config: { receive_partial_transcripts: true },
};

async function initSession(key) {
  const post = (body) => fetch('https://api.gladia.io/v2/live', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-gladia-key': key }, body: JSON.stringify(body),
  });
  let res = await post(CONFIG);
  if (res.status === 400) {                       // якщо якесь поле не підійшло — мінімальний запит
    const { encoding, sample_rate, bit_depth, channels } = CONFIG;
    res = await post({ encoding, sample_rate, bit_depth, channels, language_config: { languages: ['uk', 'ru'], code_switching: true } });
  }
  if (!res.ok) {
    // показуємо, що саме відповів сервер, — так легше зрозуміти причину
    let why = ''; try { const t = await res.text(); try { const j = JSON.parse(t); why = j.message || j.error || t; } catch { why = t; } } catch {}
    why = String(why).replace(/\s+/g, ' ').slice(0, 160);
    const fatal = [401, 402, 403, 429].includes(res.status);
    const head = res.status === 401 || res.status === 403 ? 'Gladia не прийняла ключ' : res.status === 402 || res.status === 429 ? 'Gladia: закінчився кредит або забагато запитів' : 'Gladia: помилка';
    throw Object.assign(new Error(`${head} (${res.status}${why ? ': ' + why : ''})`), fatal ? { code: 'not-allowed' } : {});
  }
  return res.json();                              // { id, url }
}

export class GladiaRecognition {
  constructor() {
    this.lang = 'uk-UA'; this.continuous = true; this.interimResults = true;
    this.onresult = this.onerror = this.onend = this.onaudiostart = this.onsoundstart = this.onspeechstart = null;
    this._stopped = false;
  }

  _emit(text, isFinal) {
    if (!text || !this.onresult) return;
    this.onresult({ resultIndex: 0, results: [{ 0: { transcript: text }, isFinal, length: 1 }] });
  }
  _fail(err, code = 'network') {
    if (this._stopped) return;
    this.onerror?.({ error: err.code || code, message: err.message });
    this._cleanup();
    setTimeout(() => this.onend?.(), 2000);         // не смикати сервер щосекунди, якщо немає зв'язку
  }

  start() { this._run().catch((e) => this._fail(e)); }

  async _run() {
    const key = getGladiaKey();
    if (!key) throw Object.assign(new Error('Немає ключа Gladia — вставте його в налаштуваннях'), { code: 'not-allowed' });
    this._stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } })
      .catch((e) => { throw Object.assign(e, { code: 'audio-capture' }); });
    if (this._stopped) return this._cleanup();
    this.onaudiostart?.();
    const { url } = await initSession(key);
    if (this._stopped) return this._cleanup();
    this._open(url);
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

  _open(url, retry = 0) {
    const ws = (this._ws = new WebSocket(url));
    ws.onmessage = (m) => {
      let msg; try { msg = JSON.parse(m.data); } catch { return; }
      if (msg.type === 'speech_start') { this.onsoundstart?.(); this.onspeechstart?.(); }
      if (msg.type !== 'transcript' || !msg.data) return;
      this._emit((msg.data.utterance?.text || '').trim(), !!msg.data.is_final);
    };
    ws.onclose = (e) => {
      if (this._stopped) return;
      // обрив зв'язку — та сама сесія продовжується за тією ж адресою
      if (e.code !== 1000 && retry < 5) { setTimeout(() => !this._stopped && this._open(url, retry + 1), 500 * (retry + 1)); return; }
      this._cleanup(); this.onend?.();                // сесія завершилась (ліміт 3 год) — програма запустить нову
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
    try { if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'stop_recording' })); } catch {}
    setTimeout(() => { try { ws?.close(1000); } catch {} }, 1500);
    this._cleanup();
  }
  abort() { this.stop(); }
}
