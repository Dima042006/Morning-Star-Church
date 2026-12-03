import React, { useEffect, useRef, useState } from 'react';
import { church, nav, sections, socials } from '../data';

// пункт меню → блок, який можна сховати в адмін-панелі
const SECTION_OF = { stream: 'stream', schedule: 'schedule', 'first-visit': 'firstVisit', pastor: 'pastor', 'sunday-school': 'sundaySchool', holidays: 'holidays', prayer: 'prayer', donate: 'donate' };
const visible = (id) => sections[SECTION_OF[id]] !== false;

export default function Header({ live }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const closeRef = useRef(null);
  const burgerRef = useRef(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('no-scroll', open);
    if (open) window.lenis?.stop(); else window.lenis?.start();
    if (open) closeRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const close = () => { setOpen(false); burgerRef.current?.focus(); };

  return (
    <>
      <header className={`hdr ${scrolled ? 'hdr--scrolled' : ''}`}>
        <div className="wrap hdr__row">
          <a className="hdr__logo" href="#top">{church.name}</a>
          <nav className="hdr__nav" aria-label="Швидкі посилання">
            {visible('stream') && <a href="#stream" className={live ? 'is-live' : ''}>{live && <i className="dot" aria-hidden="true" />}{live ? 'Наживо' : 'Трансляції'}</a>}
            <a href="biblia.html">Біблія</a>
            <a href="#contacts" className="only-desktop">Контакти</a>
            <button ref={burgerRef} className="hdr__menu" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(true)}>Меню</button>
          </nav>
        </div>
      </header>

      <aside id="menu" data-lenis-prevent className={`menu ${open ? 'is-open' : ''}`} aria-label="Меню сайту" aria-hidden={!open} inert={open ? undefined : ''}>
        <div className="wrap hdr__row">
          <a className="hdr__logo" href="#top" onClick={() => setOpen(false)}>{church.name}</a>
          <button ref={closeRef} className="menu__close" onClick={close} aria-label="Закрити меню">✕</button>
        </div>
        <div className="wrap menu__body">
          <ol className="menu__list">
            {nav.filter((n) => visible(n.id)).map((n, i) => (
              <li key={n.id} style={{ '--i': i }}>
                <a href={`#${n.id}`} onClick={() => setOpen(false)}><small>{String(i + 1).padStart(2, '0')}</small>{n.label}</a>
              </li>
            ))}
          </ol>
          <div className="menu__side">
            <p><small>Богослужіння</small>Неділя, 10:00 і 18:00</p>
            <p><small>Адреса</small>{church.address}, {church.city}</p>
            <p><small>Читати</small><a href="biblia.html">Біблія онлайн</a></p>
            <p><small>Ми в мережі</small>{socials.map((s) => <a key={s.name} href={s.url} target="_blank" rel="noreferrer">{s.name}</a>)}</p>
          </div>
        </div>
      </aside>
    </>
  );
}
