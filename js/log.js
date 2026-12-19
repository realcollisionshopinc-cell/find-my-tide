// Catch log: kept on the phone, with backup export. Suggests scoring changes (asks first).
import { route, show, getCond, findSpot, current, go, hi } from './app.js';
import { tideState } from './score.js';
import { HOUR, esc, fmtTime, fmtDate, compass, todayKey, dayKey, avg } from './util.js';
import { dayAstro } from './astro.js';
import { banner, tag } from './ui.js';
import { store } from './store.js';
import { myPatterns } from './features.js';
import { SETTINGS } from './settings.js';
import { loadCL, saveCL, valid as validCL } from './checklist-data.js';

const LABEL_KEY = {
  'tide rising': 'tideMoving', 'tide falling': 'tideMoving', 'slack tide': 'slackTide', 'good current': 'currentGood',
  'weak current': 'currentPoor', 'very strong current': 'currentPoor', dawn: 'dawnDusk', dusk: 'dawnDusk',
  'moon overhead': 'moonOverUnder', 'moon underfoot': 'moonOverUnder', 'new moon': 'moonNewFull', 'full moon': 'moonNewFull',
  'pressure falling slowly': 'pressureFallingSlow', 'pressure rising fast': 'pressureRisingFast', 'good breeze': 'windGood',
  'wind rising': 'windRising', 'chop building': 'chopBuilding', 'high sun': 'highSun', 'temp break nearby': 'tempBreak', 'storms possible': 'storm',
};
const KEY_WORDS = { tideMoving: 'Moving tide', slackTide: 'Slack tide', currentGood: 'Good current', currentPoor: 'Weak or very strong current', dawnDusk: 'Dawn and dusk', moonOverUnder: 'Moon overhead or underfoot', moonNewFull: 'New or full moon', pressureFallingSlow: 'Pressure falling slowly', pressureRisingFast: 'Pressure rising fast', windGood: 'Good breeze', windRising: 'Wind rising', chopBuilding: 'Chop building', highSun: 'High sun', tempBreak: 'Temp break nearby', storm: 'Storms' };

export function matchOf(e) {
  const r = e.cond?.rating;
  if (r == null) return null;
  if (r >= 3.5) return e.count > 0 ? 'Matched' : 'Missed';
  if (r <= 2.5) return e.count > 0 ? 'Missed' : 'Matched';
  return 'Close';
}

async function snapshot(spot, t) {
  const c = await getCond(spot);
  const hr = Math.floor(t / HOUR) * HOUR;
  const r = c.ratedIdx?.get(hr) || c.rated?.reduce((p, x) => Math.abs(x.t - t) < Math.abs(p.t - t) ? x : p);
  if (!r) return null;
  const h = r.h, ts = c.tide ? tideState(c.tide.events, t) : null, d = dayAstro(dayKey(t), spot.lat, spot.lon);
  return {
    rating: r.score, safety: r.safety.word, parts: r.parts.map(p => ({ label: p.label, pts: +p.pts.toFixed(2) })),
    tide: ts ? (ts.slack ? 'slack' : ts.rising ? 'rising' : 'falling') + ' tide' : null,
    wind: h.wind != null ? Math.round(h.wind) : null, wdir: h.wdir != null ? compass(h.wdir) : null,
    wave: h.wave != null ? +h.wave.toFixed(1) : null, cur: h.cur != null ? +h.cur.toFixed(1) : null,
    pres: h.pres != null ? Math.round(h.pres) : null, moon: d.moonName, sst: c.sst ? Math.round(c.sst.f) : null,
  };
}
const condText = s => s ? [s.tide, s.wind != null ? `${s.wdir} wind ${s.wind} mph` : null, s.wave != null ? `${s.wave} ft waves` : null, s.moon?.toLowerCase(), s.rating != null ? `rated ${s.rating} fish` : null].filter(Boolean).join(', ') : 'conditions not available';

route(/^\/log(?:\/new\/([^/]+))?$/, async sidArg => {
  const spots = store.spots();
  const sid = sidArg || store.prefs().lastSpot || spots[0]?.id;
  const spot = findSpot(sid) || spots[0];
  const log = store.log().slice().sort((a, b) => b.t - a.t);
  const scored = log.filter(e => matchOf(e) && matchOf(e) !== 'Close');
  const matched = scored.filter(e => matchOf(e) === 'Matched').length;
  const form = spot ? `<div class="card" style="display:flex;flex-direction:column;gap:10px">
    <label class="f">Spot<select id="lspot">${spots.map(s => `<option value="${esc(s.id)}" ${s.id === spot.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
    <div class="sm" id="auto">Getting conditions...</div>
    <label class="f">Fish<input id="lfish" placeholder="e.g. Mahi, Snapper" autocomplete="off" list="fishlist"></label>
    <datalist id="fishlist">${[...new Set(log.map(e => e.fish).filter(Boolean))].map(f => `<option value="${esc(f)}">`).join('')}</datalist>
    <div class="grid2"><label class="f">How many<input id="lcount" inputmode="numeric" type="number" min="0" value="1"></label><label class="f">Biggest (inches)<input id="lsize" inputmode="decimal" type="number" min="0" step="0.5" placeholder="22"></label></div>
    <label class="f">Notes<input id="lnotes" placeholder="Bait, depth..."></label>
    <details><summary>Change the time</summary><label class="f">When<input id="ltime" type="datetime-local"></label></details>
    <button id="lsave" class="btn go">Save catch</button><div class="sm">Use 0 fish to log a trip with no bites, so the ratings can learn from it too.</div></div>` : '<div class="card">Add a spot first.</div>';

  const list = log.slice(0, 30).map(e => {
    const m = matchOf(e);
    return `<div class="srow"><span class="sic wic">${hi('fish', 22)}</span><span class="sb">
      <span class="sl1"><b>${e.count} ${esc(e.fish || 'fish')}${e.size ? `, biggest ${e.size} in` : ''}</b>${m ? `<b class="lmatch" style="color:${m === 'Matched' ? 'var(--go)' : m === 'Missed' ? 'var(--nogo)' : 'var(--mute)'}">${m === 'Close' ? 'Rating close' : m}</b>` : ''}</span>
      <span class="sl2">${esc(fmtDate(e.t))} · ${esc(fmtTime(e.t))} · ${esc(e.spotName)}</span>
      <span class="sl3">${esc(condText(e.cond))}${e.notes ? ` · ${esc(e.notes)}` : ''}</span>
      <button class="btn ghost small" data-del="${esc(e.id)}" style="margin-top:6px;min-height:40px;align-self:flex-start">Delete</button></span></div>`;
  }).join('');

  show(`<h1>Log a catch</h1><div id="lmsg"></div>${form}
    <div class="lbl">Recent${scored.length ? ` · Ratings matched ${matched} of ${scored.length} trips` : ''}</div>
    ${list ? `<div class="slist">${list}</div>` : '<div class="card">No catches logged yet.</div>'}
    ${patternsHtml(log)}
    ${suggestionsHtml(log)}
    <div class="card" style="display:flex;flex-direction:column;gap:8px"><b>Backup</b><div class="sm">Your log, spots and points live on this phone. Save a backup file now and then.</div>
      <div class="grid2"><button id="exJson" class="btn ghost small">Save backup</button><button id="exCsv" class="btn ghost small">Log as CSV</button></div>
      <label class="btn ghost small">Restore a backup<input id="imJson" type="file" accept=".json,application/json" hidden></label></div>`, 'log');

  const id = current();
  let snap = null;
  const msg = h => { document.getElementById('lmsg').innerHTML = h; window.scrollTo(0, 0); };
  const refresh = async () => {
    const s = findSpot(document.getElementById('lspot').value);
    const tIn = document.getElementById('ltime').value;
    const t = tIn ? new Date(tIn).getTime() : Date.now();
    document.getElementById('auto').textContent = 'Getting conditions...';
    snap = await snapshot(s, t).catch(() => null);
    if (id !== current()) return;
    document.getElementById('auto').innerHTML = `Saved automatically: <b>${esc(s.name)}</b>, ${esc(fmtTime(t))}, ${esc(condText(snap))}`;
  };
  if (spot) {
    refresh();
    document.getElementById('lspot').onchange = refresh;
    document.getElementById('ltime').onchange = refresh;
    document.getElementById('lsave').onclick = async () => {
      const s = findSpot(document.getElementById('lspot').value);
      const tIn = document.getElementById('ltime').value;
      const t = tIn ? new Date(tIn).getTime() : Date.now();
      if (!snap) snap = await snapshot(s, t).catch(() => null);
      const e = { id: 'c' + Date.now().toString(36), spotId: s.id, spotName: s.name, lat: s.lat, lon: s.lon, t, fish: document.getElementById('lfish').value.trim(),
        count: Math.max(0, parseInt(document.getElementById('lcount').value || '0', 10)), size: parseFloat(document.getElementById('lsize').value) || null,
        notes: document.getElementById('lnotes').value.trim(), cond: snap };
      store.setLog([...store.log(), e]);
      const pr = store.prefs(); pr.lastSpot = s.id; store.setPrefs(pr);
      go('#/log');
      setTimeout(() => { const m = document.getElementById('lmsg'); if (m) m.innerHTML = banner('info', 'bell', `Saved: ${e.count} ${esc(e.fish || 'fish')} at ${esc(s.name)}.`); }, 50);
    };
  }
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; }
    store.setLog(store.log().filter(e => e.id !== b.dataset.del)); go('#/log');
  });
  document.querySelectorAll('[data-apply]').forEach(b => b.onclick = () => {
    const [key, val] = b.dataset.apply.split('=');
    const o = store.overrides(); o['points.' + key] = +val; store.setOverrides(o); SETTINGS.points[key] = +val;
    msg(banner('info', 'info', `Changed <b>${esc(KEY_WORDS[key])}</b> to ${val > 0 ? '+' : ''}${val}. Ratings use it now on this phone. To make alerts use it too, change <b>${esc(key)}</b> in settings.js on GitHub.`));
  });
  document.querySelectorAll('[data-undo]').forEach(b => b.onclick = () => { const o = store.overrides(); delete o[b.dataset.undo]; store.setOverrides(o); location.reload(); });
  const dl = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
  document.getElementById('exJson').onclick = () => dl(`fishing-backup-${todayKey()}.json`, JSON.stringify({ app: 'fishing-conditions', version: 1, saved: new Date().toISOString(), spots: store.spots(), points: store.points(), log: store.log(), overrides: store.overrides(), prefs: store.prefs(), checklists: loadCL() }, null, 1), 'application/json');
  document.getElementById('exCsv').onclick = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['date', 'time', 'spot', 'lat', 'lon', 'fish', 'count', 'biggest_in', 'notes', 'rating', 'safety', 'tide', 'wind_mph', 'wind_dir', 'waves_ft', 'current_mph', 'pressure_mb', 'moon', 'water_f']]
      .concat(store.log().map(e => [fmtDate(e.t), fmtTime(e.t), e.spotName, e.lat, e.lon, e.fish, e.count, e.size, e.notes, e.cond?.rating, e.cond?.safety, e.cond?.tide, e.cond?.wind, e.cond?.wdir, e.cond?.wave, e.cond?.cur, e.cond?.pres, e.cond?.moon, e.cond?.sst]));
    dl(`catch-log-${todayKey()}.csv`, rows.map(r => r.map(q).join(',')).join('\n'), 'text/csv');
  };
  document.getElementById('imJson').onchange = async ev => {
    const f = ev.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.app !== 'fishing-conditions') throw new Error('not a backup from this app');
      const merged = [...store.log()]; for (const e of d.log || []) if (!merged.some(x => x.id === e.id)) merged.push(e);
      store.setLog(merged);
      if (d.spots?.length) store.setSpots(d.spots);
      if (d.points) store.setPoints(d.points);
      if (d.overrides) store.setOverrides(d.overrides);
      const cl = validCL(d.checklists);
      if (cl) saveCL(d.checklists);
      msg(banner('info', 'info', `Restored ${d.log?.length || 0} log entries, ${d.spots?.length || 0} spots and ${d.points?.length || 0} points.`) + (cl ? banner('info', 'info', `Restored ${d.checklists.lists.length} checklists.`) : ''));
    } catch (e) { msg(banner('warn', 'info', `Could not restore: ${esc(e.message)}`)); }
  };
});

// What your own catches have in common (trips with at least 1 fish).
function patternsHtml(log) {
  const P = SETTINGS.myPatterns, p = myPatterns(log), n = p.all.n;
  if (n < P.minCatches) return `<div class="card"><b>Your patterns</b><div class="sm">After ${P.minCatches} catches (you have ${n}), the app shows the water temp, tide, moon, wind and time of day you catch the most fish in. With ${P.minPerFish} or more of one kind (mahi, sailfish, wahoo, tuna, kingfish, cobia, tarpon), the likely-spot dots on the water temp map also favor the temps you catch them in.</div></div>`;
  const line = (s, label) => {
    const bits = [];
    if (s.temp) bits.push(`water ${s.temp[0]}-${s.temp[1]}&deg;F`);
    if (s.tide) bits.push(`${esc(s.tide.word)} (${Math.round(s.tide.share * 100)}%)`);
    if (s.time) bits.push(`${esc(s.time.word)} (${Math.round(s.time.share * 100)}%)`);
    if (s.moon) bits.push(`${esc(s.moon.word.toLowerCase())} (${Math.round(s.moon.share * 100)}%)`);
    if (s.wind) bits.push(`wind ${s.wind[0]}-${s.wind[1]} mph`);
    return `<div style="border-top:1px solid var(--line);padding-top:8px;margin-top:8px"><b>${label}</b> <span class="sm">(${s.n} catches)</span><div class="sm" style="font-size:14px">${bits.join(' · ') || 'No clear pattern yet'}</div></div>`;
  };
  const sp = Object.entries(p.species).filter(([, s]) => s.n >= P.minPerFish)
    .map(([k, s]) => line(s, esc(SETTINGS.fishTemps[k]?.name || k)) + `<div class="sm">The water temp map's ${esc(SETTINGS.fishTemps[k]?.name || k)} dots now rank spots in ${s.temp ? `${s.temp[0]}-${s.temp[1]}&deg;F` : 'your'} water higher.</div>`).join('');
  return `<div class="card"><b>Your patterns</b><div class="sm">${tag('measured')} From the conditions saved with each catch. The middle 80% of your catches are shown, so one odd day doesn't skew it.</div>${line(p.all, 'All fish')}${sp}</div>`;
}

function suggestionsHtml(log) {
  const o = store.overrides();
  const applied = Object.entries(o).map(([k, v]) => `<div class="row"><span>${esc(KEY_WORDS[k.split('.')[1]] || k)}: now ${v > 0 ? '+' : ''}${v}</span><button class="btn ghost small" data-undo="${esc(k)}" style="min-height:44px">Undo</button></div>`).join('');
  const withCond = log.filter(e => e.cond?.parts);
  const need = SETTINGS.log.minTripsForSuggestions;
  if (withCond.length < need) return `<div class="card"><b>Scoring suggestions</b><div class="sm">After ${need} logged trips (you have ${withCond.length}), the app compares your catches with the ratings and suggests changes. It never changes anything without asking.</div>${applied}</div>`;
  const sugg = [];
  for (const key of Object.keys(KEY_WORDS)) {
    const has = e => e.cond.parts.some(p => LABEL_KEY[p.label] === key);
    const a = withCond.filter(has), b = withCond.filter(e => !has(e));
    if (a.length < 4 || b.length < 4) continue;
    const ca = avg(a.map(e => e.count)), cb = avg(b.map(e => e.count));
    const cur = SETTINGS.points[key];
    const better = ca > cb * 1.25 + 0.2, worse = ca < cb * 0.8 - 0.2;
    let next = null;
    if (better) next = cur + 0.25;
    if (worse) next = cur - 0.25;
    if (next == null || next === cur) continue;
    sugg.push(`<div style="border-top:1px solid var(--line);padding-top:8px;margin-top:8px"><b>${esc(KEY_WORDS[key])}</b><div class="sm">You caught ${ca.toFixed(1)} fish per trip with it (${a.length} trips) and ${cb.toFixed(1)} without (${b.length} trips). Suggest changing its points from ${cur > 0 ? '+' : ''}${cur} to ${next > 0 ? '+' : ''}${next}.</div><button class="btn small" data-apply="${key}=${next}" style="margin-top:6px">Apply this change</button></div>`);
  }
  return `<div class="card"><b>Scoring suggestions</b>${sugg.join('') || '<div class="sm">No clear patterns yet. The ratings match your log so far.</div>'}${applied ? `<div style="margin-top:10px"><b>Changes you made</b>${applied}</div>` : ''}</div>`;
}
