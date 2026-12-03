import React, { useEffect } from 'react';
import Lenis from 'lenis';
import Header from './components/Header';
import { About, Hero } from './sections/Top';
import Stream from './sections/Stream';
import { FirstVisit, Holidays, Pastor, Schedule, SundaySchool } from './sections/Middle';
import { Donate, Prayer } from './sections/Giving';
import { Footer, Social } from './sections/Bottom';
import { useLiteMode, useServiceClock } from './hooks';
import { church, sections as show } from './data';

export default function App() {
  // оновлення раз на 30 с: вистачає для шапки й першого екрана (щосекундний таймер живе лише в блоці трансляції)
  const clock = useServiceClock(church.services, 30000);
  const lite = useLiteMode();

  // Плавна прокрутка Lenis — лише на комп'ютері з мишею
  useEffect(() => {
    if (lite) return;
    const lenis = new Lenis({ lerp: 0.1, anchors: { offset: -64 } });
    window.lenis = lenis;
    let raf = requestAnimationFrame(function loop(t) { lenis.raf(t); raf = requestAnimationFrame(loop); });
    return () => { cancelAnimationFrame(raf); lenis.destroy(); window.lenis = undefined; };
  }, [lite]);

  // Паралакс фото з атрибутом data-px (лише на комп'ютері)
  useEffect(() => {
    if (lite) return;
    const els = [...document.querySelectorAll('[data-px]')];
    let raf = 0;
    let update = () => {
      raf = 0;
      const vh = window.innerHeight;
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > vh + 200) continue;
        const off = (r.top + r.height / 2 - vh / 2) * -Number(el.dataset.px);
        el.style.setProperty('--py', `${off.toFixed(1)}px`);
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    // шатер між першим екраном і «Хто ми»
    const about = document.getElementById('about');
    const bars = about ? [...about.querySelectorAll('.shutter i')] : [];
    const updShutter = () => {
      if (!about) return;
      const vh = window.innerHeight;
      const p = Math.min(1, Math.max(0, (vh - about.getBoundingClientRect().top) / (vh * 0.75)));
      bars.forEach((b, i) => {
        const s = Math.min(1, Math.max(0, p * 1.55 - i * 0.045));
        b.style.transform = `scaleY(${s.toFixed(3)})`;
      });
    };
    const upd = update;
    const all = () => { upd(); updShutter(); };
    update = all;
    all();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, [lite]);

  return (
    <div className="page">
      <a className="skip" href="#main">Перейти до змісту</a>
      <Header live={clock.live} />
      <main id="main">
        <Hero clock={clock} />
        {show.about && <About />}
        {show.schedule && <Schedule />}
        {show.stream && <Stream />}
        {show.firstVisit && <FirstVisit />}
        {show.pastor !== false && <Pastor />}
        {show.sundaySchool && <SundaySchool />}
        {show.holidays && <Holidays />}
        {show.prayer && <Prayer />}
        {show.donate && <Donate />}
        {show.social && <Social />}
      </main>
      <Footer />
    </div>
  );
}
