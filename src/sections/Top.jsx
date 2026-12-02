import React from 'react';
import { AnimText, AnimTitle, Photo, Reveal, TextLink } from '../components/ui';
import { church, hero, photos } from '../data';

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const DAYS = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'];

export function Hero({ clock }) {
  const d = clock.next;
  const when = clock.live ? 'Зараз триває богослужіння' : `Найближче: ${DAYS[d.getDay()]}, ${d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}, ${hhmm(d)}`;
  return (
    <section className="hero wrap" id="top">
      <Photo src={hero.image} label="Зал церкви під час богослужіння" className="hero__photo" px={0.12} />
      <div className="hero__side">
        <Photo src={photos.heroThumb} label="Молодь церкви" className="hero__thumb" />
        <div>
          <AnimTitle as="h1" className="h1" text="Церква, де віра, надія і любов оживають щодня" immediate step={90} />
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
          <AnimTitle className="h2" text={`Хто ми`} />
          <AnimText className="big" text={`Ми — церква християн віри євангельської в Рівному, що входить в ${church.union}. Тут прославляють Бога, відкривають Його Слово і моляться одне за одного — як одна родина. Приходьте такими, якими ви є.`} />
        </div>
        <Photo src={photos.about} label="Зал церкви під час служіння" className="about__photo" px={0.18} />
        <ul className="facts">
          {[['Неділя', '10:00 і 18:00'], ['Середа', '19:00 · молитва'], ['Субота', '19:00 · молодь'], ['Адреса', 'вул. Плужника, 3']].map(([a, b]) => (
            <li key={a}><small>{a}</small><strong>{b}</strong></li>
          ))}
        </ul>
      </div>
    </section>
  );
}
