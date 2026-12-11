// English / Spanish. The screens are written in English. When Spanish is picked, every piece of
// text shown on the page (and its button labels) is swapped for its Spanish version as it appears.
// Numbers, times, dates and units are carried over; names of places and stations stay as they are.
import { ES, ES_RULES } from './es.js';

const KEY = 'lang';
function saved() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }
export const langChosen = () => !!saved();
export const lang = () => saved() === 'es' ? 'es' : 'en';
export function setLang(l) {
  try { localStorage.setItem(KEY, l); } catch { /* private mode */ }
  location.reload();
}
// t('English text') for code that needs the words directly (pop-ups, confirm boxes)
export const t = s => lang() === 'es' ? tr(s) : s;

// ---------- the translator ----------
const NUM = /\d+(?:[.,:]\d+)*/g;
const WD = { Mon: 'lun', Tue: 'mar', Wed: 'mié', Thu: 'jue', Fri: 'vie', Sat: 'sáb', Sun: 'dom' };
const MO = { Jan: 'ene', Feb: 'feb', Mar: 'mar', Apr: 'abr', May: 'may', Jun: 'jun', Jul: 'jul', Aug: 'ago', Sep: 'sep', Oct: 'oct', Nov: 'nov', Dec: 'dic' };
// small things inside any text: times, days, months, feet
function post(s) {
  return s
    .replace(/(\d)\s?AM\b\.?/g, '$1 a. m.').replace(/(\d)\s?PM\b\.?/g, '$1 p. m.')
    .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})\b/g, (m, a, d) => `${d} ${MO[a]}`)
    .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/g, m => WD[m])
    .replace(/(\d ?(?:s|mph|mi|kt)|toward|hacia|al) (N|NNE|NE|ENE|E|ESE|SE|SSE|S|SSW|SW|WSW|W|WNW|NW|NNW)\b/g, (m, a, d) => `${a} ${d.replace(/W/g, 'O')}`)
    .replace(/(\d) ?ft\b/g, '$1 pies')
    .replace(/(\d) hrs?\b/g, '$1 h');
}
// units and time words that need no translation (or are handled by post)
const UNITS = /\b(AM|PM|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|ft|hrs?|mi|mph|kt|mb|km|in|m|s|F|N|NNE|NE|ENE|E|ESE|SE|SSE|S|SSW|SW|WSW|W|WNW|NW|NNW|NM|MB|Kd\d+|NOAA|NWS|NDBC|GPS|CSV|GPX|KML|FWC|ECMWF|GFS|HRRR|NBM|WAM|IFS|ACSPO|USF|ETOPO|AFAI)\b/g;
const miss = new Set(), kept = new Set();
if (typeof window !== 'undefined') { window.__i18nMiss = miss; window.__i18nKept = kept; }

function lookup(core) {
  const out = ES[core];
  if (out != null) return out;
  // same sentence with different numbers: "Rain 24%" matches "Rain #%"
  const nums = [];
  const key = core.replace(NUM, x => { nums.push(x); return '#'; });
  if (key !== core && ES[key] != null) { let i = 0; return ES[key].replace(/#/g, () => nums[i++] ?? '#'); }
  for (const [re, f] of ES_RULES) {
    const m = core.match(re);
    if (!m) continue;
    const r = typeof f === 'function' ? f(m, x => strict(x)) : core.replace(re, f);
    if (r != null) return r;
  }
  return null;
}
// Place and station names ("Virginia Key", "Soldier Key (8723214)") stay as they are.
const SMALL = new Set(['of', 'de', 'del', 'la', 'and', 'y', 'to', 'at']);
function isName(s) {
  if (!/^[A-Z0-9(]/.test(s) || !/^[\w.'’&()\-#/, ]+$/.test(s)) return false;
  if ((s.match(/\(/g) || []).length !== (s.match(/\)/g) || []).length || /\b(AM|PM)\b/.test(s)) return false;
  return s.split(/[\s,]+/).filter(Boolean).every(w => /^[A-Z0-9(#]/.test(w) || SMALL.has(w));
}
// Text not in the list is split into pieces (" · ", sentences, "label: value", lists, "(...)")
// and each piece is looked up. Returns null when some piece isn't known.
function strict(core, depth = 0) {
  if (!/[A-Za-z]{2,}/.test(core.replace(UNITS, ''))) return core;
  const out = lookup(core);
  if (out != null) return out;
  if (depth > 5) return null;
  let m = core.match(/^([←↑↗→↘↓↙↖▲▼★·•⇅↕\s]+)(.+)$/);
  if (m) { const r = strict(m[2], depth + 1); return r == null ? null : m[1] + r; }
  m = core.match(/^(.+?)([:.;!?])$/);
  if (m) { const r = strict(m[1], depth + 1); if (r != null) return r + m[2]; }
  m = core.match(/^(.*?) ?\(([^()]+)\)$/);
  if (m) { const a = m[1] ? strict(m[1], depth + 1) : ''; const b = strict(m[2], depth + 1); if (a != null && b != null) return `${a}${a ? ' ' : ''}(${b})`; }
  for (const sep of [' · ', '. ', ': ', '; ', ', ', ' - ']) {
    if (!core.includes(sep)) continue;
    let raw = core.split(sep), join = sep;
    // sentences keep their period, so "One. Two." looks up "One." and "Two."
    if (sep === '. ') { raw = raw.map((p, i) => i < raw.length - 1 ? p + '.' : p); join = ' '; }
    const parts = raw.map(p => strict(p, depth + 1));
    if (parts.every(p => p != null)) return parts.join(join);
  }
  if (isName(core)) { kept.add(core); return core; }
  return null;
}
export function tr(s) {
  if (s == null) return s;
  const m = String(s).match(/^(\s*)([\s\S]*?)(\s*)$/);
  const core = m[2];
  if (!core || !/[A-Za-z]/.test(core)) return s;
  let out = strict(core);
  if (out == null) { miss.add(core); out = core; }
  return m[1] + post(out) + m[3];
}

// ---------- applying it to the page ----------
const ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE']);
const done = new WeakMap(); // node -> text we put there, so our own change isn't translated again
function skip(el) { return !el || SKIP.has(el.nodeName) || el.closest?.('[data-notr]'); }
function doText(n) {
  if (done.get(n) === n.data || skip(n.parentElement)) return;
  const v = tr(n.data);
  done.set(n, v);
  if (v !== n.data) n.data = v;
}
function doAttrs(el) {
  if (skip(el)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute?.(a);
    if (!v || el.dataset['tr' + a.replace('-', '')] === v) continue;
    const nv = tr(v);
    el.dataset['tr' + a.replace('-', '')] = nv;
    if (nv !== v) el.setAttribute(a, nv);
  }
}
function walk(root) {
  if (root.nodeType === 3) return doText(root);
  if (root.nodeType !== 1 || skip(root)) return;
  doAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === 3 ? doText(n) : doAttrs(n);
}
export function startTranslating() {
  document.documentElement.lang = lang();
  if (lang() !== 'es') return;
  walk(document.body);
  new MutationObserver(list => {
    for (const r of list) {
      if (r.type === 'characterData') doText(r.target);
      else if (r.type === 'attributes') doAttrs(r.target);
      else r.addedNodes.forEach(walk);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  // dialogs made by the browser
  const c = window.confirm.bind(window), a = window.alert.bind(window);
  window.confirm = s => c(tr(s));
  window.alert = s => a(tr(s));
}
