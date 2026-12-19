// Fish rating and safety word. All numbers come from settings.js.
// Shared by the app and the GitHub alert job.
import { SETTINGS } from './settings.js';
import { HOUR, et, dayKey, addDays, etTime, half, clamp, avg, max, min, fmtRange, fmtHour, compassWord, circMean } from './util.js';
import { daysToNewOrFull, dayAstro } from './astro.js';

export const WORDS = ['GO', 'CAUTION', "DON'T GO"];

export function tideState(events, t) {
  if (!events?.length) return null;
  const i = events.findIndex(e => e.t > t);
  if (i <= 0) return null;
  const a = events[i - 1], b = events[i];
  const f = (t - a.t) / (b.t - a.t);
  const slack = Math.min(t - a.t, b.t - t) <= SETTINGS.limits.slackHours * HOUR;
  return { prev: a, next: b, f, slack, moving: !slack && f >= 0.25 && f <= 0.75, rising: b.type === 'High' };
}

const alertActive = (a, t) => (isNaN(a.onset) || a.onset <= t + HOUR) && (isNaN(a.ends) || a.ends > t);
export function alertLevel(a) {
  const S = SETTINGS.safety, ev = `${a.event} ${a.headline || ''}`;
  if (S.noGoAlerts.some(n => ev.includes(n))) return 2;
  if (S.cautionAlerts.some(n => ev.includes(n))) return 1;
  return 0;
}

// Safety for one hour, using the roughest forecast (worst model).
export function safetyAt(h, alerts = []) {
  const S = SETTINGS.safety, why = [];
  let lvl = 0;
  const bump = (l, msg) => { if (!l) return; lvl = Math.max(lvl, l); why.push({ l, msg }); };
  const chk = (v, key, fmt) => { if (v == null) return; bump(v >= S.noGo[key] ? 2 : v >= S.caution[key] ? 1 : 0, fmt(v)); };
  chk(h.windRough, 'wind', v => `wind up to ${Math.round(v)} mph`);
  chk(h.gustRough, 'gust', v => `gusts to ${Math.round(v)} mph`);
  chk(h.waveRough, 'wave', v => `waves up to ${v.toFixed(1)} ft`);
  chk(h.stormChance, 'stormChance', v => `storms in ${v}% of forecasts`);
  for (const a of alerts) if (alertActive(a, h.t)) bump(alertLevel(a), a.event);
  const known = h.windRough != null || h.waveRough != null;
  return { level: known || lvl ? lvl : null, word: known || lvl ? WORDS[lvl] : null, why: why.filter(w => w.l === lvl) };
}

// Rate one hour.
export function scoreHour(h, cond, ctx = {}) {
  const P = SETTINGS.points, L = SETTINGS.limits;
  const wt = SETTINGS.spotTypes[cond.spot.type] || SETTINGS.spotTypes.reef;
  let s = SETTINGS.base;
  const parts = [];
  const add = (pts, label, kind) => { if (!pts) return; s += pts; parts.push({ pts, label, kind }); };

  // Tide
  const ts = cond.tide ? tideState(cond.tide.events, h.t) : null;
  if (ts) {
    const tw = wt.tide * (cond.tide.modeled ? SETTINGS.modeledTideWeight : 1);
    if (ts.slack) add(P.slackTide * tw, 'slack tide', 'tide');
    else if (ts.moving) add(P.tideMoving * tw, ts.rising ? 'tide rising' : 'tide falling', 'tide');
  }
  // Current
  if (h.cur != null) {
    if (h.cur >= L.currentGood[0] && h.cur <= L.currentGood[1]) add(P.currentGood * wt.current, 'good current', 'current');
    else if (h.cur < L.currentWeakBelow) add(P.currentPoor * wt.current, 'weak current', 'current');
    else if (h.cur > L.currentStrongAbove) add(P.currentPoor * wt.current, 'very strong current', 'current');
  }
  // Dawn and dusk
  const k = dayKey(h.t), mid = h.t + HOUR / 2;
  const day = cond.days?.[k] || dayAstro(k, cond.spot.lat, cond.spot.lon);
  const dd = L.dawnDuskHours * HOUR;
  if (day.sunrise && Math.abs(mid - day.sunrise) <= dd) add(P.dawnDusk * wt.light, 'dawn', 'light');
  else if (day.sunset && Math.abs(mid - day.sunset) <= dd) add(P.dawnDusk * wt.light, 'dusk', 'light');
  // Moon overhead / underfoot
  const ks = [addDays(k, -1), k, addDays(k, 1)].map(x => cond.days?.[x] || dayAstro(x, cond.spot.lat, cond.spot.lon));
  const tr = ks.flatMap(d => [[d.moonOver, 'moon overhead'], [d.moonUnder, 'moon underfoot']]).filter(x => x[0]);
  const hit = tr.find(([t]) => Math.abs(mid - t) <= L.moonHours * HOUR);
  if (hit) add(P.moonOverUnder * wt.moon, hit[1], 'moon');
  const nf = daysToNewOrFull(h.t);
  if (nf.days <= L.moonDays) add(P.moonNewFull * wt.moon, `${nf.which} moon`, 'moon');
  // Pressure
  if (h.pres3 != null) {
    const drop = -h.pres3;
    if (drop >= L.pressureFallSlow[0] && drop <= L.pressureFallSlow[1]) add(P.pressureFallingSlow, 'pressure falling slowly', 'pressure');
    else if (h.pres3 >= L.pressureRiseFast) add(P.pressureRisingFast, 'pressure rising fast', 'pressure');
  }
  // Wind and chop
  if (h.wind != null && h.wind >= L.windGood[0] && h.wind <= L.windGood[1]) add(P.windGood, 'good breeze', 'wind');
  if (h.wind3 != null && h.wind3 >= L.windRiseMph) add(P.windRising, 'wind rising', 'wind');
  if (h.chop3 != null && h.chop3 >= L.chopRiseFt) add(P.chopBuilding, 'chop building', 'wave');
  // Temp break
  if (ctx.breakNear) add(P.tempBreak * wt.tempBreak, 'temp break nearby', 'temp');
  // High sun
  const hh = et(h.t).h;
  if (hh >= L.highSun[0] && hh < L.highSun[1] && h.cloud != null && h.cloud < L.clearSkyBelow) add(P.highSun, 'high sun', 'light');
  // Storms
  if (h.stormChance != null && h.stormChance >= L.stormChance) add(P.storm, 'storms possible', 'storm');
  // Safety
  const sf = safetyAt(h, cond.alerts);
  if (sf.level === 1) add(P.caution, 'rough water', 'safety');
  let score = clamp(s, 1, 5);
  if (sf.level === 2 && score > P.noGoMax) { parts.push({ pts: P.noGoMax - score, label: 'unsafe', kind: 'safety' }); score = P.noGoMax; }
  return { t: h.t, score: half(score), parts, safety: sf, outlook: !h.models, h };
}

export function rateAll(cond) {
  const b = cond.breaks?.nearest;
  const ctx = { breakNear: !!(b && b.dist <= SETTINGS.limits.tempBreakMiles && b.delta >= SETTINGS.limits.tempBreakMinF) };
  cond.rated = cond.hours.map(h => scoreHour(h, cond, ctx));
  cond.ratedIdx = new Map(cond.rated.map(r => [r.t, r]));
  return cond.rated;
}

export function biteClass(score) {
  const B = SETTINGS.bite;
  return score == null ? 'none' : score >= B.great ? 'great' : score >= B.good ? 'good' : score >= B.fair ? 'fair' : 'slow';
}

function topLabels(hours, sign, n = 2) {
  const count = new Map();
  for (const r of hours) for (const p of r.parts) if (Math.sign(p.pts) === sign) count.set(p.label, (count.get(p.label) || 0) + Math.abs(p.pts));
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
}
function runs(hs, test) {
  const out = []; let cur = [];
  for (const r of hs) { if (test(r) && (!cur.length || r.t - cur[cur.length - 1].t === HOUR)) cur.push(r); else { if (cur.length) out.push(cur); cur = test(r) ? [r] : []; } }
  if (cur.length) out.push(cur);
  return out;
}
export function bestWindow(hs) {
  const W = SETTINGS.windows;
  let rs = runs(hs, r => r.score >= W.bestMin).filter(r => r.length >= W.minHours);
  if (!rs.length) {
    // no long great run: take the best 2-hour stretch
    let bestI = -1, bestA = -1;
    for (let i = 0; i + 1 < hs.length; i++) { const a = (hs[i].score + hs[i + 1].score) / 2; if (a > bestA && hs[i + 1].t - hs[i].t === HOUR) { bestA = a; bestI = i; } }
    if (bestI < 0) return null;
    rs = [[hs[bestI], hs[bestI + 1]]];
  }
  rs.sort((a, b) => b.length - a.length || avg(b.map(r => r.score)) - avg(a.map(r => r.score)));
  const r = rs[0];
  return { a: r[0].t, b: r[r.length - 1].t + HOUR, avg: avg(r.map(x => x.score)), why: topLabels(r, 1) };
}
export function slowWindows(hs) {
  const W = SETTINGS.windows;
  return runs(hs, r => r.score <= W.slowMax).filter(r => r.length >= W.minHours)
    .map(r => ({ a: r[0].t, b: r[r.length - 1].t + HOUR, why: topLabels(r, -1) }))
    .sort((a, b) => (b.b - b.a) - (a.b - a.a)).slice(0, 2).sort((a, b) => a.a - b.a);
}

// Day = sunrise to sunset. Night = sunset to next sunrise.
export function periodBounds(cond, key) {
  const d = cond.days[key] || dayAstro(key, cond.spot.lat, cond.spot.lon);
  const n = cond.days[addDays(key, 1)] || dayAstro(addDays(key, 1), cond.spot.lat, cond.spot.lon);
  return { day: [d.sunrise, d.sunset], night: [d.sunset, n.sunrise] };
}
function within(rated, a, b) { return rated.filter(r => r.t + HOUR / 2 >= a && r.t + HOUR / 2 < b); }

export function periodReport(cond, rated, a, b, safetyA, safetyB) {
  const hs = within(rated, a, b);
  if (!hs.length) return null;
  const top = hs.map(r => r.score).sort((x, y) => y - x).slice(0, SETTINGS.bestHours);
  const sHours = within(rated, safetyA, safetyB).filter(r => r.safety.level != null);
  let worst = null;
  for (const r of sHours) if (!worst || r.safety.level > worst.safety.level) worst = r;
  const outlook = hs.every(r => r.outlook);
  const best = bestWindow(hs);
  return {
    score: half(avg(top)), hours: hs, best, slow: slowWindows(hs), outlook,
    safety: worst ? (() => {
      const bad = sHours.filter(r => r.safety.level === worst.safety.level);
      const all = bad.length === sHours.length;
      // e.g. "DON'T GO 4 - 7 PM" when only part of the period is rough
      return { level: worst.safety.level, word: worst.safety.word, why: worst.safety.why.map(w => w.msg), at: worst.t,
        from: all || !worst.safety.level ? null : bad[0].t, to: all || !worst.safety.level ? null : bad[bad.length - 1].t + HOUR };
    })() : null,
    confidence: confidence(cond, best ? within(hs, best.a, best.b) : hs, outlook),
  };
}

export function confidence(cond, hs, outlook) {
  if (outlook) return { level: 'early outlook', why: 'Beyond the weather forecast range: tide, moon and sun only.' };
  const C = SETTINGS.confidence;
  const sw = avg(hs.map(r => r.h.windSpread)), sv = avg(hs.map(r => r.h.waveSpread)) ?? 0;
  const nModels = min(hs.map(r => r.h.models));
  let level = sw == null ? 'low' : sw <= C.highWind && sv <= C.highWave ? 'high' : sw <= C.medWind && sv <= C.medWave ? 'medium' : 'low';
  let why = sw == null ? 'No wind forecast.' : `Forecasts agree within ${Math.round(sw)} mph wind and ${sv.toFixed(1)} ft waves.`;
  if (nModels === 1) { level = 'low'; why = 'Only one forecast covers this time.'; }
  const m = cond.now?.wind;
  if (m?.near && level === 'medium') {
    const h = cond.hours.reduce((p, c) => Math.abs(c.t - Date.now()) < Math.abs(p.t - Date.now()) ? c : p);
    if (h.wind != null && Math.abs(h.wind - m.wspd) <= C.highWind) { level = 'high'; why += ` Forecast matches ${m.name} right now.`; }
  }
  if (cond.skill?.models) {
    const best = Object.entries(cond.skill.models).filter(([, v]) => v.n >= 24).sort((a, b) => a[1].mae - b[1].mae)[0];
    if (best) why += ` Past week vs ${cond.skill.name}: ${best[0]} was off by ${best[1].mae.toFixed(1)} mph on average.`;
  }
  return { level, why };
}

// Plain-language one-liner.
export function sentence(cond, hs, best, slow) {
  const f = hs.map(r => r.h).filter(h => h.wind != null);
  const parts = [];
  if (f.length) {
    const w = max(f.map(h => h.wind));
    const ww = w < 8 ? 'Light' : w < 13 ? 'Moderate' : w < 18 ? 'Fresh' : w < 25 ? 'Strong' : 'Very strong';
    const dir = compassWord(circMean(f.map(h => h.wdir)));
    parts.push(`${ww} ${dir} wind`);
    const v = max(f.map(h => h.wave));
    if (v != null) parts.push(v < 1 ? 'calm seas' : v < 2 ? 'small waves' : v < 3 ? '2-3 ft waves' : v < 4 ? '3-4 ft seas' : 'rough seas');
    const rain = max(f.map(h => h.rain));
    if (rain != null && rain >= 20) parts.push(`${Math.round(rain / 10) * 10}% rain`);
    const st = hs.find(r => r.h.stormChance >= SETTINGS.limits.stormChance);
    if (st) parts.push(`storms possible from ${fmtHour(st.t)}`);
  } else parts.push('Tide and moon outlook only');
  let s = parts.join(', ') + '.';
  s = s.charAt(0).toUpperCase() + s.slice(1);
  const tail = [];
  if (best) tail.push(`Best ${fmtRange(best.a, best.b)}`);
  if (slow?.[0]) {
    const a = et(slow[0].a).h, b = et(slow[0].b).h;
    tail.push(a >= 10 && b <= 16 && b > a ? 'slow midday' : `slow ${fmtRange(slow[0].a, slow[0].b)}`);
  }
  return tail.length ? `${s} ${tail.join(', ')}.` : s;
}

// Everything one screen needs for one day.
export function dayReport(cond, key) {
  if (!cond.rated) rateAll(cond);
  const pb = periodBounds(cond, key);
  const [s0, s1] = SETTINGS.safety.dayHours;
  const dayR = periodReport(cond, cond.rated, pb.day[0], pb.day[1], etTime(key, s0), etTime(key, s1));
  const nightR = periodReport(cond, cond.rated, pb.night[0], pb.night[1], etTime(key, s1), etTime(addDays(key, 1), s0));
  const dh = within(cond.rated, etTime(key, s0), etTime(key, s1)).map(r => r.h);
  const nh = within(cond.rated, etTime(key, s1), etTime(addDays(key, 1), s0)).map(r => r.h);
  const range = hs => ({
    wind: [min(hs.map(h => h.wind)), max(hs.map(h => h.wind))], gust: max(hs.map(h => h.gust)), wdir: circMean(hs.map(h => h.wdir)),
    wave: [min(hs.map(h => h.wave)), max(hs.map(h => h.wave))], chop: max(hs.map(h => h.chop)),
    swell: [min(hs.map(h => h.swell)), max(hs.map(h => h.swell))], swellPer: avg(hs.map(h => h.swellPer)), swellDir: circMean(hs.map(h => h.swellDir)),
    cur: [min(hs.map(h => h.cur)), max(hs.map(h => h.cur))], curDir: circMean(hs.map(h => h.curDir), hs.map(h => h.cur ?? 0)),
    rain: max(hs.map(h => h.rain)), storm: max(hs.map(h => h.stormChance)),
    pres: [hs[0]?.pres, hs[hs.length - 1]?.pres],
    air: [min(hs.map(h => h.air)), max(hs.map(h => h.air))], feels: [min(hs.map(h => h.feels)), max(hs.map(h => h.feels))],
    airLoAt: hs.filter(h => h.air != null).reduce((a, h) => !a || h.air < a.air ? h : a, null)?.t,
    airHiAt: hs.filter(h => h.air != null).reduce((a, h) => !a || h.air > a.air ? h : a, null)?.t,
  });
  return {
    key, day: dayR, night: nightR, astro: cond.days[key] || dayAstro(key, cond.spot.lat, cond.spot.lon),
    ranges: { day: range(dh), night: range(nh) },
    summary: dayR ? sentence(cond, dayR.hours, dayR.best, dayR.slow) : '',
    nightSummary: nightR ? sentence(cond, nightR.hours, nightR.best, nightR.slow) : '',
    tides: (cond.tide?.events || []).filter(e => e.t >= etTime(key, 0) && e.t < etTime(addDays(key, 1), 0)),
    nightTides: (cond.tide?.events || []).filter(e => e.t >= etTime(key, s1) && e.t < etTime(addDays(key, 1), s0)),
  };
}

// Pressure trend words
export function pressureTrend(cond) {
  const now = Date.now();
  const h = cond.hours.find(x => x.t <= now && x.t + HOUR > now);
  if (!h || h.pres3 == null) return null;
  const d = h.pres3;
  return { mb: h.pres, d3: d, word: d <= -1 ? 'falling' : d >= 1 ? 'rising' : 'steady' };
}

// Month / long range: add tide-and-moon-only hours past the end of the forecast.
export function extendOutlook(cond, days = 35) {
  if (!cond.rated) rateAll(cond);
  const last = cond.hours[cond.hours.length - 1]?.t || Date.now();
  const end = Date.now() + days * 864e5;
  const extra = [];
  for (let t = last + HOUR; t < end; t += HOUR) {
    const h = { t, models: 0 };
    extra.push(scoreHour(h, cond, {}));
  }
  return [...cond.rated.map(r => r.outlook ? r : r), ...extra];
}
export function outlookDay(cond, allRated, key) {
  const pb = periodBounds(cond, key);
  const dayHs = within(allRated, pb.day[0], pb.day[1]), nightHs = within(allRated, pb.night[0], pb.night[1]);
  const sc = hs => hs.length ? half(avg(hs.map(r => r.score).sort((a, b) => b - a).slice(0, SETTINGS.bestHours))) : null;
  const outlook = dayHs.some(r => r.outlook);
  return { key, day: sc(dayHs), night: sc(nightHs), best: bestWindow(dayHs), outlook, astro: cond.days[key] || dayAstro(key, cond.spot.lat, cond.spot.lon) };
}
