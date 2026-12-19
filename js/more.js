// More menu, fishing rules (all fish) and the float plan.
import { route, show, hi } from './app.js';
import { esc } from './util.js';
import { back, MORE } from './ui.js';
import { store } from './store.js';
import { FWC } from './spots.js';
import { t, lang } from './i18n.js';
import { isIOS } from './onboard.js';
import { places } from './marinas.js';

// ---------- More ----------
route(/^\/more$/, () => {
  show(`<h1>More</h1><div class="slist">${MORE.map(([href, label, sub, svg]) =>
    `<a class="srow" href="${href}"><span class="sic wic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">${svg}</svg></span><span class="sb"><span class="sl1"><b>${label}</b></span><span class="sl2">${sub}</span></span>${hi('chev', 18)}</a>`).join('')}</div>`, 'more');
});

// ---------- Fishing rules (official FWC pages only) ----------
const RULE_GROUPS = [
  ['Offshore', ['mahi', 'billfishTuna', 'wahoo', 'king', 'cobia', 'sharks']],
  ['Reef and bottom', ['snappers', 'groupers', 'hogfish', 'trigger', 'lobster', 'permit']],
  ['Inshore', ['snook', 'tarpon', 'redDrum', 'trout', 'bonefish', 'stoneCrab']],
  ['All fish', ['all', 'federal']],
];
route(/^\/rules$/, () => {
  show(`${back('#/more', 'More')}<h1>Fishing rules</h1>
    <div class="card">Seasons, size limits and bag limits change, so the app never states them. These buttons open the official Florida FWC pages. Check before you keep a fish.</div>
    ${RULE_GROUPS.map(([g, keys]) => `<div class="lbl">${g}</div><div class="grid2">${keys.map(k => `<a class="btn ghost small" href="${esc(FWC[k][1])}" target="_blank" rel="noopener">${esc(FWC[k][0])}</a>`).join('')}</div>`).join('')}`, 'rules');
});

// ---------- Float plan ----------
// Your answers are kept on this phone so the form is filled in next time. Nothing is sent anywhere
// except the text message you send yourself.
const FP = 'floatPlan';
const loadFP = () => { try { return JSON.parse(localStorage.getItem(FP)) || {}; } catch { return {}; } };
const saveFP = v => { try { localStorage.setItem(FP, JSON.stringify(v)); } catch { /* full */ } };
const pad = n => String(n).padStart(2, '0');
const localInput = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const when = v => v ? new Date(v).toLocaleString(lang() === 'es' ? 'es-US' : 'en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

route(/^\/float$/, async () => {
  const f = loadFP(), spots = store.spots();
  const lastSpot = f.spot || store.prefs().lastSpot || spots[0]?.id;
  const now = Date.now(), leave = localInput(now + 30 * 6e4), backBy = localInput(now + 8 * 36e5);
  show(`${back('#/more', 'More')}<h1>Float plan</h1>
    <div class="card sm">Tell someone on land where you are going and when you will be back. This makes a text message for you to send. Your answers stay on this phone.</div>
    <form class="card clform" id="fp" onsubmit="return false">
      <label class="f">Text it to (phone number)<input name="to" type="tel" inputmode="tel" autocomplete="off" value="${esc(f.to || '')}" placeholder="(305) 555-0123"></label>
      <label class="f">Boat (name, color, length)<input name="boat" autocomplete="off" value="${esc(f.boat || '')}" placeholder="White 23 ft center console"></label>
      <label class="f">People aboard<input name="people" type="number" min="1" inputmode="numeric" value="${esc(f.people || '2')}"></label>
      <label class="f">Leaving from<input name="from" list="fpfrom" autocomplete="off" value="${esc(f.from || '')}" placeholder="Marina or ramp"></label><datalist id="fpfrom"></datalist>
      <label class="f">Going to<select name="spot">${spots.map(s => `<option value="${esc(s.id)}" ${s.id === lastSpot ? 'selected' : ''} data-notr>${esc(s.name)}</option>`).join('')}<option value="" ${lastSpot ? '' : 'selected'}>Somewhere else (write it in the note)</option></select></label>
      <div class="grid2"><label class="f">Leaving<input name="leave" type="datetime-local" value="${leave}"></label><label class="f">Back by<input name="back" type="datetime-local" value="${backBy}"></label></div>
      <label class="f">Note (optional)<input name="note" autocomplete="off" placeholder="VHF channel, other plans"></label>
      <button class="btn go" data-a="sms">Text my float plan</button>
      ${navigator.share ? '<button class="btn ghost small" data-a="share">Send another way</button>' : ''}
      <button class="btn ghost small" data-a="copy">Copy the text</button>
      <div class="sm">If you are not back by then and they can't reach you, they should call 911 or the Coast Guard (VHF channel 16).</div>
    </form>`, 'float');
  places().then(ps => { const dl = document.getElementById('fpfrom'); if (dl) dl.innerHTML = ps.map(p => `<option value="${esc(p.name)}">`).join(''); }).catch(() => {});

  const form = document.getElementById('fp');
  const text = () => {
    const v = Object.fromEntries(new FormData(form));
    saveFP({ to: v.to, boat: v.boat, people: v.people, from: v.from, spot: v.spot });
    const s = spots.find(x => x.id === v.spot);
    return [
      t('Float plan (Find My Tide)'),
      v.boat && `${t('Boat')}: ${v.boat}`,
      `${t('People aboard')}: ${v.people || '?'}`,
      v.from && `${t('Leaving from')}: ${v.from}`,
      s ? `${t('Going to')}: ${s.name} (${s.lat.toFixed(4)}, ${s.lon.toFixed(4)})` : '',
      v.leave && `${t('Leaving')}: ${when(v.leave)}`,
      v.back && `${t('Back by')}: ${when(v.back)}`,
      v.note && `${t('Note')}: ${v.note}`,
      t("If I'm not back by then and you can't reach me, call 911 or the Coast Guard (VHF channel 16)."),
    ].filter(Boolean).join('\n');
  };
  form.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const msg = text();
    if (b.dataset.a === 'sms') {
      const to = (form.to.value || '').replace(/[^\d+]/g, '');
      location.href = `sms:${to}${isIOS() ? '&' : '?'}body=${encodeURIComponent(msg)}`;
    } else if (b.dataset.a === 'share') {
      try { await navigator.share({ text: msg }); } catch { /* closed */ }
    } else {
      try { await navigator.clipboard.writeText(msg); b.textContent = t('Copied'); } catch { prompt(t('Select the text and copy it'), msg); }
    }
  };
});
