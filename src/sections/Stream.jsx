import React from 'react';
import { Photo, Reveal, TextLink } from '../components/ui';
import { church, recordings, stream } from '../data';
import { useServiceClock } from '../hooks';

const pad = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export default function Stream() {
  const clock = useServiceClock(church.services, 1000);
  const { live, parts } = clock;
  const at = live ? clock.liveAt : clock.next;
  return (
    <section className="sec sec--black" id="stream">
      <div className="wrap">
        <div className="duo duo--end">
          <Reveal as="h2" className="h2">Прямий ефір щонеділі</Reveal>
          {live ? (
            <p className="onair" role="status"><i className="dot" aria-hidden="true" />Богослужіння йде наживо</p>
          ) : (
            <div className="count" aria-live="off">
              <small>До наступної трансляції</small>
              <div>
                {[['дн', parts.days], ['год', parts.hours], ['хв', parts.minutes], ['сек', parts.seconds]].map(([l, v]) => (
                  <span key={l}><strong>{pad(v)}</strong><em>{l}</em></span>
                ))}
              </div>
            </div>
          )}
        </div>

        <a className="player" href={church.youtube} target="_blank" rel="noreferrer" aria-label="Відкрити трансляцію на YouTube">
          <Photo src={stream.image} label="Недільне богослужіння" />
          <span className="player__play" aria-hidden="true" />
          <span className="player__cap">
            <strong>{live ? 'Наживо: недільне богослужіння' : 'Недільне богослужіння'}</strong>
            <small>{at.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })} · {hhmm(at)} · YouTube</small>
          </span>
        </a>

        <div className="recs">
          {recordings.map((r, i) => (
            <Reveal as="a" key={i} href={r.url} target="_blank" rel="noreferrer" className="rec" delay={i * 80}>
              <Photo src={r.image} label="Обкладинка запису" />
              <small>{r.date}</small>
              <strong>{r.title}</strong>
            </Reveal>
          ))}
        </div>
        <TextLink href={church.youtube} target="_blank" rel="noreferrer">Усі записи на YouTube</TextLink>
      </div>
    </section>
  );
}
