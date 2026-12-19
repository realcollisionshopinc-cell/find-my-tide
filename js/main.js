import { startTranslating } from './i18n.js';
startTranslating();
import { start, getShared } from './app.js';
import './views.js';
import { warmOverlays } from './map.js';
import './log.js';
import './settingsview.js';
import './marinas.js';
import './checklist.js';
import './more.js';
import { startOnboarding } from './onboard.js';

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // Check for a new version whenever the app comes back to the screen.
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  // When a new version has taken over, offer a refresh (never reload by itself in the middle of something).
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) showUpdate(); had = true; });
}
function showUpdate() {
  if (document.querySelector('.toast.update')) return;
  const el = document.createElement('div');
  el.className = 'toast update noprint'; el.setAttribute('role', 'status');
  el.innerHTML = '<span>A new version of the app is ready.</span><button type="button">Refresh</button>';
  el.querySelector('button').onclick = () => location.reload();
  document.body.appendChild(el);
}
start();
startOnboarding();
// Draw the water temp and clarity pictures in the background once the app is idle,
// so the map screens open without waiting.
getShared().then(warmOverlays).catch(() => {});
