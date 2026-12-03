import React from 'react';
import { AnimText, AnimTitle, Button, Photo, Reveal } from '../components/ui';
import { firstVisit, holidays, pastor, schedule, sundaySchool, texts } from '../data';

export function Schedule() {
  return (
    <section className="sec" id="schedule">
      <div className="wrap">
        <div className="duo">
          <AnimTitle className="h2" text={texts.scheduleTitle} />
          <AnimText className="big" text={texts.scheduleText} />
        </div>
        <ul className="rows">
          {schedule.map((s) => (
            <Reveal as="li" key={s.day + s.time} className="row">
              <span className="row__a">{s.day}</span>
              <strong className="row__time">{s.time}</strong>
              <span className="row__body"><strong>{s.title}</strong><span>{s.text}</span></span>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function FirstVisit() {
  return (
    <section className="sec sec--line" id="first-visit">
      <div className="wrap duo duo--top">
        <AnimTitle className="h2" text={texts.firstVisitTitle} />
        <div>
          <ol className="steps">
            {firstVisit.steps.map((s, i) => (
              <Reveal as="li" key={s.title} delay={i * 80}>
                <small>{String(i + 1).padStart(2, '0')}</small>
                <strong>{s.title}</strong>
                <p>{s.text}</p>
              </Reveal>
            ))}
          </ol>
          <div className="faq">
            {firstVisit.faq.map((f) => (
              <details key={f.q}>
                <summary>{f.q}<span aria-hidden="true" /></summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Пастор церкви: фото, коротко про нього і як зв'язатися */
export function Pastor() {
  const tel = pastor.phone?.replace(/[^+\d]/g, '');
  return (
    <section className="sec sec--line" id="pastor">
      <div className="wrap duo duo--top">
        <Photo src={pastor.image} label={`${pastor.role} ${pastor.name}`} className="pastor__photo" px={0.1} />
        <div className="pastor__text">
          <p className="pastor__role">{pastor.role}</p>
          <AnimTitle className="h2" text={pastor.name} />
          <AnimText className="big" text={pastor.bio} />
          <ul className="ways pastor__ways">
            {pastor.phone && <li><small>Телефон</small><a href={`tel:${tel}`}>{pastor.phone}</a></li>}
            {pastor.email && <li><small>Email</small><a href={`mailto:${pastor.email}?subject=${encodeURIComponent('Розмова з пастором')}`}>{pastor.email}</a></li>}
            {pastor.talk && <li><small>Особиста розмова</small><span>{pastor.talk}</span></li>}
          </ul>
          {tel && <Button href={`tel:${tel}`} variant="dark">Зателефонувати пастору</Button>}
        </div>
      </div>
    </section>
  );
}

export function SundaySchool() {
  return (
    <section className="sec sec--blue" id="sunday-school">
      <div className="wrap duo duo--top">
        <div className="school__text">
          <AnimTitle className="h2" text={texts.schoolTitle} />
          <AnimText className="big" text={texts.schoolText} />
          <ul className="ticks">{sundaySchool.points.map((p) => <li key={p}>{p}</li>)}</ul>
          <p className="school__when"><small>{texts.schoolWhen}</small><strong>{texts.schoolTime}</strong></p>
          <Button href="#contacts" variant="dark">{texts.schoolButton}</Button>
        </div>
        <div className="school__media">
          <Photo src={sundaySchool.image} label="Діти на недільній школі" className="school__photo" px={0.12} />
          <blockquote className="quote">{texts.schoolVerse}<cite>{texts.schoolVerseRef}</cite></blockquote>
        </div>
      </div>
    </section>
  );
}

const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const plural = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'день' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'дні' : 'днів');

export function Holidays() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const list = holidays.items.map((h) => {
    const [y, m, d] = h.date.split('-').map(Number);
    return { ...h, when: new Date(y, m - 1, d), day: d, month: MONTHS[m - 1] };
  });
  const next = list.find((h) => h.when >= today);
  const days = next ? Math.round((next.when - today) / 864e5) : 0;
  return (
    <section className="sec" id="holidays">
      <div className="wrap">
        <div className="duo duo--end">
          <AnimTitle className="h2" text={`${texts.holidaysTitle} ${holidays.year}`} />
          {next && (
            <Reveal className="next" delay={100}>
              <small>Наступне свято · {days === 0 ? 'сьогодні' : `через ${days} ${plural(days)}`}</small>
              <strong>{next.name}</strong>
            </Reveal>
          )}
        </div>
        <ol className="rows rows--tight">
          {list.map((h) => (
            <li key={h.date} className={`row ${h === next ? 'is-next' : h.when < today ? 'is-past' : ''}`}>
              <span className="row__a">{h.day} {h.month}</span>
              <strong className="row__name">{h.name}</strong>
              {h === next && <span className="pill">Наступне</span>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
