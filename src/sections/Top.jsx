import React, { useEffect, useState } from 'react';
import { AnimText, AnimTitle, Photo, Reveal, TextLink } from '../components/ui';
import { church, facts, hero, photos, texts } from '../data';

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const DAYS = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'];

/** Маленький слайдер праворуч: кожні 10 с нове фото «виїжджає» знизу через маску */
function HeroSlider({ slides, every = 10000 }) {
  const [cur, setCur] = useState(0);
  const [prev, setPrev] = useState(-1);
  useEffect(() => {
    if (slides.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setCur((c) => { setPrev(c); return (c + 1) % slides.length; }), every);
    return () => clearInterval(t);
  }, [slides.length, every]);
  return (
    <div className="slider hero__thumb" aria-label="Фото церкви" role="img">
      {slides.map((src, i) => (
        <img key={i} src={src} alt="" loading={i === 0 ? 'eager' : 'lazy'} className={i === cur ? 'is-on' : i === prev ? 'is-prev' : ''} />
      ))}
      {slides.length > 1 && (
        <div className="slider__bar" aria-hidden="true">
          <span>{String(cur + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}</span>
          <i key={cur} style={{ animationDuration: `${every}ms` }} />
        </div>
      )}
    </div>
  );
}

export function Hero({ clock }) {
  const d = clock.next;
  const when = clock.live ? 'Зараз триває богослужіння' : `Найближче: ${DAYS[d.getDay()]}, ${d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}, ${hhmm(d)}`;
  return (
    <section className="hero wrap" id="top">
      <Photo src={hero.image} label="Зал церкви під час богослужіння" className="hero__photo" px={0.12} />
      <div className="hero__side">
        <HeroSlider slides={photos.heroSlides?.length ? photos.heroSlides : [photos.heroThumb]} />
        <div>
          <AnimTitle as="h1" className="h1" text={texts.heroTitle} immediate step={90} />
          <div className="hero__meta">
            <AnimText text={`${church.full} «${church.name}», ${church.city}`} immediate delay={500} />
            <AnimText text={when} className={clock.live ? 'is-live' : ''} immediate delay={600}>{clock.live && <i className="dot" aria-hidden="true" />}</AnimText>
            <div className="hero__links">
              <TextLink href="#stream">Дивитись трансляцію</TextLink>
              <TextLink href={church.mapUrl} target="_blank" rel="noreferrer">Як нас знайти</TextLink>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function About() {
  return (
    <section className="sec sec--black about" id="about">
      {/* «шатер»: чорні смуги виростають знизу вгору й закривають перший екран */}
      <div className="shutter" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</div>
      <div className="wrap">
        <div className="duo">
          <AnimTitle className="h2" text={texts.aboutTitle} />
          <AnimText className="big" text={texts.aboutText.replace('{union}', church.union)} />
        </div>
        <Photo src={photos.about} label="Зал церкви під час служіння" className="about__photo" px={0.18} />
        <ul className="facts">
          {facts.map(({ label, value }, i) => (
            <li key={i}><small>{label}</small><strong>{value}</strong></li>
          ))}
        </ul>
      </div>
    </section>
  );
}
