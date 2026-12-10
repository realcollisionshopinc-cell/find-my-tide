// Small shared helpers. No browser-only APIs here: the GitHub job imports this file too.
export const TZ = 'America/New_York';
export const HOUR = 3600e3, DAY = 864e5;

const partsFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' });

// Eastern-time parts of a UTC millisecond time.
export function et(ms) {
  const o = {};
  for (const p of partsFmt.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, wd: o.weekday, key: `${o.year}-${o.month}-${o.day}` };
}
function offsetMin(ms) { const p = et(ms); return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - Math.floor(ms / 6e4) * 6e4) / 6e4); }
// UTC ms for an Eastern wall-clock time on day key 'YYYY-MM-DD'.
export function etTime(key, h = 0, mi = 0) {
  const [y, mo, d] = key.split('-').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let t = guess - offsetMin(guess) * 6e4;
  const off2 = offsetMin(t);
  t = guess - off2 * 6e4;
  return t;
}
export const dayKey = ms => et(ms).key;
export function addDays(key, n) { const [y, mo, d] = key.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, d + n)).toISOString().slice(0, 10); }
export const todayKey = () => dayKey(Date.now());

const tFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const dFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
export const fmtTime = ms => ms == null ? '--' : tFmt.format(new Date(ms));
export function fmtHour(ms) { const p = et(ms); const h = p.h % 12 || 12; return `${h}${p.mi ? ':' + String(p.mi).padStart(2, '0') : ''} ${p.h < 12 ? 'AM' : 'PM'}`; }
export function fmtShortHour(ms) { const p = et(ms); return `${p.h % 12 || 12}${p.h < 12 ? 'a' : 'p'}`; }
export const fmtDate = ms => dFmt.format(new Date(ms));
export function fmtDayShort(key) { const t = etTime(key, 12); const p = et(t); return `${p.wd} ${p.d}`; }
// "6 - 8 AM" or "11 AM - 2 PM"
export function fmtRange(a, b) {
  const pa = et(a), pb = et(b);
  const same = (pa.h < 12) === (pb.h < 12);
  const s = fmtHour(a), e = fmtHour(b);
  return same ? `${s.replace(/ (AM|PM)$/, '')} - ${e}` : `${s} - ${e}`;
}
export function fmtAge(ms) {
  if (ms == null) return 'unknown age';
  const m = Math.round((Date.now() - ms) / 6e4);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min old`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hr old`;
  return `${Math.round(h / 24)} days old`;
}

// Geography
export function distMi(la1, lo1, la2, lo2) {
  const r = 3958.8, p = Math.PI / 180;
  const a = Math.sin((la2 - la1) * p / 2) ** 2 + Math.cos(la1 * p) * Math.cos(la2 * p) * Math.sin((lo2 - lo1) * p / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}
export function bearing(la1, lo1, la2, lo2) {
  const p = Math.PI / 180;
  const y = Math.sin((lo2 - lo1) * p) * Math.cos(la2 * p);
  const x = Math.cos(la1 * p) * Math.sin(la2 * p) - Math.sin(la1 * p) * Math.cos(la2 * p) * Math.cos((lo2 - lo1) * p);
  return (Math.atan2(y, x) / p + 360) % 360;
}
const C16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const W8 = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const compass = deg => deg == null ? '' : C16[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
export const compassWord = deg => deg == null ? '' : W8[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
// Arrow pointing the way something moves (toward).
export const arrow = towardDeg => towardDeg == null ? '' : '↑↗→↘↓↙←↖'[Math.round(((towardDeg % 360) + 360) % 360 / 45) % 8];
export function circMean(degs, weights) {
  let x = 0, y = 0;
  degs.forEach((d, i) => { if (d == null) return; const w = weights ? weights[i] : 1; x += w * Math.cos(d * Math.PI / 180); y += w * Math.sin(d * Math.PI / 180); });
  if (!x && !y) return null;
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

// Units
export const ms2mph = v => v == null ? null : v * 2.23694;
export const kt2mph = v => v == null ? null : v * 1.15078;
export const kmh2mph = v => v == null ? null : v * 0.621371;
export const m2ft = v => v == null ? null : v * 3.28084;
export const c2f = v => v == null ? null : v * 9 / 5 + 32;
export const mb2in = v => v == null ? null : v / 33.8639;

export const r0 = v => v == null || isNaN(v) ? null : Math.round(v);
export const r1 = v => v == null || isNaN(v) ? null : Math.round(v * 10) / 10;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const half = v => Math.round(v * 2) / 2;
export const num = v => (v == null || v === '' || v === 'MM' || isNaN(+v)) ? null : +v;
export function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
export const avg = a => { const b = a.filter(v => v != null && !isNaN(v)); return b.length ? b.reduce((s, v) => s + v, 0) / b.length : null; };
export const max = a => { const b = a.filter(v => v != null && !isNaN(v)); return b.length ? Math.max(...b) : null; };
export const min = a => { const b = a.filter(v => v != null && !isNaN(v)); return b.length ? Math.min(...b) : null; };
// "6-10" or "6" when equal
export function rng(lo, hi, d = 0) {
  if (lo == null || hi == null) return '--';
  const f = v => d ? (Math.round(v * 10 ** d) / 10 ** d).toFixed(d) : String(Math.round(v));
  return f(lo) === f(hi) ? f(lo) : `${f(lo)}-${f(hi)}`;
}
export function fishText(n) { return n == null ? '--' : `${String(n).replace('.5', ' 1/2')} fish`; }
// "8723214 - Virginia Key, FL" -> "Virginia Key";  "GOVERNMENT CUT, MIAMI HARBOR ENTRANCE" -> "Government Cut, Miami Harbor Entrance"
export function cleanName(n) {
  let s = String(n || '').replace(/^[A-Z0-9]{5,8}\s+-\s+/, '').replace(/,\s*FL$/i, '').replace(/\s*\(\d+\)$/, '').trim();
  if (s === s.toUpperCase()) s = s.toLowerCase().replace(/\b[a-z]/g, m => m.toUpperCase());
  return s;
}
export const miles = d => d == null ? '' : d < 0.5 ? 'on the spot' : `${d < 10 ? d.toFixed(1) : Math.round(d)} mi`;