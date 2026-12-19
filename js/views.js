// Hour-by-hour, why, details, rules, week and month screens.
import { route, show, getCond, getShared, findSpot, app, current, hi, scoreTxt } from './app.js';
import { dayReport, safetyAt, biteClass, extendOutlook, outlookDay, tideState } from './score.js';
import { modelRuns, hoursOfDay, zoneFirstPeriods, WIND_MODELS, WAVE_MODELS } from './data.js';
import { HOUR, esc, fmtTime, fmtHour, fmtRange, fmtDate, fmtAge, fmtDayShort, todayKey, addDays, dayKey, etTime, arrow, compass, compassWord, rng, mb2in, fishText, min, max, avg } from './util.js';
import { moonSvg, dayAstro } from './astro.js';
import { fish, pill, wordClass, tag, banner, loading, back } from './ui.js';
import { FWC, FWC_BY_TYPE } from './spots.js';
import { SETTINGS } from './settings.js';
import { store } from './store.js';

const towardOf = f => f == null ? null : (f + 180) % 360;
async function loadSpot(sid, msg = 'Loading...') {
  const spot = findSpot(sid);
  if (!spot) { location.hash = '#/'; return null; }
  show(loading(msg), 'home');
  const id = current();
  const c = await getCond(spot);
  if (id !== current()) return null;
  return c;
}

// ---------- hour by hour ----------
const FIELDS = { wind: 'Wind', wave: 'Waves', current: 'Current', tide: 'Tide', rain: 'Rain', pres: 'Pressure' };
route(/^\/spot\/([^/]+)\/hours\/(\w+)(?:\/(night))?(?:\/d\/(\d{4}-\d\d-\d\d))?$/, async (sid, field, night, dk) => {
  const c = await loadSpot(sid); if (!c) return;
  const key = dk || todayKey();
  const a = night ? etTime(key, 17) : etTime(key, 0), b = night ? etTime(addDays(key, 1), 6) : etTime(addDays(key, 1), 0);
  const rows = c.rated.filter(r => r.t >= a && r.t < b);
  const ts = r => c.tide ? tideState(c.tide.events, r.t) : null;
  const col = f => f === field ? ' style="font-weight:800"' : '';
  const days = [...Array(7)].map((_, n) => addDays(todayKey(), n));
  const html = `${back(`#/spot/${esc(sid)}`, c.spot.name)}<h1>${esc(FIELDS[field] || 'Hour by hour')}, hour by hour</h1>
    <div class="chips">${days.map(k => `<a class="chip ${k === key ? 'on' : ''}" href="#/spot/${esc(sid)}/hours/${field}${night ? '/night' : ''}/d/${k}">${esc(fmtDayShort(k))}</a>`).join('')}</div>
    <div class="card scroll"><table class="t"><thead><tr><th>Time</th><th class="n">Fish</th><th${col('wind')}>Wind mph</th><th${col('wave')}>Waves ft</th><th${col('current')}>Current</th><th${col('tide')}>Tide ft</th><th${col('rain')} class="n">Rain</th>${field === 'pres' ? '<th class="n" style="font-weight:800">Pressure</th>' : ''}</tr></thead><tbody>
    ${rows.map(r => { const h = r.h, t = ts(r); return `<tr class="tap${r.t <= Date.now() && r.t + HOUR > Date.now() ? ' sel' : ''}" data-go="/spot/${esc(sid)}/hour/${r.t}">
      <td style="white-space:nowrap">${esc(fmtHour(r.t))}</td><td class="n"><b style="color:var(--${biteClass(r.score)}-t)">${r.score}</b></td>
      <td${col('wind')}>${h.wind != null ? `${arrow(towardOf(h.wdir))} ${Math.round(h.wind)}${h.gust != null ? `<span class="sm"> g${Math.round(h.gust)}</span>` : ''}` : '--'}</td>
      <td${col('wave')}>${h.wave != null ? h.wave.toFixed(1) : '--'}${h.chop != null ? `<span class="sm"> chop ${h.chop.toFixed(1)}</span>` : ''}</td>
      <td${col('current')}>${h.cur != null ? `${arrow(h.curDir)} ${h.cur.toFixed(1)}` : '--'}</td>
      <td${col('tide')}>${h.tide != null ? `${h.tide.toFixed(1)} ${t ? (t.rising ? '&#8593;' : '&#8595;') : ''}` : '--'}</td>
      <td class="n"${col('rain')}>${h.rain != null ? Math.round(h.rain) + '%' : '--'}${h.stormChance >= 40 ? ' &#9889;' : ''}</td>
      ${field === 'pres' ? `<td class="n">${h.pres != null ? mb2in(h.pres).toFixed(2) : '--'}${h.pres3 != null ? `<span class="sm"> ${h.pres3 > 0 ? '+' : ''}${h.pres3.toFixed(1)}</span>` : ''}</td>` : ''}</tr>`; }).join('')}
    </tbody></table></div>
    <div class="sm">Tap an hour to see why it got its rating. Wind, waves and rain are forecasts; current is ${esc(c.current?.src?.label || 'forecast')}; tide is ${esc(c.tide?.src?.label || 'not available')}. Times are Eastern.</div>`;
  show(html, 'home');
});

// ---------- one hour ----------
route(/^\/spot\/([^/]+)\/hour\/(\d+)$/, async (sid, t) => {
  const c = await loadSpot(sid); if (!c) return;
  const r = c.ratedIdx.get(+t);
  if (!r) { location.hash = `#/spot/${sid}`; return; }
  const h = r.h, sf = r.safety;
  const models = Object.entries(h.windModels || {}).map(([m, v]) => `${esc(m)} ${Math.round(v)}`).join(' · ');
  const waves = Object.entries(h.waveModels || {}).map(([m, v]) => `${esc(m)} ${v.toFixed(1)}`).join(' · ');
  const html = `${back(`#/spot/${esc(sid)}`, c.spot.name)}<h1>${esc(fmtHour(r.t))}, ${esc(fmtDate(r.t))}</h1>
    <div class="card"><div class="row"><b>${esc(fishText(r.score))}</b>${pill(sf.word)}</div>${fish(r.score)}
      ${sf.why.length ? `<div class="sm" style="margin-top:6px">Safety: ${esc(sf.why.map(w => w.msg).join(', '))} (roughest forecast)</div>` : ''}</div>
    <div class="card"><div class="lbl" style="margin-bottom:6px">Why this rating</div>
      <table class="t"><tbody><tr><td>Start</td><td class="n">${SETTINGS.base}</td></tr>
      ${r.parts.map(p => `<tr><td>${esc(p.label)}</td><td class="n" style="color:${p.pts > 0 ? 'var(--go)' : 'var(--nogo)'}">${p.pts > 0 ? '+' : ''}${(+p.pts.toFixed(2))}</td></tr>`).join('')}
      <tr><td><b>Rating</b> (1 to 5, nearest half)</td><td class="n"><b>${r.score}</b></td></tr></tbody></table>
      <div class="sm" style="margin-top:6px">Points come from settings.js. ${r.outlook ? 'Beyond the weather forecast: tide, moon and sun only.' : ''}</div></div>
    <div class="card"><div class="lbl" style="margin-bottom:6px">Conditions this hour</div><table class="t"><tbody>
      <tr><td>Wind${tag('forecast')}</td><td>${h.wind != null ? `${arrow(towardOf(h.wdir))} ${Math.round(h.wind)} mph from the ${esc(compassWord(h.wdir))}, gusts ${Math.round(h.gust ?? h.wind)}` : '--'}<div class="sm">${models}</div></td></tr>
      <tr><td>Waves${tag('forecast')}</td><td>${h.wave != null ? `${h.wave.toFixed(1)} ft` : '--'}${h.swell != null ? `, swell ${h.swell.toFixed(1)} ft @ ${Math.round(h.swellPer || 0)}s ${esc(compass(h.swellDir))}` : ''}${h.chop != null ? `, chop ${h.chop.toFixed(1)} ft` : ''}<div class="sm">${waves}</div></td></tr>
      <tr><td>Current${tag(c.current?.src?.label)}</td><td>${h.cur != null ? `${arrow(h.curDir)} ${h.cur.toFixed(1)} mph heading ${esc(compassWord(h.curDir))}${h.curType ? ` (${h.curType})` : ''}` : '--'}</td></tr>
      <tr><td>Tide${tag(c.tide?.src?.label)}</td><td>${h.tide != null ? `${h.tide.toFixed(1)} ft` : '--'}</td></tr>
      <tr><td>Rain${tag('forecast')}</td><td>${h.rain != null ? Math.round(h.rain) + '%' : '--'}${h.stormChance != null ? `, storms in ${h.stormChance}% of forecasts` : ''}</td></tr>
      <tr><td>Pressure${tag('forecast')}</td><td>${h.pres != null ? `${mb2in(h.pres).toFixed(2)} in (${Math.round(h.pres)} mb)` : '--'}${h.pres3 != null ? `, ${h.pres3 > 0 ? '+' : ''}${h.pres3.toFixed(1)} mb in 3 hrs` : ''}</td></tr>
      <tr><td>Air${tag('forecast')}</td><td>${h.air != null ? Math.round(h.air) + '&deg;F' : '--'}${h.feels != null ? `, feels like ${Math.round(h.feels)}&deg;F` : ''}</td></tr>
      <tr><td>Clouds${tag('forecast')}</td><td>${h.cloud != null ? Math.round(h.cloud) + '%' : '--'}</td></tr>
    </tbody></table></div>`;
  show(html, 'home');
});

// ---------- why (day / night score) ----------
route(/^\/spot\/([^/]+)\/why\/(day|night)$/, async (sid, period) => {
  const c = await loadSpot(sid); if (!c) return;
  const rep = dayReport(c, period === 'night' && Date.now() < (c.days[todayKey()]?.sunrise || 0) ? addDays(todayKey(), -1) : todayKey());
  const p = rep[period];
  if (!p) { location.hash = `#/spot/${sid}`; return; }
  const top = p.hours.slice().sort((a, b) => b.score - a.score).slice(0, SETTINGS.bestHours);
  const html = `${back(`#/spot/${esc(sid)}`, c.spot.name)}<h1>${period === 'day' ? 'Day' : 'Night'} rating: ${esc(fishText(p.score))}</h1>
    <div class="card"><b>How it's worked out</b><div style="margin-top:4px">The average of the best ${SETTINGS.bestHours} hours ${period === 'day' ? 'from sunrise to sunset' : 'from sunset to sunrise'}:</div>
      <ul>${top.map(r => `<li>${esc(fmtHour(r.t))}: ${r.score} fish (${esc(r.parts.filter(x => x.pts > 0).map(x => x.label).join(', ') || 'nothing special')})</li>`).join('')}</ul>
      <div class="sm">Unsafe hours are already marked down, so a great bite in rough water can't give a high score.</div></div>
    <div class="card"><b>Safety: ${esc(p.safety?.word || 'no data')}</b><div class="sm">${p.safety?.why?.length ? esc(p.safety.why.join(', ')) + (p.safety.at ? ` (worst at ${esc(fmtHour(p.safety.at))})` : '') : 'Within your limits all period.'} Uses the roughest forecast when they disagree. Your limits: CAUTION at ${SETTINGS.safety.caution.wind} mph or ${SETTINGS.safety.caution.wave} ft, DON'T GO at ${SETTINGS.safety.noGo.wind} mph or ${SETTINGS.safety.noGo.wave} ft.</div></div>
    <div class="card"><b>Confidence: ${esc(p.confidence.level)}</b><div class="sm">${esc(p.confidence.why)}</div></div>
    ${p.best ? `<div class="card"><b>Best: ${esc(fmtRange(p.best.a, p.best.b))}</b><div class="sm">${esc(p.best.why.join(', ') || '')}</div></div>` : ''}
    ${p.slow.map(s => `<div class="card"><b>Slow: ${esc(fmtRange(s.a, s.b))}</b><div class="sm">${esc(s.why.join(', ') || 'little in favor')}</div></div>`).join('')}`;
  show(html, 'home');
});

// ---------- details ----------
route(/^\/spot\/([^/]+)\/details$/, async sid => {
  const c = await loadSpot(sid, 'Loading details...'); if (!c) return;
  const runs = await modelRuns().catch(() => ({}));
  const s = c.spot, k = todayKey();
  const dh = c.hours.filter(h => h.t >= etTime(k, SETTINGS.safety.dayHours[0]) && h.t < etTime(k, SETTINGS.safety.dayHours[1]));
  const mrow = (m, field) => { const v = dh.map(h => h[field]?.[m.short]).filter(x => x != null); return v.length ? rng(min(v), max(v), field === 'waveModels' ? 1 : 0) : 'not covered'; };
  const sk = c.skill?.models;
  const windRows = WIND_MODELS.map(m => `<tr><td>${esc(m.name)}${m.short === 'HRRR' ? '<div class="sm">first 18 hrs only</div>' : ''}</td><td class="n">${mrow(m, 'windModels')} mph</td><td class="n">${sk?.[m.short] ? `${sk[m.short].mae.toFixed(1)} mph` : '--'}</td><td class="sm">${runs[m.meta] ? esc(fmtTime(runs[m.meta]) + ' ' + fmtDate(runs[m.meta]).split(',')[0]) : '--'}</td></tr>`).join('');
  const waveRows = WAVE_MODELS.map(m => `<tr><td>${esc(m.name)}</td><td class="n">${mrow(m, 'waveModels')} ft</td><td></td><td class="sm">${runs[m.meta] ? esc(fmtTime(runs[m.meta]) + ' ' + fmtDate(runs[m.meta]).split(',')[0]) : '--'}</td></tr>`).join('');
  const st = c.now?.stations || [];
  const zone = c.zones[0];
  const periods = zoneFirstPeriods(zone?.text, 3);
  const links = [
    ['Windfinder (map at this spot)', `https://www.windfinder.com/#10/${s.lat.toFixed(4)}/${s.lon.toFixed(4)}`],
    ['NOAA / NWS point forecast', `https://forecast.weather.gov/MapClick.php?lat=${s.lat.toFixed(4)}&lon=${s.lon.toFixed(4)}`],
    ...(zone ? [[`NWS marine forecast ${zone.id}`, `https://marine.weather.gov/MapClick.php?zoneid=${zone.id}`]] : []),
    ...st.slice(0, 2).map(x => [`NDBC station ${x.id}`, `https://www.ndbc.noaa.gov/station_page.php?station=${x.id.toLowerCase()}`]),
    ...(c.tide?.src?.id ? [[`NOAA tide station ${c.tide.src.id}`, `https://tidesandcurrents.noaa.gov/noaatidepredictions.html?id=${c.tide.src.id}`]] : []),
    ['National Hurricane Center', 'https://www.nhc.noaa.gov/'],
  ];
  const html = `${back(`#/spot/${esc(sid)}`, s.name)}<h1>Details</h1><div class="sm">${esc(s.name)} · ${s.lat.toFixed(4)}, ${s.lon.toFixed(4)} · ${esc(s.type)} spot</div>
    <div class="card scroll"><div class="lbl" style="margin-bottom:6px">Forecasts compared, today 5 AM - 7 PM</div><table class="t"><thead><tr><th>Model</th><th class="n">Range</th><th class="n">Off by (past week)</th><th>Run issued</th></tr></thead><tbody>${windRows}${waveRows}</tbody></table>
      <div class="sm" style="margin-top:6px">${esc(c.sources.wind.name)}. ${c.skill ? `Accuracy is checked against ${esc(c.skill.name)} (${Math.round(c.skill.dist)} mi) by the update job.` : 'No working wind station within 30 mi to check accuracy against; confidence comes from how well the forecasts agree.'} When forecasts disagree about safety, the rougher one is used.</div></div>
    <div class="card"><div class="lbl" style="margin-bottom:6px">Where each value comes from</div><table class="t"><tbody>
      <tr><td>Wind, gusts, rain, pressure</td><td>${tag('forecast')} ${esc(c.sources.wind.name)}</td></tr>
      <tr><td>Waves, swell, chop</td><td>${tag('forecast')} ${esc(c.sources.wave.name)}</td></tr>
      <tr><td>Tide</td><td>${c.tide ? `${tag(c.tide.src.label)} ${esc(c.tide.src.name)}${c.tide.src.dist != null ? `, ${c.tide.src.dist.toFixed(1)} mi` : ''}` : 'No good data'}</td></tr>
      <tr><td>Current</td><td>${tag(c.current?.src?.label)} ${esc(c.current?.src?.name || '')}${c.current?.src?.dist != null ? `, ${c.current.src.dist.toFixed(1)} mi` : ''}</td></tr>
      <tr><td>Water temp</td><td>${c.sst ? `${tag('measured')} ${esc(c.sst.name)}, image ${esc(fmtAge(c.sst.t))}. Clouds can leave gaps.` : 'No satellite value here'}</td></tr>
      <tr><td>Water color</td><td>${c.water ? `${tag('measured')} ${esc(c.water.word)} (NOAA-20/21 satellite clarity${c.water.kd != null ? `, Kd490 ${c.water.kd.toFixed(3)}/m` : ''}), clear view ${esc(fmtAge(c.water.t))}` : '--'}</td></tr>
      <tr><td>Warnings</td><td>NWS alerts for this exact point, checked ${esc(fmtAge(c.alertsAt))}${c.alertsError ? ` (last try failed: ${esc(c.alertsError)})` : ''}</td></tr>
      ${c.waterLevel ? `<tr><td>Water level</td><td>${tag('measured')} ${c.waterLevel.ft.toFixed(2)} ft at ${esc(c.waterLevel.name)}, ${esc(fmtAge(c.waterLevel.t))}</td></tr>` : ''}
    </tbody></table></div>
    <div class="card"><div class="lbl" style="margin-bottom:6px">Nearest stations (measured)</div><table class="t"><tbody>
      ${st.map(x => `<tr><td>${esc(x.name)} <span class="sm">(${esc(x.id)})</span></td><td class="n">${x.dist.toFixed(0)} mi</td><td class="n">${x.ok ? esc(fmtAge(x.t)) : '<b style="color:var(--nogo)">offline</b>'}</td></tr>`).join('')}
    </tbody></table><div class="sm">Readings within ${SETTINGS.data.measuredMaxMiles} mi show as "Now" on the main screen with their distance. Offline stations are checked every update and used again as soon as they report.</div></div>
    ${zone ? `<div class="card"><div class="lbl" style="margin-bottom:6px">NWS marine forecast · ${esc(zone.id)}</div><div class="sm">${esc(zone.name)}${zone.issued ? ` · fetched ${esc(fmtAge(zone.issued))}` : ''}</div>
      ${periods.length ? '<div class="sm esonly">Official NWS text, in English only.</div>' : ''}
      ${periods.map(p => `<p style="margin:8px 0" data-notr><b>${esc(p.name)}:</b> ${esc(p.text)}</p>`).join('') || '<div class="sm">Not available right now.</div>'}
      ${zone.text ? `<details><summary>Full text</summary><pre class="zone">${esc(zone.text)}</pre></details>` : ''}</div>` : ''}
    <div class="card"><div class="lbl" style="margin-bottom:6px">Second opinion (opens the official page)</div>${links.map(([l, u]) => `<a class="btn ghost small" style="margin-top:8px" href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>`).join('')}</div>`;
  show(html, 'home');
});

// ---------- rules ----------
route(/^\/spot\/([^/]+)\/rules$/, async sid => {
  const s = findSpot(sid); if (!s) { location.hash = '#/'; return; }
  const list = FWC_BY_TYPE[s.type] || FWC_BY_TYPE.reef;
  show(`${back(`#/spot/${esc(sid)}`, s.name)}<h1>Seasons and limits</h1>
    <div class="card">The app never shows seasons or limits itself, because they change. These buttons open the official Florida FWC pages.${s.type === 'offshore' ? ' This spot is offshore, so federal-water rules may apply.' : ''}</div>
    ${list.map(k => `<a class="btn ghost" href="${esc(FWC[k][1])}" target="_blank" rel="noopener">${esc(FWC[k][0])}</a>`).join('')}`, 'home');
});

// ---------- week ----------
route(/^\/week(?:\/([^/]+))?$/, async sidArg => {
  const spots = store.spots();
  const sid = sidArg || store.prefs().lastSpot || spots[0]?.id;
  const spot = findSpot(sid) || spots[0];
  if (!spot) { show('<h1>This week</h1><div class="card">Add a spot first.</div>', 'week'); return; }
  const chips = `<div class="chips">${spots.map(s => `<a class="chip ${s.id === spot.id ? 'on' : ''}" href="#/week/${esc(s.id)}">${esc(s.name.replace(/ \(.*\)$/, ''))}</a>`).join('')}</div>`;
  show(`<h1>This week</h1>${chips}${loading('Rating the week...')}`, 'week');
  const id = current();
  const c = await getCond(spot);
  if (id !== current()) return;
  const days = [...Array(7)].map((_, n) => dayReport(c, addDays(todayKey(), n)));
  const bestD = days.filter(d => d.day && d.day.safety?.level !== 2).sort((a, b) => b.day.score - a.day.score)[0];
  const bestN = days.filter(d => d.night && d.night.safety?.level !== 2).sort((a, b) => b.night.score - a.night.score)[0];
  // One row per day, like Home: date, safety symbol, word, fish; then best time, wind, waves, rain.
  const row = d => {
    const w = d.day?.safety?.word, cls = wordClass(w), icon = { GO: 'go', CAUTION: 'caution', NOGO: 'nogo' }[cls] || 'none';
    const mark = [d === bestD ? 'Best day' : '', d === bestN ? 'Best night' : ''].filter(Boolean).join(' · ');
    const [dn, dd] = fmtDayShort(d.key).split(' '), R = d.ranges.day;
    const stats = [
      d.day?.best ? `<span>${hi('hook', 13)}Best ${esc(fmtRange(d.day.best.a, d.day.best.b))}</span>` : '',
      R.wind[1] != null ? `<span>${hi('wind', 13)}${rng(R.wind[0], R.wind[1])} mph</span>` : '',
      R.wave[1] != null ? `<span>${hi('wave', 13)}${rng(R.wave[0], R.wave[1], 1)} ft</span>` : '',
      R.rain != null ? `<span>${hi('rain', 13)}${Math.round(R.rain)}%</span>` : '',
    ].join('');
    return `<a class="srow wkrow${mark ? ' wkbest' : ''}" href="#/spot/${esc(spot.id)}/d/${d.key}"><span class="wkd"><b>${esc(dn)}</b><span>${esc(dd || '')}</span></span><span class="ring ${cls}">${scoreTxt(d.day?.score)}</span><span class="sb">
      <span class="sl1"><b class="w ${cls}">${hi(icon, 16)} ${esc(w || '--')}</b>${fish(d.day?.score ?? 0, 15)}</span>
      ${mark ? `<span class="sl2 wkmark">${hi('star', 13)} ${mark}</span>` : ''}
      <span class="sl3">${stats}</span>
      <span class="sl3 wkn"><span>Night</span>${fish(d.night?.score ?? 0, 13)}</span>
      ${d.day?.safety?.from ? `<span class="sl4 ${cls}">${esc(fmtRange(d.day.safety.from, d.day.safety.to))}: ${esc(d.day.safety.why.join(', '))}</span>` : ''}</span></a>`;
  };
  // best spot each day, from spots already loaded
  const others = spots.map(s => app.conds.get(s.id)).filter(x => x?.rated);
  const across = others.length > 1 ? `<div class="card"><div class="lbl" style="margin-bottom:6px">Best spot each day (day / night)</div><table class="t"><tbody>${[...Array(7)].map((_, n) => {
    const k = addDays(todayKey(), n);
    const reps = others.map(oc => ({ oc, r: dayReport(oc, k) }));
    const bd = reps.filter(x => x.r.day && x.r.day.safety?.level !== 2).sort((a, b) => b.r.day.score - a.r.day.score)[0];
    const bn = reps.filter(x => x.r.night && x.r.night.safety?.level !== 2).sort((a, b) => b.r.night.score - a.r.night.score)[0];
    return `<tr><td>${esc(fmtDayShort(k))}</td><td>${bd ? `${esc(bd.oc.spot.name)} <span class="sm">${bd.r.day.score}</span>` : '--'}</td><td>${bn ? `${esc(bn.oc.spot.name)} <span class="sm">${bn.r.night.score}</span>` : '--'}</td></tr>`;
  }).join('')}</tbody></table><div class="sm">Open Home first to load every spot.</div></div>` : '';
  show(`<div><h1>This week</h1><div class="sm"><span data-notr>${esc(spot.name)}</span> · <span>tap a day for the full report</span></div></div>${chips}
    <div class="slist"><div class="srow"><span class="sic GO">${hi('star', 22)}</span><span class="sb">
      <span class="sl2"><b>Best day:</b> ${bestD ? `${esc(fmtDayShort(bestD.key))}, ${esc(fishText(bestD.day.score))}${bestD.day.best ? `, ${esc(fmtRange(bestD.day.best.a, bestD.day.best.b))}` : ''}` : '--'}</span>
      <span class="sl2"><b>Best night:</b> ${bestN ? `${esc(fmtDayShort(bestN.key))}, ${esc(fishText(bestN.night.score))}${bestN.night.best ? `, ${esc(fmtRange(bestN.night.best.a, bestN.night.best.b))}` : ''}` : '--'}</span></span></div></div>
    <div class="slist">${days.map(row).join('')}</div>${across}
    <a class="btn ghost" href="#/month/${esc(spot.id)}">Month outlook</a>`, 'week');
});

// ---------- month ----------
route(/^\/month\/([^/]+)$/, async sid => {
  const c = await loadSpot(sid, 'Building the month outlook...'); if (!c) return;
  const all = extendOutlook(c, 35);
  const rows = [...Array(35)].map((_, n) => outlookDay(c, all, addDays(todayKey(), n)));
  show(`${back(`#/week/${esc(sid)}`, 'Week')}<h1>Month outlook</h1><div class="sm">${esc(c.spot.name)}</div>
    <div class="card">Days with a weather forecast use the full rating. Past that, the rating uses <b>tide, moon and sun only</b> and is marked <b>early outlook</b>. Check again as the day gets closer.</div>
    <div class="card scroll"><table class="t"><thead><tr><th>Day</th><th>Moon</th><th class="n">Day</th><th class="n">Night</th><th></th></tr></thead><tbody>
    ${rows.map(r => `<tr class="tap" ${r.outlook ? '' : `data-go="/spot/${esc(sid)}/d/${r.key}"`}><td style="white-space:nowrap">${esc(fmtDayShort(r.key))}</td><td>${moonSvg(r.astro.moonPhase, 22)}</td>
      <td class="n"><b style="color:var(--${biteClass(r.day)}-t)">${r.day ?? '--'}</b></td><td class="n"><b style="color:var(--${biteClass(r.night)}-t)">${r.night ?? '--'}</b></td>
      <td class="sm">${r.outlook ? 'early outlook' : 'forecast'}</td></tr>`).join('')}</tbody></table></div>`, 'week');
});
