import React from 'react';
import { createRoot } from 'react-dom/client';
import { LanguageProvider } from './common.jsx';
import { Phone } from './phone.jsx';
import { Desk } from './desk.jsx';
import { Studio } from './studio.jsx';
import { QRPage } from './invite.jsx';
import './style.css';
import './desktop.css';
const desk = location.pathname.startsWith('/therapist');
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.installEvent = e;
});
const workspace = new URLSearchParams(location.search).get('mode') === 'clinic' ? Desk : Studio;
const App = desk ? workspace : ['/qr', '/qr/'].includes(location.pathname) ? QRPage : Phone;
createRoot(document.getElementById('app')).render(
  <LanguageProvider desk={desk}>
    <App />
  </LanguageProvider>,
);
if ('serviceWorker' in navigator)
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {});
  });
