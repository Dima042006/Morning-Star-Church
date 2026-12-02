import React, { useState } from 'react';
import { Button, Photo, Reveal } from '../components/ui';
import { church, recordings } from '../data';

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
          <Reveal as="h2" className="h2">Ми помолимося за вас</Reveal>
          <Reveal as="p" className="big" delay={100}>Напишіть, за що помолитися. Щосереди о 19:00 ми згадуємо кожне прохання. Якщо побажаєте, його прочитає лише пастор.</Reveal>
          {sent ? (
            <div className="prayer__done" role="status">
              <strong>Прохання надіслано</strong>
              <p>Дякуємо, що довірилися. Ми молимося за вас.</p>
              <button className="tlink" onClick={() => { setSent(false); setText(''); }}><span>Надіслати ще одне</span><span aria-hidden="true">→</span></button>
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
          <Photo src={recordings[1].image} label="Молитва в церкві" className="prayer__photo" />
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
