import React from 'react';
import { createRoot } from 'react-dom/client';
import App, { Output } from './App.jsx';
import './style.css';
import './mac.css';
import { applyTheme } from './lib/theme.js';

const isOutput = new URLSearchParams(location.search).has('output');
if (!isOutput) applyTheme();
createRoot(document.getElementById('root')).render(isOutput ? <Output /> : <App />);

// офлайн: зберігаємо програму й Біблію на пристрої
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then((reg) => {
      const urls = [location.href.split('?')[0].split('#')[0]].concat(
        performance.getEntriesByType('resource').map((r) => r.name)
          .filter((u) => u.startsWith(location.origin) || /fonts\.(googleapis|gstatic)\.com/.test(u)));
      reg.active?.postMessage({ type: 'cache', urls });
    }).catch(() => {});
  });
}
