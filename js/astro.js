// Sun and moon, calculated on the device (standard low-precision astronomy formulas,
// good to about a minute or two for rise/set times). No network needed.
import { etTime, addDays } from './util.js';

const rad = Math.PI / 180, dayMs = 864e5, J1970 = 2440588, J2000 = 2451545, e = rad * 23.4397;
const toDays = ms => ms / dayMs - 0.5 + J1970 - J2000;
const ra = (l, b) => Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
const dec = (l, b) => Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
const sidereal = (d, lw) => rad * (280.16 + 360.9856235 * d) - lw;
const alt = (H, phi, dc) => Math.asin(Math.sin(phi) * Math.sin(dc) + Math.cos(phi) * Math.cos(dc) * Math.cos(H));

function sunCoords(d) {
  const M = rad * (357.5291 + 0.98560028 * d);
  const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + rad * 102.9372 + Math.PI;
  return { dec: dec(L, 0), ra: ra(L, 0) };
}
function moonCoords(d) {
  const L = rad * (218.316 + 13.176396 * d), M = rad * (134.963 + 13.064993 * d), F = rad * (93.272 + 13.229350 * d);
  const l = L + rad * 6.289 * Math.sin(M), b = rad * 5.128 * Math.sin(F), dist = 385001 - 20905 * Math.cos(M);
  return { ra: ra(l, b), dec: dec(l, b), dist };
}
export function sunAlt(ms, lat, lon) {
  const d = toDays(ms), c = sunCoords(d);
  return alt(sidereal(d, rad * -lon) - c.ra, rad * lat, c.dec) / rad;
}
export function moonAlt(ms, lat, lon) {
  const d = toDays(ms), c = moonCoords(d);
  const H = sidereal(d, rad * -lon) - c.ra, phi = rad * lat;
  const h = alt(H, phi, c.dec);
  const pa = Math.atan2(Math.sin(H), Math.tan(phi) * Math.cos(c.dec) - Math.sin(c.dec) * Math.cos(H));
  void pa;
  return h / rad - 0.95 * Math.cos(h); // rough parallax correction (degrees)
}
export function moonIllum(ms) {
  const d = toDays(ms), s = sunCoords(d), m = moonCoords(d), sdist = 149598000;
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  const angle = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
  return { fraction: (1 + Math.cos(inc)) / 2, phase: 0.5 + 0.5 * inc * (angle < 0 ? -1 : 1) / Math.PI };
}
export function phaseName(p) {
  if (p < 0.033 || p > 0.967) return 'New moon';
  if (p < 0.217) return 'Waxing crescent';
  if (p < 0.283) return 'First quarter';
  if (p < 0.467) return 'Waxing gibbous';
  if (p < 0.533) return 'Full moon';
  if (p < 0.717) return 'Waning gibbous';
  if (p < 0.783) return 'Last quarter';
  return 'Waning crescent';
}
// Days from this time to the nearest new or full moon.
export function daysToNewOrFull(ms) {
  const p = moonIllum(ms).phase;
  const toNew = Math.min(p, 1 - p), toFull = Math.abs(p - 0.5);
  return { days: Math.min(toNew, toFull) * 29.53, which: toNew < toFull ? 'new' : 'full' };
}

// Scan one Eastern-time day in 5-minute steps for rise/set crossings and moon transits.
const cache = new Map();
export function dayAstro(key, lat, lon) {
  const ck = `${key}|${lat.toFixed(3)}|${lon.toFixed(3)}`;
  if (cache.has(ck)) return cache.get(ck);
  const t0 = etTime(key, 0), t1 = etTime(addDays(key, 1), 0), step = 5 * 6e4;
  const out = { key, start: t0, end: t1, sunrise: null, sunset: null, moonrise: null, moonset: null, moonOver: null, moonUnder: null };
  let ps = sunAlt(t0, lat, lon) + 0.833, pm = moonAlt(t0, lat, lon) - 0.133, pt = t0;
  let mMax = -99, mMin = 99;
  for (let t = t0 + step; t <= t1; t += step) {
    const s = sunAlt(t, lat, lon) + 0.833, mRaw = moonAlt(t, lat, lon), m = mRaw - 0.133;
    const cross = (a, b) => pt + (t - pt) * (a / (a - b));
    if (ps < 0 && s >= 0 && !out.sunrise) out.sunrise = cross(ps, s);
    if (ps > 0 && s <= 0 && !out.sunset) out.sunset = cross(ps, s);
    if (pm < 0 && m >= 0 && !out.moonrise) out.moonrise = cross(pm, m);
    if (pm > 0 && m <= 0 && !out.moonset) out.moonset = cross(pm, m);
    if (mRaw > mMax) { mMax = mRaw; out.moonOver = t; }
    if (mRaw < mMin) { mMin = mRaw; out.moonUnder = t; }
    ps = s; pm = m; pt = t;
  }
  // A transit at the very edge of the day is really in the next/previous day.
  if (out.moonOver - t0 < 15 * 6e4 || t1 - out.moonOver < 15 * 6e4) out.moonOver = null;
  if (out.moonUnder - t0 < 15 * 6e4 || t1 - out.moonUnder < 15 * 6e4) out.moonUnder = null;
  const ill = moonIllum(etTime(key, 12));
  out.moonFraction = ill.fraction; out.moonPhase = ill.phase; out.moonName = phaseName(ill.phase);
  cache.set(ck, out);
  return out;
}

// SVG picture of the moon. Lit part drawn in pale gold.
export function moonSvg(phase, size = 56, dark = '#2b3a4c', lit = '#f2d675', ring = '#9aa8b6') {
  const f = (1 - Math.cos(phase * 2 * Math.PI)) / 2;
  const rx = Math.abs(1 - 2 * f) * 10, waxing = phase < 0.5, gib = f > 0.5;
  let path;
  if (f < 0.02) path = '';
  else if (f > 0.98) path = `<circle cx="12" cy="12" r="10" fill="${lit}"/>`;
  else {
    const d = waxing
      ? `M12 2 A10 10 0 0 1 12 22 A${rx.toFixed(2)} 10 0 0 ${gib ? 1 : 0} 12 2 Z`
      : `M12 2 A10 10 0 0 0 12 22 A${rx.toFixed(2)} 10 0 0 ${gib ? 0 : 1} 12 2 Z`;
    path = `<path d="${d}" fill="${lit}"/>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="${dark}"/>${path}<circle cx="12" cy="12" r="10" fill="none" stroke="${ring}" stroke-width="0.6"/></svg>`;
}
