import React from 'react';
import { AnimText, AnimTitle, Photo, Reveal, TextLink } from '../components/ui';
import { church, recordings, stream } from '../data';
import { useServiceClock } from '../hooks';

const pad = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const DAYS = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'];
const days = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'день' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'дні' : 'днів');

/** «через 3 дні 20 год», «через 5 год 12 хв», «через 8 хв» — спокійно, без секунд */
function inWords({ days: d, hours: h, minutes: m }) {
  if (d > 0) return `через ${d} ${days(d)}${h ? ` ${h} год` : ''}`;
  if (h > 0) return `через ${h} год ${m} хв`;
  return m > 0 ? `через ${m} хв` : 'ось-ось почнеться';
}

export default function Stream() {
  const clock = useServiceClock(church.services, 30000);
  const { live } = clock;
  const at = live ? clock.liveAt : clock.next;
  const when = `${DAYS[at.getDay()]}, ${at.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}, ${hhmm(at)}`;
  return (
    <section className="sec sec--black" id="stream">
      <div className="wrap">
        <div className="duo">
          <AnimTitle className="h2" text={`Прямий ефір щонеділі`} />
          <div>
            <AnimText className="big" text={`Богослужіння транслюємо на YouTube щонеділі о 10:00 і 18:00. Дивіться наживо або пізніше в записі.`} />
            <div className={`onair ${live ? 'is-live' : ''}`} role="status">
              {live ? (
                <><strong><i className="dot" aria-hidden="true" />Зараз наживо</strong><span>Богослужіння почалося о {hhmm(at)}</span></>
              ) : (
                <><small>Наступна трансляція</small><strong>{when}</strong><span>{inWords(clock.parts)}</span></>
              )}
            </div>
          </div>
        </div>

        <div className="stream">
          <a className="player" href={church.youtube} target="_blank" rel="noreferrer">
            <Photo src={stream.image} label="Недільне богослужіння" px={0.08} />
            <span className="player__play" aria-hidden="true" />
            <span className="player__cap">
              <strong>{live ? 'Дивитись наживо' : 'Недільне богослужіння'}</strong>
              <span>YouTube · {church.name}</span>
            </span>
          </a>

          <aside className="recs">
            <h3>Попередні записи</h3>
            <ul>
              {recordings.map((r, i) => (
                <li key={i}>
                  <a href={r.url} target="_blank" rel="noreferrer" className="rec">
                    <Photo src={r.image} label="Обкладинка запису" />
                    <span><small>{r.date}</small><strong>{r.title}</strong></span>
                  </a>
                </li>
              ))}
            </ul>
            <TextLink href={church.youtube} target="_blank" rel="noreferrer">Усі записи на YouTube</TextLink>
          </aside>
        </div>
      </div>
    </section>
  );
}
