import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { watchTypography } from './typography';
import { loadContent } from './content';

const rootEl = document.getElementById('root');
// спершу підтягуємо тексти з адмін-панелі (content.json), потім показуємо сайт
loadContent().then((mode) => {
  createRoot(rootEl).render(<App />);
  requestAnimationFrame(() => watchTypography(rootEl));
  if (mode === 'draft') {
    const b = document.createElement('div');
    b.className = 'draft-bar';
    b.textContent = 'Попередній перегляд чернетки з адмін-панелі — відвідувачі цього ще не бачать';
    document.body.appendChild(b);
  }
});

// Прелоадер ховається, коли сторінка (разом із фото першого екрана) завантажилась,
// але не раніше ніж через 0,6 с і не пізніше ніж через 3 с.
const started = performance.now();
let done = false;
function hidePreloader() {
  if (done) return;
  done = true;
  const wait = Math.max(0, 600 - (performance.now() - started));
  setTimeout(() => {
    document.getElementById('preloader')?.classList.add('is-done');
    document.documentElement.classList.remove('is-loading');
    setTimeout(() => document.getElementById('preloader')?.remove(), 800);
  }, wait);
}
if (document.readyState === 'complete') hidePreloader();
else window.addEventListener('load', hidePreloader, { once: true });
setTimeout(hidePreloader, 3000);
