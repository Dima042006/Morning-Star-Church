import React from 'react';
import { createRoot } from 'react-dom/client';
import App, { Output } from './App.jsx';
import './style.css';
import './mac.css';
import { applyTheme } from './lib/theme.js';

const isOutput = new URLSearchParams(location.search).has('output');
if (!isOutput) applyTheme();
createRoot(document.getElementById('root')).render(isOutput ? <Output /> : <App />);
