// Data layer: fetches every source, keeps the last good copy, and merges it into
// one hour-by-hour picture per spot. Shared by the app and the GitHub alert job.
import { SETTINGS } from './settings.js';
import { cleanName, HOUR, DAY, distMi, bearing, compass, compassWord, circMean, avg, max, min, num, kmh2mph, kt2mph, c2f, todayKey, addDays, etTime, dayKey, fmtAge } from './util.js';
import { dayAstro } from './astro.js';

export const WIND_MODELS = [
  { id: 'ncep_hrrr_conus', short: 'HRRR', name: 'NOAA HRRR (short range)', meta: 'ncep_hrrr_conus' },
  { id: 'ncep_nbm_conus', short: 'NBM', name: 'NOAA National Blend (NBM)', meta: 'ncep_nbm_conus' },
  { id: 'gfs_global', short: 'GFS', name: 'NOAA GFS', meta: 'ncep_gfs013' },
  { id: 'ecmwf_ifs025', short: 'ECMWF', name: 'ECMWF IFS', meta: 'ecmwf_ifs025' },
];
export const WAVE_MODELS = [
  { id: 'ecmwf_wam025', short: 'ECMWF WAM', name: 'ECMWF WAM', meta: 'ecmwf_wam025' },
  { id: 'ncep_gfswave025', short: 'GFS Wave', name: 'NOAA GFS Wave (WW3)', meta: 'ncep_gfswave025' },
];

// ---------- fetching with a last-good cache ----------
const mem = new Map();
let cache = { get: async k => mem.get(k), set: async (k, v) => { mem.set(k, v); } };
let loadLocal = async path => { const r = await fetch(path, { cache: 'no-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
let extraHeaders = {};
export function configure(o) { if (o.cache) cache = o.cache; if (o.loadLocal) loadLocal = o.loadLocal; if (o.headers) extraHeaders = o.headers; }

async function timedFetch1(url, ms) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const tm = ctl && setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { signal: ctl?.signal, headers: extraHeaders }); } finally { if (tm) clearTimeout(tm); }
}
// The free forecast service (Open-Meteo) blocks bursts of requests ("too many requests").
// Ask it at most 3 at a time, and if it says "too many", wait and try once more.
const OM = /open-meteo\.com/, OM_MAX = 3;
let omBusy = 0; const omQueue = [];
async function timedFetch(url, ms = 25000) {
  if (!OM.test(url)) return timedFetch1(url, ms);
  if (omBusy >= OM_MAX) await new Promise(res => omQueue.push(res));
  omBusy++;
  try {
    let r = await timedFetch1(url, ms);
    if (r.status === 429) { await new Promise(res => setTimeout(res, 4000)); r = await timedFetch1(url, ms); }
    return r;
  } finally { omBusy--; omQueue.shift()?.(); }
}
// Returns { data, at, fresh, error }. Falls back to the last good copy when offline.
export async function getJSON(url, { ttl = 30, key = url, text = false, force = false, check } = {}) {
  const old = await cache.get(key);
  if (!force && old && Date.now() - old.at < ttl * 6e4) return { data: old.data, at: old.at, fresh: true };
  try {
    const r = await timedFetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const data = text ? await r.text() : await r.json();
    if (check) check(data);
    const rec = { at: Date.now(), data };
    await cache.set(key, rec);
    return { data, at: rec.at, fresh: true };
  } catch (e) {
    if (old) return { data: old.data, at: old.at, fresh: false, error: String(e.message || e) };
    return { data: null, at: null, fresh: false, error: String(e.message || e) };
  }
}
const pendingLocal = new Map();
export function getLocal(path, ttl = 10) {
  // one request at a time per file, even when 7 spots ask at once
  if (!pendingLocal.has(path)) pendingLocal.set(path, getLocal1(path, ttl).finally(() => pendingLocal.delete(path)));
  return pendingLocal.get(path);
}
async function getLocal1(path, ttl) {
  const old = await cache.get('local:' + path);
  if (old && Date.now() - old.at < ttl * 6e4) return old.data;
  try { const data = await loadLocal(path); await cache.set('local:' + path, { at: Date.now(), data }); return data; }
  catch { return old ? old.data : null; }
}

// ---------- shared files written by the helper job ----------
export async function loadShared(force = false) {
  const t = force ? 0 : 10;
  const [stations, buoys, skill, sst, clarity, zones, nhc] = await Promise.all([
    getLocal('data/stations.json', 24 * 60), getLocal('data/buoys.json', t), getLocal('data/skill.json', 60),
    getLocal('data/sst.json', 60).then(decodeGrid), getLocal('data/clarity.json', 60).then(decodeGrid), getLocal('data/zones.json', t), getLocal('data/nhc.json', t),
  ]);
  return { stations, buoys, skill, sst, clarity, zones, nhc };
}

// Satellite grids are stored compactly: gzip'd 16-bit numbers in base64 (row 0 = south).
// Decoded once per picture and kept in memory.
const decoded = new Map();
async function unpack(b64) {
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
export async function decodeGrid(g) {
  if (!g || g.v || !/^i16d?gz$/.test(g.enc)) return g;
  const delta = g.enc === 'i16dgz'; // values stored as the change from the previous value in the row
  const key = `${g.source}|${g.time}|${g.nlat}x${g.nlon}`;
  if (!decoded.has(key)) decoded.set(key, (async () => {
    const b = await unpack(g.v64);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const n = g.nlat * g.nlon, v = new Array(n);
    for (let i = 0; i < g.nlat; i++) {
      let prev = 0;
      for (let j = 0; j < g.nlon; j++) {
        const k = i * g.nlon + j, x = dv.getInt16(k * 2, true);
        if (x === -32768) v[k] = null; else { v[k] = delta ? (prev += x) : x; }
      }
    }
    const { v64, s64, a64, ...rest } = g;
    return { ...rest, v, src: s64 ? await unpack(s64) : null, age: a64 ? await unpack(a64) : null };
  })().catch(() => null));
  return decoded.get(key);
}

// Compact 16-bit grid -> Int16Array (-32768 = no data). Used for the big grids that never need nulls.
async function i16(b64, nlat, nlon, delta) {
  const b = await unpack(b64), dv = new DataView(b.buffer, b.byteOffset, b.byteLength), out = new Int16Array(nlat * nlon);
  for (let i = 0; i < nlat; i++) {
    let prev = 0;
    for (let j = 0; j < nlon; j++) { const k = i * nlon + j, x = dv.getInt16(k * 2, true); if (x === -32768) out[k] = -32768; else out[k] = delta ? (prev += x) : x; }
  }
  return out;
}
// Map extras, loaded only for the water temp map: sea floor depth (never changes), currents + sea height, weed.
const extraMemo = new Map();
function memo(key, f) { if (!extraMemo.has(key)) extraMemo.set(key, f().catch(() => { extraMemo.delete(key); return null; })); return extraMemo.get(key); }
export function loadExtras() {
  const one = (path, ttl, dec) => getLocal(path, ttl).then(g => g ? memo(`${path}|${g.time || 'static'}`, () => dec(g)) : null).catch(() => null);
  return Promise.all([
    one('data/depth.json', 30 * 24 * 60, async g => ({ ...g, v64: undefined, v: await i16(g.v64, g.nlat, g.nlon, true) })),
    one('data/ocean.json', 60, async g => ({ ...g, u64: undefined, v64: undefined, h64: undefined,
      u: await i16(g.u64, g.nlat, g.nlon, true), v: await i16(g.v64, g.nlat, g.nlon, true), h: await i16(g.h64, g.nlat, g.nlon, true) })),
    one('data/weed.json', 60, async g => ({ ...g, m64: undefined, m: await unpack(g.m64) })),
  ]).then(([depth, ocean, weed]) => ({ depth, ocean, weed }));
}
// Water temp picture 1 or 2 days before the newest one (for the break movement view).
export function loadSstDay(n) { return getLocal(`data/sst-d${n}.json`, 60).then(decodeGrid).catch(() => null); }

// ---------- nearest stations ----------
export function nearest(list, lat, lon, n = 5) {
  return (list || []).map(s => ({ s, dist: distMi(lat, lon, s[2], s[3]) })).sort((a, b) => a.dist - b.dist).slice(0, n);
}
export function nearestDataMiles(lat, lon, shared) {
  const st = shared.stations; if (!st) return null;
  const all = [...nearest(st.ndbc, lat, lon, 1), ...nearest(st.tide, lat, lon, 1), ...nearest(st.current, lat, lon, 1)];
  const best = all.sort((a, b) => a.dist - b.dist)[0];
  return best ? { dist: best.dist, name: cleanName(best.s[1]), id: best.s[0] } : null;
}

// Describes where a new point is ("12 mi SE of Key Largo") and guesses the kind of spot from
// how far it is from the coast (tide stations sit on the coast). The user can change the kind.
export function describePoint(lat, lon, shared) {
  const st = shared?.stations;
  const coast = st ? nearest(st.tide, lat, lon, 1)[0] : null;
  if (!coast) return { area: `${lat.toFixed(3)}, ${lon.toFixed(3)}`, type: 'reef' };
  const place = cleanName(coast.s[1]).split(',')[0].replace(/\s*\(.*\)$/, '');
  const d = coast.dist;
  const area = d < 1 ? `At ${place}` : `${d < 10 ? d.toFixed(1) : Math.round(d)} mi ${compass(bearing(coast.s[2], coast.s[3], lat, lon))} of ${place}`;
  const type = d < 2 ? 'inlet' : d < 15 ? 'reef' : 'offshore';
  return { area, type, coastMiles: d };
}

// ---------- grids (satellite water temp, water color) ----------
export function gridAt(g, lat, lon, reach = 2) {
  if (!g || !g.v) return null;
  const i0 = Math.round((lat - g.lat0) / g.dlat), j0 = Math.round((lon - g.lon0) / g.dlon);
  for (let r = 0; r <= reach; r++) {
    const vals = [];
    for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) {
      if (i < 0 || j < 0 || i >= g.nlat || j >= g.nlon) continue;
      const v = g.v[i * g.nlon + j];
      if (v != null) vals.push(v / g.scale);
    }
    if (vals.length) return avg(vals);
  }
  return null;
}
// How many grid cells apart to compare for a temp break (about tempBreakMiles).
export const breakStep = g => Math.max(1, Math.ceil(SETTINGS.limits.tempBreakMiles / 69 / g.dlat));
// Temperature breaks: places where water temp changes by minF or more within about tempBreakMiles.
// Never compares a 2 km satellite cell with a 5 km gap-fill cell (that edge is not real water).
export function tempBreaks(g, lat, lon, radiusMi = 15, minF = SETTINGS.limits.tempBreakMinF) {
  if (!g || !g.v) return null;
  const found = [];
  const ci = Math.round((lat - g.lat0) / g.dlat), cj = Math.round((lon - g.lon0) / g.dlon);
  const k = breakStep(g);
  const span = Math.ceil(radiusMi / 69 / g.dlat) + k;
  const at = (i, j) => (i < 0 || j < 0 || i >= g.nlat || j >= g.nlon) ? null : g.v[i * g.nlon + j];
  const srcAt = (i, j) => g.src ? g.src[i * g.nlon + j] : 1;
  for (let i = ci - span; i <= ci + span; i++) for (let j = cj - span; j <= cj + span; j++) {
    const a = at(i, j); if (a == null) continue;
    for (const [di, dj] of [[0, k], [k, 0], [k, k], [k, -k]]) {
      const b = at(i + di, j + dj); if (b == null || srcAt(i, j) !== srcAt(i + di, j + dj)) continue;
      const delta = Math.abs(a - b) / g.scale;
      if (delta < minF) continue;
      const mla = g.lat0 + (i + di / 2) * g.dlat, mlo = g.lon0 + (j + dj / 2) * g.dlon;
      const dist = distMi(lat, lon, mla, mlo);
      if (dist > radiusMi) continue;
      const warmLa = a > b ? g.lat0 + i * g.dlat : g.lat0 + (i + di) * g.dlat;
      const warmLo = a > b ? g.lon0 + j * g.dlon : g.lon0 + (j + dj) * g.dlon;
      found.push({ delta, dist, dir: compassWord(bearing(lat, lon, mla, mlo)), lat: mla, lon: mlo, warmSide: compassWord(bearing(mla, mlo, warmLa, warmLo)) });
    }
  }
  if (!found.length) return { none: true, radiusMi };
  found.sort((x, y) => x.dist - y.dist);
  const nearestBreak = found[0];
  const strongest = found.slice().sort((x, y) => y.delta - x.delta)[0];
  return { nearest: nearestBreak, strongest, radiusMi };
}
// Water clarity from Kd490 (how fast sunlight fades with depth; lower = clearer water).
export const CLARITY = [[0.06, 'Very clear blue water'], [0.1, 'Clear blue water'], [0.2, 'Blue-green water'], [0.4, 'Green water'], [Infinity, 'Murky water']];
export const clarityWord = kd => CLARITY.find(([lim]) => kd < lim)[1];
export function waterClarity(g, lat, lon) {
  if (!g || !g.v) return null;
  const i = Math.round((lat - g.lat0) / g.dlat), j = Math.round((lon - g.lon0) / g.dlon);
  // nearest clear cell within ~3 miles
  for (let r = 0; r <= 2; r++) {
    const hits = [];
    for (let a = i - r; a <= i + r; a++) for (let b = j - r; b <= j + r; b++) {
      if (a < 0 || b < 0 || a >= g.nlat || b >= g.nlon) continue;
      const v = g.v[a * g.nlon + b]; if (v != null) hits.push({ kd: v / g.scale, age: g.age ? g.age[a * g.nlon + b] : 0 });
    }
    if (hits.length) {
      const kd = avg(hits.map(h => h.kd)), age = Math.min(...hits.map(h => h.age));
      return { word: clarityWord(kd), kd, t: Date.parse(g.time) - age * DAY };
    }
  }
  return { word: 'No clear view (clouds all 4 days)', kd: null, t: Date.parse(g.time) };
}

// ---------- tides ----------
function cosInterp(events, t) {
  let i = events.findIndex(e => e.t > t);
  if (i <= 0) return null;
  const a = events[i - 1], b = events[i];
  const f = (t - a.t) / (b.t - a.t);
  return a.h + (b.h - a.h) * (1 - Math.cos(Math.PI * f)) / 2;
}
const coopsDate = key => key.replace(/-/g, '');
const coopsT = s => Date.parse(s.replace(' ', 'T') + ':00Z');
const COOPS = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';

async function loadCoopsTide(id) {
  const k = todayKey();
  const url = `${COOPS}?station=${id}&product=predictions&begin_date=${coopsDate(addDays(k, -1))}&end_date=${coopsDate(addDays(k, 35))}&datum=MLLW&units=english&time_zone=gmt&interval=hilo&format=json&application=fishing_conditions_app`;
  const r = await getJSON(url, { ttl: 12 * 60, key: 'tide:' + id + ':' + k, check: d => { if (!d.predictions) throw new Error(d.error?.message || 'no predictions'); } });
  if (!r.data) return { error: r.error };
  return { events: r.data.predictions.map(p => ({ t: coopsT(p.t), h: +p.v, type: p.type === 'H' ? 'High' : 'Low' })), at: r.at };
}
async function loadCoopsCurrent(id) {
  const k = todayKey();
  const base = `${COOPS}?station=${id}&product=currents_predictions&begin_date=${coopsDate(addDays(k, -1))}&end_date=${coopsDate(addDays(k, 9))}&units=english&time_zone=gmt&format=json&application=fishing_conditions_app`;
  const chk = d => { if (!d.current_predictions) throw new Error(d.error?.message || 'no predictions'); };
  const [h, ev] = await Promise.all([
    getJSON(base + '&interval=60', { ttl: 12 * 60, key: 'cur:' + id + ':' + k, check: chk }),
    getJSON(base + '&interval=MAX_SLACK', { ttl: 12 * 60, key: 'curev:' + id + ':' + k, check: chk }),
  ]);
  if (!h.data) return { error: h.error };
  const toward = p => (p.Velocity_Major >= 0 ? p.meanFloodDir : p.meanEbbDir);
  return {
    hours: h.data.current_predictions.cp.map(p => ({ t: coopsT(p.Time), mph: Math.abs(kt2mph(p.Velocity_Major)), dir: toward(p), type: p.Velocity_Major >= 0 ? 'flood' : 'ebb' })),
    events: (ev.data?.current_predictions?.cp || []).map(p => ({ t: coopsT(p.Time), type: p.Type, mph: Math.abs(kt2mph(p.Velocity_Major)) })),
    at: h.at,
  };
}
export async function loadWaterLevel(id) {
  const url = `${COOPS}?station=${id}&product=water_level&date=latest&datum=MLLW&units=english&time_zone=gmt&format=json&application=fishing_conditions_app`;
  const r = await getJSON(url, { ttl: 6, check: d => { if (!d.data) throw new Error('no data'); } });
  if (!r.data) return null;
  const d = r.data.data[0];
  return { t: coopsT(d.t), ft: +d.v, name: cleanName(r.data.metadata?.name), id };
}
// Live readings from a NOAA tide gauge (many also measure wind, pressure, water temp).
// The phone reads these directly, so they stay live even if the GitHub job is behind.
export async function loadCoopsMet(st) {
  const one = async product => {
    const url = `${COOPS}?station=${st[0]}&product=${product}&date=latest&units=english&time_zone=gmt&format=json&application=fishing_conditions_app`;
    const r = await getJSON(url, { ttl: 6, check: d => { if (!d.data) throw new Error('none'); } });
    return r.data?.data?.[0] || null;
  };
  const [w, p, wt] = await Promise.all(['wind', 'air_pressure', 'water_temperature'].map(one));
  const o = {};
  const ok = v => v != null && v !== '' && isFinite(+v);
  if (w && ok(w.s)) { o.wspd = +w.s * 1.15078; o.wdir = ok(w.d) ? +w.d : null; o.gst = ok(w.g) ? +w.g * 1.15078 : null; o.tWind = coopsT(w.t); }
  if (p && ok(p.v)) { o.pres = +p.v; o.tPres = coopsT(p.t); }
  if (wt && ok(wt.v)) { o.wtmp = +wt.v; o.tTemp = coopsT(wt.t); }
  return Object.keys(o).length ? o : null;
}
// Highs and lows from a modeled sea-level series.
function extremaFrom(series) {
  const ev = [];
  for (let i = 1; i < series.length - 1; i++) {
    const a = series[i - 1].h, b = series[i].h, c = series[i + 1].h;
    if (a == null || b == null || c == null) continue;
    const isMax = b > a && b >= c, isMin = b < a && b <= c;
    if (!isMax && !isMin) continue;
    const den = a - 2 * b + c, off = den ? 0.5 * (a - c) / den : 0;
    ev.push({ t: series[i].t + off * HOUR, h: b - 0.25 * (a - c) * off, type: isMax ? 'High' : 'Low' });
  }
  return ev;
}

// ---------- NWS ----------
export async function loadAlerts(lat, lon) {
  const r = await getJSON(`https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`, { ttl: 10 });
  if (!r.data) return { list: [], error: r.error, at: null };
  const list = (r.data.features || []).map(f => {
    const p = f.properties;
    return { id: p.id, event: p.event, headline: p.headline, desc: p.description, instruction: p.instruction, onset: Date.parse(p.onset || p.effective), ends: Date.parse(p.ends || p.expires), severity: p.severity, sender: p.senderName };
  });
  return { list, at: r.at, fresh: r.fresh };
}
async function loadZoneIds(lat, lon) {
  const r = await getJSON(`https://api.weather.gov/zones?point=${lat.toFixed(4)},${lon.toFixed(4)}`, { ttl: 30 * 24 * 60 });
  return (r.data?.features || []).map(f => ({ id: f.properties.id, name: f.properties.name, type: f.properties.type, offices: f.properties.forecastOffices || [] }))
    .filter(z => /^(AMZ|GMZ)/.test(z.id));
}
async function zoneTextFallback(zone) {
  // Read the latest marine forecast product live from api.weather.gov:
  // Coastal Waters Forecast for coastal zones, Offshore Waters Forecast for offshore zones.
  const office = (zone.offices[0] || '').split('/').pop();
  const type = zone.type === 'offshore' ? 'OFF' : 'CWF';
  // Offshore forecasts are filed by the Hurricane Center under NT4 (Gulf) or NT3/NT2 (Atlantic)
  const locs = [office, ...(type === 'OFF' ? (zone.id.startsWith('GMZ') ? ['NT4'] : ['NT3', 'NT2']) : [])].filter(Boolean);
  for (const loc of locs) {
    const list = await getJSON(`https://api.weather.gov/products/types/${type}/locations/${loc}`, { ttl: 60 });
    const first = list.data?.['@graph']?.[0];
    if (!first) continue;
    const prod = await getJSON(`https://api.weather.gov/products/${first.id}`, { ttl: 60 });
    const seg = zoneSection(prod.data?.productText || '', zone.id);
    if (seg) return { text: seg, issued: Date.parse(first.issuanceTime) };
  }
  return null;
}
// NWS products list zones in code lines like "GMZ042>044-052-072>075-100400-".
// Returns the section of the product that covers this zone.
export function zoneSection(text, id) {
  const want = id.slice(0, 3), num = +id.slice(3);
  for (const seg of text.replace(/\r/g, '').split(/\n\$\$/)) {
    const m = seg.match(/(?:^|\n)([A-Z]{2}Z[0-9>\-\n]+?-\d{6}-)/);
    if (!m) continue;
    let pre = null, hit = false;
    for (const tok of m[1].replace(/\n/g, '').split('-')) {
      if (/^\d{6}$/.test(tok)) break;
      const t = tok.match(/^([A-Z]{2}Z)?(\d{3})(?:>(\d{3}))?$/);
      if (!t) continue;
      if (t[1]) pre = t[1];
      if (pre === want && num >= +t[2] && num <= +(t[3] || t[2])) { hit = true; break; }
    }
    if (hit) return seg.slice(m.index).trim() + '\n$$';
  }
  return null;
}
export function zoneFirstPeriods(text, n = 3) {
  if (!text) return [];
  const body = text.replace(/\r/g, '');
  const parts = body.split(/\n\.(?=[A-Z][A-Z \-]+\.\.\.)/).slice(1);
  return parts.slice(0, n).map(p => { const m = p.match(/^([A-Z][A-Z \-]+)\.\.\.([\s\S]*)/); return m ? { name: m[1].trim(), text: m[2].replace(/\s+/g, ' ').trim().replace(/\$\$.*/, '') } : null; }).filter(Boolean);
}

// ---------- model run times ----------
export async function modelRuns() {
  const all = [...WIND_MODELS, ...WAVE_MODELS, { meta: 'meteofrance_currents', short: 'Ocean model' }];
  const out = {};
  await Promise.all(all.map(async m => {
    const r = await getJSON(`https://api.open-meteo.com/data/${m.meta}/static/meta.json`, { ttl: 30 });
    if (r.data) out[m.meta] = r.data.last_run_initialisation_time * 1000;
  }));
  return out;
}

// ---------- the main builder ----------
export async function buildConditions(spot, shared, opts = {}) {
  const { lat, lon } = spot;
  const S = SETTINGS.data;
  const loc = `latitude=${lat}&longitude=${lon}`;
  const wfields = 'wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl,precipitation_probability,weather_code,cloud_cover,temperature_2m,apparent_temperature';
  const mfields = 'wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_period,swell_wave_direction,wind_wave_height';
  const ofields = 'ocean_current_velocity,ocean_current_direction,sea_level_height_msl,sea_surface_temperature';
  const force = !!opts.force;
  const st = shared.stations || { ndbc: [], tide: [], current: [], waterlevel: [] };

  const tideNear = spot.tideStation ? st.tide.find(s => s[0] === spot.tideStation) : nearest(st.tide, lat, lon, 1).find(x => x.dist <= S.nearMiles)?.s;
  const curNear = nearest(st.current, lat, lon, 1).find(x => x.dist <= S.nearMiles)?.s;
  const wlNear = nearest(st.waterlevel, lat, lon, 1).find(x => x.dist <= S.nearMiles)?.s;
  const metNear = nearest(st.waterlevel, lat, lon, 3).filter(x => x.dist <= S.measuredMaxMiles);

  const [fc0, mar, ocean, tideR, curR, alerts, zoneIds, wl, met] = await Promise.all([
    getJSON(`https://api.open-meteo.com/v1/forecast?${loc}&hourly=${wfields}&models=${WIND_MODELS.map(m => m.id).join(',')}&wind_speed_unit=mph&temperature_unit=fahrenheit&timeformat=unixtime&past_days=1&forecast_days=16`, { ttl: S.refreshMinutes, force }),
    getJSON(`https://marine-api.open-meteo.com/v1/marine?${loc}&hourly=${mfields}&models=${WAVE_MODELS.map(m => m.id).join(',')}&length_unit=imperial&timeformat=unixtime&past_days=1&forecast_days=10`, { ttl: S.refreshMinutes, force }),
    getJSON(`https://marine-api.open-meteo.com/v1/marine?${loc}&hourly=${ofields}&length_unit=imperial&timeformat=unixtime&past_days=1&forecast_days=10`, { ttl: 60, force }),
    tideNear ? loadCoopsTide(tideNear[0]) : Promise.resolve(null),
    curNear ? loadCoopsCurrent(curNear[0]) : Promise.resolve(null),
    loadAlerts(lat, lon),
    loadZoneIds(lat, lon),
    wlNear && opts.waterLevel !== false ? loadWaterLevel(wlNear[0]) : Promise.resolve(null),
    Promise.all(metNear.map(({ s, dist }) => loadCoopsMet(s).then(o => o && { s, dist, o }).catch(() => null))),
  ]);

  const cond = { spot, built: Date.now(), hours: [], notes: [], sources: {}, errors: [] };
  // If the full 4-model forecast can't be had (busy or limited) and there is no saved copy,
  // fall back to a lighter single-model forecast so the app still has the latest numbers.
  let fc = fc0, models = WIND_MODELS;
  if (!fc.data) {
    await new Promise(r => setTimeout(r, 1500));
    fc = await getJSON(`https://api.open-meteo.com/v1/forecast?${loc}&hourly=${wfields}&models=${WIND_MODELS.map(m => m.id).join(',')}&wind_speed_unit=mph&temperature_unit=fahrenheit&timeformat=unixtime&past_days=1&forecast_days=16`, { ttl: S.refreshMinutes, force: true });
  }
  if (!fc.data) {
    const lite = await getJSON(`https://api.open-meteo.com/v1/forecast?${loc}&hourly=${wfields}&models=best_match&wind_speed_unit=mph&temperature_unit=fahrenheit&timeformat=unixtime&past_days=1&forecast_days=10`, { ttl: S.refreshMinutes, key: 'lite:' + loc });
    if (lite.data) {
      for (const k of Object.keys(lite.data.hourly)) if (k !== 'time') lite.data.hourly[`${k}_best_match`] = lite.data.hourly[k];
      fc = lite; models = [{ id: 'best_match', short: 'Best model', name: 'Open-Meteo best model for this spot' }];
      cond.notes.push('The 4-model wind comparison was not available just now, so one forecast model is used. It will switch back on its own.');
    }
  }
  if (!fc.data) { cond.errors.push('No forecast data (' + (fc0.error || 'offline') + ')'); return cond; }
  cond.windModelsUsed = models.map(m => m.short);
  cond.fetchedAt = { forecast: fc.at, marine: mar.at, ocean: ocean.at };
  cond.offlineCopy = !fc.fresh;

  // forecast skill near this spot (written by the helper job)
  const skillSt = shared.skill?.stations ? Object.values(shared.skill.stations).map(s => ({ ...s, name: cleanName(s.name) }))
    .map(s => ({ ...s, dist: distMi(lat, lon, s.lat, s.lon) })).filter(s => s.dist <= S.measuredMaxMiles).sort((a, b) => a.dist - b.dist)[0] : null;
  cond.skill = skillSt || null;
  const weightOf = short => { const m = skillSt?.models?.[short]; return m && m.n >= 24 ? 1 / (m.mae + 1) : 1; };

  const H = fc.data.hourly, T = H.time.map(s => s * 1000);
  const get = (obj, field, id, i) => { const a = obj?.[`${field}_${id}`]; return a ? num(a[i]) : null; };
  const now = Date.now();
  const mIdx = new Map((mar.data?.hourly?.time || []).map((t, i) => [t * 1000, i]));
  const oIdx = new Map((ocean.data?.hourly?.time || []).map((t, i) => [t * 1000, i]));
  const MH = mar.data?.hourly, OH = ocean.data?.hourly;

  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    const w = {}, g = {}, d = {}, p = [], rain = [], storm = [], cloud = [], air = [], feels = [], wts = [];
    for (const m of models) {
      if (m.short === 'HRRR' && t > now + S.hrrrHours * HOUR) continue;
      const ws = get(H, 'wind_speed_10m', m.id, i);
      if (ws == null) continue;
      w[m.short] = ws; g[m.short] = get(H, 'wind_gusts_10m', m.id, i); d[m.short] = get(H, 'wind_direction_10m', m.id, i);
      p.push(get(H, 'pressure_msl', m.id, i)); cloud.push(get(H, 'cloud_cover', m.id, i)); air.push(get(H, 'temperature_2m', m.id, i)); feels.push(get(H, 'apparent_temperature', m.id, i));
      const pp = get(H, 'precipitation_probability', m.id, i); if (pp != null) rain.push({ m: m.short, v: pp });
      const code = get(H, 'weather_code', m.id, i); if (code != null) storm.push(code >= 95 ? 1 : 0);
      wts.push(weightOf(m.short));
    }
    const shorts = Object.keys(w);
    const hr = { t, models: shorts.length };
    if (shorts.length) {
      const W = shorts.map((s, k) => wts[k]), sumW = W.reduce((a, b) => a + b, 0);
      hr.wind = shorts.reduce((a, s, k) => a + w[s] * W[k], 0) / sumW;
      const gs = shorts.filter(s => g[s] != null);
      hr.gust = gs.length ? gs.reduce((a, s) => a + g[s] * weightOf(s), 0) / gs.reduce((a, s) => a + weightOf(s), 0) : null;
      hr.wdir = circMean(shorts.map(s => d[s]), W);
      hr.windRough = max(Object.values(w)); hr.gustRough = max(Object.values(g));
      hr.windModels = w; hr.windSpread = max(Object.values(w)) - min(Object.values(w));
      hr.pres = avg(p);
      const nbm = rain.find(r => r.m === 'NBM');
      hr.rain = nbm ? nbm.v : (rain.length ? Math.round(avg(rain.map(r => r.v))) : null);
      hr.stormChance = storm.length ? Math.round(100 * storm.reduce((a, b) => a + b, 0) / storm.length) : null;
      hr.cloud = avg(cloud);
      hr.air = avg(air); // air temperature, F
      hr.feels = avg(feels); // feels like (wind and humidity counted), F
    }
    const mi = mIdx.get(t);
    if (MH && mi != null) {
      const wm = {};
      for (const m of WAVE_MODELS) { const v = get(MH, 'wave_height', m.id, mi); if (v != null) wm[m.short] = v; }
      if (Object.keys(wm).length) {
        hr.wave = avg(Object.values(wm)); hr.waveRough = max(Object.values(wm)); hr.waveModels = wm;
        hr.waveSpread = max(Object.values(wm)) - min(Object.values(wm));
        hr.swell = avg(WAVE_MODELS.map(m => get(MH, 'swell_wave_height', m.id, mi)));
        hr.swellPer = avg(WAVE_MODELS.map(m => get(MH, 'swell_wave_period', m.id, mi)));
        hr.swellDir = circMean(WAVE_MODELS.map(m => get(MH, 'swell_wave_direction', m.id, mi)));
        hr.wavePer = avg(WAVE_MODELS.map(m => get(MH, 'wave_period', m.id, mi)));
        hr.chop = avg(WAVE_MODELS.map(m => get(MH, 'wind_wave_height', m.id, mi)));
      }
    }
    const oi = oIdx.get(t);
    if (OH && oi != null) {
      hr.curModel = kmh2mph(num(OH.ocean_current_velocity?.[oi])); hr.curModelDir = num(OH.ocean_current_direction?.[oi]);
      hr.seaLevel = num(OH.sea_level_height_msl?.[oi]); hr.sstModel = c2f(num(OH.sea_surface_temperature?.[oi]));
    }
    cond.hours.push(hr);
  }

  // Pressure trend and 3-hour changes
  cond.hours.forEach((h, i) => {
    const b = cond.hours[i - 3];
    if (b) { if (h.pres != null && b.pres != null) h.pres3 = h.pres - b.pres; if (h.wind != null && b.wind != null) h.wind3 = h.wind - b.wind; if (h.chop != null && b.chop != null) h.chop3 = h.chop - b.chop; }
  });

  // Tides: official station within 8 mi, else modeled at the spot
  if (tideR?.events?.length) {
    cond.tide = { events: tideR.events, src: { label: 'forecast', name: `NOAA tide prediction, ${cleanName(tideNear[1])} (${tideNear[0]})`, dist: distMi(lat, lon, tideNear[2], tideNear[3]), id: tideNear[0], at: tideR.at, official: true } };
  } else {
    const series = cond.hours.filter(h => h.seaLevel != null).map(h => ({ t: h.t, h: h.seaLevel }));
    const flat = series.length < 24 || (max(series.map(s => s.h)) - min(series.map(s => s.h))) < 0.05;
    if (!flat) cond.tide = { events: extremaFrom(series), modeled: true, src: { label: 'estimate', name: 'Ocean tide model at the spot (Mercator, via Open-Meteo); heights vs mean sea level' } };
    else cond.notes.push('No good tide data for this spot.');
    if (tideNear && tideR?.error) cond.errors.push(`Tide station ${tideNear[0]}: ${tideR.error}`);
  }
  if (cond.tide) for (const h of cond.hours) h.tide = cosInterp(cond.tide.events, h.t);

  // Currents: official prediction within 8 mi, else ocean model (includes Gulf Stream / Loop Current)
  if (curR?.hours?.length) {
    const map = new Map(curR.hours.map(c => [c.t, c]));
    for (const h of cond.hours) { const c = map.get(h.t); if (c) { h.cur = c.mph; h.curDir = c.dir; h.curType = c.type; } else { h.cur = h.curModel; h.curDir = h.curModelDir; } }
    cond.current = { events: curR.events, src: { label: 'forecast', name: `NOAA current prediction, ${cleanName(curNear[1])} (${curNear[0]})`, dist: distMi(lat, lon, curNear[2], curNear[3]), id: curNear[0] } };
  } else {
    for (const h of cond.hours) { h.cur = h.curModel; h.curDir = h.curModelDir; }
    cond.current = { events: [], src: { label: 'forecast', name: 'Ocean current model incl. Gulf Stream / Loop Current (Mercator, via Open-Meteo)' } };
    if (curNear && curR?.error) cond.notes.push(`NOAA current station ${curNear[0]} (${Math.round(distMi(lat, lon, curNear[2], curNear[3]))} mi) gave no predictions, so the ocean model is used.`);
  }

  // Measured readings from buoys and stations (copied by the helper job)
  cond.now = measuredNow(spot, shared, st, met.filter(Boolean));
  cond.waterLevel = wl;

  // Satellite water temp, breaks, water color. A picture that is too old is not used:
  // the water temp then comes from the ocean forecast model (labeled forecast).
  const A = S.maxAgeHours;
  const sst = shared.sst && now - Date.parse(shared.sst.time) <= A.sstImage * HOUR ? shared.sst : null;
  if (shared.sst && !sst) cond.notes.push(`Satellite water temp picture is ${fmtAge(Date.parse(shared.sst.time))}, too old to use. Water temp comes from the ocean forecast model.`);
  const sstV = gridAt(sst, lat, lon, 2);
  const si = sst ? Math.round((lat - sst.lat0) / sst.dlat) * sst.nlon + Math.round((lon - sst.lon0) / sst.dlon) : -1;
  const filled = sst?.src ? sst.src[si] === 2 : !sst?.src;
  cond.sst = sstV != null ? { f: sstV, t: Date.parse(filled && sst.fillTime ? sst.fillTime : sst.time), label: 'measured',
    name: sst.src ? (filled ? 'NOAA satellite, 5 km gap-free blend (clouds blocked the 2 km view here)' : 'NOAA ACSPO satellite, 2 km') : 'NOAA CoastWatch blended satellite (5 km)' } : null;
  cond.breaks = sst ? tempBreaks(sst, lat, lon) : null;
  const cl = shared.clarity && now - Date.parse(shared.clarity.time) <= A.colorImage * HOUR ? shared.clarity : null;
  cond.water = cl ? waterClarity(cl, lat, lon) : null;

  // Alerts and marine zone forecast
  cond.alerts = alerts.list; cond.alertsAt = alerts.at; cond.alertsError = alerts.error;
  cond.zones = [];
  for (const z of zoneIds) {
    let txt = shared.zones?.zones?.[z.id];
    const old = !txt || now - Date.parse(txt.issued) > A.zoneText * HOUR;
    if (old) { const live = await zoneTextFallback(z).catch(() => null); if (live) txt = live; }
    cond.zones.push({ ...z, text: txt?.text || null, issued: txt?.issued ? (typeof txt.issued === 'number' ? txt.issued : Date.parse(txt.issued)) : null });
  }
  cond.nhc = shared.nhc;

  // Sun & moon for each day in range
  cond.days = {};
  const k0 = dayKey(cond.hours[0].t);
  for (let n = 0; n <= 36; n++) { const k = addDays(k0, n); cond.days[k] = dayAstro(k, lat, lon); }

  cond.sources.wind = { label: 'forecast', name: (models.length > 1 ? 'Blend of ' : '') + models.map(m => m.short).join(', ') + (skillSt ? ` weighted by recent accuracy vs ${skillSt.name}` : ' (equal weights)') };
  cond.sources.wave = { label: 'forecast', name: 'Blend of ECMWF WAM and NOAA GFS Wave' };
  return cond;
}

// Latest buoy/station readings: fresh only, nearest first.
// Candidates: buoys copied by the GitHub job, plus NOAA tide-gauge stations read live by the phone.
// For each value, the nearest reading that is still fresh wins; at the same place, the newer one wins.
// No fresh reading -> null, and the screen shows the forecast for this hour instead.
export function measuredNow(spot, shared, st, live = []) {
  const S = SETTINGS.data, out = {};
  const obs = shared.buoys?.obs || {};
  const cands = nearest(st.ndbc, spot.lat, spot.lon, 25).filter(x => x.dist <= S.measuredMaxMiles && obs[x.s[0]])
    .map(({ s, dist }) => ({ s, dist, o: obs[s[0]], times: {}, src: 'buoy' }));
  for (const { s, dist, o } of live) cands.push({ s, dist, o, times: { wspd: o.tWind, gst: o.tWind, wdir: o.tWind, pres: o.tPres, wtmp: o.tTemp }, src: 'live' });
  const near = nearest(st.ndbc, spot.lat, spot.lon, 25);
  const pick = (field, maxAgeH) => {
    const ok = cands.map(c => ({ ...c, t: c.times[field] ?? Date.parse(c.o.t) }))
      .filter(c => c.o[field] != null && Date.now() - c.t <= maxAgeH * HOUR)
      .sort((a, b) => (Math.round(a.dist * 2) - Math.round(b.dist * 2)) || (b.t - a.t));
    const c = ok[0];
    if (!c) return null;
    const o = c.src === 'live' ? { wspd: c.o.wspd, gst: c.o.gst, wdir: c.o.wdir, pres: c.o.pres, wtmp: c.o.wtmp } : c.o;
    return { ...o, [field]: Math.round(c.o[field] * 10) / 10, id: c.s[0], name: cleanName(c.s[1]), dist: c.dist, t: c.t, near: c.dist <= S.nearMiles, live: c.src === 'live' };
  };
  out.wind = pick('wspd', S.maxAgeHours.wind);
  out.wave = pick('wvht', S.maxAgeHours.wave);
  out.pres = pick('pres', S.maxAgeHours.pressure);
  out.wtmp = pick('wtmp', S.maxAgeHours.temp);
  // Station on the spot, and nearest stations, for the Details screen
  out.stations = near.slice(0, 6).map(({ s, dist }) => { const o = obs[s[0]]; const t = o ? Date.parse(o.t) : null; return { id: s[0], name: cleanName(s[1]), dist, t, ok: !!o && Date.now() - t < 6 * HOUR }; });
  return out;
}

// Hours belonging to one Eastern day
export function hoursOfDay(cond, key) {
  const a = etTime(key, 0), b = etTime(addDays(key, 1), 0);
  return cond.hours.filter(h => h.t >= a && h.t < b);
}
export const isDayTime = (cond, t) => { const d = cond.days[dayKey(t)]; return d && d.sunrise && d.sunset ? t >= d.sunrise - 0.5 * HOUR && t < d.sunset : false; };
export { DAY };
