import { startTranslating } from './i18n.js';
startTranslating();
import { start, getShared } from './app.js';
import './views.js';
import { warmOverlays } from './map.js';
import './log.js';
import './settingsview.js';
import './marinas.js';
import './checklist.js';
import { startOnboarding } from './onboard.js';

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
start();
startOnboarding();
// Draw the water temp and clarity pictures in the background once the app is idle,
// so the map screens open without waiting.
getShared().then(warmOverlays).catch(() => {});
