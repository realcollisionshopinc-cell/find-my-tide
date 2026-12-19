// Trip checklist: the saved lists (on this phone only, localStorage "checklists").
// No screen code here, so Home and the spot pages can show the progress bar.
import { t, tr } from './i18n.js';
import { esc } from './util.js';

const KEY = 'checklists';
export const uid = () => Math.random().toString(36).slice(2, 9);
const GROUPS = ['Boat', 'Tackle', 'Bait', 'Safety', 'Food and drink', 'Paperwork'];
const ITEMS = [['Fishing license', 'Paperwork'], ['Life jackets', 'Safety'], ['Sunscreen', 'Safety'], ['Water', 'Food and drink'],
  ['Ice', 'Food and drink'], ['Bait', 'Bait'], ['Rods', 'Tackle'], ['Tackle box', 'Tackle'], ['Cooler', 'Food and drink'],
  ['First aid kit', 'Safety'], ['Phone charger', 'Boat'], ['Gas in the boat', 'Boat']];
export const newItem = (name, group = '', note = '', always = false) => ({ id: uid(), name, group, note, done: false, always, missed: 0 });

// The small starter list, in the language picked when it is first made. Everything in it can be changed.
function starter() {
  const groups = GROUPS.map(n => ({ id: uid(), name: t(n) }));
  const list = { id: uid(), name: t('Boat trip'), items: ITEMS.map(([n, g]) => newItem(t(n), groups[GROUPS.indexOf(g)].id)) };
  return { v: 1, current: list.id, tips: true, remind: true, groups, lists: [list] };
}
export function valid(d) { return !!(d && Array.isArray(d.lists) && d.lists.length && Array.isArray(d.groups) && d.lists.every(l => Array.isArray(l.items))); }
// Names from the starter list that were never changed follow the language picked now (English or Spanish).
const BUILT_IN = ['Boat trip', ...GROUPS, ...ITEMS.map(x => x[0])];
function relabel(d) {
  const now = new Map();
  for (const n of BUILT_IN) { now.set(n, t(n)); now.set(tr(n), t(n)); }
  const fix = o => { if (o && now.has(o.name)) o.name = now.get(o.name); };
  d.groups.forEach(fix); d.lists.forEach(l => { fix(l); l.items.forEach(fix); });
  return d;
}
export function loadCL() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (valid(d)) return relabel(d); } catch { /* broken copy: start over */ }
  const s = starter(); saveCL(s); return s;
}
export function saveCL(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage full */ } }
export const curList = d => d.lists.find(l => l.id === d.current) || d.lists[0];

// "Checklist: 4 of 12 done" bar for Home and the spot pages. Opens the list.
export function checkBar() {
  const l = curList(loadCL()), done = l.items.filter(i => i.done).length, total = l.items.length;
  const all = total > 0 && done === total;
  return `<a class="clbar noprint${all ? ' ready' : ''}" href="#/checklist"><span class="cltxt"><b>${all ? 'Checklist: Ready to go' : `Checklist: ${done} of ${total} done`}</b><span class="sm" data-notr>${esc(l.name)}</span></span><span class="meter" aria-hidden="true"><i style="width:${total ? Math.round(100 * done / total) : 0}%"></i></span></a>`;
}
