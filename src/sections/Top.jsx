import React from 'react';
import { Photo, Reveal, TextLink } from '../components/ui';
import { church, events, hero, instagram } from '../data';

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const DAYS = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'];

export function Hero({ clock }) {
  const d = clock.next;
  const when = clock.live ? 'Зараз триває богослужіння' : `Найближче: ${DAYS[d.getDay()]}, ${d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}, ${hhmm(d)}`;
  return (
    <section className="hero wrap" id="top">
      <Photo src={hero.image} label="Зал церкви під час богослужіння" className="hero__photo" />
      <div className="hero__side">
        <Photo src={instagram[0]} label="Молодь церкви" className="hero__thumb" />
        <div>
          <Reveal as="h1" className="h1">Церква, де віра, надія і любов оживають щодня</Reveal>
          <Reveal className="hero__meta" delay={150}>
            <p>{church.full} «{church.name}», {church.city}</p>
            <p className={clock.live ? 'is-live' : ''}>{clock.live && <i className="dot" aria-hidden="true" />}{when}</p>
            <div className="hero__links">
              <TextLink href="#stream">Дивитись трансляцію</TextLink>
              <TextLink href={church.mapUrl} target="_blank" rel="noreferrer">Як нас знайти</TextLink>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

export function About() {
  return (
    <section className="sec sec--black" id="about">
      <div className="wrap">
        <div className="duo">
          <Reveal as="h2" className="h2">Хто ми</Reveal>
          <Reveal as="p" className="big" delay={100}>
            Ми — церква християн віри євангельської в Рівному, що входить в {church.union}. Тут прославляють Бога, відкривають Його Слово і моляться одне за одного — як одна родина. Приходьте такими, якими ви є.
          </Reveal>
        </div>
        <Photo src={events[0].image} label="Свято в церкві" className="about__photo" />
        <ul className="facts">
          {[['Неділя', '10:00 і 18:00'], ['Середа', '19:00 · молитва'], ['Субота', '19:00 · молодь'], ['Адреса', 'вул. Плужника, 3']].map(([a, b]) => (
            <li key={a}><small>{a}</small><strong>{b}</strong></li>
          ))}
        </ul>
      </div>
    </section>
  );
}
