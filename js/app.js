// App shell: routing, Home and the spot screens (day and night).
import { configure, loadShared, buildConditions } from './data.js';
import { rateAll, dayReport, pressureTrend, tideState, alertLevel, biteClass } from './score.js';
import { HOUR, esc, fmtTime, fmtHour, fmtRange, fmtDate, fmtAge, fmtDayShort, todayKey, addDays, dayKey, etTime, arrow, compass, compassWord, rng, mb2in, r0, fishText, miles, circMean } from './util.js';
import { moonSvg, dayAstro } from './astro.js';
import { fish, pill, wordClass, tag, banner, biteBar, tabBar, loading, back } from './ui.js';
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
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', n ? '#000000' : d ? '#0e1621' : '#f2f5f6');
}
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme());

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
  $tabs().innerHTML = tabBar(tab);
  // keep the selected chip (spot or day) in view
  $app().querySelectorAll('.chips').forEach(row => { const on = row.querySelector('.chip.on'); if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - 16; });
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
    return banner(lvl >= 2 ? 'warn' : 'info', /Thunder|Lightning|Marine Warning|Storm/i.test(a.event) ? 'bolt' : 'info',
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
  return banner('warn', 'bolt', `<b>Head in by ${esc(fmtHour(bad.t))}${esc(day)}.</b> DON'T GO from then: ${esc(bad.safety.why.map(w => w.msg).join(', '))}.`);
}
function stormBanner(c, key) {
  const hs = c.rated.filter(r => dayKey(r.t) === key && r.t + HOUR > Date.now() && r.h.stormChance >= 40);
  if (!hs.length) return '';
  return banner('warn', 'bolt', `<b>Storms possible from ${esc(fmtHour(hs[0].t))}.</b> ${hs[0].h.stormChance}% of forecasts show thunderstorms. Rating is lowered for those hours.`);
}

// ---------- HOME ----------
route(/^\/$/, async () => {
  const id = renderId;
  const spots = store.spots();
  const head = `<div class="row"><div><h1>My spots</h1><div class="sm">Today, ${esc(fmtDate(Date.now()))}</div></div>
    <div style="display:flex;gap:8px"><a href="#/settings" class="btn ghost small" aria-label="Settings">&#9881;</a><a href="#/map" class="btn small">+ Add spot</a></div></div>
    <label class="search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="q" type="search" placeholder="Find a spot" aria-label="Find a spot" autocomplete="off"></label>` + checkBar();
  show(head + loading('Getting today\'s conditions for ' + spots.length + ' spots...'), 'home');
  if (!spots.length) { show(head + `<div class="card">No spots yet. Tap <b>+ Add spot</b> to add one from the map.</div>`, 'home'); return; }
  const conds = await Promise.all(spots.map(s => getCond(s).catch(e => ({ spot: s, hours: [], errors: [e.message] }))));
  if (id !== renderId) return;
  const k = todayKey();
  const items = conds.map(c => ({ c, rep: c.hours.length ? dayReport(c, k) : null }));
  // Sort by the period that matters now: day until sunset, then tonight.
  const sunAt = items.find(it => it.rep)?.rep.astro;
  const per = sunAt && Date.now() >= sunAt.sunset ? 'night' : 'day', other = per === 'day' ? 'night' : 'day';
  items.sort((a, b) => (b.rep?.[per]?.score ?? -1) - (a.rep?.[per]?.score ?? -1) || (b.rep?.[other]?.score ?? -1) - (a.rep?.[other]?.score ?? -1));

  // banners: NWS alerts (grouped), hurricanes, storms, good news, offline
  let top = '';
  const sh = app.shared;
  if (sh?.nhc?.activeStorms?.length) top += banner('warn', 'storm', `<b>Active tropical system${sh.nhc.activeStorms.length > 1 ? 's' : ''}:</b> ${esc(sh.nhc.activeStorms.map(s => `${s.classification || ''} ${s.name}`.trim()).join(', '))}. <a href="https://www.nhc.noaa.gov/" target="_blank" rel="noopener">NHC</a>`);
  const byEvent = new Map();
  for (const { c } of items) for (const a of c.alerts || []) { const key = a.event + a.ends; if (!byEvent.has(key)) byEvent.set(key, { a, names: [] }); byEvent.get(key).names.push(c.spot.name); }
  top += [...byEvent.values()].map(({ a, names }) => alertBanners([a], names.join(', '))).join('');
  for (const { c } of items) {
    if (!c.rated) continue;
    const st = c.rated.find(r => dayKey(r.t) === k && r.t + HOUR > Date.now() && r.h.stormChance >= 40);
    if (st) { top += banner('warn', 'bolt', `<b>Storms possible after ${esc(fmtHour(st.t))}</b> at ${esc(c.spot.name)}. Plan to be in before then.`); break; }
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
  if (good) top += banner('info', 'bell', `<b>${esc(fishText(good.p.score))} ${good.label} ${good.n === 0 ? 'today' : good.n === 1 ? 'tomorrow' : esc(fmtDayShort(good.key).split(' ')[0])}</b> at ${esc(good.c.spot.name)}, ${esc(fmtRange(good.p.best.a, good.p.best.b))}.`);
  if (items.some(({ c }) => c.offlineCopy)) top += banner('info', 'wifi', 'Weak or no signal: showing the last saved data. Ages are shown on each screen.');
  const buoyAge = sh?.buoys?.fetched ? Date.now() - Date.parse(sh.buoys.fetched) : null;
  // The GitHub job is set to write these every 30 minutes, but GitHub often skips scheduled runs
  // for a few hours when it is busy. If none is newer than 8 hours, the job has likely stopped.
  const lastRun = Math.max(...[sh?.buoys?.fetched, sh?.zones?.fetched, sh?.nhc?.fetched].map(x => Date.parse(x || '') || 0));
  if (lastRun && Date.now() - lastRun > 8 * HOUR) top += banner('warn', 'info', `<b>The data update job has not run for over 8 hours.</b> Buoy readings, marine forecasts, hurricane news and phone alerts may be out of date. On GitHub, open your repository's <b>Actions</b> tab to see why it stopped. The forecasts on this screen are still live.`);
  else if (buoyAge != null && buoyAge > 3 * HOUR) top += banner('info', 'info', `Offshore buoy readings are ${esc(fmtAge(Date.parse(sh.buoys.fetched)))}, so they are not used. Showing live NOAA station readings where there is one, and the latest forecast everywhere else. (Buoys update when the GitHub job runs.)`);

  // Best spot for the day and for tonight, each with its best hours
  const bestOf = p => items.filter(it => it.rep?.[p]?.best && it.rep[p].safety?.level !== 2 && !(p === 'day' && it.rep.day.best.b < Date.now()))
    .sort((a, b) => b.rep[p].score - a.rep[p].score)[0];
  const bd = bestOf('day'), bn = bestOf('night');
  const bestRow = (label, it, p) => it ? `<div class="bestrow"><span class="lbl">${label}</span><span><b>${esc(it.c.spot.name)}</b>, ${esc(winText(it.rep[p].best))} <span class="sm">(${esc(fishText(it.rep[p].score))})</span></span></div>` : '';
  const bestLine = bd || bn ? `<div class="card bestcard">${bestRow('Best day', bd, 'day')}${bestRow('Best tonight', bn, 'night')}</div>` : '';

  const card = ({ c, rep }) => {
    const s = c.spot;
    if (!rep) return `<a class="card tap" href="#/spot/${esc(s.id)}"><div class="row"><div><b>${esc(s.name)}</b><div class="sm">${esc(s.area || '')}</div></div></div><div class="sm">No data right now: ${esc((c.errors || []).join('; '))}</div></a>`;
    const d = rep.day, n = rep.night, word = d?.safety?.word;
    return `<a class="card tap" href="#/spot/${esc(s.id)}" data-name="${esc(s.name.toLowerCase())}" style="display:flex;flex-direction:column;gap:6px">
      <div class="row"><div><div style="font-size:17px;font-weight:700">${esc(s.name)}</div><div class="sm">${esc(s.area || '')}</div></div>${pill(word)}</div>
      <div class="row" style="align-items:flex-start">
        <div class="per${per === 'night' && d?.best?.b < Date.now() ? ' past' : ''}"><div class="sm">Day</div>${fish(d?.score ?? 0, 22)}<div class="bt">Best <b>${d?.best ? esc(winText(d.best)) : '--'}</b></div></div>
        <div class="per"><div class="sm">Night</div>${fish(n?.score ?? 0, 22)}<div class="bt">Best <b>${n?.best ? esc(winText(n.best)) : '--'}</b></div></div></div>
      ${rep.ranges.day.rain != null ? `<div class="sm">Rain ${Math.round(rep.ranges.day.rain)}%</div>` : ''}
      ${d?.safety?.from ? `<div class="sm">${esc(d.safety.word)} ${esc(winText({ a: d.safety.from, b: d.safety.to }))}: ${esc(d.safety.why.join(', '))}</div>` : ''}</a>`;
  };
  show(head + top + bestLine + `<div id="cards" style="display:flex;flex-direction:column;gap:12px">${items.map(card).join('')}</div>`, 'home');
  document.getElementById('q').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    document.querySelectorAll('#cards > a').forEach(a => { a.style.display = !q || (a.dataset.name || '').includes(q) ? '' : 'none'; });
  });
});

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
  const h1 = $app().querySelector('h1');
  if (h1) (h1.closest('.row') || h1).insertAdjacentHTML('afterend', checkBar());
  document.getElementById('nightBtn')?.addEventListener('click', () => { if (store.prefs().night === 'auto') setNight(night ? 'off' : 'on'); location.hash = `#/spot/${sid}/${night ? 'day' : 'night'}${dkey ? '/d/' + dkey : ''}`; });
});

function wordBlock(p, summary, sid, period) {
  if (!p) return '';
  const w = p.safety?.word;
  return `<a class="tap word ${wordClass(w)}" href="#/spot/${esc(sid)}/why/${period}"><b>${esc(w || 'No safety data')}</b><div style="font-size:16px">${esc(summary)}</div>${p.safety?.why?.length ? `<div class="why">${p.safety.from ? `${esc(w)} ${esc(winText({ a: p.safety.from, b: p.safety.to }))}: ` : ''}${esc(p.safety.why.join(', '))}</div>` : ''}</a>`;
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
function tile(href, label, big, sub, lab, extra = '', cls = '') {
  return `<a class="card tap${cls}" href="${href}"><div class="sm">${label}${tag(lab)}</div><div class="big">${big}</div><div class="sm">${sub}</div>${extra}</a>`;
}
function nowLine(o, text) {
  if (!o) return '';
  return `<div class="sm adv" style="margin-top:4px;border-top:1px solid var(--line);padding-top:4px">Now: ${text} <span class="tag measured">measured</span><br>${esc(o.name)}, ${Math.round(o.dist)} mi, ${esc(fmtAge(o.t))}</div>`;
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
function sunTile(a) { return `<div class="card"><div class="sm">Sun</div><div class="big">${esc(fmtTime(a.sunrise))}</div><div class="sm">Sets ${esc(fmtTime(a.sunset))}</div></div>`; }
function waterTile(c, sid) {
  const n = c.now?.wtmp?.near ? c.now.wtmp : null;
  const big = n ? `${Math.round(n.wtmp)}&deg;F` : c.sst ? `${Math.round(c.sst.f)}&deg;F` : c.hours.find(h => h.sstModel != null) ? `${Math.round(c.hours.find(h => h.t >= Date.now() && h.sstModel != null)?.sstModel)}&deg;F` : '--';
  const lab = n || c.sst ? 'measured' : 'estimate';
  const sub = n ? `${esc(n.name)}, ${esc(fmtAge(n.t))}` : c.sst ? `Satellite, ${esc(fmtAge(c.sst.t))}` : 'Ocean model';
  const b = c.breaks?.nearest;
  const br = b ? `${b.delta.toFixed(0)}&deg;F break ${Math.max(1, Math.round(b.dist))} mi ${esc(b.dir)}` : c.breaks?.none ? `No break within ${c.breaks.radiusMi} mi` : '';
  return `<a class="card tap" href="#/temp"><div class="sm">Water${tag(lab)}</div><div class="big">${big}</div><div class="sm">${sub}</div>${br ? `<div class="sm">${br}</div>` : ''}${c.water ? `<div class="sm">${esc(c.water.word)}</div>` : ''}</a>`;
}
function presTile(c, sid) {
  const t = pressureTrend(c);
  if (!t) return '';
  const ar = t.word === 'falling' ? '&#8600;' : t.word === 'rising' ? '&#8599;' : '&#8594;';
  return `<a class="card tap adv" href="#/spot/${esc(sid)}/hours/pres"><div class="sm">Pressure${tag('forecast')}</div><div class="big">${mb2in(t.mb).toFixed(2)} in</div><div class="sm">${ar} ${t.word[0].toUpperCase() + t.word.slice(1)} (${t.d3 > 0 ? '+' : ''}${t.d3.toFixed(1)} mb in 3 hrs)</div></a>`;
}
function airTile(R, night) {
  if (R.air?.[0] == null) return '';
  const sub = R.air[1] - R.air[0] < 2 ? `About the same all ${night ? 'night' : 'day'}` : night ? `Coldest around ${esc(fmtHour(R.airLoAt))}` : `Warmest around ${esc(fmtHour(R.airHiAt))}`;
  return `<div class="card"><div class="sm">Air${tag('forecast')}</div><div class="big">${rng(R.air[0], R.air[1])}&deg;F</div><div class="sm">${sub}</div>${R.feels?.[0] != null ? `<div class="sm">Feels like ${rng(R.feels[0], R.feels[1])}&deg;F</div>` : ''}</div>`;
}
function rainTile(R, sid, night) {
  const st = R.storm != null && R.storm >= 40 ? `Storms possible (${R.storm}%)` : R.storm ? `Storm risk low (${R.storm}%)` : 'No storms in forecast';
  return `<a class="card tap" href="#/spot/${esc(sid)}/hours/rain${night ? '/night' : ''}"><div class="sm">Rain${tag('forecast')}</div><div class="big">${R.rain != null ? Math.round(R.rain) + '%' : '--'}</div><div class="sm">${esc(st)}</div></a>`;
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
  return `<div><div class="row"><h1>${esc(s.name)}</h1><button id="nightBtn" class="btn ghost small" style="min-height:44px">Tonight</button></div>
    <div class="sm">${esc(fmtDate(etTime(key, 12)))}${isToday ? '' : ` · <a href="#/spot/${esc(sid)}">Back to today</a>`} · ${esc(dataAgeLine(c))}</div></div>
    ${c.offlineCopy ? banner('info', 'wifi', `No signal: showing data saved ${esc(fmtAge(c.fetchedAt.forecast))}.`) : ''}
    ${wordBlock(rep.day, rep.summary, sid, 'day')}
    ${alertBanners((c.alerts || []).filter(al => isNaN(al.ends) || al.ends > etTime(key, 0)))}${isToday ? headInBanner(c) + stormBanner(c, key) : ''}
    <div class="card"><div class="lbl" style="margin-bottom:6px">Bite by the hour</div>${biteBar(hrs, true, r => `/spot/${sid}/hour/${r.t}`)}
      <div class="ticks"><span>12a</span><span>6a</span><span>12p</span><span>6p</span><span>11p</span></div></div>
    ${periodCard('DAY', rep.day, sid, 'day')}${periodCard('NIGHT', rep.night, sid, 'night')}
    <div class="lbl">${isToday ? "Today's" : 'The day\'s'} range (lowest to highest), 5 AM - 7 PM</div>
    <div class="grid2">${rangeTiles(c, R, sid, false).join('')}${sunTile(a)}${rainTile(R, sid, false)}${airTile(R, false)}${waterTile(c, sid)}${presTile(c, sid)}</div>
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
  return `<div class="row"><h1>${esc(s.name)} · Night</h1><button id="nightBtn" class="btn ghost small" style="min-height:44px">Daytime</button></div>
    <div class="sm">${esc(fmtDate(etTime(key, 12)))} night · Sunset ${esc(fmtTime(a.sunset))}, sunrise ${esc(fmtTime(b.sunrise))}</div>
    ${wordBlock(p, rep.nightSummary, sid, 'night')}
    ${alertBanners(c.alerts || [])}${headInBanner(c)}
    ${periodCard('NIGHT', p, sid, 'night')}
    <div class="card"><div class="lbl" style="margin-bottom:6px">Bite by the hour, 5 PM - 5 AM</div>${biteBar(hrs, true, r => `/spot/${sid}/hour/${r.t}`)}
      <div class="ticks"><span>5p</span><span>9p</span><span>1a</span><span>5a</span></div></div>
    <div class="grid2">${rangeTiles(c, R, sid, true).join('')}${rainTile(R, sid, true)}${airTile(R, true)}</div>
    ${moonCard(c, key)}
    ${tideCard(c, rep.nightTides, key, sid, etTime(key, 19), etTime(addDays(key, 1), 5), 'Tides tonight')}
    <div class="btns"><a class="btn go" href="#/log/new/${esc(sid)}">+ Log</a><a class="btn ghost" href="#/spot/${esc(sid)}/rules">Rules</a><a class="btn" href="#/spot/${esc(sid)}/details">Details</a></div>`;
}

export function start() { render(); }
// Go to a screen, re-drawing it even if it is already open.
export function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
