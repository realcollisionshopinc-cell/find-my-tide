// Marinas: marinas and public boat launches on a map and in a list, for four areas.
// Starting list: data/marinas.json. My changes are saved on this phone (see PLAN.md).
import { route, show, current, hi } from './app.js';
import { esc, todayKey, et, etTime, addDays, fmtHour } from './util.js';
import { dayAstro } from './astro.js';
import { banner, back } from './ui.js';
import { isIOS } from './onboard.js';

const L = () => window.L;
const K = { edits: 'marinaEdits', mine: 'marinaMine', hidden: 'marinaHidden', deleted: 'marinaDeleted', fav: 'marinaFav', notes: 'marinaNotes', bait: 'marinaBait' };
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export const AREAS = [['all', 'All'], ['naples', 'Naples'], ['marco', 'Marco Island'], ['miami', 'Miami'], ['keylargo', 'Key Largo']];
const AREA_VIEW = { naples: [[26.15, -81.79], 11], marco: [[25.94, -81.70], 12], miami: [[25.77, -80.20], 11], keylargo: [[25.10, -80.44], 11] };
const TYPES = { marina: 'Marina', launch: 'Boat launch', both: 'Marina + boat launch' };
const ACCESS = { public: 'Public', private: 'Private' };
const ACCESS_LONG = { public: 'Public: run by a city, county or the state', private: 'Private business' };
const subLine = p => [TYPES[p.type], ACCESS[p.access], AREAS.find(a => a[0] === p.area)?.[1]].filter(Boolean).join(' · ');
const LIMITED = 'Only the location, hours and live bait are shown here. Other details could not be confirmed by two sources.';
export const BAITS = ['live shrimp', 'pilchards', 'pinfish', 'ballyhoo', 'mullet', 'crabs'];
export const DAYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
const AMEN = [['fuel', 'Fuel dock'], ['ice', 'Ice'], ['baitShop', 'Bait shop'], ['restrooms', 'Restrooms'], ['fishCleaning', 'Fish-cleaning table']];

// ---------- data ----------
let BASE = null;
async function base() {
  if (BASE) return BASE;
  try { const r = await fetch('data/marinas.json', { cache: 'no-cache' }); BASE = (await r.json()).places || []; } catch { BASE = []; }
  return BASE;
}
export async function places({ withHidden = false } = {}) {
  const ed = get(K.edits, {}), del = new Set(get(K.deleted, [])), hid = new Set(get(K.hidden, [])), fav = new Set(get(K.fav, []));
  const list = [...(await base()).map(p => ({ ...p, ...(ed[p.id] || {}), edited: Object.keys(ed[p.id] || {}) })),
    ...get(K.mine, []).map(p => ({ ...p, mine: true, edited: [] }))]
    .filter(p => !del.has(p.id)).map(p => ({ ...p, hidden: hid.has(p.id), fav: fav.has(p.id) }));
  return withHidden ? list : list.filter(p => !p.hidden);
}
const byFavThenName = (a, b) => (b.fav - a.fav) || a.name.localeCompare(b.name);
const toggleIn = (k, id) => { const s = new Set(get(k, [])); s.has(id) ? s.delete(id) : s.add(id); put(k, [...s]); return s.has(id); };

// ---------- small helpers ----------
const t12 = s => {
  if (s === 'sunset' || s === 'sunrise') return s;
  let [h, m] = s.split(':').map(Number);
  if (h === 24 || (h === 0 && !m)) return 'midnight';
  const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return m ? `${h}:${String(m).padStart(2, '0')} ${ap}` : `${h} ${ap}`;
};
export const dayText = d => d == null ? 'Not confirmed' : d === 'closed' ? 'Closed' : (d[0] === '00:00' && (d[1] === '24:00' || d[1] === '00:00')) ? 'Open 24 hours' : `${t12(d[0])} - ${t12(d[1])}`;
const daysOld = d => d ? Math.floor((Date.parse(todayKey()) - Date.parse(d)) / 864e5) : null;
const todayDay = () => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(todayKey() + 'T12:00Z').getUTCDay()];
const telHref = p => 'tel:' + String(p).replace(/[^\d+]/g, '');
export const dirHref = p => isIOS()
  ? `https://maps.apple.com/?daddr=${p.latitude},${p.longitude}&q=${encodeURIComponent(p.name)}`
  : `https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`;
const STAR = on => `<svg width="26" height="26" viewBox="0 0 24 24" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.5 6.5 20.4l1-6.3L3 9.7l6.2-.9z"/></svg>`;
const CHK = { confirmed: ['ok', 'Confirmed (2 sources)'], official: ['ok', 'From the official site'], single: ['warn', 'Not double-checked. Call first.'], disagree: ['warn', 'Sources disagree. Call first.'] };
const FIELDS = { phone: ['phone'], address: ['address', 'latitude', 'longitude'], hours: ['hours'], bait: ['baitSold', 'baitHours'], fees: ['ramp'] };
function mark(p, fact, has) {
  if (p.mine) return '<span class="mk mine">Added by you</span>';
  if (FIELDS[fact].some(f => p.edited.includes(f))) return '<span class="mk mine">Edited by you</span>';
  if (!has) return '<span class="mk no">Not confirmed. Call first.</span>';
  const c = CHK[p.check?.[fact]] || CHK.single;
  return `<span class="mk ${c[0]}">${c[1]}</span>`;
}
// ---------- open now (always Eastern time, whatever time zone the phone is in) ----------
const WD = { Sun: 'sun', Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat' };
// One day's hours as [start, end] in UTC ms, or 'closed', or null (not confirmed).
function span(p, key, d) {
  if (d == null || d === 'closed') return d ?? null;
  const at = s => {
    if (s === 'sunrise' || s === 'sunset') return dayAstro(key, p.latitude, p.longitude)[s];
    const [h, m] = s.split(':').map(Number);
    return h === 24 ? etTime(addDays(key, 1), 0, 0) : etTime(key, h, m);
  };
  const a = at(d[0]); let b = at(d[1]);
  if (a == null || b == null) return null;
  if (b <= a && /^\d/.test(d[1])) b = etTime(addDays(key, 1), ...d[1].split(':').map(Number)); // closes after midnight
  return [a, b];
}
export function openStatus(p, now = Date.now()) {
  const h = p.hours;
  if (!h || !isFinite(p.latitude)) return { s: 'unknown' };
  const key = et(now).key, k = WD[et(now).wd];
  if ((p.dayNotes || []).some(n => n.date === key && /^closed\b/i.test(n.text))) return { s: 'closed', note: true };
  const y = addDays(key, -1), yk = WD[et(etTime(y, 12)).wd];
  const ys = span(p, y, h[yk]);
  if (Array.isArray(ys) && now >= ys[0] && now < ys[1]) return { s: 'open', until: ys[1] };
  const ts = span(p, key, h[k]);
  if (ts == null) return { s: 'unknown' };
  if (ts === 'closed') return { s: 'closed' };
  if (now >= ts[0] && now < ts[1]) return { s: 'open', until: ts[1], all: h[k][0] === '00:00' && h[k][1] === '24:00' };
  return { s: 'closed', opens: now < ts[0] ? ts[0] : null };
}
const timeWord = ms => { const p = et(ms); return p.h === 0 && p.mi === 0 ? 'midnight' : fmtHour(ms); };
function badge(st) {
  if (st.s === 'open') return `<span class="obadge ob-open">Open now</span>${st.until && !st.all ? `<span class="sm">Closes ${timeWord(st.until)}</span>` : ''}`;
  if (st.s === 'closed') return `<span class="obadge ob-shut">Closed now</span>${st.opens ? `<span class="sm">Opens ${timeWord(st.opens)}</span>` : ''}`;
  return '<span class="obadge ob-unk">Hours not confirmed</span>';
}
const PIN = { open: '#1f7a45', closed: '#b3261e', unknown: '#7a8794' };
const miles = (a, p) => { const r = Math.PI / 180, x = (p.longitude - a.lon) * r * Math.cos((p.latitude + a.lat) / 2 * r), y = (p.latitude - a.lat) * r; return Math.hypot(x, y) * 3958.8; };

const baitText = p => p.baitSold == null ? 'Not confirmed' : p.baitSold.length ? p.baitSold.map(b => b[0].toUpperCase() + b.slice(1)).join(', ') : 'No live bait';
const yn = v => v === true ? 'Yes' : v === false ? 'No' : 'Not confirmed';

// ---------- list + map ----------
let mmap = null, views = {};
// Filters last while the app is open. "Near me" location stays in memory on this phone only.
const F = { q: '', open: false, bait: false, ramp: false, fuel: false, kind: '' };
let near = null;
const TOG = [['open', 'Open now'], ['bait', 'Live bait'], ['ramp', 'Boat ramp'], ['fuel', 'Fuel']];
route(/^\/marinas(?:\/(all|naples|marco|miami|keylargo))?$/, async (area = 'all') => {
  show(`<h1>Marinas</h1>
    <div class="chips" role="group" aria-label="Area">${AREAS.map(([k, n]) => `<a class="chip${k === area ? ' on' : ''}" href="#/marinas/${k}"${k === area ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</div>
    <div class="card mfilt">
      <input type="search" id="mQ" placeholder="Search name, street or bait" aria-label="Search name, street or bait" value="${esc(F.q)}">
      <div class="chips" role="group" aria-label="Filters">${TOG.map(([k, n]) => `<button class="chip${F[k] ? ' on' : ''}" data-tog="${k}" aria-pressed="${F[k]}">${n}</button>`).join('')}
        <button class="chip${near ? ' on' : ''}" id="mNear" aria-pressed="${!!near}">Near me</button></div>
      <label class="f">Bait<select id="mKind"><option value="">Any bait</option></select></label>
      <div class="sm" id="mCount" role="status"></div>
    </div>
    <div id="mmap" class="map mmap"></div>
    <div class="sm mlegend"><span><i style="background:${PIN.open}"></i>Open now</span><span><i style="background:${PIN.closed}"></i>Closed now</span><span><i style="background:${PIN.unknown}"></i>Hours not confirmed</span></div>
    <div id="mlist" class="mlist"><div class="loading"><span class="spin"></span>Loading...</div></div>
    <div class="card" style="display:flex;flex-direction:column;gap:10px">
      <a class="btn" href="#/marinas/new">+ Add a marina or launch</a>
      <details><summary class="sm" style="font-size:15px;font-weight:700;min-height:44px;display:flex;align-items:center">Backup and reset</summary>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:6px">
          <button class="btn ghost small" id="mExport">Save my changes to a file</button>
          <label class="btn ghost small" style="cursor:pointer">Load my changes from a file<input type="file" id="mImport" accept=".json,application/json" hidden></label>
          <button class="btn danger small" id="mReset">Reset to the starting list</button>
          <div class="sm">Reset brings back the starting places and removes your edits. Your own places, favorites and notes stay.</div>
        </div></details>
    </div>`, 'marinas');
  const id = current();
  const all = await places({ withHidden: true });
  if (id !== current()) return;
  const inArea = all.filter(p => area === 'all' || p.area === area);
  const shown = inArea.filter(p => !p.hidden), hidden = inArea.filter(p => p.hidden);
  // bait picker: the usual baits plus any bait a place lists
  const kinds = [...new Set([...BAITS, ...shown.flatMap(p => p.baitSold || [])])].filter(b => !/types not listed/.test(b));
  if (F.kind && !kinds.includes(F.kind)) F.kind = '';
  document.getElementById('mKind').insertAdjacentHTML('beforeend', kinds.map(b => `<option value="${esc(b)}"${b === F.kind ? ' selected' : ''}>${esc(b[0].toUpperCase() + b.slice(1))}</option>`).join(''));
  makeMap(area);
  let first = true;
  const refresh = () => {
    const now = Date.now(), q = F.q.trim().toLowerCase();
    const list = shown.map(p => ({ ...p, st: openStatus(p, now), dist: near && isFinite(p.latitude) ? miles(near, p) : null }))
      .filter(p => (!q || [p.name, p.address, ...(p.baitSold || [])].join(' ').toLowerCase().includes(q))
        && (!F.open || p.st.s === 'open') && (!F.bait || p.baitSold?.length) && (!F.kind || p.baitSold?.includes(F.kind))
        && (!F.ramp || p.ramp || p.type !== 'marina') && (!F.fuel || p.fuel === true))
      .sort(near ? (a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9) : byFavThenName);
    document.getElementById('mCount').textContent = `Showing ${list.length} of ${shown.length}`;
    drawList(list, hidden);
    drawPins(list, area, first); first = false;
  };
  refresh();
  wireFilters(refresh);
  wireBackup();
  // keep the badges and pin colors right as the clock moves
  const tm = setInterval(() => { if (id !== current() || !document.getElementById('mlist')) clearInterval(tm); else refresh(); }, 60e3);
});

function wireFilters(refresh) {
  let t; document.getElementById('mQ').oninput = e => { clearTimeout(t); t = setTimeout(() => { F.q = e.target.value; refresh(); }, 200); };
  document.getElementById('mKind').onchange = e => { F.kind = e.target.value; refresh(); };
  document.querySelectorAll('[data-tog]').forEach(b => b.onclick = () => { const k = b.dataset.tog; F[k] = !F[k]; b.classList.toggle('on', F[k]); b.setAttribute('aria-pressed', F[k]); refresh(); });
  const nb = document.getElementById('mNear');
  nb.onclick = () => {
    if (near) { near = null; nb.classList.remove('on'); nb.setAttribute('aria-pressed', false); refresh(); return; }
    if (!navigator.geolocation) { document.getElementById('mCount').textContent = 'This phone cannot share its location.'; return; }
    nb.textContent = 'Finding you...';
    navigator.geolocation.getCurrentPosition(pos => {
      near = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      // Only sorts the list. The map is not moved to you, so no map tiles are fetched for where you are.
      nb.textContent = 'Near me'; nb.classList.add('on'); nb.setAttribute('aria-pressed', true); refresh();
    }, () => { nb.textContent = 'Near me'; document.getElementById('mCount').textContent = 'Location is off. Turn it on to sort by distance.'; }, { timeout: 15000, maximumAge: 300000 });
  };
}

function item(p) {
  return `<div class="card mitem${p.hidden ? ' faded' : ''}" id="m-${esc(p.id)}" data-id="${esc(p.id)}">
    <div class="row" style="align-items:flex-start;gap:12px">
      <span class="sic wic">${hi(p.type === 'marina' ? (p.fuel ? 'fuel' : 'anchor') : 'ramp', 22)}</span>
      <button class="mhead" data-focus="${esc(p.id)}" aria-label="Show ${esc(p.name)} on the map">
        <b data-notr>${esc(p.name)}</b><span class="sm">${subLine(p)}</span>
        <span class="mst">${badge(p.st)}${p.dist != null ? `<span class="sm">${p.dist < 10 ? p.dist.toFixed(1) : Math.round(p.dist)} mi away</span>` : ''}</span>
        <span class="sm">Live bait: ${esc(baitText(p))}</span>
      </button>
      <button class="star${p.fav ? ' on' : ''}" data-fav="${esc(p.id)}" aria-label="${p.fav ? 'Remove favorite' : 'Add favorite'}" aria-pressed="${p.fav}">${STAR(p.fav)}</button>
    </div>
    <div class="mbtns${!p.phone && p.limited ? ' two' : ''}">
      ${p.phone ? `<a class="btn small" href="${telHref(p.phone)}">Call</a>` : p.limited ? '' : '<span class="btn small off" aria-disabled="true">No phone yet</span>'}
      <a class="btn ghost small" href="${esc(dirHref(p))}" target="_blank" rel="noopener">Directions</a>
      <a class="btn ghost small" href="#/marina/${esc(p.id)}">More</a>
    </div></div>`;
}
function drawList(list, hidden) {
  const el = document.getElementById('mlist');
  el.innerHTML = (list.length ? list.map(item).join('') : '<div class="card sm" style="font-size:15px">No places match. Try fewer filters.</div>') +
    (hidden.length ? `<details class="card"><summary style="font-weight:700;min-height:40px;display:flex;align-items:center">Hidden places (${hidden.length})</summary><div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">${hidden.map(p => `<div class="row"><span data-notr>${esc(p.name)}</span><button class="btn ghost small" data-unhide="${esc(p.id)}">Show again</button></div>`).join('')}</div></details>` : '');
  el.onclick = e => {
    const f = e.target.closest('[data-fav]'), u = e.target.closest('[data-unhide]'), fo = e.target.closest('[data-focus]');
    if (f) { const on = toggleIn(K.fav, f.dataset.fav); f.classList.toggle('on', on); f.innerHTML = STAR(on); f.setAttribute('aria-pressed', on); }
    else if (u) { toggleIn(K.hidden, u.dataset.unhide); dispatchEvent(new HashChangeEvent('hashchange')); }
    else if (fo) focusPin(fo.dataset.focus, true);
  };
}

let pins = {}, layer = null;
function makeMap(area) {
  const el = document.getElementById('mmap');
  mmap = null; layer = null; pins = {};
  if (!L()) { el.innerHTML = '<div class="loading">The map needs a signal. The list below still works.</div>'; return; }
  mmap = L().map(el, { zoomControl: true, preferCanvas: false });
  L().tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(mmap);
  layer = L().layerGroup().addTo(mmap);
  mmap.on('moveend', () => { views[area] = [mmap.getCenter(), mmap.getZoom()]; });
}
function drawPins(list, area, first) {
  if (!mmap) return;
  const open = Object.entries(pins).find(([, m]) => m.isPopupOpen())?.[0];
  layer.clearLayers(); pins = {};
  for (const p of list) {
    if (!(isFinite(p.latitude) && isFinite(p.longitude))) continue;
    pins[p.id] = L().circleMarker([p.latitude, p.longitude], { radius: 10, weight: 3, color: '#fff', fillColor: PIN[p.st.s], fillOpacity: 1 })
      .addTo(layer).bindPopup(popup(p), { maxWidth: 260 }).on('click', () => focusItem(p.id));
  }
  if (open && pins[open]) pins[open].openPopup();
  if (!first) return;
  const v = views[area];
  if (v) mmap.setView(v[0], v[1]);
  else if (Object.keys(pins).length) mmap.fitBounds(L().featureGroup(Object.values(pins)).getBounds().pad(0.15), { maxZoom: 13 });
  else if (area !== 'all') mmap.setView(...AREA_VIEW[area]);
  else mmap.setView([25.6, -81.0], 8);
}
function popup(p) {
  return `<div class="mpop"><b data-notr>${esc(p.name)}</b>
    <span class="mst">${badge(p.st)}</span>
    ${p.phone ? `<a href="${telHref(p.phone)}">${esc(p.phone)}</a>` : p.limited ? '' : '<span>No phone yet</span>'}
    ${p.access ? `<span>${ACCESS[p.access]}</span>` : ''}
    <span>Live bait: ${esc(baitText(p))}</span>
    <a class="btn small" href="#/marina/${esc(p.id)}">More</a></div>`;
}
function focusPin(id, fromList) {
  const m = pins[id]; if (!m || !mmap) return;
  mmap.setView(m.getLatLng(), Math.max(mmap.getZoom(), 13)); m.openPopup();
  if (fromList) document.getElementById('mmap').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  focusItem(id, !fromList);
}
function focusItem(id, scroll = true) {
  document.querySelectorAll('.mitem.sel').forEach(e => e.classList.remove('sel'));
  const el = document.getElementById('m-' + id); if (!el) return;
  el.classList.add('sel');
  if (scroll) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ---------- backup ----------
function wireBackup() {
  document.getElementById('mExport').onclick = () => {
    const data = { app: 'find-my-tide-marinas', saved: new Date().toISOString() };
    for (const [n, k] of Object.entries(K)) data[n] = get(k, null);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    a.download = `find-my-tide-marinas-${todayKey()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  document.getElementById('mImport').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.app !== 'find-my-tide-marinas') throw new Error('not a marinas backup');
      if (!confirm('Replace your marina changes on this phone with the ones in this file?')) return;
      for (const [n, k] of Object.entries(K)) if (d[n] != null) put(k, d[n]);
      dispatchEvent(new HashChangeEvent('hashchange'));
    } catch { alert('That file is not a Find My Tide marinas backup.'); }
  };
  document.getElementById('mReset').onclick = () => {
    if (!confirm('Reset to the starting list? Your edits, hidden and deleted places are undone. Your own places, favorites and notes stay.')) return;
    for (const k of [K.edits, K.hidden, K.deleted]) localStorage.removeItem(k);
    dispatchEvent(new HashChangeEvent('hashchange'));
  };
}

// ---------- my bait reports (from your own visits; kept on this phone and in the marinas backup) ----------
function baitReports(p) {
  const list = get(K.bait, {})[p.id] || [];
  return `<div class="lbl" style="margin-top:12px">My bait reports</div>
    ${list.length ? list.slice(0, 3).map(r => `<div><b>${esc(r.date)}:</b> ${r.had ? `Had live bait${r.baits?.length ? ` (${r.baits.map(esc).join(', ')})` : ''}` : 'No live bait'}</div>`).join('') : '<div class="sm">None yet.</div>'}
    <div class="sm" style="margin:4px 0 8px">From your own visits only. Not confirmed by the place.</div>
    <div class="chips mini" id="mBaitPick" role="group" aria-label="Which bait">${BAITS.map(b => `<button type="button" class="chip" data-b="${esc(b)}" aria-pressed="false">${esc(b[0].toUpperCase() + b.slice(1))}</button>`).join('')}</div>
    <div class="grid2" style="margin-top:8px"><button type="button" class="btn small" id="mBaitYes">They had live bait today</button><button type="button" class="btn ghost small" id="mBaitNo">No live bait today</button></div>`;
}
function wireBaitReports(p) {
  const pick = document.getElementById('mBaitPick');
  if (!pick) return;
  pick.onclick = e => { const c = e.target.closest('[data-b]'); if (!c) return; c.classList.toggle('on'); c.setAttribute('aria-pressed', c.classList.contains('on')); };
  const save = had => {
    const all = get(K.bait, {}), baits = had ? [...pick.querySelectorAll('.chip.on')].map(c => c.dataset.b) : [];
    all[p.id] = [{ date: todayKey(), had, baits }, ...(all[p.id] || []).filter(r => r.date !== todayKey())].slice(0, 10);
    put(K.bait, all);
    dispatchEvent(new HashChangeEvent('hashchange'));
  };
  document.getElementById('mBaitYes').onclick = () => save(true);
  document.getElementById('mBaitNo').onclick = () => save(false);
}

// ---------- one place ----------
route(/^\/marina\/([^/]+)$/, async pid => {
  const id = current();
  const p = (await places({ withHidden: true })).find(x => x.id === pid);
  if (id !== current()) return;
  if (!p) { show(`${back('#/marinas', 'Marinas')}<div class="card">This place was deleted.</div>`, 'marinas'); return; }
  const today = todayKey(), td = todayDay();
  const notesToday = (p.dayNotes || []).filter(n => n.date === today);
  const old = daysOld(p.lastChecked), baitOld = daysOld(p.baitChecked);
  const hoursRows = h => DAYS.map(([k, n]) => `<tr${k === td ? ' class="today"' : ''}><td>${n}${k === td ? ' (today)' : ''}</td><td class="n">${h ? (h[k] === 'closed' ? '<b>Closed</b>' : esc(dayText(h[k]))) : 'Not confirmed'}</td></tr>`).join('');
  const lim = !!p.limited; // unconfirmed place: show only location, public/private, hours, live bait (plus anything you added)
  const hasRamp = lim ? !!p.ramp : (p.ramp || p.type !== 'marina');
  const showAmen = !lim || AMEN.some(([k]) => p[k] != null);
  const myNote = get(K.notes, {})[p.id] || '';
  show(`${back('#/marinas/' + (p.area || 'all'), 'Marinas')}
    ${p.sample ? banner('bad', 'info', '<b>Sample place, not real.</b> It only shows how the screen looks. Real places come next.') : ''}
    ${notesToday.map(n => banner('warn', 'storm', `<b>Today:</b> <span data-notr>${esc(n.text)}</span>`)).join('')}
    <div class="row" style="align-items:flex-start"><div><h1 data-notr>${esc(p.name)}</h1><div class="sm" style="font-size:15px">${subLine(p)}</div></div>
      <button class="star${p.fav ? ' on' : ''}" id="mFav" aria-label="${p.fav ? 'Remove favorite' : 'Add favorite'}" aria-pressed="${p.fav}">${STAR(p.fav)}</button></div>
    <div class="mst big">${badge(openStatus(p))}<span class="sm">Eastern time</span></div>
    <div class="mbig"${!p.phone && lim ? ' style="grid-template-columns:1fr"' : ''}>
      ${p.phone ? `<a class="btn" href="${telHref(p.phone)}">Call</a>` : lim ? '' : '<span class="btn off" aria-disabled="true">No phone yet</span>'}
      <a class="btn ghost" href="${esc(dirHref(p))}" target="_blank" rel="noopener">Directions</a>
    </div>
    ${banner('info', 'info', 'Bait and hours change. Call before you go.')}
    ${lim ? `<div class="card sm" style="font-size:15px">${LIMITED}</div>` : ''}
    <div class="card mfacts">
      <div><div class="lbl">Address</div><div data-notr>${p.address ? esc(p.address) : '--'}</div>${mark(p, 'address', !!p.address)}</div>
      ${p.access ? `<div><div class="lbl">Public or private</div><div>${ACCESS_LONG[p.access]}</div></div>` : ''}
      ${!lim || p.phone ? `<div><div class="lbl">Phone</div><div>${p.phone ? `<a href="${telHref(p.phone)}">${esc(p.phone)}</a>` : '--'}</div>${mark(p, 'phone', !!p.phone)}</div>` : ''}
    </div>
    <div class="card"><div class="lbl">Live bait</div>
      <div style="font-size:18px;font-weight:700;margin:4px 0">${esc(baitText(p))}</div>${mark(p, 'bait', p.baitSold != null)}
      ${(baitOld == null || baitOld > 90) && p.baitSold?.length ?'<div class="mk warn">Bait info may be old. Call first.</div>' : ''}
      ${p.baitSold?.length ? `<div class="lbl" style="margin-top:10px">Bait hours</div>${p.baitHours === 'same' ? '<div>Same as the hours below</div>' : `<table class="t"><tbody>${hoursRows(p.baitHours)}</tbody></table>`}` : ''}
      ${baitReports(p)}
    </div>
    <div class="card"><div class="lbl">Open days and hours</div><table class="t"><tbody>${hoursRows(p.hours)}</tbody></table>${mark(p, 'hours', !!p.hours)}</div>
    ${hasRamp ? `<div class="card"><div class="lbl">Boat launch</div><table class="t mtab"><tbody>
      <tr><td>Fee</td><td class="n">${p.ramp?.fee ? `<span data-notr>${esc(p.ramp.fee)}</span>` : 'Not confirmed'}</td></tr>
      <tr><td>Lanes</td><td class="n">${esc(p.ramp?.lanes ?? 'Not confirmed')}</td></tr>
      <tr><td>Parking</td><td class="n">${p.ramp?.parking ? `<span data-notr>${esc(p.ramp.parking)}</span>` : 'Not confirmed'}</td></tr></tbody></table>${mark(p, 'fees', !!p.ramp?.fee)}</div>` : ''}
    ${showAmen ? `<div class="card"><div class="lbl">Has</div><table class="t"><tbody>${AMEN.map(([k, n]) => `<tr><td>${n}</td><td class="n">${yn(p[k])}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${p.notes ? `<div class="card"><div class="lbl">Notes</div><div data-notr>${esc(p.notes)}</div></div>` : ''}
    ${(p.dayNotes || []).filter(n => n.date > today).length ? `<div class="card"><div class="lbl">Coming up</div>${p.dayNotes.filter(n => n.date > today).map(n => `<div><b>${esc(n.date)}</b> <span data-notr>${esc(n.text)}</span></div>`).join('')}</div>` : ''}
    <div class="card">
      ${p.website ? `<a class="btn ghost small" href="${esc(p.website)}" target="_blank" rel="noopener">Website</a>` : lim ? '' : '<div class="sm">No website found.</div>'}
      <div style="${lim && !p.website ? '' : 'margin-top:10px'}" class="${old != null && old > 90 ? 'amber' : ''}">Last checked: <b>${esc(p.lastChecked || 'never')}</b>${old != null && old > 90 ? ' (more than 90 days ago)' : ''}</div>
      ${p.source?.length ? `<div class="lbl" style="margin-top:10px">Where this came from</div><ul class="msrc">${p.source.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener" data-notr>${esc(s.label || s.url)}</a> <span class="sm"><span data-notr>${esc(s.date || '')}</span>${s.facts?.length ? ` · ${s.facts.map(f => `<span>${esc(f)}</span>`).join(', ')}` : ''}</span></li>`).join('')}</ul>` : ''}
    </div>
    <label class="f card">My notes<textarea id="mNote" rows="3" style="padding:10px" placeholder="Example: best pilchards, ask for Tony">${esc(myNote)}</textarea><span class="sm" id="mNoteSaved"></span></label>
    <div class="btns" style="grid-template-columns:repeat(3,minmax(0,1fr))">
      <a class="btn ghost small" href="#/marina/${esc(p.id)}/edit">Edit</a>
      <button class="btn ghost small" id="mHide">${p.hidden ? 'Show again' : 'Hide'}</button>
      <button class="btn danger small" id="mDel">Delete</button>
    </div>`, 'marinas');
  wireBaitReports(p);
  document.getElementById('mFav').onclick = e => { const on = toggleIn(K.fav, p.id); const b = e.currentTarget; b.classList.toggle('on', on); b.innerHTML = STAR(on); b.setAttribute('aria-pressed', on); };
  let tmr; document.getElementById('mNote').oninput = e => { clearTimeout(tmr); tmr = setTimeout(() => { const n = get(K.notes, {}); if (e.target.value.trim()) n[p.id] = e.target.value; else delete n[p.id]; put(K.notes, n); document.getElementById('mNoteSaved').textContent = 'Saved'; }, 400); };
  document.getElementById('mHide').onclick = () => { toggleIn(K.hidden, p.id); location.hash = '#/marinas/' + (p.area || 'all'); };
  const del = document.getElementById('mDel');
  del.onclick = () => {
    if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Tap again to delete'; return; }
    if (p.mine) put(K.mine, get(K.mine, []).filter(x => x.id !== p.id)); else put(K.deleted, [...new Set([...get(K.deleted, []), p.id])]);
    location.hash = '#/marinas/' + (p.area || 'all');
  };
});

// ---------- add / edit ----------
const timeIn = (name, v) => `<input type="time" name="${name}" value="${esc(v === '24:00' ? '00:00' : v || '')}" aria-label="${name.endsWith('o') ? 'Opens' : 'Closes'}">`;
function hoursEditor(prefix, h) {
  return `<table class="t hed"><tbody>${DAYS.map(([k, n]) => {
    const d = h?.[k], mode = d == null ? 'unknown' : d === 'closed' ? 'closed' : (d[0] === '00:00' && ['24:00', '00:00'].includes(d[1])) ? 'all' : d[0] === 'sunrise' ? 'sun' : d[1] === 'sunset' ? 'sunset' : 'open';
    return `<tr><td>${n}</td><td><select name="${prefix}_${k}" aria-label="${n}">${[['open', 'Open'], ['sunset', 'Open until sunset'], ['sun', 'Sunrise to sunset'], ['closed', 'Closed'], ['all', 'Open 24 hours'], ['unknown', 'Not sure']].map(([v, t]) => `<option value="${v}"${v === mode ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <div class="hrs">${timeIn(`${prefix}_${k}_o`, mode === 'open' || mode === 'sunset' ? d[0] : '')}<span>to</span>${timeIn(`${prefix}_${k}_c`, mode === 'open' ? d[1] : '')}</div></td></tr>`;
  }).join('')}</tbody></table>`;
}
function readHours(f, prefix) {
  const h = {}; let any = false;
  for (const [k] of DAYS) {
    const m = f[`${prefix}_${k}`].value, o = f[`${prefix}_${k}_o`].value, c = f[`${prefix}_${k}_c`].value;
    h[k] = m === 'closed' ? 'closed' : m === 'all' ? ['00:00', '24:00'] : m === 'sun' ? ['sunrise', 'sunset'] : m === 'sunset' && o ? [o, 'sunset'] : m === 'open' && o && c ? [o, c === '00:00' ? '24:00' : c] : null;
    if (h[k] != null) any = true;
  }
  return any ? h : null;
}
const triSel = (name, v) => `<select name="${name}">${[['', 'Not sure'], ['yes', 'Yes'], ['no', 'No']].map(([k, t]) => `<option value="${k}"${(v === true && k === 'yes') || (v === false && k === 'no') || (v == null && !k) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;

route(/^\/marina\/([^/]+)\/edit$|^\/marinas\/new$/, async pid => {
  const id = current();
  const p = pid ? (await places({ withHidden: true })).find(x => x.id === pid) : { id: 'my-' + Date.now(), area: 'naples', type: 'marina', baitSold: null, hours: null, mine: true, edited: [] };
  if (id !== current()) return;
  if (!p) { location.hash = '#/marinas'; return; }
  const other = (p.baitSold || []).filter(b => !BAITS.includes(b)).join(', ');
  show(`${back(pid ? '#/marina/' + p.id : '#/marinas', pid ? 'Back' : 'Marinas')}
    <h1>${pid ? 'Edit place' : 'Add a marina or launch'}</h1>
    <form id="mForm" class="card mform" autocomplete="off">
      <label class="f">Name<input name="name" required value="${esc(p.name || '')}" data-notr></label>
      <div class="two"><label class="f">Area<select name="area">${AREAS.slice(1).map(([k, n]) => `<option value="${k}"${p.area === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="f">Type<select name="type">${Object.entries(TYPES).map(([k, n]) => `<option value="${k}"${p.type === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <label class="f">Public or private<select name="access">${[['', 'Not sure'], ['public', 'Public'], ['private', 'Private']].map(([k, n]) => `<option value="${k}"${(p.access || '') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f">Address<input name="address" value="${esc(p.address || '')}" data-notr></label>
      <label class="f">Phone<input name="phone" type="tel" inputmode="tel" value="${esc(p.phone || '')}"></label>
      <label class="f">Website<input name="website" type="url" inputmode="url" placeholder="https://" value="${esc(p.website || '')}"></label>
      <div class="f"><b style="font-size:14px">Pin on the map</b><span class="sm">Tap the map to drop the pin.</span>
        <div id="pinmap" class="map" style="height:240px;min-height:0"></div>
        <div class="two"><label class="f">Latitude<input name="lat" inputmode="decimal" value="${esc(p.latitude ?? '')}"></label><label class="f">Longitude<input name="lon" inputmode="decimal" value="${esc(p.longitude ?? '')}"></label></div></div>
      <fieldset><legend>Live bait</legend>
        <select name="baitMode"><option value="yes"${p.baitSold?.length ? ' selected' : ''}>Sells live bait</option><option value="none"${p.baitSold && !p.baitSold.length ? ' selected' : ''}>No live bait</option><option value="unknown"${p.baitSold == null ? ' selected' : ''}>Not sure</option></select>
        <div class="checks">${BAITS.map(b => `<label><input type="checkbox" name="bait" value="${b}"${p.baitSold?.includes(b) ? ' checked' : ''}> ${b[0].toUpperCase() + b.slice(1)}</label>`).join('')}</div>
        <label class="f">Other bait<input name="baitOther" value="${esc(other)}" placeholder="Example: ladyfish, cut bait"></label>
        <label class="f">Bait hours<select name="baitHoursMode"><option value="same"${p.baitHours === 'same' ? ' selected' : ''}>Same as the place hours</option><option value="own"${p.baitHours && p.baitHours !== 'same' ? ' selected' : ''}>Different hours</option><option value="unknown"${!p.baitHours ? ' selected' : ''}>Not sure</option></select></label>
        ${hoursEditor('b', p.baitHours === 'same' ? null : p.baitHours)}
      </fieldset>
      <fieldset><legend>Open days and hours</legend>${hoursEditor('h', p.hours)}</fieldset>
      <fieldset><legend>Boat launch</legend>
        <label class="chk"><input type="checkbox" name="hasRamp"${p.ramp ? ' checked' : ''}> Has a boat ramp</label>
        <label class="f">Fee<input name="fee" value="${esc(p.ramp?.fee || '')}" placeholder="Example: $10 per launch"></label>
        <div class="two"><label class="f">Lanes<input name="lanes" inputmode="numeric" value="${esc(p.ramp?.lanes ?? '')}"></label><label class="f">Parking<input name="parking" value="${esc(p.ramp?.parking || '')}"></label></div>
      </fieldset>
      <fieldset><legend>Has</legend><div class="two">${AMEN.map(([k, n]) => `<label class="f">${n}${triSel(k, p[k])}</label>`).join('')}</div></fieldset>
      <label class="f">Notes<textarea name="notes" rows="2" style="padding:10px">${esc(p.notes || '')}</textarea></label>
      <label class="f">Special days (holidays, storms), one per line<textarea name="dayNotes" rows="3" style="padding:10px" placeholder="2026-11-26 Closed Thanksgiving">${esc((p.dayNotes || []).map(n => `${n.date} ${n.text}`).join('\n'))}</textarea></label>
      <div class="sm" id="mErr" role="alert"></div>
      <button class="btn" type="submit">Save</button>
    </form>`, 'marinas');
  const f = document.getElementById('mForm');
  // pin map
  if (L()) {
    const has = isFinite(parseFloat(p.latitude));
    const pm = L().map('pinmap').setView(has ? [p.latitude, p.longitude] : AREA_VIEW[p.area || 'naples'][0], has ? 15 : 11);
    L().tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(pm);
    let mk = has ? L().marker([p.latitude, p.longitude]).addTo(pm) : null;
    pm.on('click', e => { f.lat.value = e.latlng.lat.toFixed(5); f.lon.value = e.latlng.lng.toFixed(5); mk ? mk.setLatLng(e.latlng) : (mk = L().marker(e.latlng).addTo(pm)); });
    f.area.onchange = () => { if (!mk) pm.setView(...AREA_VIEW[f.area.value]); };
  } else document.getElementById('pinmap').innerHTML = '<div class="loading">The map needs a signal. Type the latitude and longitude instead.</div>';
  f.onsubmit = e => {
    e.preventDefault();
    const lat = parseFloat(f.lat.value), lon = parseFloat(f.lon.value), err = document.getElementById('mErr');
    if (!f.name.value.trim()) { err.textContent = 'Type a name.'; return; }
    if (!(lat > 24 && lat < 27.5 && lon > -83.5 && lon < -79.5)) { err.textContent = 'Drop the pin on the map (South Florida).'; return; }
    const bm = f.baitMode.value, bsel = [...f.querySelectorAll('[name=bait]:checked')].map(x => x.value), bo = f.baitOther.value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    const v = {
      name: f.name.value.trim(), area: f.area.value, type: f.type.value, access: f.access.value || null, address: f.address.value.trim(), phone: f.phone.value.trim(), website: f.website.value.trim(),
      latitude: +lat.toFixed(6), longitude: +lon.toFixed(6),
      baitSold: bm === 'unknown' ? null : bm === 'none' ? [] : [...bsel, ...bo],
      baitHours: f.baitHoursMode.value === 'same' ? 'same' : f.baitHoursMode.value === 'own' ? readHours(f, 'b') : null,
      hours: readHours(f, 'h'),
      ramp: f.hasRamp.checked ? { fee: f.fee.value.trim(), lanes: f.lanes.value ? +f.lanes.value || f.lanes.value : null, parking: f.parking.value.trim() } : null,
      notes: f.notes.value.trim(),
      dayNotes: f.dayNotes.value.split('\n').map(l => l.trim().match(/^(\d{4}-\d\d-\d\d)\s+(.+)$/)).filter(Boolean).map(m => ({ date: m[1], text: m[2] })),
    };
    for (const [k] of AMEN) v[k] = f[k].value === 'yes' ? true : f[k].value === 'no' ? false : null;
    if (p.mine) {
      const mine = get(K.mine, []).filter(x => x.id !== p.id);
      put(K.mine, [...mine, { ...v, id: p.id, lastChecked: todayKey(), source: [] }]);
    } else {
      const orig = BASE.find(x => x.id === p.id) || {}, ed = get(K.edits, {}), d = {};
      for (const [k, val] of Object.entries(v)) if (JSON.stringify(val ?? null) !== JSON.stringify(orig[k] ?? null) && !(k === 'notes' && !val && !orig[k])) d[k] = val;
      if (Object.keys(d).length) ed[p.id] = d; else delete ed[p.id];
      put(K.edits, ed);
    }
    location.hash = '#/marina/' + p.id;
  };
});
