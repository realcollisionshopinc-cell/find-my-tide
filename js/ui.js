// Small building blocks for the screens.
import { esc, fishText } from './util.js';
import { biteClass } from './score.js';

const FISH = 'M1 4 L8 10 L1 16 Z M7 10 C10 3 15 2 19 2 C25 2 29 7 29 10 C29 13 25 18 19 18 C15 18 10 17 7 10 Z';
export function fish(score, w = 38) {
  const h = Math.round(w * 2 / 3);
  let s = '';
  for (let i = 1; i <= 5; i++) {
    const on = score >= i, halfOn = !on && score >= i - 0.5;
    s += `<svg width="${w}" height="${h}" viewBox="0 0 30 20" aria-hidden="true"><path class="off" d="${FISH}"/>` +
      (on ? `<path class="on" d="${FISH}"/>` : halfOn ? `<svg width="15" height="20" viewBox="0 0 15 20"><path class="on" d="${FISH}"/></svg>` : '') + '</svg>';
  }
  return `<div class="fish" role="img" aria-label="${esc(fishText(score))} of 5">${s}</div>`;
}
export const wordClass = w => w === "DON'T GO" ? 'NOGO' : (w || 'NA');
export const pill = w => w ? `<span class="pill ${wordClass(w)}">${esc(w)}</span>` : '';
export const tag = l => l ? `<span class="tag ${esc(l)}">${esc(l)}</span>` : '';

const ICON = {
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  bell: '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20a2 2 0 004 0"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.5"/>',
  wifi: '<path d="M2 8a15 15 0 0120 0M5 12a10 10 0 0114 0M8.5 15.5a5 5 0 017 0"/><path d="M3 3l18 18"/>',
  storm: '<path d="M4 4l4 16M20 4l-4 16"/><path d="M12 2v6M9 22l3-6 3 6"/>',
};
export function banner(kind, icon, html, closeId) {
  return `<div role="status" class="banner ${kind}${closeId ? ' closable' : ''}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">${ICON[icon] || ICON.info}</svg><div>${html}</div>${closeId ? `<button class="bclose" data-close="${esc(closeId)}" aria-label="Close">&#10005;</button>` : ''}</div>`;
}

// Notices (warnings and notes at the top of Home and spot pages). Each kind can be turned off in Settings,
// and each single notice can be closed with its X (it stays closed; a new or changed one shows again).
export const NOTICE_KINDS = [
  ['nhc', 'Hurricanes and tropical storms', true],
  ['nws:Small Craft Advisory', 'Small Craft Advisory', true],
  ['nws:Gale Warning', 'Gale Warning', true],
  ['nws:Special Marine Warning', 'Special Marine Warning', true],
  ['nws:Hazardous Seas Warning', 'Hazardous Seas Warning', true],
  ['nws:Marine Weather Statement', 'Marine Weather Statement', false],
  ['nws:Dense Fog Advisory', 'Dense Fog Advisory', false],
  ['nws:Rip Current Statement', 'Rip Current Statement', false],
  ['nws:other', 'Other weather service alerts', true],
  ['headin', '"Head in by" warnings', true],
  ['storm', 'Storms possible later today', true],
  ['good', 'Good fishing days', false],
  ['offline', 'No signal notes', false],
  ['job', 'Data update job warning', false],
  ['buoy', 'Old buoy readings note', false],
];
export const nwsKind = ev => NOTICE_KINDS.some(([k]) => k === 'nws:' + ev) ? 'nws:' + ev : 'nws:other';
const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
export function notice(kindKey, id, kind, icon, html) {
  if ((readJSON('prefs', {}).noticesOff || []).includes(kindKey)) return '';
  if (readJSON('closedNotices', {})[id]) return '';
  return banner(kind, icon, html, id);
}
export function reopenNotices() { localStorage.removeItem('closedNotices'); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-close]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const all = readJSON('closedNotices', {}), now = Date.now();
  for (const k of Object.keys(all)) if (now - all[k] > 45 * 864e5) delete all[k]; // forget after 45 days
  all[b.dataset.close] = now;
  localStorage.setItem('closedNotices', JSON.stringify(all));
  b.closest('.banner')?.remove();
});

export function biteBar(rated, onlyNow, hrefFor) {
  const now = Date.now();
  return `<div class="bar" role="group" aria-label="Bite by the hour">${rated.map(r => {
    const c = r ? biteClass(r.score) : 'none';
    const isNow = r && r.t <= now && r.t + 3600e3 > now;
    return `<button class="${c}${isNow ? ' now' : ''}" ${r ? `data-go="${esc(hrefFor(r))}" aria-label="${new Date(r.t).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric' })}: ${r.score} fish"` : 'disabled'}></button>`;
  }).join('')}</div>
  <div class="legend"><span><i style="background:var(--great)"></i>Great</span><span><i style="background:var(--good)"></i>Good</span><span><i style="background:var(--fair)"></i>Fair</span><span><i style="background:var(--slow)"></i>Slow</span></div>`;
}

const TABS = [['home', '#/', 'Home', '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>'], ['map', '#/map', 'Map', '<path d="M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>'],
  ['week', '#/week', 'Week', '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'], ['log', '#/log', 'Log', '<path d="M5 4h11l3 3v13H5z"/><path d="M8 10h8M8 14h8M8 18h5"/>'],
  ['more', '#/more', 'More', '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>']];
// Screens reached from the More menu light up the More tab.
const UNDER_MORE = new Set(['marinas', 'checklist', 'float', 'rules', 'settings']);
// Big buttons on the More screen: [link, label, short line, icon]
export const MORE = [
  ['#/marinas', 'Marinas', 'Boat ramps, fuel and bait', '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 11h8M5 14a7 7 0 0014 0"/>'],
  ['#/checklist', 'Trip checklist', 'What to bring', '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 9l2 2 4-4M8 16h8"/>'],
  ['#/float', 'Float plan', 'Text someone where you are going', '<path d="M3 17l3-6h12l3 6z"/><path d="M12 11V4l5 3-5 2"/>'],
  ['#/rules', 'Fishing rules', 'Official FWC seasons and size limits', '<path d="M6 3h9l3 3v15H6z"/><path d="M9 10h6M9 14h6M9 18h3"/>'],
  ['#/settings', 'Settings', 'Language, look, text size, alerts', '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'],
];
export function tabBar(active) {
  if (UNDER_MORE.has(active)) active = 'more';
  return `<nav class="tabs" aria-label="Main"><div>${TABS.map(([id, href, label, svg]) =>
    `<a href="${href}" class="${active === id ? 'on' : ''}" ${active === id ? 'aria-current="page"' : ''}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">${svg}</svg>${label}</a>`).join('')}</div></nav>`;
}
export const loading = msg => `<div class="loading"><span class="spin"></span>${esc(msg)}</div>`;
export const back = (href, label = 'Back') => `<a class="back" href="${href}" style="font-size:16px;font-weight:700;text-decoration:none;min-height:44px;display:inline-flex;align-items:center">&#8592; ${esc(label)}</a>`;
