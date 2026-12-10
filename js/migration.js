// Typical yearly movements of each fish (an estimate). Seasons come from NOAA Fisheries and Florida FWC
// species profiles and long-running state fishing reports. Every year shifts a few weeks with the water temp,
// so the live water temp map is the better guide to where the fish are right now.
// Months are 1-12. peak = the best months in that area; around = months they are there in fishable numbers.
// Routes follow general corridors (paths below); north = moving up the path from the Keys, south = coming back.

export const PATHS = {
  // along the Atlantic shelf, about 5-15 mi off the beach, Key West to Cape Fear
  coast: { name: 'Atlantic coast', pts: [[24.55, -81.8], [24.7, -80.9], [25.2, -80.25], [25.8, -80.05], [26.7, -79.98], [27.5, -80.1], [28.4, -80.35], [29.5, -80.9], [30.6, -81.2], [31.5, -80.9], [32.4, -80.1], [33.2, -78.9], [33.8, -77.8]] },
  // the Gulf Stream, from the Florida Straits north past the Carolinas
  stream: { name: 'Gulf Stream', pts: [[23.8, -82], [24.1, -81], [24.6, -80.2], [25.3, -79.85], [26.3, -79.8], [27.3, -79.85], [28.3, -79.9], [29.3, -80.1], [30.3, -80], [31.3, -79.6], [32.2, -78.9], [33, -77.8], [33.9, -76.4]] },
  // the Gulf coast: up Florida's west coast, west along the Panhandle and Louisiana, down Texas to Veracruz
  gulf: { name: 'Gulf coast', pts: [[24.55, -81.8], [25.1, -81.95], [26, -82.3], [26.9, -82.6], [27.8, -83], [28.8, -83.2], [29.6, -84.2], [29.95, -85.6], [30.15, -86.8], [29.9, -88.2], [29, -89], [28.7, -90.5], [28.9, -92.3], [29.3, -93.8], [28.6, -95.3], [27.6, -96.9], [26.2, -97], [24.5, -97.5], [22.5, -97.6], [21, -97.1], [19.7, -96.2]] },
};

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const SF = 'South Florida & Keys', CAR = 'Carolinas', NG = 'Northern Gulf';

export const MIGRATION = {
  mahi: {
    summary: 'Ride the Gulf Stream north with the warming water and weedlines in spring and summer, then thin out and head south and offshore in fall.',
    areas: [{ name: SF, peak: [4, 5, 6, 7, 8], around: ALL }, { name: CAR, peak: [5, 6, 7], around: [4, 5, 6, 7, 8, 9, 10] }, { name: NG, peak: [6, 7, 8], around: [5, 6, 7, 8, 9, 10] }],
    routes: [{ path: 'stream', north: [3, 4, 5, 6], south: [9, 10, 11] }],
  },
  sailfish: {
    summary: 'Fall cold fronts push them south along Florida\'s east coast. Winter is the peak off Palm Beach, Miami and the Keys. In summer they spread north to the Carolinas and across the Gulf.',
    areas: [{ name: SF, peak: [11, 12, 1, 2, 3], around: ALL }, { name: CAR, peak: [6, 7, 8], around: [5, 6, 7, 8, 9, 10] }, { name: NG, peak: [6, 7, 8, 9], around: [5, 6, 7, 8, 9, 10] }],
    routes: [{ path: 'stream', north: [4, 5, 6], south: [10, 11, 12] }],
  },
  wahoo: {
    summary: 'Best around the Keys and Bahamas in fall and winter. They pass the Carolinas in spring and again in fall along the Gulf Stream edge.',
    areas: [{ name: SF, peak: [10, 11, 12, 1, 2], around: ALL }, { name: CAR, peak: [4, 5, 10, 11], around: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }],
    routes: [{ path: 'stream', north: [3, 4, 5], south: [9, 10, 11] }],
  },
  blackfin: {
    summary: 'Mostly stay in the same area all year. Best on the Keys humps and South Florida reefs in winter and spring; in the Gulf they stay around the deep oil rigs.',
    areas: [{ name: SF, peak: [12, 1, 2, 3, 4], around: ALL }, { name: CAR, peak: [3, 4, 5], around: [1, 2, 3, 4, 5, 6, 10, 11, 12] }, { name: NG, peak: [], around: ALL }],
    routes: [],
  },
  yellowfin: {
    summary: 'Live in deep, blue water. Found all year in the deep northern Gulf (best in spring and summer). Off the Carolinas they pass in spring and late fall. Rare off South Florida.',
    areas: [{ name: NG, peak: [4, 5, 6, 7, 8], around: ALL }, { name: CAR, peak: [4, 5, 6, 11, 12], around: [1, 2, 3, 4, 5, 6, 10, 11, 12] }, { name: SF, peak: [], around: [] }],
    routes: [],
  },
  king: {
    summary: 'Spend the winter off South Florida and the Keys. In spring they run north up the Atlantic coast to the Carolinas and up Florida\'s west coast into the northern Gulf, then come back south in fall.',
    areas: [{ name: SF, peak: [11, 12, 1, 2, 3], around: ALL }, { name: CAR, peak: [5, 6, 10, 11], around: [4, 5, 6, 7, 8, 9, 10, 11] }, { name: NG, peak: [5, 6, 7, 8, 9, 10], around: [4, 5, 6, 7, 8, 9, 10, 11] }],
    routes: [{ path: 'coast', north: [3, 4, 5], south: [9, 10, 11] }, { path: 'gulf', north: [3, 4, 5], south: [9, 10, 11] }],
  },
  cobia: {
    summary: 'Spend the winter off South Florida and the Keys. In late winter and spring they run north along Florida\'s east coast (often under manta rays) to the Carolinas, and west along the Panhandle. Back south in fall.',
    areas: [{ name: SF, peak: [12, 1, 2, 3], around: ALL }, { name: CAR, peak: [5, 6, 7], around: [4, 5, 6, 7, 8, 9, 10] }, { name: NG, peak: [3, 4, 5], around: [3, 4, 5, 6, 7, 8, 9, 10] }],
    routes: [{ path: 'coast', north: [2, 3, 4], south: [10, 11] }, { path: 'gulf', north: [3, 4], south: [10, 11] }],
  },
  tarpon: {
    summary: 'Gather in the Keys, Miami and Boca Grande to spawn in spring and early summer. Some follow warm water north along both coasts in summer and come back south in fall with the mullet run.',
    areas: [{ name: SF, peak: [4, 5, 6, 7], around: ALL }, { name: CAR, peak: [7, 8, 9], around: [6, 7, 8, 9, 10] }, { name: NG, peak: [7, 8, 9], around: [5, 6, 7, 8, 9, 10] }],
    routes: [{ path: 'coast', north: [5, 6, 7], south: [9, 10, 11] }, { path: 'gulf', north: [5, 6], south: [9, 10] }],
  },
};

// words for the two ways along each path
PATHS.coast.fwd = 'north'; PATHS.coast.back = 'south';
PATHS.stream.fwd = 'north'; PATHS.stream.back = 'south';
PATHS.gulf.fwd = 'north and west, away from the Keys'; PATHS.gulf.back = 'back toward the Keys';

// which way a route is moving this month in a typical year: 'north' (away from the Keys), 'south' (back) or null
export const routeDir = (r, month) => r.north.includes(month) ? 'north' : r.south.includes(month) ? 'south' : null;
export const dirWord = (pathKey, dir) => PATHS[pathKey][dir === 'north' ? 'fwd' : 'back'];
// how good an area is this month
export const areaWord = (a, month) => a.peak.includes(month) ? 'peak' : a.around.includes(month) ? 'around' : 'few';

// ---------- live: where the fish's water is along each route, from the satellite water temps ----------
const R_EARTH = 3958.8, rad = x => x * Math.PI / 180;
const miles = (a, b, c, d) => { const x = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2; return 2 * R_EARTH * Math.asin(Math.sqrt(x)); };
// points every ~stepMi along a path, with the distance from the start
function densify(pts, stepMi) {
  const out = [[pts[0][0], pts[0][1], 0]]; let d = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const [a, b] = [pts[k], pts[k + 1]], seg = miles(a[0], a[1], b[0], b[1]), n = Math.max(1, Math.ceil(seg / stepMi));
    for (let s = 1; s <= n; s++) out.push([a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n, d + seg * s / n]);
    d += seg;
  }
  return out;
}
const liveMemo = new WeakMap();
// Each sample is the middle (median) temp of the water within about 6 mi, so one cloud gap or odd pixel doesn't decide it.
// The "edge" is how far from the Keys the fish's water (its found range) reaches before about 15 mi in a row is too cold or too warm.
export function liveFront(g, f, pathKey) {
  if (!g?.v) return null;
  let m = liveMemo.get(g); if (!m) liveMemo.set(g, m = new Map());
  const key = `${pathKey}|${f.ok}|${f.best}`; if (m.has(key)) return m.get(key);
  const r = Math.max(1, Math.round(6 / 69 / g.dlat)), sc = g.scale, N = g.nlon;
  const samples = densify(PATHS[pathKey].pts, 5).map(([la, lo, d]) => {
    const i0 = Math.round((la - g.lat0) / g.dlat), j0 = Math.round((lo - g.lon0) / g.dlon), vals = [];
    for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) {
      if (i < 0 || j < 0 || i >= g.nlat || j >= N) continue;
      const v = g.v[i * N + j]; if (v != null) vals.push(v);
    }
    let t = null; if (vals.length >= 3) { vals.sort((a, b) => a - b); t = vals[vals.length >> 1] / sc; }
    const cls = t == null ? null : t >= f.best[0] && t <= f.best[1] ? 'best' : t >= f.ok[0] && t <= f.ok[1] ? 'ok' : t < f.ok[0] ? 'cold' : 'warm';
    return { lat: la, lon: lo, d, t, cls };
  });
  // Migrations are pushed by cold water, so only cold ends the fish's reach. Water warmer than the fish likes doesn't
  // stop it (they go deeper or move through), so it counts as reachable but is drawn as "too warm" on the line.
  // The edge ends at the first cold stretch of about 30 mi (6 samples); a short cold patch doesn't end it.
  let edge = null, bad = 0;
  for (const s of samples) {
    if (s.cls && s.cls !== 'cold') { edge = s; bad = 0; }
    else if (s.cls === 'cold') { if (++bad >= 6) break; }
  }
  // reach: miles of the route with water the fish can use (changes smoothly, so it is what we compare day to day)
  let reach = 0, seenMi = 0;
  for (let k = 1; k < samples.length; k++) { const s = samples[k], step = s.d - samples[k - 1].d; if (s.cls) seenMi += step; if (s.cls && s.cls !== 'cold') reach += step; }
  const len = samples[samples.length - 1].d;
  const out = { samples, edge, len, reach, seenMi, full: !!edge && len - edge.d < 15, why: 'cold', seen: samples.filter(s => s.t != null).length / samples.length };
  m.set(key, out);
  return out;
}
