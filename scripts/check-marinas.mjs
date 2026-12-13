// Checks data/marinas.json: missing fields, bad phone numbers, pins in the wrong area,
// bad hours, missing sources. Run: node scripts/check-marinas.mjs  (or import checkPlaces in a browser).
const AREAS = {
  naples: { box: [25.95, -81.90, 26.35, -81.40], codes: ['239'] },
  marco: { box: [25.80, -81.80, 26.00, -81.30], codes: ['239'] },
  miami: { box: [25.40, -80.50, 25.98, -80.10], codes: ['305', '786'] },
  keylargo: { box: [24.95, -80.60, 25.35, -80.25], codes: ['305'] },
};
const TYPES = ['marina', 'launch', 'both'], CHECKS = ['confirmed', 'official', 'single', 'disagree', null];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const TIME = /^([01]\d|2[0-4]):[0-5]\d$/;

function hoursOk(h) {
  if (h == null || h === 'same') return true;
  return DAYS.every(d => h[d] == null || h[d] === 'closed' || (Array.isArray(h[d]) && (TIME.test(h[d][0]) || (h[d][0] === 'sunrise' && h[d][1] === 'sunset')) &&(TIME.test(h[d][1]) || h[d][1] === 'sunset')));
}
const mi = (a, b) => Math.hypot((a.latitude - b.latitude) * 69, (a.longitude - b.longitude) * 69 * Math.cos(a.latitude * Math.PI / 180));

export function checkPlaces(places) {
  const out = [], ids = new Set();
  const bad = (p, msg) => out.push(`${p.id || '?'}: ${msg}`);
  for (const p of places) {
    for (const f of ['id', 'name', 'area', 'type', 'address', 'latitude', 'longitude', 'lastChecked']) if (p[f] == null || p[f] === '') bad(p, `missing ${f}`);
    if (ids.has(p.id)) bad(p, 'duplicate id'); ids.add(p.id);
    const A = AREAS[p.area];
    if (!A) bad(p, `unknown area "${p.area}"`);
    if (!TYPES.includes(p.type)) bad(p, `unknown type "${p.type}"`);
    if (!['public', 'private'].includes(p.access)) bad(p, 'public or private is missing');
    if (p.limited && (p.phone || p.website || p.ramp || p.notes || p.dayNotes?.length || ['fuel', 'ice', 'baitShop', 'restrooms', 'fishCleaning'].some(k => p[k] != null))) bad(p, 'limited place still has unconfirmed details');
    if (A && !(p.latitude >= A.box[0] && p.latitude <= A.box[2] && p.longitude >= A.box[1] && p.longitude <= A.box[3])) bad(p, `pin ${p.latitude},${p.longitude} is outside the ${p.area} area`);
    if (p.phone) {
      const d = p.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
      if (d.length !== 10) bad(p, `phone "${p.phone}" is not 10 digits`);
      else if (A && !A.codes.includes(d.slice(0, 3))) bad(p, `phone area code ${d.slice(0, 3)} is unusual for ${p.area}`);
    }
    if (p.website && !/^https?:\/\//.test(p.website)) bad(p, 'website must start with http');
    if (!hoursOk(p.hours)) bad(p, 'hours are in the wrong format');
    if (!hoursOk(p.baitHours)) bad(p, 'bait hours are in the wrong format');
    if (p.baitSold != null && !Array.isArray(p.baitSold)) bad(p, 'baitSold must be a list or null');
    if (p.lastChecked && !/^\d{4}-\d\d-\d\d$/.test(p.lastChecked)) bad(p, 'lastChecked must be YYYY-MM-DD');
    for (const [k, v] of Object.entries(p.check || {})) if (!CHECKS.includes(v)) bad(p, `check.${k} has unknown value "${v}"`);
    if (!p.sample && !(p.source || []).length) bad(p, 'no sources');
    for (const s of p.source || []) if (!/^https?:\/\//.test(s.url || '')) bad(p, `source without a link: ${s.label}`);
    for (const k of ['phone', 'hours', 'address']) if (['confirmed', 'official'].includes(p.check?.[k]) && !p[k]) bad(p, `${k} marked ${p.check[k]} but empty`);
    if (['confirmed', 'official'].includes(p.check?.bait) && p.baitSold == null) bad(p, `bait marked ${p.check.bait} but empty`);
  }
  for (let i = 0; i < places.length; i++) for (let j = i + 1; j < places.length; j++)
    if (mi(places[i], places[j]) < 0.03) out.push(`${places[i].id} and ${places[j].id}: pins are within 50 m of each other (same place twice?)`);
  return out;
}

if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('check-marinas.mjs')) {
  const fs = await import('node:fs');
  const data = JSON.parse(fs.readFileSync(new URL('../data/marinas.json', import.meta.url), 'utf8'));
  const problems = checkPlaces(data.places);
  console.log(problems.length ? problems.join('\n') : `OK: ${data.places.length} places, no problems found.`);
  process.exitCode = problems.length ? 1 : 0;
}
