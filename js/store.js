// Everything kept on the phone: spots, uploaded points, catch log, preferences,
// and the last good copy of every forecast (IndexedDB, so it opens with no signal).
import { DEFAULT_SPOTS } from './spots.js';
import { SETTINGS } from './settings.js';

const DB = 'fishing-app', OS = 'kv';
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(OS);
    // let a newer version of the app (or a "clear data") take over storage instead of getting stuck
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; res(r.result); };
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
// If phone storage stalls, give up after 2 s and carry on without the saved copy.
const within = (p, ms = 2000) => Promise.race([p, new Promise(res => setTimeout(() => res(undefined), ms))]);
export const idbCache = {
  async get(k) { try { return await within((async () => { const d = await db(); return await new Promise(res => { const q = d.transaction(OS).objectStore(OS).get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); })()); } catch { return undefined; } },
  async set(k, v) { try { await within((async () => { const d = await db(); await new Promise(res => { const tx = d.transaction(OS, 'readwrite'); tx.objectStore(OS).put(v, k); tx.oncomplete = res; tx.onerror = res; }); })()); } catch { /* storage full or blocked */ } },
};

function load(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } }
function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } }

export const store = {
  spots: () => load('spots', DEFAULT_SPOTS),
  setSpots: s => save('spots', s),
  points: () => load('points', []),
  setPoints: p => save('points', p),
  log: () => load('catchLog', []),
  setLog: l => save('catchLog', l),
  // Light by default, day and night. Night mode only when picked (Settings or the first-visit pop-up).
  prefs: () => {
    const p = load('prefs', { night: 'off', lastSpot: null, alerts: { fishDays: true, storms: true } });
    // One time (Dec 18, 2026): "auto" used to be the default, so a saved "auto" that was never picked becomes "off".
    if (!p.nightV2) { if (p.night === 'auto' && !p.nightChosen) p.night = 'off'; p.nightV2 = true; save('prefs', p); }
    return p;
  },
  setPrefs: p => save('prefs', p),
  overrides: () => load('scoreOverrides', {}),
  setOverrides: o => save('scoreOverrides', o),
  vapid: () => load('vapid', null),
  setVapid: v => save('vapid', v),
};

// Apply scoring changes you approved from the catch log (kept on the phone).
export function applyOverrides() {
  const o = store.overrides();
  for (const [path, val] of Object.entries(o)) {
    const keys = path.split('.');
    let obj = SETTINGS;
    for (let i = 0; i < keys.length - 1; i++) obj = obj?.[keys[i]];
    if (obj && keys[keys.length - 1] in obj) obj[keys[keys.length - 1]] = val;
  }
}
