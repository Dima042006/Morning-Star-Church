import React, { useState } from 'react';
import { AnimTitle, Button, Photo, Reveal } from '../components/ui';
import { church, donate, recordings } from '../data';

export function Prayer() {
  const [sent, setSent] = useState(false);
  const [text, setText] = useState('');

  const submit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    // TODO: надсилати в Telegram-бот або на пошту церкви
    setSent(true);
  };

  return (
    <section className="sec sec--line" id="prayer">
      <div className="wrap prayer">
        <div className="prayer__main">
          <AnimTitle className="h2" text={`Ми помолимося за вас`} />
          <Reveal as="p" className="big" delay={100}>Напишіть, за що помолитися. Щосереди о 19:00 ми згадуємо кожне прохання. Якщо побажаєте, його прочитає лише пастор.</Reveal>
          {sent ? (
            <div className="prayer__done" role="status">
              <strong>Прохання надіслано</strong>
              <p>Дякуємо, що довірилися. Ми молимося за вас.</p>
              <button className="tlink" onClick={() => { setSent(false); setText(''); }}>Надіслати ще одне</button>
            </div>
          ) : (
            <form className="form" onSubmit={submit}>
              <label className="field"><span>Ваше ім’я <em>(необов’язково)</em></span><input autoComplete="given-name" /></label>
              <label className="field"><span>За що помолитися <em>(обов’язково)</em></span><textarea rows={4} required value={text} onChange={(e) => setText(e.target.value)} /></label>
              <label className="check"><input type="checkbox" /> <span>Показати лише пастору</span></label>
              <Button type="submit" variant="dark" className="btn--wide">Надіслати прохання</Button>
            </form>
          )}
        </div>
        <div className="prayer__side">
          <Photo src={recordings[1].image} label="Молитва в церкві" className="prayer__photo" px={0.1} />
          <ul className="ways">
            <li><small>Email</small><a href={`mailto:${church.email}?subject=${encodeURIComponent('Молитовна потреба')}`}>{church.email}</a></li>
            <li><small>Телефон</small><a href={`tel:${church.phone.replace(/[^+\d]/g, '')}`}>{church.phone}</a></li>
            <li><small>Особисто</small><span>Записка в скриньку біля входу або розмова з пастором</span></li>
          </ul>
        </div>
      </div>
    </section>
  );
}

export function Donate() {
  const [mode, setMode] = useState('once');
  const [amount, setAmount] = useState(200);
  const [custom, setCustom] = useState('');
  const [purpose, setPurpose] = useState(donate.purposes[0]);
  const [copied, setCopied] = useState(false);

  const value = custom ? Number(custom) : amount;
  const label = mode === 'monthly' ? `Підтримувати щомісяця · ${value || 0} ₴` : `Пожертвувати ${value || 0} ₴`;

  const copy = async () => {
    try { await navigator.clipboard.writeText(church.iban.replace(/\s/g, '')); } catch {}
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="sec sec--black" id="donate">
      <div className="wrap duo">
        <div>
          <AnimTitle className="h2" text={`Підтримати служіння`} />
          <Reveal as="blockquote" className="quote" delay={100}>
            «Кожен як серце йому призволяє, не в смутку й не з примусу, бо Бог любить того, хто з охотою дає!»
            <cite>2 Коринтян 9:7</cite>
          </Reveal>
          <div className="iban">
            <small>IBAN для переказу</small>
            <strong>{church.iban}</strong>
            <button className="tlink" onClick={copy} aria-live="polite">{copied ? 'Скопійовано' : 'Копіювати'}</button>
          </div>
        </div>

        <form className="give" onSubmit={(e) => { e.preventDefault(); window.open(donate.paymentUrl, '_blank'); }}>
          <div className="give__mode" role="radiogroup" aria-label="Тип пожертви">
            {[['once', 'Разово'], ['monthly', 'Щомісяця']].map(([k, l]) => (
              <button type="button" key={k} role="radio" aria-checked={mode === k} className={mode === k ? 'is-on' : ''} onClick={() => setMode(k)}>{l}</button>
            ))}
          </div>
          <fieldset className="give__amounts">
            <legend>Сума</legend>
            {donate.amounts.map((a) => (
              <button type="button" key={a} aria-pressed={!custom && amount === a} className={!custom && amount === a ? 'is-on' : ''} onClick={() => { setAmount(a); setCustom(''); }}>{a} ₴</button>
            ))}
          </fieldset>
          <label className="field"><span>Інша сума, ₴</span>
            <input inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ''))} />
          </label>
          <label className="field"><span>Призначення</span>
            <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
              {donate.purposes.map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
          <Button type="submit" variant="light" className="btn--wide">{label}</Button>
          <p className="give__note">{mode === 'monthly'
            ? 'Кошти списуватимуться щомісяця. Скасувати можна будь-коли за посиланням у листі.'
            : 'Картка, Apple Pay або Google Pay.'}</p>
        </form>
      </div>
    </section>
  );
}
