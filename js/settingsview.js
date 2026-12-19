// Settings: night mode, phone alerts (free web push), data status.
import { route, show, getShared, app, go } from './app.js';
// Background choices: '' is the normal background.
const BG_COLORS = [['', 'Normal'], ['#e3f1f3', 'Sea mist'], ['#d7eef2', 'Shallow water'], ['#f5ecdc', 'Sand'], ['#e8f0e4', 'Sea grass'], ['#fde8dc', 'Sunrise'], ['#e6e9f5', 'Dusk'], ['#0e7c86', 'Teal'], ['#123049', 'Deep ocean']];
import { esc, fmtAge } from './util.js';
import { banner, back, NOTICE_KINDS, reopenNotices } from './ui.js';
import { store } from './store.js';
import { DEFAULT_SPOTS } from './spots.js';
import { lang, setLang, t } from './i18n.js';
import { showInstall, standalone as installed } from './onboard.js';
import { loadCL, saveCL } from './checklist-data.js';

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const standalone = installed;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function vapidKeys() {
  let v = store.vapid();
  if (v) return v;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  v = { publicKey: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)), privateKey: (await crypto.subtle.exportKey('jwk', kp.privateKey)).d };
  store.setVapid(v);
  return v;
}
function alertCode(sub) {
  const v = store.vapid(), p = store.prefs();
  const defaults = new Set(DEFAULT_SPOTS.map(s => s.id));
  const extra = store.spots().filter(s => !defaults.has(s.id)).map(s => ({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, type: s.type }));
  const removed = DEFAULT_SPOTS.filter(d => !store.spots().some(s => s.id === d.id)).map(d => d.id);
  return JSON.stringify({ v: 1, vapidPublic: v.publicKey, vapidPrivate: v.privateKey, subscription: sub, alerts: p.alerts, extraSpots: extra, skipSpots: removed, appUrl: location.href.split('#')[0] });
}

route(/^\/settings$/, async () => {
  const p = store.prefs();
  const sh = await getShared();
  const pushOk = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let alertsBlock;
  if (isIOS() && !standalone()) {
    alertsBlock = `<div class="sm">On iPhone, alerts only work from the Home Screen app:</div><ol style="margin:6px 0 0;padding-left:20px"><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button, then <b>Add to Home Screen</b>.</li><li>Open the app from the new icon and come back to Settings.</li></ol><div class="sm" style="margin-top:6px">Needs iOS 16.4 or newer.</div>`;
  } else if (!pushOk) {
    alertsBlock = `<div class="sm">This browser can't receive web alerts. On iPhone use the Home Screen app (iOS 16.4+). Alerts are free web push; no paid service.</div>`;
  } else {
    alertsBlock = `
      <label class="toggle"><span>4 1/2 or 5 fish day or night at any spot</span><input type="checkbox" id="aFish" ${p.alerts?.fishDays !== false ? 'checked' : ''}></label>
      <label class="toggle"><span>Storms and NWS warnings for my spots</span><input type="checkbox" id="aStorm" ${p.alerts?.storms !== false ? 'checked' : ''}></label>
      <button class="btn" id="aOn">${Notification.permission === 'granted' ? 'Make my alert code' : 'Turn on alerts on this phone'}</button>
      <div id="aOut"></div>`;
  }
  const ages = [
    ['Buoy readings', sh.buoys?.fetched], ['Satellite water temp image', sh.sst?.time], ['Water clarity image', sh.clarity?.time],
    ['Marine forecasts', sh.zones?.fetched], ['Forecast accuracy check', sh.skill?.updated],
  ];
  const theme = p.theme || 'light';
  const cl = loadCL();
  const bgNow = p.bg?.kind === 'color' ? p.bg.color : p.bg ? 'pic' : '';
  // Settings are grouped in sections that open and close. Open ones stay open while you change things.
  const openS = JSON.parse(sessionStorage.getItem('setOpen') || '[]');
  const sect = (id, icon, title, sub, inner) => `<details class="sect" data-s="${id}" ${openS.includes(id) ? 'open' : ''}><summary><span class="sic2">${icon}</span><span class="st"><b>${title}</b><span class="sm">${sub}</span></span><span class="chev" aria-hidden="true">&#8250;</span></summary><div class="sbody">${inner}</div></details>`;
  const I = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const off = p.noticesOff || [];
  const look = `
    <div class="card" data-notr><b>${lang() === 'es' ? 'Idioma' : 'Language'}</b><div class="grid2" style="margin-top:8px"><button class="btn ${lang() === 'en' ? '' : 'ghost'} small" data-lang="en">English</button><button class="btn ${lang() === 'es' ? '' : 'ghost'} small" data-lang="es">Español</button></div></div>
    <div class="card"><label class="toggle"><span><b>Simple mode</b><span class="sm" style="display:block">Spot pages show only the main things: GO or not, fish, best times, wind, waves, rain, tides. Tap Details on a spot for everything.</span></span><input type="checkbox" id="simple" ${p.simple ? 'checked' : ''}></label></div>
    <div class="card"><b>Appearance</b><div class="sm">Dark mode is easier on the eyes indoors. Night mode (red on black) still takes over at night if it is on.</div>
      ${[['light', 'Light'], ['dark', 'Dark'], ['system', 'Match my device']].map(([v, l]) => `<label class="toggle"><span>${l}</span><input type="radio" name="theme" value="${v}" ${theme === v ? 'checked' : ''}></label>`).join('')}</div>
    <div class="card"><b>Background</b><div class="sm">Pick a color or a picture from your phone. The picture stays on this phone. Night mode always uses black.</div>
      <div class="swatches">${BG_COLORS.map(([c, l]) => `<button class="swatch ${bgNow === c ? 'on' : ''}" data-bg="${c}" style="background:${c || '#f2f5f6'}" aria-label="${l}" title="${l}">${c ? '' : 'A'}</button>`).join('')}
        <label class="swatch custom ${p.bg?.kind === 'color' && !BG_COLORS.some(([c]) => c === p.bg.color) ? 'on' : ''}" aria-label="Any color" title="Any color"><input type="color" id="bgColor" value="${p.bg?.kind === 'color' ? esc(p.bg.color) : '#cfe9ec'}">+</label></div>
      <div class="grid2" style="margin-top:10px"><label class="btn ghost small" style="cursor:pointer">Use a picture<input type="file" id="bgPic" accept="image/*" hidden></label>
        <button class="btn ghost small" data-bg="" ${p.bg ? '' : 'disabled'}>Back to normal</button></div>
      <div class="sm" id="bgMsg"></div></div>
    <div class="card"><b>Text size</b><div class="sm">Bigger text is easier to read in bright sun.</div>
      ${[['', 'Normal'], ['l', 'Large'], ['xl', 'Extra large']].map(([v, l]) => `<label class="toggle"><span>${l}</span><input type="radio" name="tsize" value="${v}" ${(p.textSize || '') === v ? 'checked' : ''}></label>`).join('')}</div>
    <div class="card"><b>Night mode</b><div class="sm">Red on black to protect night vision.</div>
      ${[['auto', 'Automatic: on after sunset, off at sunrise'], ['on', 'Always on'], ['off', 'Always off']].map(([v, l]) => `<label class="toggle"><span>${l}</span><input type="radio" name="night" value="${v}" ${p.night === v ? 'checked' : ''}></label>`).join('')}
      <div class="sm">The app stays light unless you pick night mode here. With Automatic, the Tonight / Daytime button on a spot also switches it until the next sunrise or sunset.</div></div>`;
  const notices = `
    <div class="card"><div class="sm">Turn off the kinds you don't want to see. You can also close any single notice with its &#10005;; it stays closed, and a new one still shows. Hidden notices don't change the GO / CAUTION / DON'T GO rating.</div>
      ${NOTICE_KINDS.map(([k, l, safety]) => `<label class="toggle"><span>${l}${safety ? ' <span class="tag safety">safety</span>' : ''}</span><input type="checkbox" data-notice="${esc(k)}" data-safety="${safety ? 1 : ''}" ${off.includes(k) ? '' : 'checked'}></label>`).join('')}
      <button class="btn ghost small" id="reopen" style="margin-top:8px;width:100%">Show closed notices again</button></div>`;
  const checklistS = `
    <div class="card">
      <label class="toggle"><span>Weather tips on the checklist</span><input type="checkbox" id="clTips" ${cl.tips ? 'checked' : ''}></label>
      <label class="toggle"><span>"Remind me to check the list" button</span><input type="checkbox" id="clRemind" ${cl.remind ? 'checked' : ''}></label></div>`;
  const alertsS = `<div class="card"><div class="sm" style="margin-bottom:6px">Free web push, sent by your GitHub update job every 30 minutes.</div>${alertsBlock}</div>`;
  const dataS = `
    <div class="card"><b>Data status</b><table class="t"><tbody>${ages.map(([l, t]) => `<tr><td>${l}</td><td class="n">${t ? esc(fmtAge(Date.parse(t))) : 'not yet'}</td></tr>`).join('')}</tbody></table>
      <button class="btn ghost small" id="refresh" style="margin-top:8px;width:100%">Refresh everything now</button></div>
    ${installed() ? '' : '<div class="card"><b>Install the app</b><div class="sm" style="margin-bottom:8px">Put Find My Tide on your phone or computer.</div><button class="btn ghost small" id="install" style="width:100%">Install the app</button></div>'}
    <div class="card"><b>Scoring</b><div class="sm">All rating and safety numbers are in <b>js/settings.js</b> in your GitHub repository. Edit it there and the app and alerts both use the new numbers. Changes you approve from the catch log apply on this phone right away.</div></div>`;
  show(`${back('#/', 'Home')}<h1>Settings</h1>
    ${sect('look', I('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>'), 'Look and language', 'Language, simple mode, colors, background, text size, night mode', look)}
    ${sect('notices', I('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>'), 'Notices', 'Choose which warnings and notes show on Home', notices)}
    ${sect('alerts', I('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>'), 'Phone alerts', 'Fish days and storm alerts on your phone', alertsS)}
    ${sect('checklist', I('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>'), 'Trip checklist', 'Weather tips and reminders', checklistS)}
    ${sect('data', I('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'), 'Data and app', 'How fresh the data is, refresh, install, scoring', dataS)}`, 'settings');
  document.querySelectorAll('details.sect').forEach(d => d.addEventListener('toggle', () => {
    const s = new Set(JSON.parse(sessionStorage.getItem('setOpen') || '[]'));
    d.open ? s.add(d.dataset.s) : s.delete(d.dataset.s);
    sessionStorage.setItem('setOpen', JSON.stringify([...s]));
  }));
  document.querySelectorAll('[data-notice]').forEach(c => c.onchange = () => {
    if (!c.checked && c.dataset.safety && !confirm(t('This is a safety warning. Hide it anyway? You can turn it back on here.'))) { c.checked = true; return; }
    const q = store.prefs(), s = new Set(q.noticesOff || []);
    c.checked ? s.delete(c.dataset.notice) : s.add(c.dataset.notice);
    q.noticesOff = [...s]; store.setPrefs(q);
  });
  document.getElementById('reopen').onclick = e => { reopenNotices(); e.target.textContent = t('Closed notices will show again.'); };

  document.querySelectorAll('input[name=night]').forEach(r => r.onchange = () => { const q = store.prefs(); q.night = r.value; q.nightChosen = true; delete q.nightOverride; store.setPrefs(q); go('#/settings'); });
  document.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => setLang(b.dataset.lang));
  document.getElementById('simple').onchange = e => { const q = store.prefs(); q.simple = e.target.checked; store.setPrefs(q); go('#/settings'); };
  document.querySelectorAll('input[name=tsize]').forEach(r => r.onchange = () => { const q = store.prefs(); q.textSize = r.value; store.setPrefs(q); go('#/settings'); });
  document.querySelectorAll('input[name=theme]').forEach(r => r.onchange = () => { const q = store.prefs(); q.theme = r.value; store.setPrefs(q); go('#/settings'); });
  // Background: a color, or a picture shrunk to fit and saved on this phone.
  const setBg = v => { const q = store.prefs(); if (v) q.bg = v; else { delete q.bg; localStorage.removeItem('bgImage'); } store.setPrefs(q); go('#/settings'); };
  document.querySelectorAll('[data-bg]').forEach(b => b.onclick = () => setBg(b.dataset.bg ? { kind: 'color', color: b.dataset.bg } : null));
  document.getElementById('bgColor').onchange = e => setBg({ kind: 'color', color: e.target.value });
  document.getElementById('bgPic').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const msg = document.getElementById('bgMsg'); msg.textContent = 'Loading picture...';
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1400 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(img.src);
      try { localStorage.setItem('bgImage', cv.toDataURL('image/jpeg', 0.75)); setBg({ kind: 'image' }); }
      catch { msg.textContent = 'That picture is too big to save. Try a smaller one.'; }
    };
    img.onerror = () => { msg.textContent = 'Could not open that picture.'; };
    img.src = URL.createObjectURL(f);
  };
  document.getElementById('install')?.addEventListener('click', showInstall);
  for (const [id, k] of [['clTips', 'tips'], ['clRemind', 'remind']]) document.getElementById(id).onchange = e => { const d = loadCL(); d[k] = e.target.checked; saveCL(d); };
  document.getElementById('refresh').onclick = async e => { e.target.textContent = 'Refreshing...'; app.conds.clear(); await getShared(true); go('#/'); };
  const saveToggles = () => { const q = store.prefs(); q.alerts = { fishDays: document.getElementById('aFish').checked, storms: document.getElementById('aStorm').checked }; store.setPrefs(q); };
  document.getElementById('aFish')?.addEventListener('change', saveToggles);
  document.getElementById('aStorm')?.addEventListener('change', saveToggles);
  document.getElementById('aOn')?.addEventListener('click', async () => {
    const out = document.getElementById('aOut');
    try {
      saveToggles();
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { out.innerHTML = banner('warn', 'info', 'Notifications are blocked for this app. Allow them in the phone settings, then try again.'); return; }
      const v = await vapidKeys();
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64u(v.publicKey) });
      const code = alertCode(sub.toJSON());
      out.innerHTML = `<div style="margin-top:10px">${banner('info', 'bell', '<b>Alerts are ready on this phone.</b> One last step: give this code to your GitHub job.')}</div>
        <ol style="padding-left:20px"><li>Tap <b>Copy code</b>.</li><li>On GitHub, open your repository, then <b>Settings → Secrets and variables → Actions</b>.</li><li>Tap <b>New repository secret</b> (or edit <b>ALERT_CONFIG</b> if it's there). Name: <b>ALERT_CONFIG</b>. Paste the code. Save.</li></ol>
        <button class="btn" id="copy">Copy code</button><textarea readonly style="margin-top:8px;font-size:12px" aria-label="Alert code">${esc(code)}</textarea>
        <div class="sm">Keep this code private: it's only for your GitHub secret. Make a new code after you add or remove spots or change the switches above.</div>`;
      document.getElementById('copy').onclick = async ev => { try { await navigator.clipboard.writeText(code); ev.target.textContent = 'Copied'; } catch { out.querySelector('textarea').select(); ev.target.textContent = 'Select the text and copy'; } };
    } catch (e) { out.innerHTML = banner('warn', 'info', `Could not turn on alerts: ${esc(e.message)}`); }
  });
});
