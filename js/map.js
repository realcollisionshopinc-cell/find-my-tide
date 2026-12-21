// Map: add, rename and remove spots; upload GPS points; water temp and water color layers.
import { route, show, getShared, current, app, hi } from './app.js';
import { nearestDataMiles, tempBreaks, breakStep, waterClarity, clarityWord, describePoint, loadExtras, loadSstDay } from './data.js';
import { distCells, depthAt, depthLines, ledgeMiles, edgeLines, edgeMiles, weedCells, weedMiles, currentAt, currentArrows, eddyLines, myPatterns, contour } from './features.js';
import { esc, fmtAge, distMi, bearing, compass } from './util.js';
import { banner, back, tag } from './ui.js';
import { store } from './store.js';
import { SETTINGS } from './settings.js';
import { MIGRATION, PATHS, routeDir, areaWord, dirWord, liveFront } from './migration.js';
import { lang, t } from './i18n.js';

const L = () => window.L;
const TEAL = '#0b6e74', ORANGE = '#c2410c';
let map = null;
export const currentMap = () => map; // for testing

// One map with three looks. Switching keeps the same place and zoom.
let lastView = null;
const MAP_TYPES = [['std', 'Standard', '#/map'], ['sst', 'Water temp', '#/temp'], ['clarity', 'Water clarity', '#/temp/clarity']];
const TYPE_ICONS = { std: 'map', sst: 'temp', clarity: 'wave' };
const mapHead = cur => `<div class="mseg" role="group" aria-label="Map type">${MAP_TYPES.map(([k, n, h]) => `<a href="${h}" class="${k === cur ? 'on' : ''}"${k === cur ? ' aria-current="page"' : ''}>${hi(TYPE_ICONS[k] || 'map', 16)}<span>${n}</span></a>`).join('')}</div>`;

function baseMap(el, opts = {}) {
  if (!L()) { el.innerHTML = '<div class="loading">The map needs a signal the first time it opens.</div>'; return null; }
  const v = lastView || { c: opts.center || [25.6, -82.3], z: opts.zoom || 6 };
  const m = L().map(el, { zoomControl: true, attributionControl: true, preferCanvas: true }).setView(v.c, v.z);
  m.on('moveend', () => { lastView = { c: m.getCenter(), z: m.getZoom() }; });
  const osm = L().tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(m);
  const Chart = L().TileLayer.extend({
    getTileUrl(c) {
      const ts = this.getTileSize(), crs = L().CRS.EPSG3857;
      const nw = crs.project(this._map.unproject([c.x * ts.x, c.y * ts.y], c.z)), se = crs.project(this._map.unproject([(c.x + 1) * ts.x, (c.y + 1) * ts.y], c.z));
      return `https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/MapServer/export?bbox=${nw.x},${se.y},${se.x},${nw.y}&bboxSR=3857&imageSR=3857&size=${ts.x},${ts.y}&format=png&transparent=true&f=image`;
    },
  });
  const chart = new Chart('', { maxZoom: 18, opacity: 1, attribution: 'NOAA charts' });
  L().control.layers({ 'Street map': osm }, { 'NOAA nautical chart': chart, 'Rain radar': radarLayer() }, { position: 'topright' }).addTo(m);
  return m;
}
// Temp break lines are thinner when zoomed out, where many lines sit close together.
const brkWeight = z => z <= 5 ? 0.6 : z <= 6 ? 0.8 : z <= 7 ? 1.1 : 1.5;
// Home: the water temp map with temp breaks and a scored pin for each spot. Its own view (the Map tab keeps its own).
let homeView = null, homeM = null;
export function homeMap(el, spots) {
  if (homeM) { try { homeM.remove(); } catch { /* already gone */ } homeM = null; }
  if (!L()) { el.innerHTML = '<div class="loading">The map needs a signal the first time it opens.</div>'; return null; }
  const m = homeM = L().map(el, { zoomControl: false, attributionControl: false, preferCanvas: true, scrollWheelZoom: false });
  L().control.attribution({ position: 'topright' }).addTo(m); // the list covers the bottom of the map
  if (homeView) m.setView(homeView.c, homeView.z);
  else if (spots.length) m.fitBounds(L().latLngBounds(spots.map(s => [s.lat, s.lon])).pad(0.35), { maxZoom: 9 });
  else m.setView([25.6, -82.3], 6);
  m.on('moveend', () => { homeView = { c: m.getCenter(), z: m.getZoom() }; });
  L().tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(m);
  m.createPane('pics').style.zIndex = 390; m.getPane('pics').style.pointerEvents = 'none';
  m.createPane('lines').style.zIndex = 410;
  const linesR = L().canvas({ pane: 'lines' }), pins = L().layerGroup().addTo(m);
  (async () => {
    const sh = await getShared(), g = sh?.sst;
    if (!g?.v || homeM !== m) return;
    const o = await gridOverlay(g, 'sst');
    if (homeM !== m) return;
    if (o) L().imageOverlay(o.url, o.bounds, { pane: 'pics', opacity: 0.8, interactive: false }).addTo(m);
    const lines = breakLines(g);
    const halo = L().polyline(lines, { renderer: linesR, color: '#ffffff', opacity: 0.3, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(m);
    const line = L().polyline(lines, { renderer: linesR, color: '#0b2540', opacity: 0.8, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(m);
    const size = () => { const w = brkWeight(m.getZoom()); line.setStyle({ weight: w }); halo.setStyle({ weight: w + 1.2 }); };
    size(); m.on('zoomend', size);
  })().catch(() => {});
  return {
    // pins: [{ lat, lon, label, cls, href, name }]
    setPins(list) {
      pins.clearLayers();
      for (const p of list) {
        const icon = L().divIcon({ className: 'hpinw', iconSize: null, html: `<span class="hpin ${p.cls}" data-notr>${esc(p.label)}</span>` });
        L().marker([p.lat, p.lon], { icon, title: p.name, keyboard: true, riseOnHover: true }).on('click', () => { location.hash = p.href; }).addTo(pins);
      }
    },
  };
}
// Rain radar from RainViewer (free for personal use, credit shown). Their free pictures stop at
// zoom 7, so closer in the same picture is shown larger. The newest picture is loaded when the
// layer is turned on, and again every 10 minutes while it stays on.
function radarLayer() {
  const group = L().layerGroup();
  let tiles = null, timer = 0;
  const load = async () => {
    try {
      const j = await (await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-store' })).json();
      const f = j.radar?.past?.[j.radar.past.length - 1];
      if (!f) throw new Error('no radar');
      const at = new Date(f.time * 1000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      const url = `${j.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`;
      const attribution = `<span data-notr>${t('Rain radar')} ${at}</span>: <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>`;
      if (tiles) group.removeLayer(tiles);
      tiles = L().tileLayer(url, { maxNativeZoom: 7, maxZoom: 18, opacity: 0.7, zIndex: 400, attribution });
      group.addLayer(tiles);
    } catch { /* no signal: try again at the next refresh */ }
  };
  group.on('add', () => { load(); timer = setInterval(load, 10 * 6e4); });
  group.on('remove', () => { clearInterval(timer); if (tiles) group.removeLayer(tiles); tiles = null; });
  return group;
}
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'spot';

// ---------- parsing uploaded points ----------
export function parseCoord(s) {
  if (s == null) return null;
  s = String(s).trim().toUpperCase().replace(/[°º'′"″]/g, ' ').replace(/\s+/g, ' ');
  const hemi = (s.match(/[NSEW]/) || [''])[0];
  const nums = (s.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  if (!nums.length) return null;
  let v = Math.abs(nums[0]) + (nums[1] || 0) / 60 + (nums[2] || 0) / 3600;
  if (nums[0] < 0 || hemi === 'S' || hemi === 'W') v = -v;
  return isFinite(v) ? v : null;
}
function fixLon(lat, lon) { return lon > 0 && lon < 100 && lat > 0 && lat < 40 ? -lon : lon; } // west longitudes typed without minus
export function parsePoints(text, filename = '') {
  const out = [];
  const add = (name, lat, lon) => { if (lat == null || lon == null) return; lon = fixLon(lat, lon); if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return; out.push({ name: (name || `Point ${out.length + 1}`).trim().slice(0, 60), lat: +lat.toFixed(5), lon: +lon.toFixed(5) }); };
  if (/<gpx|<wpt|<kml|<Placemark/i.test(text)) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    doc.querySelectorAll('wpt, rtept').forEach(w => add(w.querySelector('name')?.textContent, +w.getAttribute('lat'), +w.getAttribute('lon')));
    doc.querySelectorAll('Placemark').forEach(p => { const c = (p.querySelector('coordinates')?.textContent || '').trim().split(/[\s]+/)[0].split(','); add(p.querySelector('name')?.textContent, +c[1], +c[0]); });
    return out;
  }
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return out;
  const split = l => l.includes('\t') ? l.split('\t') : l.includes(';') ? l.split(';') : l.split(',');
  const head = split(lines[0]).map(h => h.trim().toLowerCase().replace(/"/g, ''));
  const li = head.findIndex(h => /^lat/.test(h)), lo = head.findIndex(h => /^(lon|lng|long)/.test(h)), ni = head.findIndex(h => /name|ident|label|title|desc/.test(h));
  if (li >= 0 && lo >= 0) {
    for (const l of lines.slice(1)) { const c = split(l).map(x => x.trim().replace(/^"|"$/g, '')); add(ni >= 0 ? c[ni] : null, parseCoord(c[li]), parseCoord(c[lo])); }
    return out;
  }
  for (const l of lines) {
    // "Name, 24.5917, -80.5917"  or  "Name 24 35.500 N 80 35.500 W"  or "24.59,-80.59,Name"
    const dm = l.match(/^(.*?)[,\s]+(\d{1,2}[ °]\d{1,2}(?:\.\d+)?'?\s*[NS])[,\s]+(\d{1,3}[ °]\d{1,2}(?:\.\d+)?'?\s*[EW])\s*$/i);
    if (dm) { add(dm[1].replace(/[,;]$/, ''), parseCoord(dm[2]), parseCoord(dm[3])); continue; }
    const c = split(l).map(x => x.trim());
    const n = c.map(x => /^-?\d+(\.\d+)?$/.test(x) ? +x : null);
    const i = n.findIndex((x, k) => x != null && n[k + 1] != null);
    if (i >= 0) add(c.filter((_, k) => k !== i && k !== i + 1).join(' '), n[i], n[i + 1]);
    else {
      // "Spot B 24.4255, 80.7555" or "25.2 -80.1" (name optional, comma or space between)
      const m = l.match(/^(.*?)[,;\s]*(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)\s*$/);
      if (m) add(m[1].replace(/[,;:\s]+$/, ''), +m[2], +m[3]);
    }
  }
  return out;
}

// ---------- adding and editing spots (tools on the Standard look; spots tappable on every look) ----------
const ADD_TOOLS = `<div class="hshead"><h2>My spots</h2></div>
    <label class="search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="ms" type="search" placeholder="Find a point by name" aria-label="Find a point by name" autocomplete="off"></label>
    <div id="results" class="slist" hidden></div>
    <div class="atiles">
      <button id="hereBtn" class="atile go"><span class="aic">${hi('pin', 22)}</span><span>Save where I am</span></button>
      <label class="atile"><span class="aic">${hi('layers', 22)}</span><span>Upload GPS file</span><input id="file" type="file" accept=".gpx,.csv,.txt,.kml,.xml" hidden></label>
      <button id="typeBtn" class="atile"><span class="aic">${hi('list', 22)}</span><span>Type a list</span></button>
    </div>
    <div id="typeBox" hidden class="card"><label class="f">One point per line: name, latitude, longitude<textarea id="typed" placeholder="409 Hump, 24.5917, -80.5917&#10;Wreck A 24 35.500 N 80 35.500 W"></textarea></label><button id="typedAdd" class="btn small" style="margin-top:8px;width:100%">Add as my spots</button><div class="sm" style="margin-top:6px">Each point gets its own conditions page under the name you typed, with the nearest stations.</div></div>`;
const SPOT_KEY = `<div class="spotkey" style="display:flex;gap:14px;font-size:13px;color:var(--mute);flex-wrap:wrap"><span><span class="dot" style="background:${TEAL}"></span>My spots (tap one)</span><span><span class="dot" style="border:2px solid ${ORANGE}"></span>Uploaded, not added yet</span><span>Points stay on this phone only.</span></div>`;
function spotTools(shared, marksR) {
  const layer = L().layerGroup().addTo(map);
  const sheet = document.getElementById('sheet');
  const msg = h => { document.getElementById('msg').innerHTML = h; };

  function draw() {
    layer.clearLayers();
    const spots = store.spots(), pts = store.points();
    const o = { renderer: marksR, bubblingMouseEvents: false };
    for (const p of pts) if (!spots.some(s => s.fromPoint === p.id)) L().circleMarker([p.lat, p.lon], { ...o, radius: 9, color: ORANGE, weight: 3, fillOpacity: 0.15 }).addTo(layer).on('click', () => pointSheet(p)).bindTooltip(p.name);
    for (const s of spots) L().circleMarker([s.lat, s.lon], { ...o, radius: 8, color: '#fff', weight: 2, fillColor: TEAL, fillOpacity: 1 }).addTo(layer).on('click', () => spotSheet(s)).bindTooltip(s.name);
  }
  const close = () => { sheet.hidden = true; sheet.innerHTML = ''; };
  function nearestText(lat, lon) {
    const n = nearestDataMiles(lat, lon, shared);
    return n ? `Nearest data: ${esc(n.name)}, ${n.dist.toFixed(n.dist < 10 ? 1 : 0)} mi${n.dist > SETTINGS.data.nearMiles ? ' (more than 8 mi, so forecasts at the point are used)' : ''}` : '';
  }
  const typeSel = (v = 'reef') => `<label class="f">Kind of spot<select id="stype"><option value="offshore" ${v === 'offshore' ? 'selected' : ''}>Offshore (pelagics: temp breaks and current count more)</option><option value="reef" ${v === 'reef' ? 'selected' : ''}>Reef / wreck / hump (tide and moon count more)</option><option value="inlet" ${v === 'inlet' ? 'selected' : ''}>Inlet / inshore</option></select></label>`;
  function pointSheet(p) {
    sheet.hidden = false;
    sheet.innerHTML = `<div class="card" style="display:flex;flex-direction:column;gap:8px"><div class="row"><div><div style="font-size:17px;font-weight:700">${esc(p.name)}</div><div class="sm">${p.lat.toFixed(4)}, ${p.lon.toFixed(4)} · Uploaded</div></div><button class="mx" id="x" aria-label="Close">&#10005;</button></div>
      <div class="sm">${esc(describePoint(p.lat, p.lon, shared).area)}<br>${nearestText(p.lat, p.lon)}</div>${typeSel(describePoint(p.lat, p.lon, shared).type)}
      <button class="btn go" id="addp">+ Add to my spots</button><button class="btn danger small" id="delp">Remove this point</button></div>`;
    sheet.querySelector('#x').onclick = close;
    sheet.querySelector('#addp').onclick = () => {
      const s = makeSpot(p, sheet.querySelector('#stype').value);
      close(); draw();
      msg(banner('info', 'bell', `<b>${esc(s.name)}</b> (${esc(s.area)}) is on your Home screen now. <a href="#/spot/${esc(s.id)}">Open it</a>. To get alerts for it, update your alert code in Settings.`));
    };
    sheet.querySelector('#delp').onclick = () => { store.setPoints(store.points().filter(x => x.id !== p.id)); close(); draw(); };
  }
  function spotSheet(s) {
    sheet.hidden = false;
    sheet.innerHTML = `<div class="card" style="display:flex;flex-direction:column;gap:8px"><div class="row"><div><div style="font-size:17px;font-weight:700">${esc(s.name)}</div><div class="sm">${s.lat.toFixed(4)}, ${s.lon.toFixed(4)} · On my list</div></div><button class="mx" id="x" aria-label="Close">&#10005;</button></div>
      <div class="sm">${nearestText(s.lat, s.lon)}</div>
      <a class="btn" href="#/spot/${esc(s.id)}">Open</a>
      <label class="f">Name<input id="nm" value="${esc(s.name)}"></label>${typeSel(s.type)}
      <div class="grid2"><button class="btn ghost small" id="save">Save changes</button><button class="btn danger small" id="del">Remove from my spots</button></div></div>`;
    sheet.querySelector('#x').onclick = close;
    sheet.querySelector('#save').onclick = () => {
      const spots = store.spots(); const t = spots.find(x => x.id === s.id);
      t.name = sheet.querySelector('#nm').value.trim() || t.name; t.type = sheet.querySelector('#stype').value;
      store.setSpots(spots); app.conds.delete(s.id); close(); draw(); msg(banner('info', 'info', `Saved <b>${esc(t.name)}</b>.`));
    };
    const del = sheet.querySelector('#del');
    del.onclick = () => {
      if (del.dataset.sure) { store.setSpots(store.spots().filter(x => x.id !== s.id)); app.conds.delete(s.id); close(); draw(); msg(banner('info', 'info', `Removed <b>${esc(s.name)}</b>. Its catch log entries are kept.`)); }
      else { del.dataset.sure = '1'; del.textContent = 'Tap again to remove'; }
    };
  }
  // Turn a point into a full spot (own conditions page, named as the user named it).
  function makeSpot(p, type) {
    const spots = store.spots();
    let sid = slug(p.name); while (spots.some(s => s.id === sid)) sid += '-2';
    const d = describePoint(p.lat, p.lon, shared);
    const s = { id: sid, name: p.name, area: d.area, lat: p.lat, lon: p.lon, type: type || d.type, fromPoint: p.id, added: Date.now() };
    spots.push(s); store.setSpots(spots);
    return s;
  }
  const AUTO_MAX = 10; // at most this many new spots at once (each one fetches its own forecasts)
  function addPoints(list, source) {
    if (!list.length) { msg(banner('warn', 'info', `No points found in ${esc(source)}. Use GPX, KML or CSV with latitude and longitude columns, or type "name, lat, lon".`)); return; }
    const pts = store.points();
    const fresh = [];
    for (const p of list) {
      if (pts.some(x => Math.abs(x.lat - p.lat) < 1e-5 && Math.abs(x.lon - p.lon) < 1e-5)) continue;
      const pt = { ...p, id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), src: source };
      pts.push(pt); fresh.push(pt);
    }
    store.setPoints(pts);
    const made = fresh.slice(0, AUTO_MAX).map(p => makeSpot(p));
    draw();
    const b = L().latLngBounds(list.map(p => [p.lat, p.lon])); map.fitBounds(b.pad(0.3), { maxZoom: 11 });
    const links = made.map(s => `<a href="#/spot/${esc(s.id)}"><b>${esc(s.name)}</b></a> <span class="sm">(${esc(s.area)}, ${esc(s.type)})</span>`).join('<br>');
    const extra = fresh.length - made.length;
    msg(banner('info', 'bell', made.length
      ? `${made.length === 1 ? 'New spot' : `${made.length} new spots`} with full conditions, on your Home screen now:<br>${links}
         ${extra > 0 ? `<br>${extra} more point${extra === 1 ? ' is' : 's are'} on the map (orange). Tap one to add it.` : ''}
         ${list.length > fresh.length ? `<br>${list.length - fresh.length} already here.` : ''}<br><span class="sm">Wrong kind of spot? Tap it on the map to change it. For alerts, update your alert code in Settings.</span>`
      : `Those points are already here.`));
  }
  draw();
  if (!document.getElementById('file')) return; // add tools are on the Standard look only
  document.getElementById('file').onchange = async e => { const f = e.target.files[0]; if (!f) return; addPoints(parsePoints(await f.text(), f.name), f.name); e.target.value = ''; };
  // One tap on the water: your GPS position becomes a new spot. The position stays on this phone.
  document.getElementById('hereBtn').onclick = e => {
    const b = e.currentTarget;
    if (!navigator.geolocation) { msg(banner('warn', 'info', 'This phone cannot share its location.')); return; }
    b.disabled = true; msg(banner('info', 'info', 'Finding you...'));
    navigator.geolocation.getCurrentPosition(pos => {
      b.disabled = false; msg('');
      const { latitude: lat, longitude: lon, accuracy } = pos.coords;
      const name = prompt(t('Name for this spot'), `${t('My spot')} ${new Date().toLocaleDateString(lang() === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric' })}`);
      if (name == null) return;
      const s = makeSpot({ name: name.trim() || t('My spot'), lat: +lat.toFixed(5), lon: +lon.toFixed(5) });
      draw(); map.setView([s.lat, s.lon], Math.max(map.getZoom(), 11));
      msg(banner('info', 'bell', `<span>Saved:</span> <b data-notr>${esc(s.name)}</b><br><span>Accurate to about ${Math.round(accuracy * 3.28084)} ft.</span> <a href="#/spot/${esc(s.id)}">Open it</a><br><span>Tap it on the map to change its name or kind.</span>`));
    }, err => {
      b.disabled = false;
      msg(banner('warn', 'info', err.code === 1 ? 'Location is off. Turn it on for this app, then try again.' : 'Could not get your location. Try again in the open, away from buildings.'));
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  };
  document.getElementById('typeBtn').onclick = () => { const b = document.getElementById('typeBox'); b.hidden = !b.hidden; };
  document.getElementById('typedAdd').onclick = () => addPoints(parsePoints(document.getElementById('typed').value), 'typed list');
  document.getElementById('ms').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    const res = document.getElementById('results');
    if (!q) { res.innerHTML = ''; res.hidden = true; return; }
    res.hidden = false;
    const all = [...store.spots().map(s => ({ ...s, kind: 'spot' })), ...store.points().map(p => ({ ...p, kind: 'point' }))].filter(x => x.name.toLowerCase().includes(q)).slice(0, 6);
    res.innerHTML = all.map((x, i) => `<button class="srow" data-i="${i}"><span class="sic wic">${hi('pin', 20)}</span><span class="sb"><span class="sl1"><b data-notr>${esc(x.name)}</b></span><span class="sl2">${x.kind === 'spot' ? 'my spot' : 'uploaded'}</span></span>${hi('chev', 18)}</button>`).join('') || '<div class="srow sm">No match</div>';
    res.querySelectorAll('button').forEach(b => b.onclick = () => { const x = all[+b.dataset.i]; map.setView([x.lat, x.lon], 11); x.kind === 'spot' ? spotSheet(store.spots().find(s => s.id === x.id)) : pointSheet(x); res.innerHTML = ''; res.hidden = true; });
  });
}

// ---------- WATER TEMP / WATER CLARITY ----------
const SST_COLORS = ['#2846a0', '#2896c8', '#46be96', '#f0d246', '#eb7832', '#be2828'];
const CLARITY_COLORS = ['#0b2f8a', '#1f6fd0', '#22a7b8', '#5cb85c', '#b8a23a', '#7a4a22'];
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
// 256-step color table, built once per palette
const lutCache = new Map();
function lut(colors) {
  if (lutCache.has(colors)) return lutCache.get(colors);
  const t = new Uint8Array(256 * 3);
  for (let n = 0; n < 256; n++) {
    const x = n / 255 * (colors.length - 1), i = Math.min(colors.length - 2, Math.floor(x)), f = x - i;
    const a = hex(colors[i]), b = hex(colors[i + 1]);
    for (let k = 0; k < 3; k++) t[n * 3 + k] = Math.round(a[k] + (b[k] - a[k]) * f);
  }
  lutCache.set(colors, t);
  return t;
}
const KD_LO = 0.03, KD_HI = 1.0; // clarity scale (log): very clear ... murky
const kdPos = kd => (Math.log10(Math.min(Math.max(kd, KD_LO), KD_HI)) - Math.log10(KD_LO)) / (Math.log10(KD_HI) - Math.log10(KD_LO));
const overlays = new Map();
// A thin temp-break line: the water changes by minF or more across ~tempBreakMiles centered here,
// and this is the steepest step in that stretch (so the line is 1 cell wide, at the edge itself).
// Only compares cells from the same data source (2 km vs 5 km fill is not a real edge).
// Done for the whole grid in one pass with plain number arrays (fast enough for 1+ million cells).
// Water temps as plain numbers (NaN = no value). The 5 km gap-fill blend (source 2) sits on the 2 km grid
// in steps of 2-3 squares; those steps are evened out, or every step edge looks like a straight break.
const evenCache = new WeakMap();
function evenField(g) {
  if (evenCache.has(g)) return evenCache.get(g);
  const N = g.nlon, M = g.nlat, n = N * M, V = new Float32Array(n), S = g.src;
  for (let x = 0; x < n; x++) { const v = g.v[x]; V[x] = v == null ? NaN : v; }
  let out = V;
  if (S) {
    out = V.slice(); const R = 2;
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) {
      const x = i * N + j; if (S[x] !== 2 || V[x] !== V[x]) continue;
      let sum = 0, c = 0;
      for (let a = Math.max(0, i - R); a <= Math.min(M - 1, i + R); a++) for (let b = Math.max(0, j - R); b <= Math.min(N - 1, j + R); b++) {
        const y = a * N + b; if (S[y] === 2 && V[y] === V[y]) { sum += V[y]; c++; }
      }
      out[x] = sum / c;
    }
  }
  evenCache.set(g, out);
  return out;
}
function breakMask(g, k, minF) {
  const h = Math.max(1, Math.round(k / 2)), N = g.nlon, M = g.nlat, n = N * M;
  const V = evenField(g), S = new Uint8Array(n);
  for (let x = 0; x < n; x++) S[x] = g.src ? g.src[x] : 1;
  const out = new Uint8Array(n);
  // d = 1 (across a row) or N (up a column)
  const check = (x, d, s0) => {
    const a = V[x - h * d], b = V[x + h * d];
    if (S[x - h * d] !== s0 || S[x + h * d] !== s0 || !(Math.abs(b - a) >= minF)) return false;
    if (S[x + d] !== s0) return false;
    const step = Math.abs(V[x + d] - V[x]);
    if (!(step >= 0)) return false;
    for (let s = -h; s < h; s++) {
      if (s === 0) continue;
      const p = x + s * d;
      if (S[p] === s0 && S[p + d] === s0 && Math.abs(V[p + d] - V[p]) > step) return false;
    }
    return true;
  };
  for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) {
    const x = i * N + j;
    if (V[x] !== V[x]) continue;
    const s0 = S[x];
    if ((j >= h && j + h < N && check(x, 1, s0)) || (i >= h && i + h < M && check(x, N, s0))) out[x] = 1;
  }
  return out;
}
const breakCache = new WeakMap();
function breaksFor(g) {
  if (!breakCache.has(g)) breakCache.set(g, breakMask(g, breakStep(g), SETTINGS.limits.tempBreakMinF * g.scale));
  return breakCache.get(g);
}

// ---------- pictures: drawn once per grid (Mercator rows so they line up with the map), then reused ----------
const DOT = { fill: '#ffffff', ring: '#0b2540' };        // likely-spot dots: white with a navy ring
const FISH_BEST = [167, 243, 208];                         // soft mint over the fish's best water
const COLORS = { migr: '#5b4b8a', depth: '#ffffff', edge: '#1f7a5a', warm: '#b4532a', cold: '#2c5aa0', current: '#ffffff', weed: '#8a6d1f', trail1: [91, 107, 133], trail2: [154, 166, 184] };
function paint(g, key, setup) {
  const k0 = `${key}|${g.source || ''}|${g.time}|${g.nlat}x${g.nlon}`;
  if (!overlays.has(k0)) overlays.set(k0, (async () => {
    const t0 = performance.now();
    const { fn, meta } = setup();
    const latS = g.lat0 - g.dlat / 2, latN = g.lat0 + (g.nlat - 0.5) * g.dlat, lonW = g.lon0 - g.dlon / 2, lonE = g.lon0 + (g.nlon - 0.5) * g.dlon;
    const merc = la => Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360));
    const yN = merc(latN), yS = merc(latS);
    const W = g.nlon, H = Math.round(g.nlat * (yN - yS) / ((latN - latS) * Math.PI / 180));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), px = img.data;
    for (let y = 0; y < H; y++) {
      const my = yN - (y + 0.5) / H * (yN - yS);
      const i = Math.round(((2 * Math.atan(Math.exp(my)) - Math.PI / 2) * 180 / Math.PI - g.lat0) / g.dlat);
      if (i < 0 || i >= g.nlat) continue;
      for (let j = 0; j < W; j++) fn(i * g.nlon + j, px, (y * W + j) * 4);
    }
    ctx.putImageData(img, 0, 0);
    const blob = await new Promise(res => cv.toBlob(res));
    return { url: URL.createObjectURL(blob), bounds: [[latS, lonW], [latN, lonE]], ms: Math.round(performance.now() - t0), ...meta };
  })().catch(() => { overlays.delete(k0); return null; }));
  return overlays.get(k0);
}
// Temp breaks as thin, smooth temperature lines (every tempBreakMinF degrees), drawn only where the water
// changes by at least that much within about tempBreakMiles: the same rule as "Temp breaks near my spots".
// A sharp break shows as one or two lines close together; the lines stay thin at every zoom.
const breakLineCache = new WeakMap();
function breakLines(g) {
  if (breakLineCache.has(g)) return breakLineCache.get(g);
  const N = g.nlon, M = g.nlat, V = evenField(g), S = g.src, step = SETTINGS.limits.tempBreakMinF * g.scale;
  const k = breakStep(g), h = Math.max(1, Math.round(k / 2));
  const same = (x, y) => !S || S[x] === S[y];
  const cells = [];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < M - 1; i++) for (let j = 0; j < N - 1; j++) {
    const x = i * N + j, v = V[x]; if (v !== v) continue;
    let zone = false;
    for (const [di, dj] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const ia = i - di * h, ja = j - dj * h, ib = i + di * h, jb = j + dj * h;
      if (ia < 0 || ib >= M || ja < 0 || jb < 0 || ja >= N || jb >= N) continue;
      const a = ia * N + ja, b = ib * N + jb;
      if (V[a] === V[a] && V[b] === V[b] && same(a, b) && same(a, x) && Math.abs(V[b] - V[a]) >= step) { zone = true; break; }
    }
    if (zone) { cells.push(x); if (v < lo) lo = v; if (v > hi) hi = v; }
  }
  const val = (i, j) => { const x = i * N + j, v = V[x]; return v === v ? v : null; };
  const lines = [];
  if (cells.length) for (let lv = Math.ceil(lo / step) * step; lv <= hi; lv += step)
    for (const ln of contour(g, val, lv, null, cells)) if (ln.length >= 6) lines.push(ln);
  breakLineCache.set(g, lines);
  return lines;
}
const set = (px, o, r, g, b, a) => { px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = a; };
function gridOverlay(g, kind) {
  return paint(g, kind, () => {
    const n = g.v.length, scale = g.scale, age = g.age;
    let lo, hi, pos;
    if (kind === 'sst') {
      const vals = new Float32Array(n); let m = 0;
      for (let k = 0; k < n; k++) if (g.v[k] != null) vals[m++] = g.v[k];
      const s = vals.subarray(0, m).sort();
      lo = m ? Math.floor(s[Math.floor(m * 0.02)] / scale) : 60; hi = m ? Math.ceil(s[Math.floor(m * 0.98)] / scale) : 90;
      pos = v => (v / scale - lo) / (hi - lo || 1);
    } else { lo = KD_LO; hi = KD_HI; pos = v => kdPos(v / scale); }
    const table = lut(kind === 'sst' ? SST_COLORS : CLARITY_COLORS);
    return { meta: { lo, hi }, fn: (k, px, o) => {
      const v = g.v[k]; if (v == null) return;
      const c = Math.max(0, Math.min(255, Math.round(pos(v) * 255))) * 3;
      // older clear views (clarity) are drawn a little lighter
      set(px, o, table[c], table[c + 1], table[c + 2], kind === 'clarity' && age ? (age[k] >= 2 ? 150 : 215) : 215);
    } };
  });
}
function fishOverlay(g, key) {
  const f = SETTINGS.fishTemps[key], sc = g.scale, ok0 = f.ok[0] * sc, ok1 = f.ok[1] * sc, b0 = f.best[0] * sc, b1 = f.best[1] * sc;
  return paint(g, `fish-${key}-${f.ok}-${f.best}`, () => ({ fn: (k, px, o) => {
    const v = g.v[k]; if (v == null) return;
    if (v >= b0 && v <= b1) set(px, o, FISH_BEST[0], FISH_BEST[1], FISH_BEST[2], 120);
    else if (v < ok0 || v > ok1) set(px, o, 40, 40, 48, 170); // too cold or too warm: greyed out
    // ok but not best: left clear, so the temp colors show
  } }));
}
// Pre-draw the two main pictures in the background so the map opens instantly.
export function warmOverlays(sh) {
  const go = async () => {
    if (sh?.sst?.v) { await gridOverlay(sh.sst, 'sst'); breakLines(sh.sst); }
    if (sh?.clarity?.v) await gridOverlay(sh.clarity, 'clarity');
  };
  (window.requestIdleCallback || (f => setTimeout(f, 1500)))(go);
}

// ---------- fish water at my spots ----------
let mapFish = null; // fish picked on the map (kept when switching looks; back to none when you leave the Map tab)
function fishAtSpot(g, f, lat, lon) {
  const sc = g.scale, N = g.nlon;
  const i0 = Math.round((lat - g.lat0) / g.dlat), j0 = Math.round((lon - g.lon0) / g.dlon);
  let here = null;
  for (let r = 0; r <= 2 && here == null; r++) for (let di = -r; di <= r && here == null; di++) for (let dj = -r; dj <= r; dj++) {
    const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= g.nlat || j >= N) continue;
    const v = g.v[i * N + j]; if (v != null) { here = v / sc; break; }
  }
  const isBest = v => v != null && v >= f.best[0] * sc && v <= f.best[1] * sc;
  const reachLat = Math.ceil(SETTINGS.fishSearchMiles / 69 / g.dlat), reachLon = Math.ceil(SETTINGS.fishSearchMiles / (69 * Math.cos(lat * Math.PI / 180)) / g.dlon);
  let best = null;
  for (let i = Math.max(0, i0 - reachLat); i <= Math.min(g.nlat - 1, i0 + reachLat); i++) {
    const la = g.lat0 + i * g.dlat;
    for (let j = Math.max(0, j0 - reachLon); j <= Math.min(N - 1, j0 + reachLon); j++) {
      if (!isBest(g.v[i * N + j])) continue;
      const lo = g.lon0 + j * g.dlon, d = distMi(lat, lon, la, lo);
      if (d <= SETTINGS.fishSearchMiles && (!best || d < best.d)) best = { d, la, lo };
    }
  }
  const word = here == null ? null : here >= f.best[0] && here <= f.best[1] ? 'best' : here >= f.ok[0] && here <= f.ok[1] ? 'ok' : here < f.ok[0] ? 'cold' : 'warm';
  return { here, word, best: best && { miles: best.d, dir: compass(bearing(lat, lon, best.la, best.lo)), lat: best.la, lon: best.lo } };
}

// ---------- likely spots for a fish ----------
// Must have: best temp (where the 2 km satellite saw the water), a temp break within breakMiles,
// the fish's usual depth, and clear enough water (where the clarity satellite saw it).
// Ranked by how well the temp fits and how close the break is, plus extra points for a ledge, a color edge,
// a weedline and your own catch temps. Then spread out so the dots don't pile up.
const likelyCache = new Map(), breakNear = new WeakMap();
export function likelySpots(g, cl, key, ex, mine) {
  const f = SETTINGS.fishTemps[key], L_ = SETTINGS.likely, B = L_.bonus;
  const ck = `${key}|${g.time}|${cl?.time}|${ex?.depth ? 1 : 0}|${ex?.weed?.time}|${mine ? mine.temp : ''}|${JSON.stringify(f)}`;
  if (likelyCache.has(ck)) return likelyCache.get(ck);
  const sc = g.scale, N = g.nlon, M = g.nlat;
  if (!breakNear.has(g)) breakNear.set(g, distCells(breaksFor(g), M, N));
  const near = breakNear.get(g), R = Math.max(1, Math.round(L_.breakMiles / 69 / g.dlat));
  const mid = (f.best[0] + f.best[1]) / 2, half = (f.best[1] - f.best[0]) / 2;
  const kdAt = (la, lo) => {
    if (!cl?.v) return undefined;
    const i0 = Math.round((la - cl.lat0) / cl.dlat), j0 = Math.round((lo - cl.lon0) / cl.dlon);
    for (let r = 0; r <= 1; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
      const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= cl.nlat || j >= cl.nlon) continue;
      const v = cl.v[i * cl.nlon + j]; if (v != null) return v / cl.scale;
    }
    return null; // clouds or land on every pass
  };
  const cx = [], cs = [];
  for (let x = 0; x < N * M; x++) {
    if (near[x] > R) continue;
    const v = g.v[x]; if (v == null) continue;
    const t = v / sc; if (t < f.best[0] || t > f.best[1]) continue;
    if (g.src && g.src[x] !== 1) continue;
    cx.push(x); cs.push(1 - Math.abs(t - mid) / (half || 1) + (1 - near[x] / (R + 1)));
  }
  const order = Uint32Array.from(cx.keys()).sort((a, b) => cs[b] - cs[a]);
  // check the best few hundred in detail (depth, clarity, extras), then keep the top ones, spread out
  const blocked = new Uint8Array(N * M);
  const block = (i, j, miles) => {
    const bLat = Math.floor(miles / 69 / g.dlat), bLon = Math.floor(miles / (69 * Math.cos((g.lat0 + i * g.dlat) * Math.PI / 180)) / g.dlon);
    for (let ii = Math.max(0, i - bLat); ii <= Math.min(M - 1, i + bLat); ii++) {
      const dy = (ii - i) / (bLat || 1);
      for (let jj = Math.max(0, j - bLon); jj <= Math.min(N - 1, j + bLon); jj++) { const dx = (jj - j) / (bLon || 1); if (dx * dx + dy * dy <= 1) blocked[ii * N + jj] = 1; }
    }
  };
  const checked = [];
  for (const o of order) {
    if (checked.length >= L_.maxStars * 25) break;
    const x = cx[o]; if (blocked[x]) continue;
    const i = Math.floor(x / N), j = x % N, la = g.lat0 + i * g.dlat, lo = g.lon0 + j * g.dlon;
    const kd = kdAt(la, lo);
    if (f.clearMax != null && kd != null && kd > f.clearMax) { blocked[x] = 1; continue; }
    const ft = depthAt(ex?.depth, la, lo);
    if (ex?.depth) {
      if (ft == null || ft < f.depth[0] || ft > f.depth[1]) { block(i, j, 2); continue; } // wrong depth here and right around it
    }
    const t = g.v[x] / sc;
    const ledge = ex?.depth ? ledgeMiles(ex.depth, la, lo) : null;
    const edge = edgeMiles(cl, la, lo), weed = f.weed ? weedMiles(ex?.weed, la, lo) : null;
    const inMine = mine?.temp && t >= mine.temp[0] && t <= mine.temp[1];
    const nm = L_.nearMiles;
    let score = cs[o];
    if (ledge != null && ledge <= nm) score += B.ledge;
    if (edge != null && edge <= nm) score += B.colorEdge;
    if (weed != null && weed <= nm) score += B.weed * f.weed;
    if (inMine) score += B.myTemps;
    checked.push({ lat: la, lon: lo, t, breakMi: near[x] * g.dlat * 69, kd, ft, ledge, edge, weed, inMine, score, i, j });
    block(i, j, 3); // neighbours of a checked cell would repeat it
  }
  checked.sort((a, b) => b.score - a.score);
  const out = [];
  for (const c of checked) {
    if (out.length >= L_.maxStars) break;
    if (out.some(p => distMi(c.lat, c.lon, p.lat, p.lon) < L_.spacingMiles)) continue;
    out.push(c);
  }
  likelyCache.set(ck, out);
  return out;
}

// ---------- the map screen: Standard, Water temp, Water clarity (the same fish and layers on all three) ----------
const LAYER_NAMES = { breaks: 'Temp breaks', trail: 'Break movement', depth: 'Depth', edges: 'Color edges', weed: 'Weed', currents: 'Currents' };
const LAYER_ICONS = { breaks: 'line', trail: 'move', depth: 'wave', edges: 'layers', weed: 'leaf', currents: 'current' };
const LAYERS = ['breaks', 'trail', 'depth', 'edges', 'weed', 'currents'];
const HIST = 3; // days of water temp history kept (break movement, live migration)
const shortDay = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const miTxt = m => m < 1 ? 'under 1 mi' : `${Math.round(m)} mi`;
const swatch = (style) => `<span style="display:inline-block;width:18px;height:0;border-top:${style};vertical-align:middle;margin-right:6px"></span>`;
const MIGR = { best: '#4c3a8f', ok: '#8b7cc4', off: '#8f99a5' }; // migration route: fish's best water, its ok water, too cold or warm

// Your choices carry over when you switch looks, and go back to the defaults when you leave the Map tab.
const DEFAULT_ON = { breaks: true };
let mapOn = { ...DEFAULT_ON }, mapDay = 0;
addEventListener('hashchange', e => { if (!/#\/(map|temp)/.test(e.newURL)) { mapFish = null; mapOn = { ...DEFAULT_ON }; mapDay = 0; } });

// Live and typical migration for a fish. live = per route: { path, now, prev } from liveFront (null while loading).
const MONTHS = [lang() === 'es' ? 'E' : 'J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']; // January is "Enero" in Spanish
const MOVE_MI = 20; // the fish's water must grow or shrink this much in 3 days to count as a move (smaller is noise)
// Compares how many miles of the route have water the fish can use (as a share of what the satellite saw, so clouds
// on one day don't count as a move). Growing = spreading away from the Keys; shrinking = pulling back toward them.
function liveMove(l) {
  if (!l?.now || !l.prev) return null;
  if (l.now.seen < 0.3 || l.prev.seen < 0.3 || !l.now.seenMi || !l.prev.seenMi) return null;
  const d = (l.now.reach / l.now.seenMi - l.prev.reach / l.prev.seenMi) * l.now.len;
  return Math.abs(d) >= MOVE_MI ? { dir: d > 0 ? 'north' : 'south', mi: Math.abs(d) } : { dir: null, mi: Math.abs(d) };
}
export function migrationCard(key, live, ctx = {}) {
  const mg = MIGRATION[key]; if (!mg) return '';
  const f = SETTINGS.fishTemps[key], month = new Date().getMonth() + 1;
  const monthName = new Date().toLocaleDateString('en-US', { month: 'long' });
  const words = { peak: 'peak season', around: 'around', few: 'few or none' };
  const grid = `<div class="mgrid"><span></span>${MONTHS.map((m, i) => `<b class="${i + 1 === month ? 'now' : ''}">${m}</b>`).join('')}
    ${mg.areas.map(a => `<span>${esc(a.name)}</span>${MONTHS.map((_, i) => { const w = areaWord(a, i + 1); return `<i class="${w === 'peak' ? 'pk' : w === 'around' ? 'ar' : ''}${i + 1 === month ? ' now' : ''}" title="${MONTHS[i]}: ${words[w]}"></i>`; }).join('')}`).join('')}</div>`;
  const nowAreas = mg.areas.map(a => `${esc(a.name)}: <b>${words[areaWord(a, month)]}</b>`).join(' · ');
  const moves = mg.routes.map(r => { const d = routeDir(r, month); return d ? `moving ${esc(dirWord(r.path, d))} along the ${esc(PATHS[r.path].name)}` : null; }).filter(Boolean);
  // live part
  let liveHtml;
  if (!mg.routes.length) liveHtml = `<div class="sm" style="font-size:14px">${esc(f.name)} don't make one long run; they stay in the same areas and shift with the water. The ${esc(f.name.toLowerCase())} water on the map is the live picture.</div>`;
  else if (!live) liveHtml = '<div class="sm">Checking the water along the routes...</div>';
  else liveHtml = live.map(l => {
    const p = PATHS[l.path], n = l.now;
    let where;
    if (!n || n.seen < 0.3) where = `Not enough clear satellite views along the ${esc(p.name)} right now.`;
    else if (!n.edge) where = `No ${esc(f.name.toLowerCase())} water (${f.ok[0]}&deg;F or warmer) where the ${esc(p.name)} route starts right now: too ${n.why === 'warm' ? 'warm' : 'cold'}.`;
    else if (n.full) where = `${esc(f.name)} water (${f.ok[0]}&deg;F or warmer) runs the whole ${esc(p.name)} route.`;
    else where = `${esc(f.name)} water (${f.ok[0]}&deg;F or warmer) reaches <b>${esc(ctx.area ? ctx.area(n.edge.lat, n.edge.lon) : `${n.edge.lat.toFixed(1)}, ${n.edge.lon.toFixed(1)}`)}</b>, then turns too cold.`;
    const mv = liveMove(l);
    const since = ctx.prevDay ? ` since ${esc(ctx.prevDay)}` : '';
    const move = !l.prev ? (ctx.prevNote || '') : !mv ? '' : mv.dir ? ` <b>${mv.dir === 'north' ? 'Spreading' : 'Pulling back'} ${esc(dirWord(l.path, mv.dir).replace(/^back /, ''))}: about ${Math.round(mv.mi / 5) * 5} ${mv.dir === 'north' ? 'more' : 'fewer'} miles of ${esc(f.name.toLowerCase())} water${since}.</b>` : ` About the same as 3 days before${ctx.prevDay ? ` (${esc(ctx.prevDay)})` : ''}.`;
    return `<div class="sm" style="font-size:14px"><b>${esc(p.name)}:</b> ${where}${move}</div>`;
  }).join('');
  return `<div class="card" style="display:flex;flex-direction:column;gap:8px">
    <div style="font-weight:700">${esc(f.name)} migration</div>
    <div class="lbl" style="margin:0">Now, from live water temps</div>
    ${liveHtml}
    ${mg.routes.length ? `<div class="sm" style="display:flex;gap:12px;flex-wrap:wrap"><span>${swatch(`5px solid ${MIGR.best}`)}Best water</span><span>${swatch(`4px solid ${MIGR.ok}`)}Ok water</span><span>${swatch(`3px dashed ${MIGR.off}`)}Too cold or warm</span><span><span class="dot" style="background:#fff;border:3px solid ${MIGR.best}"></span>Edge</span></div>` : ''}
    <div class="sm">${tag('estimate')} From the newest NOAA water temp picture${ctx.prevDay ? `, compared with ${esc(ctx.prevDay)} (3 days before)` : ''}. It updates every time NOAA sends a new picture. It follows the fish's water, not tagged fish: they also follow bait.</div>
    <div class="lbl" style="margin:4px 0 0">Typical year</div>
    <div class="sm">${esc(mg.summary)}</div>
    ${grid}
    <div class="sm" style="display:flex;gap:12px;flex-wrap:wrap"><span><i class="mkey pk"></i>Peak</span><span><i class="mkey ar"></i>Around</span><span><i class="mkey"></i>Few or none</span></div>
    <div class="sm" style="font-size:14px"><b>${esc(monthName)}:</b> ${nowAreas}. ${moves.length ? `Usually ${moves.join(' and ')}.` : mg.routes.length ? 'Usually staying put this month.' : ''}</div>
    <div class="sm">${tag('estimate')} From NOAA Fisheries and Florida FWC species profiles and long-running fishing reports.</div></div>`;
}

const KINDS = { std: 'Standard', sst: 'Water temp', clarity: 'Water clarity' };
route(/^\/map$/, () => mapPage('std'));
route(/^\/temp(?:\/(chl|clarity))?$/, kindArg => mapPage(kindArg ? 'clarity' : 'sst'));

async function mapPage(kind) {
  const on = mapOn;
  show(`<div class="hmapwrap mpwrap"><div id="map" class="mapfull">${kind === 'std' ? '' : '<div class="maploading">Loading satellite picture...</div>'}</div>
      <div class="mtop">${mapHead(kind)}
        <div class="chips mfish" id="fishChips" role="group" aria-label="Show water for a fish"><button class="chip ${mapFish ? '' : 'on'}" data-f="">${hi('fish', 15)}${kind === 'sst' ? 'All temps' : 'No fish'}</button>${Object.entries(SETTINGS.fishTemps).map(([k, f]) => `<button class="chip ${mapFish === k ? 'on' : ''}" data-f="${k}">${esc(f.name)}</button>`).join('')}</div></div>
      <div class="mlegpill" id="mleg" hidden></div></div>
    <div class="hsheet"><div class="grab"></div><div id="hsheet">
      <div id="msg"></div>
      <div class="mdaybox" id="dayBox" hidden><div class="hshead"><h2 id="dayLbl">Water temp day</h2></div>
        <div class="mdays" id="dayChips" role="group" aria-label="Day of the water temp picture"></div></div>
      <div class="hshead"><h2>Layers</h2></div>
      <div class="ltiles" id="layerChips" role="group" aria-label="Map layers">${LAYERS.map(l => `<button class="ltile ${on[l] ? 'on' : ''}" data-l="${l}" aria-pressed="${!!on[l]}"><span class="aic">${hi(LAYER_ICONS[l], 20)}</span><span>${LAYER_NAMES[l]}</span></button>`).join('')}</div>
      <div id="fishLeg"></div>
      ${kind === 'std' ? ADD_TOOLS : ''}
      ${SPOT_KEY}
      <div id="below"></div>
      <details class="minfo"><summary>${hi('info', 18)}<span>What the colors and lines mean</span>${hi('chev', 18)}</summary><div class="minfob"><div id="leg"></div><div id="layerLeg"></div></div></details>
      <div id="sheet" class="sheet" hidden></div>
    </div></div>`, 'map');
  const id = current();
  const sh = await getShared();
  if (id !== current()) return;
  const el = document.getElementById('map');
  el.innerHTML = '';
  const hadView = !!lastView;
  map = baseMap(el, { center: [25.4, -82.5], zoom: 6 });
  if (!map) return;

  // layer order: pictures (bottom), lines, then dots and spots (top)
  for (const [p, z] of [['pics', 390], ['lines', 410], ['marks', 420]]) map.createPane(p).style.zIndex = z;
  map.getPane('pics').style.pointerEvents = 'none';
  const linesR = L().canvas({ pane: 'lines' }), marksR = L().canvas({ pane: 'marks' });
  const groups = {}; for (const n of ['pics', 'brk', 'depth', 'edges', 'weed', 'currents', 'migr', 'dots']) groups[n] = L().layerGroup().addTo(map);
  map.on('zoomend', () => { const zf = brkWeight(map.getZoom()) / 2.4; groups.brk.eachLayer(l => l.setStyle({ weight: l.options.baseW * zf })); });
  spotTools(sh, marksR);

  const g0 = kind === 'clarity' ? sh.clarity : sh.sst; // the look's own picture (water temp for Standard)
  const base = kind === 'std' ? null : await gridOverlay(g0, kind);
  if (id !== current()) return;
  if (!hadView) { // start on your spots, like Home
    const all = [...store.spots(), ...store.points()];
    if (all.length) map.fitBounds(L().latLngBounds(all.map(p => [p.lat, p.lon])).pad(kind === 'std' ? 0.15 : 0.35), { maxZoom: 9 });
    else if (base) map.fitBounds(base.bounds);
  }
  if (kind !== 'std' && !g0?.v) document.getElementById('below').innerHTML = '<div class="card">No satellite picture saved yet. It downloads with the next update.</div>';

  let ex = null; // depth, currents, weed: downloaded in the background
  const exP = loadExtras().then(x => { ex = x; return x; });
  const days = [sh.sst];
  const dayGrid = async n => { if (n === 0) return days[0]; if (n > HIST) return null; if (days[n] === undefined) days[n] = await loadSstDay(n); return days[n]; };
  // your own catch temps count only once there are enough catches of that fish
  const mine = () => { const s = mapFish ? myPatterns(store.log()).species[mapFish] : null; return s && s.n >= SETTINGS.myPatterns.minPerFish ? s : null; };
  const area = (la, lo) => describePoint(la, lo, sh).area;
  let overlayMeta = base || { lo: 60, hi: 90 };
  let migr = null; // last live migration result, redrawn on zoom

  let token = 0;
  async function render() {
    const my = ++token, stale = () => my !== token || id !== current();
    const g = await dayGrid(mapDay); // water temp picture for the picked day (breaks, fish, migration)
    if (stale()) return;
    const needEx = on.depth || on.weed || on.currents || mapFish;
    if (needEx && !ex) { await exP; if (stale()) return; }
    const cl = sh.clarity;
    const needHist = (on.trail || (mapFish && MIGRATION[mapFish]?.routes.length && mapDay === 0)) && days[Math.min(HIST, mapDay + (on.trail ? 1 : HIST))] === undefined;
    if (needHist) document.getElementById('msg').innerHTML = '<div class="card sm mload">Loading the earlier days\' water temp pictures (about 0.5 MB each, once)...</div>';
    // pictures
    const pics = [];
    if (kind === 'sst' && g?.v) pics.push([await gridOverlay(g, 'sst'), 1]);
    if (kind === 'clarity' && g0?.v) pics.push([base, 1]);
    if (mapFish && kind !== 'clarity' && g?.v) pics.push([await fishOverlay(g, mapFish), 2]);
    // temp break lines: earlier days in grey (Break movement), the shown day in navy on top
    const brkSets = [];
    if (on.trail && g?.v) {
      const d1 = mapDay + 1 <= HIST ? await dayGrid(mapDay + 1).catch(() => null) : null, d2 = mapDay + 2 <= HIST ? await dayGrid(mapDay + 2).catch(() => null) : null;
      if (d2?.v) brkSets.push([breakLines(d2), `rgb(${COLORS.trail2})`, 2, 0.85]);
      if (d1?.v) brkSets.push([breakLines(d1), `rgb(${COLORS.trail1})`, 2.2, 0.9]);
    }
    if (on.breaks && g?.v) brkSets.push([breakLines(g), '#0b2540', 2.6, 0.8]);
    // live migration: the newest picture against the one 3 days before
    migr = null;
    if (mapFish && MIGRATION[mapFish]?.routes.length && g?.v) {
      const prev = mapDay === 0 ? await dayGrid(HIST).catch(() => null) : null;
      const f = SETTINGS.fishTemps[mapFish];
      migr = { key: mapFish, prevDay: prev?.time ? shortDay(prev.time) : null, routes: MIGRATION[mapFish].routes.map(r => ({ path: r.path, r, now: liveFront(g, f, r.path), prev: prev?.v ? liveFront(prev, f, r.path) : null })) };
    }
    if (stale()) return;
    if (kind === 'sst' && pics[0]?.[0]) overlayMeta = pics[0][0];
    groups.pics.clearLayers();
    for (const [o, z] of pics) if (o) L().imageOverlay(o.url, o.bounds, { pane: 'pics', opacity: z === 1 ? 0.85 : 1, interactive: false, zIndex: z }).addTo(groups.pics);
    // lines and marks
    for (const n of ['brk', 'depth', 'edges', 'weed', 'currents', 'dots']) groups[n].clearLayers();
    const zf = brkWeight(map.getZoom()) / 2.4;
    for (const [lines, color, weight, opacity] of brkSets) {
      if (color === '#0b2540') L().polyline(lines, { renderer: linesR, color: '#ffffff', baseW: weight + 1.6, weight: (weight + 1.6) * zf, opacity: 0.3, lineCap: 'round', lineJoin: 'round', interactive: false, smoothFactor: 1 }).addTo(groups.brk);
      L().polyline(lines, { renderer: linesR, color, baseW: weight, weight: weight * zf, opacity, lineCap: 'round', lineJoin: 'round', interactive: false, smoothFactor: 1 }).addTo(groups.brk);
    }
    // depth: a faint dark edge under each white dashed line, so it shows on light colors too
    if (on.depth && ex?.depth) depthLines(ex.depth).forEach(({ lines }, n) => {
      L().polyline(lines, { renderer: linesR, color: '#0b2540', weight: 2.4 + n * 0.6, opacity: 0.25, interactive: false, smoothFactor: 1.5 }).addTo(groups.depth);
      L().polyline(lines, { renderer: linesR, color: kind === 'std' ? '#4f6b8a' : COLORS.depth, weight: 0.9 + n * 0.6, opacity: 0.9, dashArray: '5 4', interactive: false, smoothFactor: 1.5 }).addTo(groups.depth);
    });
    if (on.edges && cl?.v) L().polyline(edgeLines(cl), { renderer: linesR, color: COLORS.edge, weight: 2, opacity: 0.9, interactive: false, smoothFactor: 1 }).addTo(groups.edges);
    if (on.weed && ex?.weed) for (const [la, lo] of weedCells(ex.weed)) L().circleMarker([la, lo], { renderer: linesR, radius: 2.2, stroke: false, fillColor: COLORS.weed, fillOpacity: 0.9, interactive: false }).addTo(groups.weed);
    if (on.currents && ex?.ocean) drawCurrents();
    drawMigration();
    // likely spots
    let stars = [];
    if (mapFish && g?.v) {
      const f = SETTINGS.fishTemps[mapFish];
      stars = likelySpots(g, cl, mapFish, ex, mine());
      for (const p of stars) {
        const lines = [`${p.t.toFixed(1)}&deg;F, ${esc(f.name.toLowerCase())}'s best temp`, `${p.breakMi < 1 ? 'On' : `${Math.round(p.breakMi)} mi from`} a temp break`];
        if (p.ft != null) lines.push(`${p.ft.toLocaleString()} ft deep${p.ledge != null && p.ledge <= SETTINGS.likely.nearMiles ? `, ledge ${p.ledge < 1 ? 'right here' : `${Math.round(p.ledge)} mi away`}` : ''}`);
        if (p.edge != null && p.edge <= SETTINGS.likely.nearMiles) lines.push(`Blue-green color edge ${p.edge < 1 ? 'right here' : `${Math.round(p.edge)} mi away`}`);
        if (p.weed != null && p.weed <= SETTINGS.likely.nearMiles) lines.push(`Weed ${p.weed < 1 ? 'right here' : `${Math.round(p.weed)} mi away`}`);
        lines.push(p.kd == null ? 'Water clarity not seen (clouds)' : esc(clarityWord(p.kd)));
        if (p.inMine) lines.push('<b>Matches the temps of your own catches</b>');
        const c = currentHere(p.lat, p.lon); if (c && c.kt >= 0.3) lines.push(`Current ${c.kt.toFixed(1)} kt toward ${c.dir}`);
        L().circleMarker([p.lat, p.lon], { renderer: marksR, radius: 6.5, color: DOT.ring, weight: 2.5, fillColor: DOT.fill, fillOpacity: 1, bubblingMouseEvents: false }).addTo(groups.dots)
          .bindPopup(`<b>Likely ${esc(f.name.toLowerCase())} spot</b> ${tag('estimate')}<br>${lines.join('<br>')}<br><span class="sm">${p.lat.toFixed(3)}, ${p.lon.toFixed(3)}</span>`);
      }
    }
    legends(g, stars);
    lists(g);
    drawDays();
  }

  // satellite currents are only reliable away from the coast: over water 300 ft or deeper
  const deepEnough = (la, lo) => { const ft = depthAt(ex?.depth, la, lo); return ex?.depth ? ft != null && ft >= 300 : true; };
  const currentHere = (la, lo) => deepEnough(la, lo) ? currentAt(ex?.ocean, la, lo) : null;
  function drawCurrents() {
    groups.currents.clearLayers();
    const oc = ex.ocean, z = map.getZoom(), every = z <= 5 ? 3 : z <= 6 ? 2 : 1, step = oc.dlat * every;
    const col = kind === 'std' ? '#2c4a6b' : COLORS.current;
    for (const a of currentArrows(oc, every)) {
      if (!deepEnough(a.lat, a.lon)) continue;
      const len = step * Math.min(0.6, 0.2 + a.kt * 0.15), c = Math.cos(a.lat * Math.PI / 180);
      const tip = [a.lat + Math.cos(a.toward) * len / 2, a.lon + Math.sin(a.toward) * len / 2 / c];
      const tail = [a.lat - Math.cos(a.toward) * len / 2, a.lon - Math.sin(a.toward) * len / 2 / c];
      const hl = len * 0.35, wing = s => [tip[0] - Math.cos(a.toward + s) * hl, tip[1] - Math.sin(a.toward + s) * hl / c];
      L().polyline([[tail, tip], [wing(0.45), tip, wing(-0.45)]], { renderer: linesR, color: col, weight: a.kt >= 1.5 ? 1.6 : 1, opacity: a.kt >= 1 ? 0.85 : 0.6, interactive: false }).addTo(groups.currents);
    }
    const e = eddyLines(oc);
    L().polyline(e.warm, { renderer: linesR, color: COLORS.warm, weight: 1.6, opacity: 0.85, dashArray: '7 5', interactive: false }).addTo(groups.currents);
    L().polyline(e.cold, { renderer: linesR, color: COLORS.cold, weight: 1.6, opacity: 0.85, dashArray: '7 5', interactive: false }).addTo(groups.currents);
  }

  // The route, colored by the fish's water along it today, with arrows the way the water (or a typical year) is moving.
  function drawMigration() {
    groups.migr.clearLayers();
    if (!migr || migr.key !== mapFish) return;
    const f = SETTINGS.fishTemps[mapFish], month = new Date().getMonth() + 1, z = map.getZoom(), px = 360 / (256 * 2 ** z);
    for (const l of migr.routes) {
      const n = l.now; if (!n) continue;
      const p = PATHS[l.path], S = n.samples;
      // white halo so the route stands out on every look
      L().polyline(S.map(s => [s.lat, s.lon]), { renderer: linesR, color: '#ffffff', weight: 10, opacity: 0.55, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(groups.migr);
      // runs of the same kind of water
      const style = c => c === 'best' ? { color: MIGR.best, weight: 6, opacity: 0.95 } : c === 'ok' ? { color: MIGR.ok, weight: 5, opacity: 0.9 } : c ? { color: MIGR.off, weight: 3, opacity: 0.8, dashArray: '6 6' } : { color: MIGR.off, weight: 2, opacity: 0.6, dashArray: '1 6' };
      let run = [S[0]];
      const flush = () => { if (run.length > 1) L().polyline(run.map(s => [s.lat, s.lon]), { renderer: linesR, lineCap: 'round', interactive: false, ...style(run[1].cls) }).addTo(groups.migr); };
      for (let k = 1; k < S.length; k++) { if (S[k].cls !== run[run.length - 1].cls && run.length > 1) { flush(); run = [S[k - 1]]; } run.push(S[k]); }
      flush();
      // a wide invisible line for the tooltip
      const mv = liveMove(l), seasonal = routeDir(l.r, month), dir = mv?.dir || seasonal;
      const tip = `<b>${esc(f.name)} route: ${esc(p.name)}</b><br>${mv?.dir ? `${mv.dir === 'north' ? 'Spreading' : 'Pulling back'} ${esc(dirWord(l.path, mv.dir).replace(/^back /, ''))}: about ${Math.round(mv.mi / 5) * 5} ${mv.dir === 'north' ? 'more' : 'fewer'} miles of fish water than 3 days before` : mv ? 'Fish water about the same as 3 days before' : 'Not compared yet'}<br>Typical ${esc(new Date().toLocaleDateString('en-US', { month: 'long' }))}: ${seasonal ? `moving ${esc(dirWord(l.path, seasonal))}` : 'staying put'} ${tag('estimate')}`;
      L().polyline(S.map(s => [s.lat, s.lon]), { renderer: linesR, color: '#000', weight: 18, opacity: 0, bubblingMouseEvents: false }).bindTooltip(tip, { sticky: true }).addTo(groups.migr);
      // arrows along the fish's water, about every 70 mi
      if (dir) {
        const last = n.full ? S.length - 1 : n.edge ? S.indexOf(n.edge) : -1;
        const hl = 13 * px;
        for (let k = 6; k < last; k += 14) {
          let [a, b] = [S[k - 1], S[k + 1]]; if (!b) break; if (dir === 'south') [a, b] = [b, a];
          const m = S[k], c = Math.cos(m.lat * Math.PI / 180), ang = Math.atan2((b.lon - a.lon) * c, b.lat - a.lat);
          const pt = s => [m.lat + Math.cos(ang + s) * hl * (s ? 0.7 : 1), m.lon + Math.sin(ang + s) * hl * (s ? 0.7 : 1) / c];
          L().polygon([pt(0), pt(Math.PI - 0.55), pt(Math.PI + 0.55)], { renderer: linesR, color: '#ffffff', weight: 1.5, fillColor: MIGR.best, fillOpacity: 1, interactive: false }).addTo(groups.migr);
        }
      }
      // the edge of the fish's water
      if (n.edge && !n.full) L().circleMarker([n.edge.lat, n.edge.lon], { renderer: marksR, radius: 7, color: MIGR.best, weight: 3, fillColor: '#ffffff', fillOpacity: 1, bubblingMouseEvents: false })
        .bindTooltip(`<b>Edge of ${esc(f.name.toLowerCase())} water</b> (${f.ok[0]}&deg;F or warmer)<br>${esc(area(n.edge.lat, n.edge.lon))}<br>Past here it's too ${n.why === 'warm' ? 'warm' : 'cold'} ${tag('estimate')}`).addTo(groups.migr);
    }
  }
  map.on('zoomend', () => { if (on.currents && ex?.ocean) drawCurrents(); drawMigration(); });

  function legends(g, stars) {
    const leg = document.getElementById('leg'), pill = document.getElementById('mleg');
    // the short color key floats on the map; the full notes are in "What the colors and lines mean"
    const pillHtml = kind === 'sst' && g?.v ? `<span>${overlayMeta.lo}&deg;</span><i style="background:linear-gradient(90deg,${SST_COLORS.join(',')})"></i><span>${overlayMeta.hi}&deg;F</span>`
      : kind === 'clarity' && g0?.v ? `<span>Clear</span><i style="background:linear-gradient(90deg,${CLARITY_COLORS.join(',')})"></i><span>Murky</span>`
      : kind === 'sst' ? '<span>That day\'s picture is not saved yet</span>' : '';
    pill.innerHTML = pillHtml; pill.hidden = !pillHtml;
    const ml = document.querySelector('#msg .mload'); if (ml) ml.remove();
    if (kind === 'sst') leg.innerHTML = g?.v ? `<div class="legendbar" style="background:linear-gradient(90deg,${SST_COLORS.join(',')})"></div><div class="row sm"><span>${overlayMeta.lo}&deg;F</span><span>${Math.round((overlayMeta.lo + overlayMeta.hi) / 2)}&deg;F</span><span>${overlayMeta.hi}&deg;F</span></div>
         <div class="sm">${tag('measured')} NOAA satellite, 2 km detail, picture from ${esc(shortDay(g.time))} (${esc(fmtAge(Date.parse(g.time)))}). Where clouds blocked the view, NOAA's gap-free 5 km blend fills in${g.fillTime ? ` (${esc(fmtAge(Date.parse(g.fillTime)))})` : ''}. Tap the map for the temp at any point.</div>` : '<div class="card sm">That day\'s picture is not saved yet. It downloads with the next update.</div>';
    else if (kind === 'clarity') leg.innerHTML = g0?.v ? `<div class="legendbar" style="background:linear-gradient(90deg,${CLARITY_COLORS.join(',')})"></div><div class="row sm"><span>Very clear</span><span>Blue-green</span><span>Green</span><span>Murky</span></div>
         <div class="sm">${tag('measured')} NOAA-20 and NOAA-21 satellites (Kd490: how fast sunlight fades with depth), newest clear view from the last 4 days, latest ${esc(fmtAge(Date.parse(g0.time)))}. Lighter areas are 2 or more days old. Blank = land or clouds every day. Tap the map for any point.</div>` : '';
    else leg.innerHTML = '<div class="sm">Tap the map for the water temp, clarity, depth and current at any point.</div>';
    const L_ = [];
    if (on.breaks) L_.push(`<div>${swatch('3px solid #0b2540')}Temp breaks: ${SETTINGS.limits.tempBreakMinF}&deg;F or more within about ${SETTINGS.limits.tempBreakMiles} mi, such as Gulf Stream and Loop Current edges. ${tag('measured')} NOAA water temp satellite${g?.time ? `, ${esc(shortDay(g.time))}` : ''}.</div>`);
    if (on.trail) L_.push(`<div>${swatch(`3px solid rgb(${COLORS.trail1})`)}Breaks 1 day earlier &nbsp;${swatch(`3px solid rgb(${COLORS.trail2})`)}2 days earlier. ${tag('measured')} Same NOAA satellite. Compare with the navy lines to see which way the edges are moving.</div>`);
    if (on.depth) L_.push(ex?.depth ? `<div>${swatch('2px dashed #9fb0c2')}Depth lines: ${SETTINGS.depthLines.join(', ')} ft (thicker = deeper). ${tag('measured')} NOAA ETOPO 2022 sea floor model, ~1 mi detail. Use your chart and sounder for exact depths.</div>` : '<div>Depth is still downloading...</div>');
    if (on.edges) L_.push(`<div>${swatch(`2px solid ${COLORS.edge}`)}Color edges: clear blue water meets greener water (often a bait line). ${tag('measured')} NOAA-20/21 clarity satellite, ${esc(fmtAge(Date.parse(sh.clarity?.time)))}. Gaps = clouds.</div>`);
    if (on.weed) L_.push(ex?.weed ? `<div><span class="dot" style="background:${COLORS.weed}"></span>Weed (sargassum). ${tag('measured')} USF / NOAA floating algae satellites, 7-day view to ${esc(shortDay(ex.weed.time))}. Weed drifts, so lines move from day to day. Only marked in water over 65 ft deep, 3+ mi from land.</div>` : '<div>Weed is still downloading...</div>');
    if (on.currents) L_.push(ex?.ocean ? `<div>${swatch(`2px solid ${kind === 'std' ? '#2c4a6b' : '#9fb0c2'}`)}Current arrows (bolder = 1.5 kt or more) &nbsp;${swatch(`2px dashed ${COLORS.warm}`)}warm eddy &nbsp;${swatch(`2px dashed ${COLORS.cold}`)}cold eddy. ${tag('measured')} NOAA satellite sea height, 25 km detail, ${esc(shortDay(ex.ocean.time))}. Shows the big currents (Gulf Stream, Loop Current) over water 300 ft or deeper; near shore, use the tide current on each spot's page.</div>` : '<div>Currents are still downloading...</div>');
    document.getElementById('layerLeg').innerHTML = L_.length ? `<div class="card sm" style="display:flex;flex-direction:column;gap:8px">${L_.join('')}</div>` : '';
    const fl = document.getElementById('fishLeg');
    if (!mapFish) { fl.innerHTML = '<div class="mtip">' + hi('fish', 18) + '<span>Tap a fish on the map (Mahi, Sailfish...) to see its best water, likely spots and its migration.</span></div>'; return; }
    const f = SETTINGS.fishTemps[mapFish], m = mine();
    const must = [`best temp`, `a temp break within ${SETTINGS.likely.breakMiles} mi`, `${f.depth[0]}${f.depth[1] >= 20000 ? '+' : `-${f.depth[1]}`} ft deep`];
    if (f.clearMax != null) must.push(f.clearMax <= 0.1 ? 'clear blue water' : 'blue-green or clearer water');
    const migrCard = migrationCard(mapFish, migr?.routes, { area, prevDay: migr?.prevDay, prevNote: mapDay > 0 ? ' Pick "Newest" to compare with 3 days before.' : ' The picture from 3 days before is not saved yet.' });
    fl.innerHTML = `${migrCard}<div class="card" style="display:flex;flex-direction:column;gap:6px">
      <div style="font-weight:700">${esc(f.name)} water</div>
      <div class="sm" style="display:flex;gap:12px;flex-wrap:wrap"><span><span class="dot" style="background:rgb(${FISH_BEST})"></span>Best ${f.best[0]}-${f.best[1]}&deg;F</span><span><span class="dot" style="background:linear-gradient(90deg,${SST_COLORS.join(',')})"></span>Found ${f.ok[0]}-${f.ok[1]}&deg;F</span><span><span class="dot" style="background:#28282f"></span>Too cold or too warm</span><span><span class="dot" style="background:${DOT.fill};border:2px solid ${DOT.ring}"></span>Likely spots (${stars.length})</span></div>
      <div class="sm">${tag('estimate')} Dots need ${must.join(', ')}. They rank higher with a ledge, a color edge${f.weed ? ', weed' : ''} nearby${m?.temp ? ' and your own catch temps' : ''}. Tap a dot to see why.${stars.length ? '' : ' None right now: no water has all of these today.'}${ex?.depth ? '' : ' Depth not loaded yet, so depth is not checked.'}${kind === 'clarity' ? ' (Best and too cold water are shaded on the Standard and Water temp looks.)' : ''}</div>
      ${m?.temp ? `<div class="sm">Your ${m.n} ${esc(f.name.toLowerCase())} catches were in ${m.temp[0]}-${m.temp[1]}&deg;F water.</div>` : ''}
      <div class="sm">${tag('measured')} water temps from the satellite${g?.time ? `, ${esc(fmtAge(Date.parse(g.time)))}` : ''}. Fish also follow bait and structure the satellites can't see.</div></div>`;
  }

  async function lists(g) {
    const below = document.getElementById('below');
    if (!g?.v && kind !== 'clarity') { below.innerHTML = ''; return; }
    if (mapFish) {
      const f = SETTINGS.fishTemps[mapFish];
      below.innerHTML = `<div class="hshead"><h2>${esc(f.name)} water at my spots</h2></div><div class="slist">${store.spots().map(s => {
        const r = fishAtSpot(g, f, s.lat, s.lon);
        const hereTxt = r.here == null ? 'No satellite temp at the spot' : `${r.here.toFixed(1)}&deg;F at the spot: ${{ best: `<b>best ${esc(f.name.toLowerCase())} temp</b>`, ok: 'ok temp', cold: 'too cold', warm: 'too warm' }[r.word]}`;
        const nearTxt = r.word === 'best' ? '' : r.best ? ` · nearest best water ${miTxt(r.best.miles)} ${esc(r.best.dir)}` : ` · no best water within ${SETTINGS.fishSearchMiles} mi`;
        return `<a class="srow" href="#/spot/${esc(s.id)}"><span class="sic wic">${hi('fish', 20)}</span><span class="sb"><span class="sl1"><b>${esc(s.name)}</b></span><span class="sl2">${hereTxt}${nearTxt}</span></span></a>`;
      }).join('')}</div>`;
      return;
    }
    if (kind === 'clarity') {
      below.innerHTML = g0?.v ? `<div class="hshead"><h2>Water clarity at my spots</h2></div><div class="slist">${store.spots().map(s => { const w = waterClarity(g0, s.lat, s.lon); return `<a class="srow" href="#/spot/${esc(s.id)}"><span class="sic wic">${hi('wave', 20)}</span><span class="sb"><span class="sl1"><b>${esc(s.name)}</b></span><span class="sl2">${esc(w.word)}${w.kd != null ? ` · seen ${esc(fmtAge(w.t))}` : ''}</span></span></a>`; }).join('')}</div>` : '';
      return;
    }
    // temp breaks, and (with Break movement on) how they moved since the day before
    const prev = on.trail && mapDay + 1 <= HIST ? await dayGrid(mapDay + 1).catch(() => null) : null;
    below.innerHTML = `<div class="hshead"><h2>Temp breaks near my spots</h2></div><div class="slist">${store.spots().map(s => {
      const b = tempBreaks(g, s.lat, s.lon), n = b?.nearest;
      let txt = n ? `${n.delta.toFixed(1)}&deg;F break ${Math.max(1, Math.round(n.dist))} mi ${esc(n.dir)}, warmer to the ${esc(n.warmSide)}` : b?.none ? `No break within ${b.radiusMi} mi` : 'No satellite value here';
      if (prev?.v && n) {
        const p = tempBreaks(prev, s.lat, s.lon)?.nearest;
        if (p) { const d = Math.round(p.dist - n.dist); txt += `<br>A day earlier: ${Math.max(1, Math.round(p.dist))} mi ${esc(p.dir)}${Math.abs(d) >= 2 ? ` (${d > 0 ? `${d} mi closer now` : `${-d} mi farther now`})` : ' (about the same)'}`; }
      }
      return `<a class="srow" href="#/spot/${esc(s.id)}"><span class="sic wic">${hi('temp', 20)}</span><span class="sb"><span class="sl1"><b>${esc(s.name)}</b></span><span class="sl2">${txt}</span></span></a>`;
    }).join('')}</div>`;
  }

  // controls
  document.querySelectorAll('#fishChips .chip').forEach(c => c.onclick = () => {
    mapFish = c.dataset.f || null;
    document.querySelectorAll('#fishChips .chip').forEach(x => x.classList.toggle('on', x === c));
    render();
  });
  document.querySelectorAll('#layerChips .ltile').forEach(c => c.onclick = () => {
    const l = c.dataset.l; on[l] = !on[l];
    c.classList.toggle('on', on[l]); c.setAttribute('aria-pressed', on[l]);
    render();
  });
  const dc = document.getElementById('dayChips');
  function drawDays() {
    document.getElementById('dayBox').hidden = !sh.sst?.time;
    dc.innerHTML = sh.sst?.time ? Array.from({ length: HIST + 1 }, (_, n) => `<button class="mday ${n === mapDay ? 'on' : ''}" data-d="${n}"><b>${n === 0 ? 'Newest' : `${n} day${n > 1 ? 's' : ''}`}</b><span>${n === 0 ? esc(shortDay(sh.sst.time)) : days[n]?.time ? esc(shortDay(days[n].time)) : 'before'}</span></button>`).join('') : '';
    dc.querySelectorAll('.mday').forEach(b => b.onclick = () => { mapDay = +b.dataset.d; drawDays(); render(); });
  }
  drawDays();

  // tap anywhere on the water for every value there
  let tapTimer = null;
  map.on('dblclick', () => clearTimeout(tapTimer));
  map.on('click', e => { clearTimeout(tapTimer); tapTimer = setTimeout(() => showValue(e), 300); });
  const showValue = async e => {
    const { lat, lng } = e.latlng;
    const g = await dayGrid(mapDay), cl = sh.clarity;
    const cell = gr => { if (!gr?.v) return null; const i = Math.round((lat - gr.lat0) / gr.dlat), j = Math.round((lng - gr.lon0) / gr.dlon); return i < 0 || j < 0 || i >= gr.nlat || j >= gr.nlon ? null : i * gr.nlon + j; };
    const kt = cell(g), kc = cell(cl);
    let temp = null, clar = null;
    if (kt != null && g.v[kt] != null) {
      const t = g.v[kt] / g.scale, f = SETTINGS.fishTemps[mapFish];
      const fw = f ? ` · ${esc(f.name)}: ${t >= f.best[0] && t <= f.best[1] ? '<b>best temp</b>' : t >= f.ok[0] && t <= f.ok[1] ? 'ok temp' : t < f.ok[0] ? 'too cold' : 'too warm'}` : '';
      temp = `<b>${t.toFixed(1)}&deg;F</b>${fw}<br><span class="sm">${g.src && g.src[kt] === 2 ? '5 km gap-fill (clouds)' : '2 km satellite'}, ${esc(shortDay(g.time))}</span>`;
    }
    if (kc != null && cl.v[kc] != null) { const a = cl.age ? cl.age[kc] : 0; clar = `<b>${esc(clarityWord(cl.v[kc] / cl.scale))}</b><br><span class="sm">Kd490 ${(cl.v[kc] / cl.scale).toFixed(3)}/m · seen ${esc(fmtAge(Date.parse(cl.time) - a * 864e5))}</span>`; }
    const parts = kind === 'clarity' ? [clar, temp] : [temp, clar];
    let txt = parts.filter(Boolean).join('<br>');
    if (!txt) txt = 'No satellite value here (land or clouds).';
    const extra = [];
    const ft = depthAt(ex?.depth, lat, lng); if (ft != null) extra.push(`About ${ft.toLocaleString()} ft deep`);
    const c = currentHere(lat, lng); if (c && c.kt >= 0.2) extra.push(`Current ${c.kt.toFixed(1)} kt toward ${c.dir}${c.sla != null && Math.abs(c.sla) >= SETTINGS.eddyCm ? `, ${c.sla > 0 ? 'warm' : 'cold'} eddy` : ''}`);
    L().popup().setLatLng(e.latlng).setContent(`${txt}${extra.length ? `<br><span class="sm">${extra.join('<br>')}</span>` : ''}<br><span class="sm">${lat.toFixed(4)}, ${lng.toFixed(4)}</span>`).openOn(map);
  };

  await render();
}
