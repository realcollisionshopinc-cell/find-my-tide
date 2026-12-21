// App shell: routing, Home and the spot screens (day and night).
import { configure, loadShared, buildConditions } from './data.js';
import { rateAll, dayReport, pressureTrend, tideState, alertLevel, biteClass } from './score.js';
import { HOUR, esc, fmtTime, fmtHour, fmtRange, fmtDate, fmtAge, fmtDayShort, todayKey, addDays, dayKey, etTime, arrow, compass, compassWord, rng, mb2in, r0, fishText, miles, circMean } from './util.js';
import { moonSvg, dayAstro } from './astro.js';
import { fish, pill, wordClass, tag, banner, notice, nwsKind, biteBar, tabBar, loading, back } from './ui.js';
import { store, idbCache, applyOverrides } from './store.js';
import { SETTINGS } from './settings.js';
import { checkBar } from './checklist-data.js';

applyOverrides();
configure({ cache: idbCache });

export const app = { shared: null, sharedAt: 0, conds: new Map(), pending: new Map() };
const $app = () => document.getElementById('app');
const $tabs = () => document.getElementById('tabs');

export async function getShared(force = false) {
  if (!app.shared || force || Date.now() - app.sharedAt > 10 * 6e4) { app.shared = await loadShared(force); app.sharedAt = Date.now(); }
  return app.shared;
}
export async function getCond(spot, force = false) {
  const c = app.conds.get(spot.id);
  if (c && !force && Date.now() - c.built < 15 * 6e4 && c.spot.lat === spot.lat && c.spot.lon === spot.lon) { c.spot = spot; return c; }
  if (app.pending.has(spot.id) && !force) return app.pending.get(spot.id);
  const p = (async () => {
    const sh = await getShared(force);
    const cond = await buildConditions(spot, sh, { force });
    if (cond.hours.length) rateAll(cond);
    app.conds.set(spot.id, cond);
    return cond;
  })().finally(() => app.pending.delete(spot.id));
  app.pending.set(spot.id, p);
  return p;
}
export const findSpot = id => store.spots().find(s => s.id === id);

// ---------- night mode ----------
function sunNow() {
  const p = store.prefs();
  const s = findSpot(p.lastSpot) || store.spots()[0] || { lat: 25.76, lon: -80.19 };
  const k = todayKey(), d = dayAstro(k, s.lat, s.lon), now = Date.now();
  const dark = !(d.sunrise && d.sunset && now >= d.sunrise && now < d.sunset);
  // next sunrise or sunset, when automatic switching takes over again
  const nextEvent = now < d.sunrise ? d.sunrise : now < d.sunset ? d.sunset : dayAstro(addDays(k, 1), s.lat, s.lon).sunrise;
  return { dark, nextEvent };
}
export function nightActive() {
  const p = store.prefs();
  if (p.night === 'on') return true;
  if (p.night === 'off') return false;
  if (p.nightOverride && Date.now() < p.nightOverride.until) return p.nightOverride.v === 'on';
  return sunNow().dark;
}
// The Night/Day button: switches by hand until the next sunrise or sunset.
export function setNight(v) { const p = store.prefs(); p.nightOverride = { v, until: sunNow().nextEvent }; store.setPrefs(p); }
// Appearance: light, dark, or match the phone/computer. Night mode (red on black) wins when it is on.
export function darkActive() {
  const th = store.prefs().theme || 'light';
  return th === 'dark' || (th === 'system' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches);
}
export function applyTheme() {
  const n = nightActive(), d = !n && darkActive();
  document.body.classList.toggle('night', n);
  document.body.classList.toggle('dark', d);
  const ts = store.prefs().textSize;
  document.body.classList.toggle('text-l', ts === 'l');
  document.body.classList.toggle('text-xl', ts === 'xl');
  document.body.classList.toggle('simple', !!store.prefs().simple);
  applyBg(n);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', n ? '#000000' : d ? '#0e1621' : '#edf1f4');
}
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme());
// The background the user picked in Settings: a color, or a picture behind a light veil. Not in night mode.
let bgKey = '';
function applyBg(night) {
  const b = document.body, bg = store.prefs().bg;
  const key = night || !bg ? '' : JSON.stringify(bg) + (bg.kind === 'image' ? (localStorage.getItem('bgImage') || '').length : '');
  if (key === bgKey) return; bgKey = key;
  b.classList.remove('custombg', 'bgimg', 'bgdark');
  b.style.removeProperty('--bg'); b.style.removeProperty('--bgimg'); document.documentElement.style.removeProperty('background');
  if (night || !bg) return;
  if (bg.kind === 'color' && /^#[0-9a-f]{6}$/i.test(bg.color)) {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(bg.color.slice(i, i + 2), 16) / 255);
    b.style.setProperty('--bg', bg.color); document.documentElement.style.background = bg.color;
    b.classList.add('custombg');
    if (0.2126 * r + 0.7152 * g + 0.0722 * bl < 0.45) b.classList.add('bgdark');
  } else if (bg.kind === 'image') {
    const img = localStorage.getItem('bgImage');
    if (img) { b.style.setProperty('--bgimg', `url("${img}")`); b.classList.add('custombg', 'bgimg'); }
  }
}

// ---------- router ----------
const routes = [];
export function route(re, fn) { routes.push([re, fn]); }
let renderId = 0;
export const current = () => renderId;
async function render() {
  const id = ++renderId;
  applyTheme();
  const h = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) { try { await fn(...m.slice(1)); } catch (e) { if (id === renderId) $app().innerHTML = `<h1>Something went wrong</h1><div class="card">${esc(e.message)}</div><a class="btn" href="#/">Home</a>`; console.error(e); } return; }
  }
  location.hash = '#/';
}
export function show(html, tab) {
  $app().innerHTML = html;
  document.body.classList.toggle('homeview', /class="hmapwrap[" ]/.test(html)); // map-first layout (Home and Map)
  $tabs().innerHTML = tabBar(tab);
  pageHero();
  // keep the selected chip (spot or day) in view
  $app().querySelectorAll('.chips').forEach(row => { const on = row.querySelector('.chip.on'); if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - 16; });
}
// Every screen gets the same teal header as Home: the title (and the line under it) go in a teal box.
function pageHero() {
  const appEl = $app();
  if (appEl.querySelector('.hero')) return;
  const h1 = appEl.querySelector('h1');
  if (!h1) return;
  let box = h1;
  while (box.parentElement && box.parentElement !== appEl) box = box.parentElement;
  // If the title sits inside a bigger block (lists, forms), only its own row goes in the header.
  if (box !== h1 && box.querySelector('.card, form, .meter, .chips, table, ul, select, textarea, input')) box = h1.closest('.row') || h1;
  if (box === h1 || !box.parentElement || box.parentElement !== appEl && box.matches('.row')) { const w = document.createElement('div'); box.before(w); w.append(box); box = w; }
  const next = box.nextElementSibling;
  if (next && next.matches('.sm') && !next.matches('.card')) box.append(next);
  const prev = box.previousElementSibling;
  if (prev && prev.matches('a.back')) { prev.style.minHeight = '32px'; box.prepend(prev); }
  box.classList.add('hero', 'phero');
  box.insertAdjacentHTML('beforeend', '<svg class="hero-wave" viewBox="0 0 300 14" preserveAspectRatio="none" aria-hidden="true"><path d="M0 7 Q25 0 50 7 T100 7 T150 7 T200 7 T250 7 T300 7 V14 H0Z"/></svg>');
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-go]');
  if (t) { e.preventDefault(); location.hash = t.dataset.go; }
});
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
setInterval(() => { applyTheme(); }, 5 * 6e4);

// ---------- shared bits ----------
const towardOf = from => from == null ? null : (from + 180) % 360;
export function dataAgeLine(c) {
  const bits = [];
  if (c.fetchedAt?.forecast) bits.push(`Forecast fetched ${fmtAge(c.fetchedAt.forecast)}`);
  return bits.join(' · ');
}
function alertBanners(alerts, spotNames) {
  return alerts.map(a => {
    const lvl = alertLevel(a);
    const until = isNaN(a.ends) ? '' : ` until ${fmtHour(a.ends)} ${dayKey(a.ends) !== todayKey() ? fmtDate(a.ends).split(',')[0] : ''}`;
    const from = !isNaN(a.onset) && a.onset > Date.now() ? ` from ${fmtHour(a.onset)}` : '';
    return notice(nwsKind(a.event), `nws|${a.event}|${a.ends}`, lvl >= 2 ? 'warn' : 'info', /Thunder|Lightning|Marine Warning|Storm/i.test(a.event) ? 'bolt' : 'info',
      `<b>${esc(a.event)}</b>${esc(from + until)}.${spotNames ? ` ${esc(spotNames)}.` : ''} <span style="font-size:13px">(NWS)</span>`);
  }).join('');
}
// "Head in" warning: safe now, but DON'T GO weather (wind, gusts, waves, storms or a warning) within 12 hours.
function headInBanner(c) {
  const now = Date.now(), cur = c.rated?.find(r => r.t <= now && r.t + HOUR > now);
  if (!cur || cur.safety?.level === 2) return '';
  const bad = c.rated.find(r => r.t > now && r.t < now + 12 * HOUR && r.safety?.level === 2);
  if (!bad) return '';
  const day = dayKey(bad.t) !== todayKey() ? ` ${fmtDayShort(dayKey(bad.t)).split(' ')[0]}` : '';
  return notice('headin', `headin|${c.spot.id}|${bad.t}`, 'warn', 'bolt', `<b>Head in by ${esc(fmtHour(bad.t))}${esc(day)}.</b> DON'T GO from then: ${esc(bad.safety.why.map(w => w.msg).join(', '))}.`);
}
function stormBanner(c, key) {
  const hs = c.rated.filter(r => dayKey(r.t) === key && r.t + HOUR > Date.now() && r.h.stormChance >= 40);
  if (!hs.length) return '';
  return notice('storm', `storm|${c.spot.id}|${hs[0].t}`, 'warn', 'bolt', `<b>Storms possible from ${esc(fmtHour(hs[0].t))}.</b> ${hs[0].h.stormChance}% of forecasts show thunderstorms. Rating is lowered for those hours.`);
}

// ---------- HOME ----------
// Small line icons for the Home screen (stroke follows the text color).
const HI = {
  hook: '<path d="M15 4v9a5 5 0 0 1-10 0v-3l-2.5 2.5"/><circle cx="15" cy="3" r="1.6"/>',
  go: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  caution: '<path d="M12 3.5l9.5 17h-19z"/><path d="M12 10v5M12 17.8v.4"/>',
  nogo: '<circle cx="12" cy="12" r="9"/><path d="M5.7 5.7l12.6 12.6"/>',
  none: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  wind: '<path d="M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7"/>',
  wave: '<path d="M2 10c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 16c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  temp: '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  rain: '<path d="M7 15a4 4 0 0 1-.6-8A5.5 5.5 0 0 1 17 7.5a3.8 3.8 0 0 1 .5 7.5z"/><path d="M8 18l-1 2M12 18l-1 2M16 18l-1 2"/>',
  air: '<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"/><path d="M17 6h3M17 10h2"/>',
  gauge: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-5"/>',
  current: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  up: '<path d="M7 17L17 7M9 7h8v8"/>',
  down: '<path d="M7 7l10 10M17 9v8H9"/>',
  anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 11h8M5 14a7 7 0 0 0 14 0"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 8l3 2v8a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
  ramp: '<path d="M3 19h18M3 19l14-9h4v9"/><circle cx="7" cy="19" r="1.5"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  rules: '<path d="M7 3h8l4 4v14H7z"/><path d="M10 11h6M10 15h6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  map: '<path d="M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  fish: '<path d="M3 12c3-5 9-6 14-2l4-3v10l-4-3c-5 4-11 3-14-2z"/><circle cx="8" cy="11" r=".8"/>',
  pin: '<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  move: '<path d="M5 12h14M15 8l4 4-4 4M9 8l-4 4 4 4"/>',
  leaf: '<path d="M5 19C5 10 10 5 20 4c-1 10-6 15-15 15z"/><path d="M5 19l8-8"/>',
  line: '<path d="M3 17c4-8 8 2 12-6 2-4 4-4 6-4"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/>',
};
export const hi =(k, s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${HI[k]}</svg>`;
// Home, map first: the water temp map with a scored pin per spot on top; the spot list slides up over it.
export const scoreTxt = s => s == null ? '–' : Number.isInteger(s) ? String(s) : s.toFixed(1);
route(/^\/$/, async () => {
  const id = renderId;
  const all = store.spots(), hiddenIds = new Set(store.prefs().hiddenSpots || []);
  const spots = all.filter(s => !hiddenIds.has(s.id));
  const mapTop = `<div class="hmapwrap"><div id="hmap"></div>
    <div class="hmaptop"><label class="search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="q" type="search" placeholder="Find a spot" aria-label="Find a spot" autocomplete="off"></label>
      <a class="hmbtn" href="#/map" aria-label="Add spot">+</a><a class="hmbtn" href="#/settings" aria-label="Settings">${hi('gear', 20)}</a></div></div>`;
  show(mapTop + `<div class="hsheet"><div class="grab" aria-hidden="true"></div><div id="hsheet">${loading('Getting today\'s conditions for ' + spots.length + ' spots...')}</div></div>`, 'home');
  const { homeMap } = await import('./map.js');
  if (id !== renderId) return;
  const hm = homeMap(document.getElementById('hmap'), spots);
  const sheet = html => { const el = document.getElementById('hsheet'); if (el) el.innerHTML = html; };
  if (!all.length) { sheet(`<div class="card">No spots yet. Tap <b>+</b> on the map to add one.</div>`); return; }
  const conds = await Promise.all(spots.map(s => getCond(s).catch(e => ({ spot: s, hours: [], errors: [e.message] }))));
  if (id !== renderId) return;
  const k = todayKey();
  let items = conds.map(c => ({ c, rep: c.hours.length ? dayReport(c, k) : null }));
  // Ratings are for the period that matters now: day until sunset, then tonight.
  const sunAt = items.find(it => it.rep)?.rep.astro;
  const per = sunAt && Date.now() >= sunAt.sunset ? 'night' : 'day', other = per === 'day' ? 'night' : 'day';
  const byBest = (a, b) => (b.rep?.[per]?.score ?? -1) - (a.rep?.[per]?.score ?? -1) || (b.rep?.[other]?.score ?? -1) - (a.rep?.[other]?.score ?? -1);
  items.sort(byBest); // notices below look at the best spots first
  const pOf = rep => rep?.[per] || rep?.day;
  hm?.setPins(items.map(({ c, rep }) => ({ lat: c.spot.lat, lon: c.spot.lon, name: c.spot.name, href: `#/spot/${c.spot.id}`, label: scoreTxt(pOf(rep)?.score), cls: wordClass(pOf(rep)?.safety?.word) })));

  // notices: NWS alerts (grouped), hurricanes, storms, good news, offline
  let top = '';
  const sh = app.shared;
  if (sh?.nhc?.activeStorms?.length) top += notice('nhc', `nhc|${sh.nhc.activeStorms.map(s => s.name).join(',')}`, 'warn', 'storm', `<b>Active tropical system${sh.nhc.activeStorms.length > 1 ? 's' : ''}:</b> ${esc(sh.nhc.activeStorms.map(s => `${s.classification || ''} ${s.name}`.trim()).join(', '))}. <a href="https://www.nhc.noaa.gov/" target="_blank" rel="noopener">NHC</a>`);
  const byEvent = new Map();
  for (const { c } of items) for (const a of c.alerts || []) { const key = a.event + a.ends; if (!byEvent.has(key)) byEvent.set(key, { a, names: [] }); byEvent.get(key).names.push(c.spot.name); }
  top += [...byEvent.values()].map(({ a, names }) => alertBanners([a], names.join(', '))).join('');
  for (const { c } of items) {
    if (!c.rated) continue;
    const st = c.rated.find(r => dayKey(r.t) === k && r.t + HOUR > Date.now() && r.h.stormChance >= 40);
    if (st) { top += notice('storm', `storm|${c.spot.id}|${st.t}`, 'warn', 'bolt', `<b>Storms possible after ${esc(fmtHour(st.t))}</b> at ${esc(c.spot.name)}. Plan to be in before then.`); break; }
  }
  let good = null;
  for (const { c } of items) {
    if (!c.rated) continue;
    for (let n = 0; n < 7 && !good; n++) {
      const r = dayReport(c, addDays(k, n));
      for (const [p, label] of [[r.day, 'day'], [r.night, 'night']]) {
        if (!good && p && !p.outlook && p.score >= 4.5 && p.safety?.level === 0 && p.best && p.best.b > Date.now()) good = { c, n, label, p, key: addDays(k, n) };
      }
    }
  }
  if (good) top += notice('good', `good|${good.c.spot.id}|${good.key}|${good.label}`, 'info', 'bell', `<b>${esc(fishText(good.p.score))} ${good.label} ${good.n === 0 ? 'today' : good.n === 1 ? 'tomorrow' : esc(fmtDayShort(good.key).split(' ')[0])}</b> at ${esc(good.c.spot.name)}, ${esc(fmtRange(good.p.best.a, good.p.best.b))}.`);
  if (items.some(({ c }) => c.offlineCopy)) top += notice('offline', `offline|${k}`, 'info', 'wifi', 'Weak or no signal: showing the last saved data. Ages are shown on each screen.');
  const buoyAge = sh?.buoys?.fetched ? Date.now() - Date.parse(sh.buoys.fetched) : null;
  // The GitHub job is set to write these every 30 minutes, but GitHub often skips scheduled runs
  // for a few hours when it is busy. If none is newer than 8 hours, the job has likely stopped.
  const lastRun = Math.max(...[sh?.buoys?.fetched, sh?.zones?.fetched, sh?.nhc?.fetched].map(x => Date.parse(x || '') || 0));
  if (lastRun && Date.now() - lastRun > 8 * HOUR) top += notice('job', `job|${k}`, 'warn', 'info', `<b>The data update job has not run for over 8 hours.</b> Buoy readings, marine forecasts, hurricane news and phone alerts may be out of date. On GitHub, open your repository's <b>Actions</b> tab to see why it stopped. The forecasts on this screen are still live.`);
  else if (buoyAge != null && buoyAge > 3 * HOUR) top += notice('buoy', `buoy|${k}`, 'info', 'info', `Offshore buoy readings are ${esc(fmtAge(Date.parse(sh.buoys.fetched)))}, so they are not used. Showing live NOAA station readings where there is one, and the latest forecast everywhere else. (Buoys update when the GitHub job runs.)`);

  // One short line: the sun (next sunrise or sunset), the moon, and the air.
  const first = items.find(it => it.rep);
  let sunLine = '';
  if (first) {
    const a = first.rep.astro, now = Date.now(), nextRise = first.c.days?.[addDays(k, 1)]?.sunrise;
    const sun = now < a.sunrise ? ['Sunrise', a.sunrise] : now < a.sunset ? ['Sunset', a.sunset] : nextRise ? ['Sunrise', nextRise] : ['Sunset', a.sunset];
    const air = first.rep.ranges[per]?.air;
    sunLine = `<div class="hsun">${[`<span>${hi('sun', 15)}<span>${sun[0]}</span> <b>${esc(fmtTime(sun[1]))}</b></span>`,
      `<span><span class="hmoon">${moonSvg(a.moonPhase, 15)}</span><b>${Math.round(a.moonFraction * 100)}%</b></span>`,
      air?.[0] != null ? `<span>${hi('air', 15)}<b>${rng(air[0], air[1])}&deg;F</b></span>` : ''].join('')}</div>`;
  }

  // One short row per spot: score, name, the word and best time, wind and waves.
  const row = ({ c, rep }) => {
    const s = c.spot, href = `#/spot/${esc(s.id)}`, dn = `data-name="${esc(s.name.toLowerCase())}"`;
    if (!rep) return `<a class="srow hrow2" href="${href}" ${dn}><span class="ring NA">–</span><span class="sb"><b>${esc(s.name)}</b><span class="sl2">No data right now</span></span></a>`;
    const p = pOf(rep), R = rep.ranges[per] || rep.ranges.day, word = p?.safety?.word, cls = wordClass(word);
    const best = p?.best ? `<span>${per === 'night' ? 'Best tonight' : 'Best'}</span> <b>${esc(winText(p.best))}</b>` : '';
    const why = cls !== 'GO' && p?.safety?.why?.length ? `<span class="sl4 ${cls} hwhy">${esc(p.safety.why.join(', '))}</span>` : '';
    return `<a class="srow hrow2" href="${href}" ${dn}><span class="ring ${cls}">${scoreTxt(p?.score)}</span><span class="sb">
      <b class="hname">${esc(s.name)}</b><span class="sl2">${word ? `<b class="w ${cls}">${esc(word)}</b>` : ''}${best ? ' · ' + best : ''}</span>${why}</span>
      <span class="hrt">${R.wind?.[0] != null ? `<span>${hi('wind', 13)} ${rng(R.wind[0], R.wind[1])} mph</span>` : ''}${R.wave?.[0] != null ? `<span>${hi('wave', 13)} ${rng(R.wave[0], R.wave[1], R.wave[1] < 3 ? 1 : 0)} ft</span>` : ''}</span></a>`;
  };
  // Sorting, and an edit mode to move, hide and add back spots. The order and hidden list stay on this phone.
  const SORTS = [['best', 'Best first'], ['worst', 'Worst first'], ['safe', 'Safest first'], ['az', 'A to Z'], ['mine', 'My order']];
  const sorted = () => {
    const mode = store.prefs().homeSort || 'best', order = store.spots().map(s => s.id);
    const sc = it => it.rep?.[per]?.score ?? -1, lvl = it => it.rep?.[per]?.safety?.level ?? 3;
    const fn = { worst: (a, b) => -byBest(a, b), safe: (a, b) => lvl(a) - lvl(b) || byBest(a, b), az: (a, b) => a.c.spot.name.localeCompare(b.c.spot.name),
      mine: (a, b) => order.indexOf(a.c.spot.id) - order.indexOf(b.c.spot.id) }[mode] || byBest;
    return [...items].sort((a, b) => (!a.rep - !b.rep) || fn(a, b)); // spots with no data go last
  };
  const setPref = (k2, v) => { const p = store.prefs(); p[k2] = v; store.setPrefs(p); };
  const editRow = (it, i, n) => `<div class="srow erow" data-id="${esc(it.c.spot.id)}"><span class="sb"><span class="sl1"><b>${esc(it.c.spot.name)}</b></span><span class="sl2">${esc(it.c.spot.area || '')}</span></span>
    <span class="ebtns"><button class="ebtn" data-mv="-1" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>&#8593;</button><button class="ebtn" data-mv="1" aria-label="Move down" ${i === n - 1 ? 'disabled' : ''}>&#8595;</button><button class="ebtn hidebtn" data-hide>Hide</button></span></div>`;
  function draw() {
    const list = sorted(), mode = store.prefs().homeSort || 'best', hid = store.spots().filter(s => (store.prefs().hiddenSpots || []).includes(s.id));
    const head = `<div class="hshead"><h2>${per === 'night' ? 'Tonight' : 'Today'}</h2><a class="hweek" href="#/week">Week ${hi('chev', 14)}</a></div>${sunLine}`;
    const tools = `<div class="hometools"><label class="sortsel"><span>Sort</span><select id="sort">${SORTS.map(([v, l]) => `<option value="${v}" ${v === mode ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <button id="editList" class="btn ${homeEditing ? '' : 'ghost'} small">${homeEditing ? 'Done' : 'Edit list'}</button></div>`;
    const rows = list.length ? (homeEditing ? list.map((it, i) => editRow(it, i, list.length)) : list.map(row)).join('') : `<div class="srow"><span class="sb">All your spots are hidden. Tap <b>Edit list</b> to add them back.</span></div>`;
    const hiddenBox = homeEditing ? `<div class="card"><b>Hidden from Home</b>${hid.length ? hid.map(s => `<div class="row hrow"><span>${esc(s.name)}</span><button class="btn small" data-show="${esc(s.id)}">Add back</button></div>`).join('') : '<div class="sm">None. Tap Hide on a spot to take it off this screen. It stays saved on the map.</div>'}
      <a class="btn ghost" href="#/map" style="margin-top:10px">+ Add a new spot</a></div>`
      : hid.length ? `<div class="sm" style="text-align:center"><span>Hidden spots: ${hid.length}</span></div>` : '';
    sheet(head + top + checkBar() + tools + `<div id="cards" class="slist${homeEditing ? ' editing' : ''}">${rows}</div>` + hiddenBox);
    document.getElementById('sort').onchange = e => { setPref('homeSort', e.target.value); draw(); };
    document.getElementById('editList').onclick = () => { homeEditing = !homeEditing; draw(); };
    document.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => {
      // Moving a spot switches to "My order", starting from the order on screen.
      const ids = sorted().map(it => it.c.spot.id), sid = b.closest('[data-id]').dataset.id, i = ids.indexOf(sid), j = i + +b.dataset.mv;
      if (j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      const allS = store.spots();
      store.setSpots([...ids.map(x => allS.find(s => s.id === x)), ...allS.filter(s => !ids.includes(s.id))]);
      setPref('homeSort', 'mine'); draw();
    });
    document.querySelectorAll('[data-hide]').forEach(b => b.onclick = () => {
      const sid = b.closest('[data-id]').dataset.id;
      setPref('hiddenSpots', [...new Set([...(store.prefs().hiddenSpots || []), sid])]);
      items = items.filter(it => it.c.spot.id !== sid); draw();
      hm?.setPins(items.map(({ c, rep }) => ({ lat: c.spot.lat, lon: c.spot.lon, name: c.spot.name, href: `#/spot/${c.spot.id}`, label: scoreTxt(pOf(rep)?.score), cls: wordClass(pOf(rep)?.safety?.word) })));
    });
    document.querySelectorAll('[data-show]').forEach(b => b.onclick = () => {
      setPref('hiddenSpots', (store.prefs().hiddenSpots || []).filter(x => x !== b.dataset.show)); render(); // reload to get its forecast
    });
    filter();
  }
  // The search box sits on the map; it filters the list below.
  const filter = () => {
    const q = (document.getElementById('q')?.value || '').trim().toLowerCase();
    document.querySelectorAll('#cards > .srow').forEach(a => { a.style.display = !q || (a.dataset.name || a.textContent.toLowerCase()).includes(q) ? '' : 'none'; });
  };
  document.getElementById('q').addEventListener('input', filter);
  draw();
});
let homeEditing = false;

// ---------- SPOT (day + night) ----------
route(/^\/spot\/([^/]+)(?:\/(day|night))?(?:\/d\/(\d{4}-\d\d-\d\d))?$/, async (sid, mode, dkey) => {
  const id = renderId;
  const spot = findSpot(sid);
  if (!spot) { location.hash = '#/'; return; }
  const p = store.prefs(); p.lastSpot = sid; store.setPrefs(p);
  // Which report to show (tonight or the day) follows the sun; the colors follow the Night mode setting only.
  const night = mode ? mode === 'night' : sunNow().dark;
  show(`<h1>${esc(spot.name)}</h1>` + loading('Loading conditions...'), 'home');
  const c = await getCond(spot);
  if (id !== renderId) return;
  if (!c.hours.length) { show(`${back('#/')}<h1>${esc(spot.name)}</h1><div class="card">No forecast data right now. ${esc(c.errors.join('; '))}</div>`, 'home'); return; }
  const key = dkey || (night && Date.now() < (c.days[todayKey()]?.sunrise || 0) ? addDays(todayKey(), -1) : todayKey());
  const rep = dayReport(c, key);
  show(night ? nightHtml(c, rep, key) : dayHtml(c, rep, key), 'home');
  document.getElementById('nightBtn')?.addEventListener('click', () => { if (store.prefs().night === 'auto') setNight(night ? 'off' : 'on'); location.hash = `#/spot/${sid}/${night ? 'day' : 'night'}${dkey ? '/d/' + dkey : ''}`; });
});

// GO / CAUTION / DON'T GO like a Home row, with the bite bar in the same card.
function wordBlock(p, summary, sid, period, bite = '') {
  if (!p) return '';
  const w = p.safety?.word, cls = wordClass(w), icon = { GO: 'go', CAUTION: 'caution', NOGO: 'nogo' }[cls] || 'none';
  const why = p.safety?.why?.length ? `<span class="sl4 ${cls}">${p.safety.from ? `${esc(winText({ a: p.safety.from, b: p.safety.to }))}: ` : ''}${esc(p.safety.why.join(', '))}</span>` : '';
  return `<div class="slist vcard"><a class="srow" href="#/spot/${esc(sid)}/why/${period}"><span class="ring big ${cls}" aria-label="${esc(fishText(p.score ?? 0))}">${scoreTxt(p.score)}</span><span class="sb">
    <span class="sl1"><b class="vw w ${cls}">${hi(icon, 22)} ${esc(w || 'No safety data')}</b>${p.score != null ? fish(p.score, 17) : ''}</span>
    <span class="sl2">${esc(summary)}</span>${why}</span></a>${bite}</div>`;
}
function biteBlock(hrs, sid, best, ticks) {
  return `<div class="vbite"><div class="sl1"><span class="sm">Bite by the hour</span>${best ? `<b class="vbest">Best ${esc(winText(best))}</b>` : ''}</div>${biteBar(hrs, true, r => `/spot/${sid}/hour/${r.t}`)}
    <div class="ticks">${ticks.map(x => `<span>${x}</span>`).join('')}</div></div>`;
}
// "4 - 7 AM", or "Wed 4 - 7 AM" when the window falls on another day
export function winText(w) { const pre = dayKey(w.a) !== todayKey() ? fmtDayShort(dayKey(w.a)).split(' ')[0] + ' ' : ''; return pre + fmtRange(w.a, w.b); }
function periodCard(label, p, sid, period) {
  if (!p) return `<div class="card"><b>${label}</b><div class="sm">No data</div></div>`;
  const slow = p.slow.map(s => `<div class="slowt">&#9660; Slow: <b>${esc(winText(s))}</b>${s.why.length ? ` <b class="adv">(${esc(s.why.join(', '))})</b>` : ''}</div>`).join('');
  return `<a class="card tap" href="#/spot/${esc(sid)}/why/${period}" style="display:flex;flex-direction:column;gap:6px">
    <div class="row" style="font-size:15px;font-weight:700"><span>${label}</span><span>${esc(fishText(p.score))}</span></div>${fish(p.score)}
    ${p.best ? `<div class="best">&#9650; Best: <b>${esc(winText(p.best))}</b>${p.best.why.length ? ` <span class="sm adv">(${esc(p.best.why.join(', '))})</span>` : ''}</div>` : ''}${slow}
    <div class="sm adv">Confidence: ${esc(p.confidence.level)} · tap to see why</div></a>`;
}
// Weather: one list, a row per item (icon, name, short line, number on the right).
function wrow(href, icon, label, lab, big, subs, extra = '', cls = '') {
  const el = href ? 'a' : 'div';
  return `<${el} class="srow wrow${cls}"${href ? ` href="${href}"` : ''}><span class="sic wic">${hi(icon, 21)}</span><span class="sb">
    <span class="sl1"><span class="wl">${label}${tag(lab)}</span><b class="wv">${big}</b></span>${subs.filter(Boolean).map(s => `<span class="sl2">${s}</span>`).join('')}${extra}</span></${el}>`;
}
function tile(href, label, big, sub, lab, extra = '', cls = '') {
  const ic = { Wind: 'wind', Waves: 'wave', Current: 'current' }[label];
  return wrow(href, ic, label, lab, big, [sub], extra, cls);
}
function nowLine(o, text) {
  if (!o) return '';
  return `<span class="sl2 adv wnow">Now: ${text} <span class="tag measured">measured</span> · ${esc(o.name)}, ${Math.round(o.dist)} mi, ${esc(fmtAge(o.t))}</span>`;
}
function rangeTiles(c, R, sid, night) {
  const H = f => `#/spot/${esc(sid)}/hours/${f}${night ? '/night' : ''}`;
  const now = c.now || {};
  const out = [];
  out.push(tile(H('wind'), 'Wind', `${arrow(towardOf(R.wdir))} ${rng(R.wind[0], R.wind[1])} mph`, `From the ${esc(compassWord(R.wdir))}${R.gust != null ? `, gusts to ${Math.round(R.gust)}` : ''}`, 'forecast',
    nowLine(now.wind, `${Math.round(now.wind?.wspd)} mph ${esc(compass(now.wind?.wdir))}${now.wind?.gst != null ? `, gusts ${Math.round(now.wind.gst)}` : ''}`)));
  const chopTxt = R.chop != null ? (R.chop < 1 ? 'Small chop' : R.chop < 2 ? `Chop to ${R.chop.toFixed(1)} ft` : `Choppy, to ${R.chop.toFixed(1)} ft`) : '';
  const swTxt = R.swell[1] != null && R.swell[1] >= 0.5 ? `Swell ${rng(R.swell[0], R.swell[1], R.swell[1] < 3 ? 1 : 0)} ft${R.swellPer ? ` @ ${Math.round(R.swellPer)}s` : ''} ${esc(compass(R.swellDir))}` : '';
  out.push(tile(H('wave'), 'Waves', R.wave[0] != null ? `${rng(R.wave[0], R.wave[1], R.wave[1] < 3 ? 1 : 0)} ft` : '--', [chopTxt, swTxt].filter(Boolean).join(' · ') || 'No wave forecast', 'forecast',
    nowLine(now.wave, `${now.wave?.wvht} ft${now.wave?.dpd ? ` @ ${now.wave.dpd}s` : ''}`)));
  const ph = c.hours.filter(h => h.t >= (night ? etTime(todayKey(), 19) : etTime(todayKey(), 5)) && h.t < etTime(addDays(todayKey(), 1), night ? 5 : 0) && h.curType);
  const fl = ph.filter(h => h.curType === 'flood'), eb = ph.filter(h => h.curType === 'ebb');
  const curSub = ph.length ? `Floods toward ${esc(compass(circMean(fl.map(h => h.curDir))))}, ebbs toward ${esc(compass(circMean(eb.map(h => h.curDir))))}` : R.curDir != null ? `Heading ${esc(compassWord(R.curDir))}` : 'No current data';
  out.push(tile(H('current'), 'Current', R.cur[0] != null ? `${ph.length ? '&#8645;' : arrow(R.curDir)} ${rng(R.cur[0], R.cur[1], 1)} mph` : '--', curSub, c.current?.src?.label, '', ' adv'));
  return out;
}
function sunTile(a) { return wrow('', 'sun', 'Sun', '', esc(fmtTime(a.sunrise)), [`Sets ${esc(fmtTime(a.sunset))}`]); }
function waterTile(c, sid) {
  const n = c.now?.wtmp?.near ? c.now.wtmp : null;
  const big = n ? `${Math.round(n.wtmp)}&deg;F` : c.sst ? `${Math.round(c.sst.f)}&deg;F` : c.hours.find(h => h.sstModel != null) ? `${Math.round(c.hours.find(h => h.t >= Date.now() && h.sstModel != null)?.sstModel)}&deg;F` : '--';
  const lab = n || c.sst ? 'measured' : 'estimate';
  const sub = n ? `${esc(n.name)}, ${esc(fmtAge(n.t))}` : c.sst ? `Satellite, ${esc(fmtAge(c.sst.t))}` : 'Ocean model';
  const b = c.breaks?.nearest;
  const br = b ? `${b.delta.toFixed(0)}&deg;F break ${Math.max(1, Math.round(b.dist))} mi ${esc(b.dir)}` : c.breaks?.none ? `No break within ${c.breaks.radiusMi} mi` : '';
  return wrow('#/temp', 'temp', 'Water', lab, big, [sub, br, c.water ? esc(c.water.word) : '']);
}
function presTile(c, sid) {
  const t = pressureTrend(c);
  if (!t) return '';
  const ar = t.word === 'falling' ? '&#8600;' : t.word === 'rising' ? '&#8599;' : '&#8594;';
  return wrow(`#/spot/${esc(sid)}/hours/pres`, 'gauge', 'Pressure', 'forecast', `${mb2in(t.mb).toFixed(2)} in`, [`${ar} ${t.word[0].toUpperCase() + t.word.slice(1)} (${t.d3 > 0 ? '+' : ''}${t.d3.toFixed(1)} mb in 3 hrs)`], '', ' adv');
}
function airTile(R, night) {
  if (R.air?.[0] == null) return '';
  const sub = R.air[1] - R.air[0] < 2 ? `About the same all ${night ? 'night' : 'day'}` : night ? `Coldest around ${esc(fmtHour(R.airLoAt))}` : `Warmest around ${esc(fmtHour(R.airHiAt))}`;
  return wrow('', 'air', 'Air', 'forecast', `${rng(R.air[0], R.air[1])}&deg;F`, [sub, R.feels?.[0] != null ? `Feels like ${rng(R.feels[0], R.feels[1])}&deg;F` : '']);
}
function rainTile(R, sid, night) {
  const st = R.storm != null && R.storm >= 40 ? `Storms possible (${R.storm}%)` : R.storm ? `Storm risk low (${R.storm}%)` : 'No storms in forecast';
  return wrow(`#/spot/${esc(sid)}/hours/rain${night ? '/night' : ''}`, 'rain', 'Rain', 'forecast', R.rain != null ? Math.round(R.rain) + '%' : '--', [esc(st)]);
}
function moonCard(c, key) {
  const a = c.days[key];
  const next = [];
  for (let n = 1; n <= 7; n++) { const d = c.days[addDays(key, n)] || dayAstro(addDays(key, n), c.spot.lat, c.spot.lon); next.push(`<div>${moonSvg(d.moonPhase, 30)}${esc(fmtDayShort(d.key).split(' ')[0])}</div>`); }
  return `<div class="card moon"><div style="display:flex;align-items:center;gap:12px">${moonSvg(a.moonPhase, 56)}<div><div class="sm" style="font-weight:700">MOON</div><div style="font-size:18px;font-weight:700">${esc(a.moonName)}</div>
    <div class="sm">${Math.round(a.moonFraction * 100)}% lit · Rises ${esc(fmtTime(a.moonrise))} · Sets ${esc(fmtTime(a.moonset))}</div></div></div><div class="moons adv">${next.join('')}</div></div>`;
}
function tideGraph(c, key, a, b) {
  const hs = c.hours.filter(h => h.t >= a && h.t <= b && h.tide != null);
  if (hs.length < 4) return '';
  const lo = Math.min(...hs.map(h => h.tide)), hi = Math.max(...hs.map(h => h.tide));
  const W = 320, Hh = 70, x = t => ((t - a) / (b - a)) * W, y = v => Hh - 6 - ((v - lo) / ((hi - lo) || 1)) * (Hh - 12);
  const path = hs.map((h, i) => `${i ? 'L' : 'M'}${x(h.t).toFixed(1)},${y(h.tide).toFixed(1)}`).join('');
  const now = Date.now();
  const nowX = now >= a && now <= b ? `<line x1="${x(now)}" x2="${x(now)}" y1="0" y2="${Hh}" stroke="currentColor" stroke-dasharray="3 3" opacity=".6"/>` : '';
  return `<svg viewBox="0 0 ${W} ${Hh}" width="100%" height="${Hh}" role="img" aria-label="Tide graph" style="color:var(--teal);margin-top:6px"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2.5"/>${nowX}</svg>`;
}
function tideCard(c, events, key, sid, a, b, title) {
  const ts = c.tide ? tideState(c.tide.events, Date.now()) : null;
  const est = c.tide?.modeled;
  const list = events.map(e => `<div>${e.type === 'High' ? '&#8593;' : '&#8595;'} <b>${e.type}</b> ${esc(fmtTime(e.t))} <span class="sm">${e.h.toFixed(1)} ft</span></div>`).join('');
  const state = ts && Date.now() >= a && Date.now() <= b ? `${ts.rising ? 'Rising' : 'Falling'} now${ts.slack ? ' (near slack)' : ''}` : '';
  return `<a class="card tap" href="#/spot/${esc(sid)}/hours/tide"><div class="lbl" style="margin-bottom:6px">${title}${tag(c.tide?.src?.label)}</div>
    ${c.tide ? `<div class="tides">${list || '<div class="sm">No highs or lows in this period</div>'}</div>${tideGraph(c, key, a, b)}<div class="sm" style="margin-top:6px">${esc(state)}${state ? ' · ' : ''}${esc(est ? 'Modeled at the spot (estimate)' : (c.tide.src.name.split(',').slice(1).join(',').trim() + ', ' + miles(c.tide.src.dist)))}</div>` : '<div class="sm">No good tide data for this spot.</div>'}</a>`;
}
function dayHtml(c, rep, key) {
  const s = c.spot, sid = s.id, R = rep.ranges.day, a = rep.astro;
  const hrs = c.rated.filter(r => dayKey(r.t) === key);
  const isToday = key === todayKey();
  return `${back('#/', 'Home')}<div><div class="row"><h1>${esc(s.name)}</h1><button id="nightBtn" class="btn ghost small" style="min-height:44px">Tonight</button></div>
    <div class="sm">${esc(fmtDate(etTime(key, 12)))}${isToday ? '' : ` · <a href="#/spot/${esc(sid)}">Back to today</a>`} · ${esc(dataAgeLine(c))}</div></div>
    ${c.offlineCopy ? notice('offline', `offline|${todayKey()}|spot`, 'info', 'wifi', `No signal: showing data saved ${esc(fmtAge(c.fetchedAt.forecast))}.`) : ''}
    ${wordBlock(rep.day, rep.summary, sid, 'day', biteBlock(hrs, sid, rep.day?.best, ['12a', '6a', '12p', '6p', '11p']))}
    ${alertBanners((c.alerts || []).filter(al => isNaN(al.ends) || al.ends > etTime(key, 0)))}${isToday ? headInBanner(c) + stormBanner(c, key) : ''}
    ${periodCard('DAY', rep.day, sid, 'day')}${periodCard('NIGHT', rep.night, sid, 'night')}
    <div class="lbl">${isToday ? "Today's" : 'The day\'s'} range (lowest to highest), 5 AM - 7 PM</div>
    <div class="slist wlist">${rangeTiles(c, R, sid, false).join('')}${rainTile(R, sid, false)}${airTile(R, false)}${waterTile(c, sid)}${sunTile(a)}${presTile(c, sid)}</div>
    ${moonCard(c, key)}
    ${tideCard(c, rep.tides, key, sid, etTime(key, 0), etTime(addDays(key, 1), 0), 'All tides today')}
    <div class="btns"><a class="btn go" href="#/log/new/${esc(sid)}">+ Log</a><a class="btn ghost" href="#/spot/${esc(sid)}/rules">Rules</a><a class="btn" href="#/spot/${esc(sid)}/details">Details</a></div>
    ${sourcesCard(c)}
    ${c.notes.length ? `<div class="sm adv">${c.notes.map(esc).join('<br>')}</div>` : ''}`;
}
// For each value: the nearest source used, how far away, how old, and whether it is measured or forecast.
function sourcesCard(c) {
  const mi = d => d == null ? '' : d < 0.5 ? 'at the spot' : `${d < 10 ? d.toFixed(1) : Math.round(d)} mi away`;
  const now = (o, what) => o ? `${tag('measured')} ${esc(o.name)}, ${mi(o.dist)}, ${esc(fmtAge(o.t))}` : `${tag('forecast')} no ${what} reading within ${SETTINGS.data.measuredMaxMiles} mi, so the forecast at the spot is used`;
  const rows = [
    ['Area', `${esc(c.spot.area || '')}${c.zones?.length ? ` · NWS marine zone ${esc(c.zones.map(z => `${z.id} (${z.name})`).join(', '))}` : ''}`],
    ['Wind now', now(c.now?.wind, 'wind')],
    ['Waves now', now(c.now?.wave, 'wave')],
    // a gauge within 8 mi wins; otherwise the satellite reading at the spot itself beats a far-away harbor gauge
    ['Water temp', c.now?.wtmp?.near ? now(c.now.wtmp, 'water temp') : c.sst ? `${tag('measured')} ${esc(c.sst.name)} at the spot, ${esc(fmtAge(c.sst.t))}` : c.now?.wtmp ? now(c.now.wtmp, 'water temp') : `${tag('forecast')} ocean model at the spot`],
    ['Pressure', now(c.now?.pres, 'pressure')],
    ['Tides', c.tide ? `${tag(c.tide.src.label)} ${esc(c.tide.src.name)}${c.tide.src.dist != null ? `, ${mi(c.tide.src.dist)}` : ''}` : 'No tide data'],
    ['Current', c.current ? `${tag(c.current.src.label)} ${esc(c.current.src.name)}${c.current.src.dist != null ? `, ${mi(c.current.src.dist)}` : ''}` : '--'],
    ['Forecast', `${tag('forecast')} ${esc(c.sources?.wind?.name || '')} at the spot; waves: ${esc(c.sources?.wave?.name || '')}`],
    ['Clarity', c.water ? `${tag('measured')} ${esc(c.water.word)}, satellite view ${esc(fmtAge(c.water.t))}` : '--'],
  ];
  return `<div class="card adv"><div class="lbl" style="margin-bottom:6px">Where this data comes from</div>
    <table class="t src">${rows.map(([k, v]) => `<tr><td style="white-space:nowrap;font-weight:600">${k}</td><td>${v}</td></tr>`).join('')}</table>
    <div class="sm" style="margin-top:6px">Measured readings are used when a station within ${SETTINGS.data.measuredMaxMiles} mi has a fresh one. Otherwise the forecast for this exact spot is shown.</div></div>`;
}
function nightHtml(c, rep, key) {
  const s = c.spot, sid = s.id, R = rep.ranges.night, p = rep.night;
  const a = c.days[key], b = c.days[addDays(key, 1)] || dayAstro(addDays(key, 1), s.lat, s.lon);
  const hrs = c.rated.filter(r => r.t + HOUR > etTime(key, 17) && r.t < etTime(addDays(key, 1), 5) + HOUR);
  const slow = p?.slow?.[0];
  return `${back('#/', 'Home')}<div><div class="row"><h1>${esc(s.name)} · Night</h1><button id="nightBtn" class="btn ghost small" style="min-height:44px">Daytime</button></div>
    <div class="sm">${esc(fmtDate(etTime(key, 12)))} night · Sunset ${esc(fmtTime(a.sunset))}, sunrise ${esc(fmtTime(b.sunrise))}</div></div>
    ${wordBlock(p, rep.nightSummary, sid, 'night', biteBlock(hrs, sid, p?.best, ['5p', '9p', '1a', '5a']))}
    ${alertBanners(c.alerts || [])}${headInBanner(c)}
    ${periodCard('NIGHT', p, sid, 'night')}
    <div class="slist wlist">${rangeTiles(c, R, sid, true).join('')}${rainTile(R, sid, true)}${airTile(R, true)}</div>
    ${moonCard(c, key)}
    ${tideCard(c, rep.nightTides, key, sid, etTime(key, 19), etTime(addDays(key, 1), 5), 'Tides tonight')}
    <div class="btns"><a class="btn go" href="#/log/new/${esc(sid)}">+ Log</a><a class="btn ghost" href="#/spot/${esc(sid)}/rules">Rules</a><a class="btn" href="#/spot/${esc(sid)}/details">Details</a></div>`;
}

export function start() { render(); }
// Go to a screen, re-drawing it even if it is already open.
export function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
