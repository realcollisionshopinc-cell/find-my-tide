// Trip checklist screen: my own lists, check off before a trip, weather tips, calendar reminder, share and print.
import { route, show, getCond, findSpot } from './app.js';
import { isDayTime } from './data.js';
import { esc, avg, HOUR, todayKey, addDays } from './util.js';
import { store } from './store.js';
import { SETTINGS } from './settings.js';
import { t } from './i18n.js';
import { loadCL, saveCL, curList, newItem, uid } from './checklist-data.js';

const COLD_F = 65; // suggest a warm layer when the air gets below this (°F) in the next 24 hours
let editing = false, editId = null, tips = null;
const ask = (q, def = '') => { const v = prompt(t(q), def); return v == null ? null : v.trim() || null; };
const $ = id => document.getElementById(id);

// ---------- undo ----------
let toastTimer = 0;
function change(msg, fn) {
  const d = loadCL(), before = JSON.stringify(d);
  if (fn(d) === false) return;
  saveCL(d); draw();
  if (msg) toast(msg, () => { saveCL(JSON.parse(before)); draw(); });
}
function toast(msg, undo) {
  document.querySelector('.toast')?.remove(); clearTimeout(toastTimer);
  const el = document.createElement('div');
  el.className = 'toast noprint'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Undo</button>' : ''}`;
  if (undo) el.querySelector('button').onclick = () => { el.remove(); undo(); };
  document.body.appendChild(el);
  toastTimer = setTimeout(() => el.remove(), 8000);
}
window.addEventListener('hashchange', () => document.querySelector('.toast')?.remove());

// ---------- the screen ----------
const groupName = (d, id) => d.groups.find(g => g.id === id)?.name;
function sections(d, items) {
  const out = d.groups.map(g => [g.name, items.filter(i => i.group === g.id)]);
  out.push(['', items.filter(i => !groupName(d, i.group))]);
  return out.filter(([, its]) => its.length);
}
function row(i) {
  const star = i.missed >= 2 ? '<span class="star" title="Often left unchecked" aria-label="Often left unchecked">&#9733;</span>' : '';
  const name = `<span class="nm"><span class="tx"><span data-notr>${esc(i.name)}</span> ${star}</span>${i.note ? `<span class="sm" data-notr>${esc(i.note)}</span>` : ''}</span>${i.always ? '<span class="tag">Always</span>' : ''}`;
  if (!editing) return `<button type="button" class="clitem${i.done ? ' done' : ''}" data-act="tog" data-id="${i.id}" aria-pressed="${i.done}"><span class="box" aria-hidden="true">&#10003;</span>${name}</button>`;
  return `<div class="clitem edit">${name}<button type="button" class="ib" data-act="up" data-id="${i.id}" aria-label="Move up">&#8593;</button><button type="button" class="ib" data-act="down" data-id="${i.id}" aria-label="Move down">&#8595;</button><button type="button" class="ib" data-act="ed" data-id="${i.id}" aria-label="Edit">&#9998;</button><button type="button" class="ib" data-act="rm" data-id="${i.id}" aria-label="Remove">&#10005;</button></div>`;
}
const groupOpts = (d, sel) => `<option value="">No group</option>${d.groups.map(g => `<option value="${g.id}" ${g.id === sel ? 'selected' : ''} data-notr>${esc(g.name)}</option>`).join('')}`;

function itemForm(d, i) {
  return `<form class="card clform" id="clEdit"><b>Edit item</b>
    <label class="f">Name<input name="iname" value="${esc(i.name)}" required autocomplete="off" data-notr></label>
    <label class="f">Group<select name="group">${groupOpts(d, i.group)}</select></label>
    <label class="f">Note (optional)<input name="note" value="${esc(i.note || '')}" autocomplete="off"></label>
    <label class="toggle"><span>Always: put it on every new list</span><input type="checkbox" name="always" ${i.always ? 'checked' : ''}></label>
    <div class="grid2"><button class="btn">Save</button><button type="button" class="btn ghost" data-act="cancel">Cancel</button></div></form>`;
}

function tipsHtml(l) {
  if (!tips?.list.length) return '';
  const have = new Set(l.items.map(i => i.name.trim().toLowerCase()));
  const left = tips.list.filter(([n]) => !have.has(n.toLowerCase()) && !have.has(t(n).toLowerCase()));
  if (!left.length) return '';
  return `<div class="card cltips noprint"><b>Tips for the next 24 hours</b><div class="sm">From the forecast at <span data-notr>${esc(tips.spot)}</span>. Only suggestions.</div>
    ${left.map(([n, why]) => `<div class="row cltip"><span><b>${esc(n)}</b><span class="sm" style="display:block">${esc(why)}</span></span><button type="button" class="btn small" data-act="tip" data-name="${esc(n)}">+ Add</button></div>`).join('')}</div>`;
}

function draw() {
  const d = loadCL(), l = curList(d);
  if (d.current !== l.id) { d.current = l.id; saveCL(d); }
  const done = l.items.filter(i => i.done).length, total = l.items.length, all = total > 0 && done === total;
  const ed = editId && l.items.find(i => i.id === editId);
  const shown = editing ? l.items : l.items.filter(i => !i.done);
  const list = sections(d, shown).map(([g, its]) => `<div class="lbl">${g ? `<span data-notr>${esc(g)}</span>` : 'No group'}</div>${its.map(row).join('')}`).join('');
  const doneList = editing ? [] : l.items.filter(i => i.done);
  show(`<div id="cl" class="cl">
    <div class="row"><h1>Trip checklist</h1><button type="button" class="btn ghost small noprint" data-act="edit">${editing ? 'Done editing' : 'Edit list'}</button></div>
    <div class="chips noprint" role="group" aria-label="My lists">${d.lists.map(x => `<button type="button" class="chip${x.id === l.id ? ' on' : ''}" data-act="pick" data-id="${x.id}" data-notr>${esc(x.name)}</button>`).join('')}<button type="button" class="chip" data-act="newlist">+ New list</button></div>
    <h2 class="printonly" data-notr>${esc(l.name)}</h2>
    <div class="card clprog${all ? ' ready' : ''}"><div class="row"><b>${done} of ${total} done</b>${all ? '<b class="go">Ready to go!</b>' : ''}</div><span class="meter" aria-hidden="true"><i style="width:${total ? Math.round(100 * done / total) : 0}%"></i></span></div>
    <div id="cltips">${d.tips && !editing ? tipsHtml(l) : ''}</div>
    ${ed ? itemForm(d, ed) : ''}
    <div class="cllist">${list || (total ? '' : '<div class="card">This list is empty. Add your first item below.</div>')}
      ${doneList.length ? `<div class="lbl">Done</div>${doneList.map(row).join('')}` : ''}</div>
    ${!editing && done ? '<button type="button" class="btn ghost noprint" data-act="reset">Uncheck all</button>' : ''}
    <form class="card clform noprint" id="clAdd"><b>Add an item</b>
      <div class="cladd"><input name="iname" placeholder="Item name" aria-label="Item name" autocomplete="off" required data-notr><button class="btn">Add</button></div>
      <details><summary>Group and note</summary><label class="f">Group<select name="group">${groupOpts(d, '')}</select></label><label class="f">Note (optional)<input name="note" autocomplete="off"></label></details></form>
    ${editing ? `<div class="card clform noprint"><b>Groups</b>${d.groups.map(g => `<div class="clitem edit"><span class="nm" data-notr>${esc(g.name)}</span><button type="button" class="ib" data-act="grn" data-id="${g.id}" aria-label="Rename group">&#9998;</button><button type="button" class="ib" data-act="grm" data-id="${g.id}" aria-label="Remove group">&#10005;</button></div>`).join('')}
      <button type="button" class="btn ghost small" data-act="gadd">+ Add a group</button></div>
      <div class="card clform noprint"><b>This list</b><div class="grid2"><button type="button" class="btn ghost small" data-act="rename">Rename list</button><button type="button" class="btn ghost small" data-act="copy">Copy list</button></div>
      ${d.lists.length > 1 ? '<button type="button" class="btn danger small" data-act="dellist">Delete this list</button>' : ''}</div>` : ''}
    <div class="card clform noprint"><b>Share</b><div class="grid2"><button type="button" class="btn ghost small" data-act="text">Copy as text</button><button type="button" class="btn ghost small" data-act="print">Print or PDF</button></div>
      <div class="sm">The lists are saved on this phone. They are also in the backup file (Log tab, Save backup).</div></div>
    ${d.remind && !editing ? remindHtml() : ''}
  </div>`, 'checklist');
  wire();
}

function remindHtml() {
  return `<form class="card clform noprint" id="clRemind" onsubmit="return false"><b>Remind me to check the list</b>
    <div class="sm">A website can't send a reminder at a set time, so this adds an alarm to your phone's calendar.</div>
    <div class="grid2"><label class="f">Trip day<input type="date" name="day" value="${addDays(todayKey(), 1)}"></label>
    <label class="f">When<select name="when"><option value="eve">Evening before</option><option value="morn">Morning of</option></select></label></div>
    <label class="f">Time<input type="time" name="time" value="19:00"></label>
    <button type="button" class="btn ghost small" data-act="ics">Add to phone calendar</button></form>`;
}

// ---------- actions ----------
function move(l, id, dir) {
  const i = l.items.findIndex(x => x.id === id), g = l.items[i].group;
  let j = i + dir;
  while (j >= 0 && j < l.items.length && l.items[j].group !== g) j += dir;
  if (j < 0 || j >= l.items.length) return false;
  [l.items[i], l.items[j]] = [l.items[j], l.items[i]];
}
function makeList(d, name, items) {
  const l = { id: uid(), name, items };
  d.lists.push(l); d.current = l.id;
}
function wire() {
  $('cl').onclick = e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.dataset.id, act = b.dataset.act;
    const L = d => curList(d);
    switch (act) {
      case 'tog': change(null, d => { const i = L(d).items.find(x => x.id === id); i.done = !i.done; }); break;
      case 'edit': editing = !editing; editId = null; draw(); break;
      case 'pick': change(null, d => { d.current = id; editId = null; }); break;
      case 'up': case 'down': change(null, d => move(L(d), id, act === 'up' ? -1 : 1)); break;
      case 'ed': editId = id; draw(); $('clEdit')?.scrollIntoView({ block: 'center' }); break;
      case 'cancel': editId = null; draw(); break;
      case 'rm': change('Item removed.', d => { const l = L(d); l.items = l.items.filter(x => x.id !== id); }); break;
      case 'reset':
        if (!confirm('Uncheck all items to start fresh for the next trip?')) return;
        // A trip counts toward "often left unchecked" only when at least half the list was checked.
        change('All items unchecked.', d => {
          const its = L(d).items, trip = its.filter(i => i.done).length * 2 >= its.length;
          for (const i of its) { if (trip) i.missed = i.done ? Math.max(0, (i.missed || 0) - 1) : (i.missed || 0) + 1; i.done = false; }
        });
        break;
      case 'newlist': {
        const name = ask('Name for the new list (for example: Shore fishing)'); if (!name) return;
        change(null, d => {
          const seen = new Set(), items = [];
          for (const l of d.lists) for (const i of l.items) if (i.always && !seen.has(i.name.toLowerCase())) { seen.add(i.name.toLowerCase()); items.push(newItem(i.name, i.group, i.note, true)); }
          makeList(d, name, items);
        });
        break;
      }
      case 'copy': {
        const d0 = loadCL(), name = ask('Name for the copy', `${L(d0).name} 2`); if (!name) return;
        change(null, d => makeList(d, name, L(d).items.map(i => newItem(i.name, i.group, i.note, i.always))));
        break;
      }
      case 'rename': { const name = ask('New name for this list', L(loadCL()).name); if (name) change(null, d => { L(d).name = name; }); break; }
      case 'dellist':
        if (!confirm('Delete this list?')) return;
        change('List deleted.', d => { d.lists = d.lists.filter(l => l.id !== d.current); d.current = d.lists[0].id; });
        break;
      case 'gadd': { const name = ask('Name for the new group'); if (name) change(null, d => { d.groups.push({ id: uid(), name }); }); break; }
      case 'grn': { const name = ask('New name for this group', groupName(loadCL(), id)); if (name) change(null, d => { d.groups.find(g => g.id === id).name = name; }); break; }
      case 'grm': change('Group removed. Its items are kept.', d => { d.groups = d.groups.filter(g => g.id !== id); for (const l of d.lists) for (const i of l.items) if (i.group === id) i.group = ''; }); break;
      case 'tip': change(null, d => { L(d).items.push(newItem(t(b.dataset.name), d.groups.find(g => /safety|seguridad/i.test(g.name))?.id || '')); }); break;
      case 'text': copyText(b); break;
      case 'print': window.print(); break;
      case 'ics': calendar(); break;
    }
  };
  $('clAdd').onsubmit = e => {
    e.preventDefault();
    const f = e.target, name = f.iname.value.trim(); if (!name) return;
    change(null, d => { curList(d).items.push(newItem(name, f.group.value, f.note.value.trim())); });
    $('clAdd').iname.focus();
  };
  const ef = $('clEdit');
  if (ef) ef.onsubmit = e => {
    e.preventDefault();
    const name = ef.iname.value.trim(); if (!name) return;
    const eid = editId; editId = null;
    change(null, d => { Object.assign(curList(d).items.find(i => i.id === eid), { name, group: ef.group.value, note: ef.note.value.trim(), always: ef.always.checked }); });
  };
  const rf = $('clRemind');
  if (rf) rf.when.onchange = () => { rf.time.value = rf.when.value === 'eve' ? '19:00' : '05:00'; };
}

function listText(d, l) {
  const parts = [l.name, ''];
  for (const [g, its] of sections(d, l.items)) { parts.push(g || t('No group')); for (const i of its) parts.push(`${i.done ? '[x]' : '[ ]'} ${i.name}${i.note ? ` (${i.note})` : ''}`); parts.push(''); }
  return parts.join('\n').trim();
}
async function copyText(b) {
  const d = loadCL(), text = listText(d, curList(d));
  try { await navigator.clipboard.writeText(text); toast(t('Copied. Paste it in a text or email.')); }
  catch { prompt(t('Select the text and copy it'), text); }
  b.blur();
}

// .ics file with an alarm, for the phone's calendar
function calendar() {
  const f = $('clRemind'), day = f.day.value, time = f.time.value || '19:00';
  if (!day) return;
  const on = f.when.value === 'eve' ? addDays(day, -1) : day;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const at = `${on.replace(/-/g, '')}T${time.replace(':', '')}00`;
  const l = curList(loadCL()), title = `${t('Check my fishing checklist')}: ${l.name}`;
  const icsEsc = s => s.replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Find My Tide//Checklist//EN', 'BEGIN:VEVENT', `UID:${uid()}-${stamp}@findmytide`, `DTSTAMP:${stamp}`,
    `DTSTART:${at}`, 'DURATION:PT15M', `SUMMARY:${icsEsc(title)}`, `DESCRIPTION:${icsEsc(location.href.split('#')[0] + '#/checklist')}`,
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(title)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'fishing-checklist-reminder.ics';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast(t('Open the file to add the alarm to your calendar.'));
}

// ---------- weather tips (from the forecast the app already loads) ----------
async function loadTips() {
  const spot = findSpot(store.prefs().lastSpot) || store.spots()[0];
  if (!spot) return null;
  let c; try { c = await getCond(spot); } catch { return null; }
  const now = Date.now(), hs = (c.hours || []).filter(h => h.t >= now - HOUR && h.t < now + 24 * HOUR);
  if (!hs.length) return null;
  const S = SETTINGS.safety.caution, list = [];
  if (hs.some(h => (h.rain ?? 0) >= 50 || (h.stormChance ?? 0) >= 30)) list.push(['Rain jacket', 'Rain is likely.']);
  const sun = hs.filter(h => isDayTime(c, h.t) && h.cloud != null);
  if (sun.length >= 3 && avg(sun.map(h => h.cloud)) < 40) list.push(['Sunscreen', 'Strong sun: mostly clear skies.'], ['Hat', 'Strong sun: mostly clear skies.']);
  const lows = hs.map(h => h.air).filter(v => v != null);
  if (lows.length && Math.min(...lows) < COLD_F) list.push(['Warm layer', `Cold: down to ${Math.round(Math.min(...lows))}°F.`]);
  if (hs.some(h => (h.windRough ?? 0) >= S.wind || (h.gustRough ?? 0) >= S.gust || (h.waveRough ?? 0) >= S.wave)) list.push(['Life jackets', 'Strong wind or waves.'], ['Check the marine forecast', 'Strong wind or waves.']);
  return { spot: spot.name, list };
}

route(/^\/checklist$/, async () => {
  editing = false; editId = null;
  draw();
  const d = loadCL();
  if (!d.tips) return;
  tips = await loadTips();
  const box = $('cltips');
  if (box && !editing) box.innerHTML = tipsHtml(curList(loadCL()));
});
