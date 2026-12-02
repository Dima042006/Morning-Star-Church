import React, { useState } from 'react';
import { AnimTitle, Photo, Reveal, SocialIcon } from '../components/ui';
import { church, instagram, photos, socials } from '../data';

export function Social() {
  return (
    <section className="sec sec--blue social" id="social">
      <div className="wrap">
        <AnimTitle className="h2" text={`Ми в соцмережах`} />
        <ul className="icons">
          {socials.map((s) => (
            <li key={s.name}>
              <a href={s.url} target="_blank" rel="noreferrer" aria-label={`${s.name}: ${s.text}`} title={`${s.name} — ${s.text}`}><SocialIcon name={s.name} /></a>
            </li>
          ))}
        </ul>
      </div>
      {/* біжуча стрічка фото: список повторено двічі, щоб рух був безкінечним */}
      <div className="strip">
        <div className="strip__track">
          {[...instagram, ...instagram].map((src, i) => (
            <a key={i} href={church.instagramYouth} target="_blank" rel="noreferrer" className={`strip__item strip__item--${i % 4}`}
              aria-label="Instagram молоді церкви" aria-hidden={i >= instagram.length ? 'true' : undefined} tabIndex={i >= instagram.length ? -1 : undefined}>
              <img src={src} alt="" loading="lazy" />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  const [done, setDone] = useState(false);
  return (
    <footer className="sec sec--black foot" id="contacts">
      <div className="wrap">
        <div className="foot__grid">
          <div className="foot__news">
            <h2 className="h3">Новини церкви</h2>
            <p>Анонси подій і трансляцій — раз на тиждень на вашу пошту. Дізнавайтесь першими про свята, конференції та служіння.</p>
            {done ? <p className="foot__ok" role="status">Готово! Перший лист прийде в неділю.</p> : (
              <form className="sub" onSubmit={(e) => { e.preventDefault(); setDone(true); }}>
                <label className="sr-only" htmlFor="email">Email</label>
                <input id="email" type="email" required placeholder="Ваш email" />
                <button className="btn btn--blue" type="submit">Підписатися</button>
              </form>
            )}
          </div>
          <div>
            <h3 className="h3">Контакти</h3>
            <p><a href={`mailto:${church.email}`}>{church.email}</a><br /><a href={`tel:${church.phone.replace(/[^+\d]/g, '')}`}>{church.phone}</a></p>
          </div>
          <div>
            <h3 className="h3">Адреса</h3>
            <p><a href={church.mapUrl} target="_blank" rel="noreferrer">{church.address}<br />{church.postal}</a></p>
          </div>
        </div>
        <div className="foot__photos">
          <Photo src={photos.footer} label="Проповідь у залі церкви" className="foot__big" px={0.14} />
          <Photo src={photos.footerSmall} label="Молодь церкви" className="foot__small" />
        </div>
        <div className="foot__bottom">
          <span>© {new Date().getFullYear()} Церква ХВЄ «{church.name}», м. {church.city} · {church.union}</span>
          <a href="#top">Нагору</a>
        </div>
      </div>
    </footer>
  );
}
