import React, { useLayoutEffect, useRef } from 'react';
import { useInView } from '../hooks';
import { typo } from '../typography';

/** Плавна поява блоку при прокрутці */
export function Reveal({ as: Tag = 'div', className = '', delay = 0, children, ...rest }) {
  const [ref, inView] = useInView({ threshold: 0.15 });
  return (
    <Tag ref={ref} className={`reveal ${inView ? 'is-in' : ''} ${className}`} style={{ transitionDelay: `${delay}ms` }} {...rest}>
      {children}
    </Tag>
  );
}

/** Заголовок, що виїжджає по словах з-під «маски» */
export function AnimTitle({ text, as: Tag = 'h2', className = '', immediate = false, step = 70 }) {
  const [ref, inView] = useInView({ threshold: 0.3 });
  const words = typo(text).split(' ');
  return (
    <Tag ref={ref} className={`anim ${className} ${immediate || inView ? 'is-in' : ''}`} aria-label={text}>
      {words.map((w, i) => (
        <React.Fragment key={i}>
          <span className="anim__w" aria-hidden="true"><span style={{ transitionDelay: `${i * step}ms` }}>{w}</span></span>{i < words.length - 1 ? ' ' : ''}
        </React.Fragment>
      ))}
    </Tag>
  );
}

/** Абзац, що з'являється по рядках: слова одного рядка виїжджають разом, рядки — один за одним */
export function AnimText({ text, as: Tag = 'p', className = '', immediate = false, delay = 0, step = 90, children }) {
  const [ref, inView] = useInView({ threshold: 0.2 });
  const box = useRef(null);
  const words = typo(text).split(' ');
  // який рядок у кожного слова — міряємо після верстки і при зміні ширини
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const ws = el.querySelectorAll('.anim__w');
      let line = -1, top = null;
      ws.forEach((w) => {
        const t = w.offsetTop;
        if (top === null || Math.abs(t - top) > 4) { line++; top = t; }
        w.firstChild.style.transitionDelay = `${delay + line * step}ms`;
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);
  return (
    <Tag ref={(n) => { box.current = n; ref.current = n; }} className={`anim anim--lines ${className} ${immediate || inView ? 'is-in' : ''}`} aria-label={text}>
      {children}
      {words.map((w, i) => (
        <React.Fragment key={i}>
          <span className="anim__w" aria-hidden="true"><span>{w}</span></span>{i < words.length - 1 ? ' ' : ''}
        </React.Fragment>
      ))}
    </Tag>
  );
}

/** Фото із заглушкою, якщо файлу ще немає. px — сила паралаксу (0.1–0.2) */
export function Photo({ src, label, className = '', px }) {
  const [ref, inView] = useInView({ threshold: 0.1 });
  return (
    <div ref={ref} data-px={px || undefined} className={`photo ${px ? 'photo--px' : ''} ${inView ? 'is-in' : ''} ${className}`}>
      {src ? <img src={src} alt={label} loading="lazy" /> : (
        <div className="photo__ph" role="img" aria-label={`Місце для фото: ${label}`}><small>{label}</small></div>
      )}
    </div>
  );
}

export function Button({ href, children, variant = 'dark', arrow = false, onClick, type, className = '', ...rest }) {
  const cls = `btn btn--${variant} ${className}`;
  const inner = <>{children}{arrow && <span className="btn__arrow" aria-hidden="true">→</span>}</>;
  return href
    ? <a className={cls} href={href} onClick={onClick} {...rest}>{inner}</a>
    : <button className={cls} type={type || 'button'} onClick={onClick} {...rest}>{inner}</button>;
}

/** Текстове посилання зі стрілкою */
export function TextLink({ href, children, ...rest }) {
  return <a className="tlink" href={href} {...rest}>{children}</a>;
}

const ICONS = {
  YouTube: <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8ZM10 15V9l5.2 3L10 15Z" />,
  Instagram: <><rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="17.2" cy="6.8" r="1.1" /></>,
  Facebook: <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3Z" />,
};
export function SocialIcon({ name }) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">{ICONS[name]}</svg>;
}
