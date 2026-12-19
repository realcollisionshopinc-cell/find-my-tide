// Ocean features for the map and the likely-spot dots: depth lines and ledges, color edges (blue meets green),
// weedlines, currents and eddies, and the patterns in your own catch log. Pure math, no drawing.
import { SETTINGS } from './settings.js';
import { compass } from './util.js';

const NO = -32768;
export const cellOf = (g, lat, lon) => {
  const i = Math.round((lat - g.lat0) / g.dlat), j = Math.round((lon - g.lon0) / g.dlon);
  return i < 0 || j < 0 || i >= g.nlat || j >= g.nlon ? -1 : i * g.nlon + j;
};
const memo = new WeakMap();
function cached(g, key, f) {
  let m = memo.get(g); if (!m) memo.set(g, m = new Map());
  if (!m.has(key)) m.set(key, f());
  return m.get(key);
}

// Distance in cells to the nearest marked cell (8 directions), capped at 254. Two passes over the grid.
export function distCells(mask, nlat, nlon) {
  const d = new Uint8Array(nlat * nlon).fill(254);
  for (let k = 0; k < d.length; k++) if (mask[k]) d[k] = 0;
  for (let i = 0; i < nlat; i++) for (let j = 0; j < nlon; j++) {
    const k = i * nlon + j; let v = d[k];
    if (j > 0) v = Math.min(v, d[k - 1] + 1);
    if (i > 0) { v = Math.min(v, d[k - nlon] + 1); if (j > 0) v = Math.min(v, d[k - nlon - 1] + 1); if (j < nlon - 1) v = Math.min(v, d[k - nlon + 1] + 1); }
    d[k] = v;
  }
  for (let i = nlat - 1; i >= 0; i--) for (let j = nlon - 1; j >= 0; j--) {
    const k = i * nlon + j; let v = d[k];
    if (j < nlon - 1) v = Math.min(v, d[k + 1] + 1);
    if (i < nlat - 1) { v = Math.min(v, d[k + nlon] + 1); if (j < nlon - 1) v = Math.min(v, d[k + nlon + 1] + 1); if (j > 0) v = Math.min(v, d[k + nlon - 1] + 1); }
    d[k] = v;
  }
  return d;
}
// Miles from (lat, lon) to the nearest marked cell, or null if farther than the grid search reaches.
function milesTo(g, dist, lat, lon) {
  const k = cellOf(g, lat, lon); if (k < 0 || dist[k] >= 254) return null;
  return dist[k] * g.dlat * 69;
}

// ---------- contour lines (marching squares), chained into polylines ----------
// val(i, j) returns a number or null (no data). keep(i, j) can drop squares (e.g. weak color changes).
// cells (optional): only look at these squares (i * nlon + j), much faster when only a few matter.
export function contour(g, val, level, keep, cells) {
  const N = g.nlon, M = g.nlat, seg = [];
  const pt = (i1, j1, v1, i2, j2, v2) => { const t = (level - v1) / (v2 - v1 || 1e-9); return [g.lat0 + (i1 + (i2 - i1) * t) * g.dlat, g.lon0 + (j1 + (j2 - j1) * t) * g.dlon]; };
  // edge ids: bottom of square (i,j) = h(i,j); left = v(i,j)
  const H = (i, j) => (i * N + j) * 2, V = (i, j) => (i * N + j) * 2 + 1;
  const pts = new Map();
  const todo = cells || { length: (M - 1) * (N - 1) }, all = !cells;
  for (let q = 0; q < todo.length; q++) {
    const i = all ? (q / (N - 1)) | 0 : (cells[q] / N) | 0, j = all ? q % (N - 1) : cells[q] % N;
    if (i >= M - 1 || j >= N - 1) continue;
    const a = val(i, j), b = val(i, j + 1), c = val(i + 1, j + 1), d = val(i + 1, j);
    if (a == null || b == null || c == null || d == null) continue;
    const idx = (a >= level ? 1 : 0) | (b >= level ? 2 : 0) | (c >= level ? 4 : 0) | (d >= level ? 8 : 0);
    if (idx === 0 || idx === 15) continue;
    if (keep && !keep(i, j)) continue;
    const e = {
      bot: [H(i, j), () => pt(i, j, a, i, j + 1, b)], right: [V(i, j + 1), () => pt(i, j + 1, b, i + 1, j + 1, c)],
      top: [H(i + 1, j), () => pt(i + 1, j, d, i + 1, j + 1, c)], left: [V(i, j), () => pt(i, j, a, i + 1, j, d)],
    };
    const add = (p, q) => { for (const x of [p, q]) if (!pts.has(x[0])) pts.set(x[0], x[1]()); seg.push([p[0], q[0]]); };
    const center = (a + b + c + d) / 4 >= level;
    switch (idx) {
      case 1: case 14: add(e.left, e.bot); break;
      case 2: case 13: add(e.bot, e.right); break;
      case 3: case 12: add(e.left, e.right); break;
      case 4: case 11: add(e.right, e.top); break;
      case 6: case 9: add(e.bot, e.top); break;
      case 7: case 8: add(e.left, e.top); break;
      case 5: if (center) { add(e.left, e.top); add(e.bot, e.right); } else { add(e.left, e.bot); add(e.right, e.top); } break;
      case 10: if (center) { add(e.left, e.bot); add(e.right, e.top); } else { add(e.left, e.top); add(e.bot, e.right); } break;
    }
  }
  // chain the segments that share an edge point into longer lines (much faster to draw)
  const by = new Map();
  seg.forEach(([p, q], s) => { for (const x of [p, q]) { const l = by.get(x); if (l) l.push(s); else by.set(x, [s]); } });
  const used = new Uint8Array(seg.length), lines = [];
  for (let s0 = 0; s0 < seg.length; s0++) {
    if (used[s0]) continue;
    used[s0] = 1;
    const ids = [seg[s0][0], seg[s0][1]];
    for (const dir of [1, 0]) { // grow from the end, then from the start
      for (;;) {
        const endId = dir ? ids[ids.length - 1] : ids[0];
        const next = (by.get(endId) || []).find(s => !used[s]);
        if (next == null) break;
        used[next] = 1;
        const [p, q] = seg[next], other = p === endId ? q : p;
        if (dir) ids.push(other); else ids.unshift(other);
      }
    }
    if (ids.length >= 3 || seg.length < 50) lines.push(smoothLine(ids.map(x => pts.get(x))));
  }
  return lines;
}
// Round off the corners of a grid-traced line (Chaikin's method, 2 passes) so it doesn't look jagged.
export function smoothLine(p, passes = 2) {
  for (let k = 0; k < passes && p.length >= 3; k++) {
    const closed = p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1];
    const q = closed ? [] : [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    q.push(closed ? q[0] : p[p.length - 1]);
    p = q;
  }
  return p;
}

// ---------- depth ----------
export const depthAt = (dg, lat, lon) => { if (!dg) return null; const k = cellOf(dg, lat, lon); return k < 0 || dg.v[k] === NO ? null : dg.v[k]; };
export function depthLines(dg) {
  return cached(dg, 'lines', () => SETTINGS.depthLines.map(ft => ({ ft, lines: contour(dg, (i, j) => { const x = dg.v[i * dg.nlon + j]; return x === NO ? 0 : x; }, ft) })));
}
// Ledges: the sea floor changes by ledgeFt or more between neighboring cells (~1.1 mi), between 40 and 2,000 ft deep.
function ledgeDist(dg) {
  return cached(dg, 'ledge', () => {
    const N = dg.nlon, M = dg.nlat, v = dg.v, mask = new Uint8Array(N * M), T = SETTINGS.likely.ledgeFt;
    for (let i = 1; i < M - 1; i++) for (let j = 1; j < N - 1; j++) {
      const k = i * N + j, x = v[k]; if (x === NO || x < 40 || x > 2000) continue;
      let big = 0;
      for (const o of [1, -1, N, -N]) { const y = v[k + o]; if (y !== NO && Math.abs(y - x) >= T) { big = 1; break; } }
      mask[k] = big;
    }
    return distCells(mask, M, N);
  });
}
export const ledgeMiles = (dg, lat, lon) => dg ? milesTo(dg, ledgeDist(dg), lat, lon) : null;

// ---------- color edges (clarity grid) ----------
function edgeMask(cl) {
  return cached(cl, 'edge', () => {
    const N = cl.nlon, M = cl.nlat, sc = cl.scale, { kd, minRatio } = SETTINGS.colorEdge, mask = new Uint8Array(N * M);
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) {
      const k = i * N + j, a = cl.v[k]; if (a == null) continue;
      const x = a / sc; if (x >= kd) continue; // blue side only
      for (const [di, dj] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= M || jj >= N) continue;
        const b = cl.v[ii * N + jj]; if (b == null) continue;
        const y = b / sc; if (y >= kd && y >= x * minRatio) { mask[k] = 1; break; }
      }
    }
    return mask;
  });
}
export const edgeMiles = (cl, lat, lon) => cl?.v ? milesTo(cl, cached(cl, 'edgeDist', () => distCells(edgeMask(cl), cl.nlat, cl.nlon)), lat, lon) : null;
export function edgeLines(cl) {
  return cached(cl, 'edgeLines', () => {
    const N = cl.nlon, m = edgeMask(cl), lv = Math.log10(SETTINGS.colorEdge.kd);
    return contour(cl, (i, j) => { const x = cl.v[i * N + j]; return x == null || x <= 0 ? null : Math.log10(x / cl.scale); }, lv,
      (i, j) => m[i * N + j] || m[i * N + j + 1] || m[(i + 1) * N + j] || m[(i + 1) * N + j + 1]);
  });
}

// ---------- weed ----------
export function weedCells(w) {
  return cached(w, 'cells', () => { const out = []; for (let k = 0; k < w.m.length; k++) if (w.m[k] === 1) out.push([w.lat0 + Math.floor(k / w.nlon) * w.dlat, w.lon0 + (k % w.nlon) * w.dlon]); return out; });
}
export const weedMiles = (w, lat, lon) => w?.m ? milesTo(w, cached(w, 'dist', () => distCells(w.m.map(x => x === 1 ? 1 : 0), w.nlat, w.nlon)), lat, lon) : null;

// ---------- currents and eddies (0.25 degree) ----------
// Bilinear: speed in knots and the direction it flows toward.
export function currentAt(oc, lat, lon) {
  if (!oc) return null;
  const fi = (lat - oc.lat0) / oc.dlat, fj = (lon - oc.lon0) / oc.dlon, i = Math.floor(fi), j = Math.floor(fj);
  if (i < 0 || j < 0 || i >= oc.nlat - 1 || j >= oc.nlon - 1) return null;
  const ti = fi - i, tj = fj - j, N = oc.nlon;
  const bi = arr => {
    const ks = [i * N + j, i * N + j + 1, (i + 1) * N + j, (i + 1) * N + j + 1], ws = [(1 - ti) * (1 - tj), (1 - ti) * tj, ti * (1 - tj), ti * tj];
    let s = 0, w = 0; ks.forEach((k, n) => { if (arr[k] !== NO) { s += arr[k] * ws[n]; w += ws[n]; } });
    return w > 0.5 ? s / w : null;
  };
  const u = bi(oc.u), v = bi(oc.v), h = bi(oc.h);
  if (u == null || v == null) return null;
  const kt = Math.hypot(u, v) * 0.0194384, toward = (Math.atan2(u, v) * 180 / Math.PI + 360) % 360;
  return { kt, toward, dir: compass(toward), sla: h };
}
// Arrows for the map: one per grid cell (or every 2nd when zoomed out), only where the current is 0.4 kt or more.
export function currentArrows(oc, every = 1) {
  const out = [];
  for (let i = 0; i < oc.nlat; i += every) for (let j = 0; j < oc.nlon; j += every) {
    const k = i * oc.nlon + j; if (oc.u[k] === NO || oc.v[k] === NO) continue;
    const u = oc.u[k], v = oc.v[k], kt = Math.hypot(u, v) * 0.0194384; if (kt < 0.4) continue;
    out.push({ lat: oc.lat0 + i * oc.dlat, lon: oc.lon0 + j * oc.dlon, kt, toward: Math.atan2(u, v) });
  }
  return out;
}
export function eddyLines(oc) {
  return cached(oc, 'eddy', () => {
    const N = oc.nlon, cm = SETTINGS.eddyCm, val = (i, j) => { const x = oc.h[i * N + j]; return x === NO ? null : x; };
    return { warm: contour(oc, val, cm), cold: contour(oc, (i, j) => { const x = val(i, j); return x == null ? null : -x; }, cm) };
  });
}

// ---------- your catch patterns ----------
const SPECIES = [['tarpon', /tarpon|silver king/], ['mahi', /mahi|dolphin|dorado/], ['sailfish', /sail/], ['wahoo', /wahoo|ono\b/],
  ['blackfin', /blackfin/], ['yellowfin', /yellowfin|\bahi\b/], ['king', /king/], ['cobia', /cobia|ling\b/]];
export const speciesKey = name => { const s = String(name || '').toLowerCase(); return (SPECIES.find(([, re]) => re.test(s)) || [])[0] || null; };
const pct = (arr, p) => { const s = arr.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))]; };
const most = arr => { const c = new Map(); arr.forEach(x => c.set(x, (c.get(x) || 0) + 1)); return [...c.entries()].sort((a, b) => b[1] - a[1])[0]; };
// Summary of the conditions when you caught fish (trips with at least 1 fish), overall and per species.
export function myPatterns(log) {
  const hits = log.filter(e => e.count > 0 && e.cond);
  const sum = list => {
    const temps = list.map(e => e.cond.sst).filter(x => x != null);
    const winds = list.map(e => e.cond.wind).filter(x => x != null);
    const hours = list.map(e => new Date(e.t).getHours());
    const part = h => h < 5 || h >= 20 ? 'night' : h < 9 ? 'early morning' : h < 16 ? 'midday' : 'evening';
    const tide = most(list.map(e => e.cond.tide).filter(Boolean)), moon = most(list.map(e => e.cond.moon).filter(Boolean)), time = most(hours.map(part));
    return {
      n: list.length,
      temp: temps.length >= 3 ? [pct(temps, 0.1), pct(temps, 0.9)] : null,
      wind: winds.length >= 3 ? [pct(winds, 0.1), pct(winds, 0.9)] : null,
      tide: tide && tide[1] / list.length >= 0.4 ? { word: tide[0], share: tide[1] / list.length } : null,
      moon: moon && moon[1] / list.length >= 0.3 ? { word: moon[0], share: moon[1] / list.length } : null,
      time: time && time[1] / list.length >= 0.4 ? { word: time[0], share: time[1] / list.length } : null,
    };
  };
  const bySpecies = {};
  for (const e of hits) { const k = speciesKey(e.fish); if (k) (bySpecies[k] = bySpecies[k] || []).push(e); }
  return { all: sum(hits), species: Object.fromEntries(Object.entries(bySpecies).map(([k, l]) => [k, sum(l)])) };
}
