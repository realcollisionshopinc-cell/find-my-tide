// Settings: night mode, phone alerts (free web push), data status.
import { route, show, getShared, app, go } from './app.js';
import { esc, fmtAge } from './util.js';
import { banner, back } from './ui.js';
import { store } from './store.js';
import { DEFAULT_SPOTS } from './spots.js';
import { lang, setLang } from './i18n.js';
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
  show(`${back('#/', 'Home')}<h1>Settings</h1>
    <div class="card" data-notr><b>${lang() === 'es' ? 'Idioma' : 'Language'}</b><div class="grid2" style="margin-top:8px"><button class="btn ${lang() === 'en' ? '' : 'ghost'} small" data-lang="en">English</button><button class="btn ${lang() === 'es' ? '' : 'ghost'} small" data-lang="es">Español</button></div></div>
    <div class="card"><label class="toggle"><span><b>Simple mode</b><span class="sm" style="display:block">Spot pages show only the main things: GO or not, fish, best times, wind, waves, rain, tides. Tap Details on a spot for everything.</span></span><input type="checkbox" id="simple" ${p.simple ? 'checked' : ''}></label></div>
    <div class="card"><b>Appearance</b><div class="sm">Dark mode is easier on the eyes indoors. Night mode (red on black) still takes over at night if it is on.</div>
      ${[['light', 'Light'], ['dark', 'Dark'], ['system', 'Match my device']].map(([v, l]) => `<label class="toggle"><span>${l}</span><input type="radio" name="theme" value="${v}" ${theme === v ? 'checked' : ''}></label>`).join('')}</div>
    <div class="card"><b>Text size</b><div class="sm">Bigger text is easier to read in bright sun.</div>
      ${[['', 'Normal'], ['l', 'Large'], ['xl', 'Extra large']].map(([v, l]) => `<label class="toggle"><span>${l}</span><input type="radio" name="tsize" value="${v}" ${(p.textSize || '') === v ? 'checked' : ''}></label>`).join('')}</div>
    <div class="card"><b>Night mode</b><div class="sm">Red on black to protect night vision.</div>
      ${[['auto', 'Automatic: on after sunset, off at sunrise'], ['on', 'Always on'], ['off', 'Always off']].map(([v, l]) => `<label class="toggle"><span>${l}</span><input type="radio" name="night" value="${v}" ${p.night === v ? 'checked' : ''}></label>`).join('')}
      <div class="sm">The app stays light unless you pick night mode here. With Automatic, the Tonight / Daytime button on a spot also switches it until the next sunrise or sunset.</div></div>
    <div class="card"><b>Trip checklist</b>
      <label class="toggle"><span>Weather tips on the checklist</span><input type="checkbox" id="clTips" ${cl.tips ? 'checked' : ''}></label>
      <label class="toggle"><span>"Remind me to check the list" button</span><input type="checkbox" id="clRemind" ${cl.remind ? 'checked' : ''}></label></div>
    <div class="card"><b>Phone alerts</b><div class="sm" style="margin-bottom:6px">Free web push, sent by your GitHub update job every 30 minutes.</div>${alertsBlock}</div>
    <div class="card"><b>Data status</b><table class="t"><tbody>${ages.map(([l, t]) => `<tr><td>${l}</td><td class="n">${t ? esc(fmtAge(Date.parse(t))) : 'not yet'}</td></tr>`).join('')}</tbody></table>
      <button class="btn ghost small" id="refresh" style="margin-top:8px;width:100%">Refresh everything now</button></div>
    ${installed() ? '' : '<div class="card"><b>Install the app</b><div class="sm" style="margin-bottom:8px">Put Find My Tide on your phone or computer.</div><button class="btn ghost small" id="install" style="width:100%">Install the app</button></div>'}
    <div class="card"><b>Scoring</b><div class="sm">All rating and safety numbers are in <b>js/settings.js</b> in your GitHub repository. Edit it there and the app and alerts both use the new numbers. Changes you approve from the catch log apply on this phone right away.</div></div>`, 'settings');

  document.querySelectorAll('input[name=night]').forEach(r => r.onchange = () => { const q = store.prefs(); q.night = r.value; q.nightChosen = true; delete q.nightOverride; store.setPrefs(q); go('#/settings'); });
  document.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => setLang(b.dataset.lang));
  document.getElementById('simple').onchange = e => { const q = store.prefs(); q.simple = e.target.checked; store.setPrefs(q); go('#/settings'); };
  document.querySelectorAll('input[name=tsize]').forEach(r => r.onchange = () => { const q = store.prefs(); q.textSize = r.value; store.setPrefs(q); go('#/settings'); });
  document.querySelectorAll('input[name=theme]').forEach(r => r.onchange = () => { const q = store.prefs(); q.theme = r.value; store.setPrefs(q); go('#/settings'); });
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
