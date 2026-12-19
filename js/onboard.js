// First visit: pick a language, then night mode, then how to install the app.
// Each question is asked once. The EN | ES switch stays in the top corner afterward.
import { lang, langChosen, setLang } from './i18n.js';
import { store } from './store.js';
import { go } from './app.js';

const T = (en, es) => lang() === 'es' ? es : en;
const STEP = { night: 'askedNight', install: 'askedInstall' };
const asked = k => { try { return !!localStorage.getItem(k); } catch { return true; } };
const mark = k => { try { localStorage.setItem(k, '1'); } catch { /* private mode */ } };
export const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isPhone = () => isIOS() || /Android|Mobi/i.test(navigator.userAgent);

// Chrome and Edge can install with one click: keep their offer for the Install button.
let installOffer = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installOffer = e; });
window.addEventListener('appinstalled', () => { installOffer = null; mark(STEP.install); });

const ICON = {
  phone: '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10.5 18.5h3"/></svg>',
  pc: '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="2.5" y="4" width="19" height="12.5" rx="1.5"/><path d="M8.5 20.5h7M12 16.5v4"/></svg>',
  share: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>`,
  plus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="vertical-align:-3px"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
  dots: '<b style="font-size:18px;line-height:1">&#8942;</b>',
  inst: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 7.5v6M9.5 11l2.5 2.5 2.5-2.5M8 20.5h8"/></svg>',
};

function modal(html, { onClose } = {}) {
  close();
  const d = document.createElement('div');
  d.id = 'ob'; d.className = 'ob';
  d.dataset.notr = ''; // written in both languages below
  d.innerHTML = `<div class="ob-card" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(d);
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-x]')) { close(); onClose?.(); } });
  d.querySelector('button')?.focus();
  return d;
}
function close() { document.getElementById('ob')?.remove(); }

// 1. Language
function askLanguage() {
  const d = modal(`<div class="ob-title">Choose your language<br><span>Elige tu idioma</span></div>
    <button class="btn" data-l="en">English</button><button class="btn" data-l="es">Español</button>`);
  d.querySelectorAll('[data-l]').forEach(b => b.onclick = () => {
    if (b.dataset.l === lang() && b.dataset.l === 'en') { try { localStorage.setItem('lang', 'en'); } catch { /* */ } close(); next(); }
    else setLang(b.dataset.l); // reloads in the new language, then the next question shows
  });
}

// 2. Look: Light, Dark, or Automatic (light by day, red night mode after sunset)
const LOOK = {
  light: { theme: 'light', night: 'off' },
  dark: { theme: 'dark', night: 'off' },
  auto: { theme: 'light', night: 'auto' },
};
function askNight() {
  const tile = (k, cls, en, es, enS, esS) => `<button data-n="${k}"><span class="ob-sw ${cls}"><i></i><i></i></span><span>${T(en, es)}</span><small>${T(enS, esS)}</small></button>`;
  const d = modal(`<button class="ob-x" data-x aria-label="${T('Close', 'Cerrar')}">&#10005;</button>
    <div class="ob-title">${T('Pick a look', 'Elige el aspecto')}</div>
    <p>${T('How should the screen look?', '¿Cómo quieres que se vea la pantalla?')}</p>
    <div class="ob-pick three">
      ${tile('light', 'sw-light', 'Light', 'Claro', 'Always light', 'Siempre claro')}
      ${tile('dark', 'sw-dark', 'Dark', 'Oscuro', 'Always dark', 'Siempre oscuro')}
      ${tile('auto', 'sw-auto', 'Automatic', 'Automático', 'Light by day, night mode after sunset', 'Claro de día, modo noche al atardecer')}
    </div>
    <div class="sm">${T('Night mode is red on black, easier on your eyes on the boat at night.', 'El modo noche es rojo sobre negro, más cómodo para la vista en el bote de noche.')}
      ${T('You can change this anytime in Settings.', 'Puedes cambiarlo cuando quieras en Ajustes.')}</div>`, { onClose: () => { mark(STEP.night); next(); } });
  d.querySelectorAll('[data-n]').forEach(b => b.onclick = () => {
    const p = store.prefs(); Object.assign(p, LOOK[b.dataset.n], { nightChosen: true }); delete p.nightOverride; store.setPrefs(p);
    mark(STEP.night); close(); go(location.hash || '#/'); next();
  });
}

// 3. Install
export function showInstall() {
  const d = modal(`<button class="ob-x" data-x aria-label="${T('Close', 'Cerrar')}">&#10005;</button>
    <div class="ob-title">${T('Put Find My Tide on your phone or computer', 'Pon Find My Tide en tu teléfono o computadora')}</div>
    <p>${T('It opens like a normal app, full screen, with its own icon. Pick one:', 'Se abre como una app normal, en pantalla completa, con su propio ícono. Elige uno:')}</p>
    <div class="ob-pick"><button data-d="phone">${ICON.phone}<span>${T('Phone', 'Teléfono')}</span></button><button data-d="pc">${ICON.pc}<span>${T('Computer', 'Computadora')}</span></button></div>
    <div id="obSteps"></div>
    <button class="btn ghost" data-x>${T('Not now', 'Ahora no')}</button>`, { onClose: () => mark(STEP.install) });
  const out = d.querySelector('#obSteps');
  d.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
    d.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('on', x === b));
    out.innerHTML = b.dataset.d === 'phone' ? phoneSteps() : pcSteps();
    out.querySelector('#obNow')?.addEventListener('click', async () => {
      if (!installOffer) return;
      installOffer.prompt();
      const r = await installOffer.userChoice.catch(() => null);
      installOffer = null;
      if (r?.outcome === 'accepted') { mark(STEP.install); close(); }
    });
  });
  // show the steps for this kind of device right away
  d.querySelector(`[data-d="${isPhone() ? 'phone' : 'pc'}"]`).click();
}
const ol = items => `<ol class="ob-steps">${items.map(i => `<li>${i}</li>`).join('')}</ol>`;
function phoneSteps() {
  const ios = `<div class="ob-h">iPhone / iPad</div>${ol(T([
    'Open this page in <b>Safari</b>.',
    `Tap the <b>Share</b> button ${ICON.share} at the bottom of the screen.`,
    `Scroll down and tap <b>Add to Home Screen</b> ${ICON.plus}.`,
    'Tap <b>Add</b>. The Find My Tide icon is now on your Home Screen.',
  ], [
    'Abre esta página en <b>Safari</b>.',
    `Toca el botón <b>Compartir</b> ${ICON.share} abajo en la pantalla.`,
    `Desliza hacia abajo y toca <b>Agregar a pantalla de inicio</b> ${ICON.plus} (Add to Home Screen).`,
    'Toca <b>Agregar</b> (Add). El ícono de Find My Tide ya está en tu pantalla de inicio.',
  ]))}`;
  const android = `<div class="ob-h">Android</div>${ol(T([
    'Open this page in <b>Chrome</b>.',
    `Tap the menu ${ICON.dots} at the top right.`,
    'Tap <b>Add to Home screen</b> (or <b>Install app</b>).',
    'Tap <b>Install</b>. The Find My Tide icon is now on your Home screen.',
  ], [
    'Abre esta página en <b>Chrome</b>.',
    `Toca el menú ${ICON.dots} arriba a la derecha.`,
    'Toca <b>Agregar a la pantalla principal</b> (o <b>Instalar app</b>).',
    'Toca <b>Instalar</b>. El ícono de Find My Tide ya está en tu pantalla principal.',
  ]))}`;
  return isIOS() ? ios + android : android + ios;
}
function pcSteps() {
  return `${installOffer ? `<button class="btn go" id="obNow">${T('Install now', 'Instalar ahora')}</button>` : ''}
    <div class="ob-h">Chrome / Edge</div>${ol(T([
      `Look at the right end of the address bar for the install icon ${ICON.inst}.`,
      'Click it, then click <b>Install</b>.',
      'Find My Tide opens in its own window, with an icon on your desktop and taskbar.',
    ], [
      `Busca el ícono de instalar ${ICON.inst} al final de la barra de direcciones, a la derecha.`,
      'Haz clic en él y luego en <b>Instalar</b>.',
      'Find My Tide se abre en su propia ventana, con un ícono en tu escritorio y en la barra de tareas.',
    ]))}
    <div class="sm">${T(`No icon? In Chrome open the menu ${ICON.dots}, then <b>Cast, save and share</b>, then <b>Install page as app</b>. In Edge open the menu <b>...</b>, then <b>Apps</b>, then <b>Install this site as an app</b>.`,
      `¿No ves el ícono? En Chrome abre el menú ${ICON.dots}, luego <b>Transmitir, guardar y compartir</b>, luego <b>Instalar página como app</b>. En Edge abre el menú <b>...</b>, luego <b>Aplicaciones</b>, luego <b>Instalar este sitio como una aplicación</b>.`)}</div>
    <div class="ob-h">Mac (Safari)</div>${ol(T(['Click <b>File</b> in the top menu bar.', 'Click <b>Add to Dock</b>, then <b>Add</b>.'], ['Haz clic en <b>Archivo</b> en la barra de menú de arriba.', 'Haz clic en <b>Agregar al Dock</b> y luego en <b>Agregar</b>.']))}`;
}
// asks the next question that hasn't been answered yet
function next() {
  if (!langChosen()) return askLanguage();
  if (!asked(STEP.night)) return askNight();
  if (!asked(STEP.install) && !standalone()) return setTimeout(showInstall, 300);
}

// the EN | ES switch in the top corner
function langSwitch() {
  const s = document.createElement('div');
  s.className = 'langsw'; s.dataset.notr = '';
  s.setAttribute('role', 'group'); s.setAttribute('aria-label', lang() === 'es' ? 'Idioma' : 'Language');
  s.innerHTML = `<button data-l="en" class="${lang() === 'en' ? 'on' : ''}" aria-pressed="${lang() === 'en'}">EN</button><span aria-hidden="true">|</span><button data-l="es" class="${lang() === 'es' ? 'on' : ''}" aria-pressed="${lang() === 'es'}">ES</button>`;
  s.querySelectorAll('button').forEach(b => b.onclick = () => { if (b.dataset.l !== lang() || !langChosen()) setLang(b.dataset.l); });
  document.body.appendChild(s);
}

export function startOnboarding() {
  langSwitch();
  next();
}
