// The free helper job. GitHub Actions runs this every 30 minutes:
//  1. copies the latest buoy readings (NDBC) into data/buoys.json
//  2. copies NWS marine zone forecasts and NHC storms
//  3. refreshes the satellite water temp (plus the 3 days before), water color, currents / eddies
//     and weed pictures when NOAA has a new one (the depth file never changes, so it is not refreshed)
//  4. every 6 hours, checks how far off each wind forecast has been vs. nearby buoys
//  5. sends your phone alerts (web push), if you set up the ALERT_CONFIG secret
// Nothing here costs money. Logs are public in a public repository, so it never prints
// your private spot positions or your alert code.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { configure, loadShared, buildConditions, WIND_MODELS } from '../js/data.js';
import { rateAll, dayReport, alertLevel } from '../js/score.js';
import { DEFAULT_SPOTS } from '../js/spots.js';
import { distMi, fishText, fmtRange, fmtHour, fmtDayShort, todayKey, addDays, dayKey, HOUR } from '../js/util.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const UA = { 'User-Agent': 'personal-fishing-conditions-app (GitHub Actions job)' };
const NOW = new Date();
const START = Date.now(); // the slow optional downloads are skipped once the job has run this long, so the site always publishes
const iso = d => d.toISOString().replace(/\.\d+Z$/, 'Z');
// Area covered (made bigger 2026-12-18): Mexico east to Bermuda, Venezuela north to Virginia.
// Every source covers it: water temp, currents and depth are worldwide; clarity to 60 N; weed 0-38 N, 98-38 W.
const BOX = { s: 10, n: 38, w: -98, e: -60 };
const mapBox = step => `%5B(${BOX.n}):${step}:(${BOX.s})%5D%5B(${BOX.w}):${step}:(${BOX.e})%5D`;
const KD_STEP = 4; // clarity: every 4th 750 m cell = 3.3 km
const inBox = (la, lo) => la >= BOX.s && la <= BOX.n && lo >= BOX.w && lo <= BOX.e;

async function readJSON(f, d = null) { try { return JSON.parse(await fs.readFile(path.join(DATA, f), 'utf8')); } catch { return d; } }
const writeJSON = (f, o) => fs.writeFile(path.join(DATA, f), JSON.stringify(o));
async function get(url, type = 'text', tries = 3, ms = 90000) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return type === 'json' ? await r.json() : await r.text();
    } catch (e) {
      if (i === tries - 1) throw e;
      await new Promise(res => setTimeout(res, 4000 * (i + 1)));
    }
  }
}
async function step(name, fn) {
  try { const r = await fn(); console.log(`ok   ${name}${r ? ': ' + r : ''}`); return r; }
  catch (e) { console.log(`FAIL ${name}: ${e.message}`); return null; }
}

// ---------- 1. buoys ----------
async function buoys() {
  const txt = await get('https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt');
  const obs = {};
  const n = v => (v == null || v === 'MM' || isNaN(+v)) ? null : +v;
  for (const line of txt.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const c = line.trim().split(/\s+/);
    const la = +c[1], lo = +c[2];
    if (!inBox(la, lo)) continue;
    const o = { t: `${c[3]}-${c[4]}-${c[5]}T${c[6]}:${c[7]}:00Z` };
    const set = (k, v) => { if (v != null && !isNaN(v)) o[k] = Math.round(v * 10) / 10; };
    set('wdir', n(c[8])); set('wspd', n(c[9]) != null ? n(c[9]) * 2.23694 : null); set('gst', n(c[10]) != null ? n(c[10]) * 2.23694 : null);
    set('wvht', n(c[11]) != null ? n(c[11]) * 3.28084 : null); set('dpd', n(c[12])); set('mwd', n(c[14]));
    set('pres', n(c[15])); set('ptdy', n(c[16]));
    set('atmp', n(c[17]) != null ? n(c[17]) * 9 / 5 + 32 : null); set('wtmp', n(c[18]) != null ? n(c[18]) * 9 / 5 + 32 : null);
    obs[c[0]] = o;
  }
  await writeJSON('buoys.json', { fetched: iso(NOW), source: 'NDBC latest observations', obs });
  return `${Object.keys(obs).length} stations`;
}

// ---------- 2. marine zone forecasts and NHC ----------
async function zones(spots) {
  const ids = new Map();
  for (const s of spots) {
    const j = await get(`https://api.weather.gov/zones?point=${s.lat.toFixed(4)},${s.lon.toFixed(4)}`, 'json').catch(() => null);
    for (const f of j?.features || []) { const p = f.properties; if (/^(AMZ|GMZ)/.test(p.id)) ids.set(p.id, p.type); }
  }
  const old = await readJSON('zones.json', { zones: {} });
  const out = {};
  for (const [id, type] of ids) {
    const sub = `${type === 'offshore' ? 'offshore' : 'coastal'}/${id.slice(0, 2).toLowerCase()}`;
    try { out[id] = { text: await get(`https://tgftp.nws.noaa.gov/data/forecasts/marine/${sub}/${id.toLowerCase()}.txt`), issued: iso(new Date()) }; }
    catch { if (old.zones?.[id]) out[id] = old.zones[id]; }
  }
  await writeJSON('zones.json', { fetched: iso(NOW), zones: out });
  return [...ids.keys()].join(', ');
}
async function nhc() {
  const j = await get('https://www.nhc.noaa.gov/CurrentStorms.json', 'json');
  await writeJSON('nhc.json', { fetched: iso(NOW), activeStorms: j.activeStorms || [] });
  return `${(j.activeStorms || []).length} active storms`;
}

// ---------- 3. satellite pictures ----------
// Stored compactly: gzip'd 16-bit numbers in base64, row 0 = south (decoded by js/data.js).
const ERD = 'https://coastwatch.noaa.gov/erddap/griddap';
const NODATA = -32768;
const lastTime = async ds => (await get(`${ERD}/${ds}.csv?time%5B(last)%5D`)).split('\n')[2]?.trim();
async function ascii(url) {
  const lines = (await get(url, 'text', 1, 240000)).split('\n'); // big satellite grids: one try of up to 4 min (asciiRetry tries again)
  const h = {};
  for (let k = 0; k < 6; k++) { const [a, b] = lines[k].trim().split(/\s+/); h[a.toLowerCase()] = +b; }
  const nc = h.ncols, nr = h.nrows, nd = h.nodata_value;
  const v = new Float64Array(nc * nr).fill(NaN);
  for (let r = 0; r < nr; r++) {
    const p = lines[6 + r].trim().split(/\s+/), i = nr - 1 - r;
    for (let j = 0; j < nc; j++) { const x = +p[j]; v[i * nc + j] = Math.abs(x - nd) < 1e-3 || isNaN(x) ? NaN : x; }
  }
  return { nc, nr, x0: h.xllcenter, y0: h.yllcenter, d: h.cellsize, v };
}
const pack = buf => zlib.gzipSync(buf, { level: 9 }).toString('base64');
// Row-wise delta coding: each value is stored as the change from the previous value in its row (much smaller after gzip).
const i16d = (arr, nc) => {
  const b = Buffer.alloc(arr.length * 2);
  for (let i = 0; i < arr.length / nc; i++) {
    let prev = 0;
    for (let j = 0; j < nc; j++) { const k = i * nc + j, x = arr[k]; let o; if (x === NODATA) o = NODATA; else { o = x - prev; prev = x; } b.writeInt16LE(o, k * 2); }
  }
  return b;
};
// true if a saved picture already covers the current area (so a same-day picture can be kept)
const sameBox = (g, tol = 0.1, enc = 'i16dgz') => g && g.enc === enc && Math.abs(g.lat0 - BOX.s) < tol && Math.abs(g.lon0 - BOX.w) < tol &&
  Math.abs(g.lat0 + (g.nlat - 1) * g.dlat - BOX.n) < tol && Math.abs(g.lon0 + (g.nlon - 1) * g.dlon - BOX.e) < tol;
async function asciiRetry(url, tries = 2) {
  for (let t = 1; ; t++) { try { return await ascii(url); } catch (e) { if (t >= tries) throw e; await new Promise(r => setTimeout(r, 5000 * t)); } }
}

// Water temp: NOAA ACSPO 2 km where the satellite saw the water, NOAA's gap-free 5 km blend under clouds.
const ACSPO = 'noaacwLEOACSPOSSTL3SnrtCDaily', BLEND = 'noaacwBLENDEDsstDNDaily';
const timeBack = async (ds, n) => (await get(`${ERD}/${ds}.csv?time%5Blast-${n}%5D`)).split('\n')[2]?.trim();
async function sst() {
  // Newest picture plus the 3 days before it (for "Break movement" and live migration).
  // When a new day arrives, the saved pictures just shift back a slot, so usually only 1 new picture is downloaded.
  const files = ['sst.json', 'sst-d1.json', 'sst-d2.json', 'sst-d3.json'];
  const saved = (await Promise.all(files.map(f => readJSON(f)))).filter(o => o && sameBox(o));
  const want = await Promise.all([0, 1, 2, 3].map(n => n === 0 ? Promise.all([lastTime(ACSPO), lastTime(BLEND)]) : Promise.all([timeBack(ACSPO, n), timeBack(BLEND, n)]).catch(() => null)));
  const msg = [];
  for (let n = 0; n < 4; n++) {
    if (!want[n]) { msg.push(`day -${n}: time not found`); continue; }
    const [a, b] = want[n];
    const have = saved.find(o => o.time === a && o.fillTime === b);
    if (have) { await writeJSON(files[n], have); msg.push(`${n ? `day -${n}` : 'newest'} ${a} kept`); continue; }
    if (n > 0 && Date.now() - START > 12 * 60e3) { msg.push(`day -${n} skipped (out of time, next run)`); continue; }
    try { const o = await sstFor(a, b); await writeJSON(files[n], o); msg.push(`${n ? `day -${n}` : 'newest'} ${a} new`); }
    catch (e) { if (n === 0) throw e; msg.push(`day -${n} failed (${e.message})`); }
  }
  return msg.join('; ');
}
async function sstFor(t2, t5) {
  const hi = await asciiRetry(`${ERD}/${ACSPO}.esriAscii?sea_surface_temperature%5B(${t2})%5D${mapBox(1)}`);
  const bl = await asciiRetry(`${ERD}/${BLEND}.esriAscii?analysed_sst%5B(${t5})%5D%5B(${BOX.n + 0.1}):1:(${BOX.s - 0.1})%5D%5B(${BOX.w - 0.1}):1:(${BOX.e + 0.1})%5D`);
  const n = hi.nc * hi.nr, val = new Int16Array(n), src = new Uint8Array(n);
  const f10 = c => Math.round((c * 9 / 5 + 32) * 10);
  let sat = 0, fill = 0;
  for (let i = 0; i < hi.nr; i++) {
    const bi = Math.round((hi.y0 + i * hi.d - bl.y0) / bl.d);
    for (let j = 0; j < hi.nc; j++) {
      const k = i * hi.nc + j, bj = Math.round((hi.x0 + j * hi.d - bl.x0) / bl.d);
      const b = bi >= 0 && bj >= 0 && bi < bl.nr && bj < bl.nc ? bl.v[bi * bl.nc + bj] : NaN;
      let h = hi.v[k];
      if (!isNaN(h) && !isNaN(b) && Math.abs(h - b) * 1.8 > 5) h = NaN; // cloud-edge check: far off the analysis
      if (!isNaN(h)) { val[k] = f10(h); src[k] = 1; sat++; }
      else if (!isNaN(b)) { val[k] = f10(b); src[k] = 2; fill++; }
      else { val[k] = NODATA; src[k] = 0; }
    }
  }
  if (sat + fill < n * 0.2) throw new Error('picture looks incomplete, keeping the old one');
  const o = { time: t2, fillTime: t5, lat0: +hi.y0.toFixed(5), lon0: +hi.x0.toFixed(5), dlat: hi.d, dlon: hi.d, nlat: hi.nr, nlon: hi.nc, scale: 10, enc: 'i16dgz',
    source: 'NOAA ACSPO 2 km satellite water temp (daily, clear-sky)', fillSource: 'NOAA Geo-polar Blended 5 km (gap-free) where clouds blocked the view', units: 'F',
    v64: pack(i16d(val, hi.nc)), s64: pack(Buffer.from(src)) };
  Object.defineProperty(o, 'counts', { value: `${sat} cells at 2 km, ${fill} filled at 5 km`, enumerable: false });
  return o;
}

// Currents and sea height (eddies): NOAA CoastWatch blended altimetry, 0.25 degree, daily.
async function ocean() {
  const old = await readJSON('ocean.json');
  const [tc, ts] = await Promise.all([lastTime('noaacwBLENDEDNRTcurrentsDaily'), lastTime('noaacwBLENDEDsshDaily')]);
  if (old?.time === tc && old?.sshTime === ts && sameBox(old, 0.3)) return `unchanged (${tc})`;
  const [u, v, h] = await Promise.all([
    asciiRetry(`${ERD}/noaacwBLENDEDNRTcurrentsDaily.esriAscii?u_current%5B(${tc})%5D${mapBox(1)}`),
    asciiRetry(`${ERD}/noaacwBLENDEDNRTcurrentsDaily.esriAscii?v_current%5B(${tc})%5D${mapBox(1)}`),
    asciiRetry(`${ERD}/noaacwBLENDEDsshDaily.esriAscii?sla%5B(${ts})%5D${mapBox(1)}`)]);
  const toI = (g, mult) => Int16Array.from(g.v, x => isNaN(x) ? NODATA : Math.round(x * mult));
  await writeJSON('ocean.json', { time: tc, sshTime: ts, lat0: +u.y0.toFixed(4), lon0: +u.x0.toFixed(4), dlat: u.d, dlon: u.d, nlat: u.nr, nlon: u.nc, enc: 'i16dgz',
    source: 'NOAA CoastWatch blended altimetry (Sentinel-3, CryoSat-2, Jason-3, SARAL): geostrophic surface currents and sea surface height anomaly, 0.25 degree, daily',
    units: 'u, v: cm/s (east, north); sla: cm',
    u64: pack(i16d(toI(u, 100), u.nc)), v64: pack(i16d(toI(v, 100), u.nc)), h64: pack(i16d(toI(h, 100), u.nc)) });
  return `new ${tc}`;
}

// Sea floor depth: NOAA ETOPO 2022, every 4th 15-arc-second cell (about 1.8 km), in feet; land = no value.
// It never changes, so it is only downloaded again when the area above changes.
async function depth() {
  if (sameBox(await readJSON('depth.json'))) return 'up to date';
  const g = await asciiRetry(`https://coastwatch.pfeg.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.esriAscii?z%5B(${BOX.s}):4:(${BOX.n})%5D%5B(${BOX.w}):4:(${BOX.e})%5D`);
  const val = Int16Array.from(g.v, z => isNaN(z) || z >= 0 ? NODATA : Math.min(32767, Math.round(-z * 3.28084)));
  await writeJSON('depth.json', { lat0: +g.y0.toFixed(6), lon0: +g.x0.toFixed(6), dlat: g.d, dlon: g.d, nlat: g.nr, nlon: g.nc, scale: 1, enc: 'i16dgz',
    source: 'NOAA ETOPO 2022 (15 arc-second sea floor model), shown at 1.8 km', units: 'ft below sea level', v64: pack(i16d(val, g.nc)) });
  return `new: ${g.nc} x ${g.nr}`;
}

// Weed (sargassum): USF / NOAA AOML floating algae index, 7-day composite. A cell counts as weed when it is
// well above the water around it, not saturated, in water over 65 ft deep, at least 3 mi from land or shallow banks
// (the signal is unreliable there), and next to at least 2 other weed cells (real weed forms lines and mats).
const WEED = { over: 0.001, sat: 0.0039, minFt: 65, block: 15, bufCells: 3, minNb: 2 };
async function weed() {
  const UPW = 'https://upwell.pfeg.noaa.gov/erddap/griddap', DS = 'noaa_aoml_ae10_d11a_85ab';
  const old = await readJSON('weed.json');
  const tw = (await get(`${UPW}/${DS}.csv?time%5B(last)%5D`)).split('\n')[2]?.trim();
  if (old?.time === tw && sameBox(old, 0.1, 'u8gz')) return `unchanged (${tw})`;
  const dj = await readJSON('depth.json'); if (!dj) throw new Error('depth.json missing');
  if (!sameBox(dj)) return 'waiting for the new depth file (next run)';
  const dep = undelta(zlib.gunzipSync(Buffer.from(dj.v64, 'base64')), dj.nlon), dn = dep.length, dnc = dj.nlon, dnr = dj.nlat;
  const a = await asciiRetry(`${UPW}/${DS}.esriAscii?AFAI%5B(${tw})%5D%5B(${BOX.s}):2:(${BOX.n})%5D%5B(${BOX.w}):2:(${BOX.e})%5D`);
  const nc = a.nc, nr = a.nr, n = nc * nr;
  // distance (depth cells) to land or shallow water
  const dist = new Int32Array(dn); for (let k = 0; k < dn; k++) dist[k] = dep[k] === NODATA || dep[k] < WEED.minFt ? 0 : 9999;
  for (let i = 0; i < dnr; i++) for (let j = 0; j < dnc; j++) { const k = i * dnc + j; let v = dist[k]; if (j > 0) v = Math.min(v, dist[k - 1] + 1); if (i > 0) { v = Math.min(v, dist[k - dnc] + 1); if (j > 0) v = Math.min(v, dist[k - dnc - 1] + 1); if (j < dnc - 1) v = Math.min(v, dist[k - dnc + 1] + 1); } dist[k] = v; }
  for (let i = dnr - 1; i >= 0; i--) for (let j = dnc - 1; j >= 0; j--) { const k = i * dnc + j; let v = dist[k]; if (j < dnc - 1) v = Math.min(v, dist[k + 1] + 1); if (i < dnr - 1) { v = Math.min(v, dist[k + dnc] + 1); if (j < dnc - 1) v = Math.min(v, dist[k + dnc + 1] + 1); if (j > 0) v = Math.min(v, dist[k + dnc - 1] + 1); } dist[k] = v; }
  // local background: median of each block
  const bg = new Float64Array(n).fill(NaN), B = WEED.block;
  for (let bi = 0; bi < nr; bi += B) for (let bj = 0; bj < nc; bj += B) {
    const list = [];
    for (let i = bi; i < Math.min(nr, bi + B); i++) for (let j = bj; j < Math.min(nc, bj + B); j++) { const x = a.v[i * nc + j]; if (!isNaN(x)) list.push(x); }
    if (list.length < 20) continue;
    list.sort((p, q) => p - q); const med = list[list.length >> 1];
    for (let i = bi; i < Math.min(nr, bi + B); i++) for (let j = bj; j < Math.min(nc, bj + B); j++) bg[i * nc + j] = med;
  }
  const o = new Uint8Array(n);
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
    const k = i * nc + j, x = a.v[k];
    const di = Math.round((a.y0 + i * a.d - dj.lat0) / dj.dlat), dj2 = Math.round((a.x0 + j * a.d - dj.lon0) / dj.dlon);
    const inD = di >= 0 && dj2 >= 0 && di < dnr && dj2 < dnc, ft = inD ? dep[di * dnc + dj2] : NODATA;
    if (isNaN(x) || ft === NODATA || ft < WEED.minFt || dist[di * dnc + dj2] < WEED.bufCells) { o[k] = 255; continue; }
    o[k] = !isNaN(bg[k]) && x - bg[k] > WEED.over && x < WEED.sat ? 1 : 0;
  }
  const keep = Uint8Array.from(o); let cells = 0;
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
    const k = i * nc + j; if (o[k] !== 1) continue; let nb = 0;
    for (let ii = Math.max(0, i - 1); ii <= Math.min(nr - 1, i + 1); ii++) for (let jj = Math.max(0, j - 1); jj <= Math.min(nc - 1, j + 1); jj++) if ((ii !== i || jj !== j) && o[ii * nc + jj] === 1) nb++;
    if (nb < WEED.minNb) keep[k] = 0; else cells++;
  }
  await writeJSON('weed.json', { time: tw, lat0: +a.y0.toFixed(5), lon0: +a.x0.toFixed(5), dlat: a.d, dlon: a.d, nlat: nr, nlon: nc, enc: 'u8gz',
    source: 'USF / NOAA AOML floating algae index (AFAI), MODIS, VIIRS and OLCI satellites, 7-day composite; weed = well above the surrounding water, in water over 65 ft deep, 3+ mi from land or shallow banks',
    levels: '0 seen, no weed; 1 weed; 255 not seen (clouds, land, near shore)', m64: pack(Buffer.from(keep)) });
  return `new ${tw}: ${cells} weed cells`;
}
const undelta = (buf, nc) => {
  const v = new Int16Array(buf.length / 2);
  for (let i = 0; i < v.length / nc; i++) { let prev = 0; for (let j = 0; j < nc; j++) { const k = i * nc + j, s = buf.readInt16LE(k * 2); if (s === NODATA) v[k] = NODATA; else { prev += s; v[k] = prev; } } }
  return v;
};

// Water clarity: Kd490 from NOAA-20 and NOAA-21, newest clear view per spot from the last 4 days.
async function clarity() {
  const sets = ['noaacwN20VIIRSkd490NSWUSDaily', 'noaacwN21VIIRSkd490NSWUSDaily'];
  const old = await readJSON('clarity.json');
  const lists = await Promise.all(sets.map(async ds => (await get(`${ERD}/${ds}.csv?time%5Blast-3:1:last%5D`)).split('\n').slice(2).map(s => s.trim()).filter(Boolean).map(t => ({ ds, t }))));
  const passes = lists.flat().sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
  if (!passes.length) throw new Error('no passes listed');
  if (old?.time === passes[0].t && sameBox(old)) return `unchanged (${passes[0].t})`;
  const grids = [];
  for (const p of passes) {
    try { grids.push({ ...p, g: await asciiRetry(`${ERD}/${p.ds}.esriAscii?kd_490%5B(${p.t})%5D%5B(0)%5D${mapBox(KD_STEP)}`) }); }
    catch (e) { console.log(`     clarity ${p.ds} ${p.t}: ${e.message}`); }
  }
  if (!grids.length) throw new Error('no pictures downloaded');
  const ref = grids[0].g, use = grids.filter(x => x.g.nc === ref.nc && x.g.nr === ref.nr && Math.abs(x.g.x0 - ref.x0) < 1e-6);
  const newest = Date.parse(use[0].t), n = ref.nc * ref.nr;
  const val = new Int16Array(n).fill(NODATA), age = new Uint8Array(n).fill(255);
  for (const { t, g } of use) {
    const a = Math.min(254, Math.round((newest - Date.parse(t)) / 864e5));
    for (let k = 0; k < n; k++) if (val[k] === NODATA && g.v[k] > 0) { val[k] = Math.min(32000, Math.round(g.v[k] * 1000)); age[k] = a; }
  }
  await writeJSON('clarity.json', { time: use[0].t, times: use.map(x => x.t), lat0: +ref.y0.toFixed(6), lon0: +ref.x0.toFixed(6), dlat: ref.d, dlon: ref.d, nlat: ref.nr, nlon: ref.nc, scale: 1000, enc: 'i16dgz',
    source: 'NOAA-20 and NOAA-21 VIIRS Kd490 (how fast light fades in the water), 750 m, shown at 3.3 km; newest clear view from the last 4 days', units: 'Kd490 1/m',
    v64: pack(i16d(val, ref.nc)), a64: pack(Buffer.from(age)) });
  return `new image ${use[0].t} from ${use.length} passes`;
}
// ---------- weekly: station list ----------
async function stations() {
  const old = await readJSON('stations.json');
  if (old?.updated && JSON.stringify(old.box) === JSON.stringify(BOX) && NOW - Date.parse(old.updated) < 7 * 864e5) return 'up to date';
  const xml = await get('https://www.ndbc.noaa.gov/activestations.xml');
  const attr = (s, k) => (s.match(new RegExp(`\\s${k}="([^"]*)"`)) || [])[1];
  const ndbc = [...xml.matchAll(/<station\s[^>]*>/g)].map(m => m[0]).map(s => [attr(s, 'id')?.toUpperCase(), attr(s, 'name')?.replace(/&amp;/g, '&'), +attr(s, 'lat'), +attr(s, 'lon')])
    .filter(x => x[0] && inBox(x[2], x[3])).map(x => [x[0], x[1], +x[2].toFixed(4), +x[3].toFixed(4)]);
  const md = type => get(`https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=${type}`, 'json');
  const tp = (await md('tidepredictions')).stations.filter(s => inBox(s.lat, s.lng)).map(s => [s.id, s.name, +(+s.lat).toFixed(4), +(+s.lng).toFixed(4), s.type]);
  const seen = new Map();
  for (const s of (await md('currentpredictions')).stations) { if (!inBox(s.lat, s.lng)) continue; const o = seen.get(s.id); if (!o || +s.depth < +o.depth) seen.set(s.id, s); }
  const cp = [...seen.values()].map(s => [s.id, s.name, +(+s.lat).toFixed(4), +(+s.lng).toFixed(4), s.currbin, s.type]);
  const wl = (await md('waterlevels')).stations.filter(s => inBox(s.lat, s.lng)).map(s => [s.id, s.name, +(+s.lat).toFixed(4), +(+s.lng).toFixed(4)]);
  if (ndbc.length < 50 || tp.length < 100) throw new Error('station lists look incomplete, keeping the old file');
  await writeJSON('stations.json', { updated: iso(NOW), box: BOX, note: old?.note, ndbc, tide: tp, current: cp, waterlevel: wl });
  return `${ndbc.length} buoys, ${tp.length} tide, ${cp.length} current`;
}

// ---------- 4. forecast accuracy vs buoys ----------
async function skill(spots, obs) {
  const old = await readJSON('skill.json');
  if (old?.updated && NOW - Date.parse(old.updated) < 6 * HOUR) return 'checked less than 6 hours ago';
  const st = await readJSON('stations.json');
  const pick = new Map();
  for (const s of spots) {
    const c = st.ndbc.map(x => ({ x, d: distMi(s.lat, s.lon, x[2], x[3]) })).filter(c => c.d <= 30 && obs[c.x[0]]?.wspd != null).sort((a, b) => a.d - b.d)[0];
    if (c) pick.set(c.x[0], c.x);
  }
  const out = {};
  for (const [id, x] of pick) {
    try {
      const txt = await get(`https://www.ndbc.noaa.gov/data/realtime2/${id}.txt`);
      const meas = new Map();
      for (const line of txt.split('\n')) {
        if (line.startsWith('#') || !line.trim()) continue;
        const c = line.trim().split(/\s+/);
        if (c[6] === 'MM') continue;
        const t = Date.UTC(+c[0], +c[1] - 1, +c[2], +c[3], +c[4]);
        const hr = Math.round(t / HOUR) * HOUR;
        if (Math.abs(t - hr) <= 10 * 6e4 && NOW - t < 7 * 864e5) meas.set(hr, +c[6] * 2.23694);
      }
      const models = WIND_MODELS.map(m => m.id).join(',');
      const j = await get(`https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${x[2]}&longitude=${x[3]}&hourly=wind_speed_10m_previous_day1&models=${models}&wind_speed_unit=mph&timeformat=unixtime&past_days=7&forecast_days=1`, 'json');
      const res = {};
      for (const m of WIND_MODELS) {
        const arr = j.hourly?.[`wind_speed_10m_previous_day1_${m.id}`];
        if (!arr) continue;
        let sum = 0, n = 0;
        j.hourly.time.forEach((ts, i) => { const v = arr[i], o = meas.get(ts * 1000); if (v != null && o != null) { sum += Math.abs(v - o); n++; } });
        if (n) res[m.short] = { mae: Math.round(sum / n * 10) / 10, n };
      }
      out[id] = { name: x[1], lat: x[2], lon: x[3], models: res };
    } catch (e) { console.log(`     skill ${id}: ${e.message}`); }
  }
  await writeJSON('skill.json', { updated: iso(NOW), note: 'Average wind forecast error (mph) over the past 7 days, 24-hour-ahead forecasts vs. buoy readings', stations: out });
  return `${Object.keys(out).length} stations checked`;
}

// ---------- 5. phone alerts ----------
async function alerts(cfg, spots) {
  const webpush = (await import('web-push')).default;
  webpush.setVapidDetails(cfg.appUrl?.startsWith('https://') ? cfg.appUrl : 'mailto:alerts@example.invalid', cfg.vapidPublic, cfg.vapidPrivate);
  const send = async (m) => {
    try { await webpush.sendNotification(cfg.subscription, JSON.stringify(m), { TTL: 6 * 3600 }); return true; }
    catch (e) { console.log(`     push failed: ${e.statusCode || ''} ${e.statusCode === 404 || e.statusCode === 410 ? '(phone subscription expired: make a new alert code in Settings)' : e.message}`); return false; }
  };
  if (process.env.TEST_ALERT === 'true') { await send({ title: 'Test alert', body: 'Your Find My Tide alerts work.', url: cfg.appUrl, tag: 'test' }); return 'test alert sent'; }

  configure({ loadLocal: async p => JSON.parse(await fs.readFile(path.join(ROOT, p), 'utf8')), headers: UA });
  const shared = await loadShared(true);
  const sentFile = await readJSON('sent.json', { keys: [] });
  const sent = new Set(sentFile.keys);
  const salt = String(cfg.vapidPrivate).slice(0, 12);
  const hash = k => crypto.createHash('sha256').update(salt + k).digest('hex').slice(0, 16);
  const msgs = [];
  const url = (sid, k) => `${cfg.appUrl || ''}#/spot/${sid}${k ? '/d/' + k : ''}`;
  for (const spot of spots) {
    let c;
    try { c = await buildConditions(spot, shared, { waterLevel: false }); } catch { continue; }
    if (!c.hours.length) continue;
    rateAll(c);
    if (cfg.alerts?.fishDays !== false) {
      for (let n = 0; n < 7; n++) {
        const k = addDays(todayKey(), n), rep = dayReport(c, k);
        for (const [p, label, sum] of [[rep.day, 'day', rep.summary], [rep.night, 'night', rep.nightSummary]]) {
          if (!p || p.outlook || p.score < 4.5 || p.safety?.level === 2 || !p.best || p.best.b < Date.now()) continue;
          const when = n === 0 ? (label === 'day' ? 'today' : 'tonight') : `${fmtDayShort(k).split(' ')[0]} ${label}`;
          msgs.push({ key: `fish|${spot.id}|${k}|${label}`, title: `${fishText(p.score)} ${when}`, body: `${spot.name}: best ${fmtRange(p.best.a, p.best.b)}. ${sum}`, url: url(spot.id, k), tag: `fish-${spot.id}-${k}-${label}` });
        }
      }
    }
    if (cfg.alerts?.storms !== false) {
      for (const a of c.alerts || []) if (alertLevel(a) >= 1 || /Thunder|Lightning/i.test(a.event)) {
        msgs.push({ key: `alert|${a.id}|${spot.id}`, title: a.event, body: `${spot.name}: ${a.headline || a.event}`, url: url(spot.id), tag: `alert-${spot.id}` });
      }
      const st = c.rated.find(r => r.t > Date.now() && r.t < Date.now() + 12 * HOUR && r.h.stormChance >= 40);
      if (st) msgs.push({ key: `storm|${spot.id}|${dayKey(st.t)}`, title: 'Storms possible', body: `${spot.name}: thunderstorms possible from ${fmtHour(st.t)} (${st.h.stormChance}% of forecasts).`, url: url(spot.id), tag: `storm-${spot.id}` });
    }
  }
  if (cfg.alerts?.storms !== false) for (const s of shared.nhc?.activeStorms || []) msgs.push({ key: `nhc|${s.id}`, title: `${s.classification || 'Tropical'} ${s.name}`, body: 'Active tropical system. Check the National Hurricane Center.', url: 'https://www.nhc.noaa.gov/', tag: `nhc-${s.id}` });

  const fresh = msgs.filter(m => !sent.has(hash(m.key)));
  // Warnings first, then the best fishing days. At most 4 per run so the phone isn't flooded.
  fresh.sort((a, b) => (a.key.startsWith('fish') ? 1 : 0) - (b.key.startsWith('fish') ? 1 : 0));
  let n = 0;
  for (const m of fresh.slice(0, 4)) { const { key, ...payload } = m; if (await send(payload)) { sent.add(hash(key)); n++; } }
  if (fresh.length > 4) { await send({ title: 'More fishing news', body: `${fresh.length - 4} more alerts. Open the app to see all spots.`, url: cfg.appUrl, tag: 'more' }); fresh.slice(4).forEach(m => sent.add(hash(m.key))); }
  await writeJSON('sent.json', { note: 'Hashed ids of alerts already sent (so each is sent once)', keys: [...sent].slice(-1000) });
  return `${n} sent, ${msgs.length - fresh.length} already sent before`;
}

// ---------- run ----------
let cfg = null;
if (process.env.ALERT_CONFIG) { try { cfg = JSON.parse(process.env.ALERT_CONFIG); } catch { console.log('FAIL ALERT_CONFIG is not valid. Make a new alert code in the app (Settings) and paste it again.'); } }
const publicSpots = DEFAULT_SPOTS.filter(s => !(cfg?.skipSpots || []).includes(s.id));
const allSpots = [...publicSpots, ...(cfg?.extraSpots || []).filter(s => isFinite(s.lat) && isFinite(s.lon))];

await step('station list', stations);
const obsCount = await step('buoys', buoys);
const obs = (await readJSON('buoys.json'))?.obs || {};
await step('marine zone forecasts', () => zones(publicSpots));
await step('hurricane center', nhc);
await step('satellite water temp', sst);
await step('satellite water clarity', clarity);
const late = () => Date.now() - START > 15 * 60e3; // past 15 min: leave the extras for the next run
await step('currents and eddies', () => late() ? 'skipped (out of time, next run)' : ocean());
await step('sea floor depth', () => late() ? 'skipped (out of time, next run)' : depth());
await step('weed (sargassum)', () => late() ? 'skipped (out of time, next run)' : weed());
await step('forecast accuracy', () => skill(allSpots, obs));
if (cfg) await step('phone alerts', () => alerts(cfg, allSpots));
else console.log('skip phone alerts (no ALERT_CONFIG secret yet)');
if (!obsCount) process.exitCode = 0; // a failed source never stops the rest
