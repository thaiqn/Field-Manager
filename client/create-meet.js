// create-meet.js: the Create a meet form. Needs a signed-in director.
import './home.js';
import { auth, limitText } from './auth.js';
import { ls } from './api.js';
import { store } from './store.js';
import { suggestions } from './places.js';
import { attachSuggest } from './suggest.js';
import { US_STATES } from '../shared/us-states.js';

const $ = id => document.getElementById(id);
const EVENTS = [['Long Jump', 'horizontal'], ['Triple Jump', 'horizontal'], ['High Jump', 'vertical'], ['Pole Vault', 'vertical'], ['Shot Put', 'horizontal'], ['Discus', 'horizontal']];
const form = $('create-meet'), done = $('create-done'), err = $('cm-err'), submit = form.querySelector('[type=submit]');

['Girls', 'Boys'].forEach(who => {
  const group = document.createElement('div');
  group.className = 'ev-group';
  group.innerHTML = `<div class="ev-group-k">${who}</div>` + EVENTS.map(([name, kind]) =>
    `<label class="ev-chip"><input type="checkbox" name="events" value="${who} ${name}" data-kind="${kind}"><span>${name}</span></label>`).join('');
  $('cm-events').appendChild(group);
});

// Where the meet belongs: starts with the director's profile, then whatever their last meet used.
const PLACE = ['state', 'city', 'section', 'league', 'division'];
$('cm-state').insertAdjacentHTML('beforeend', US_STATES.map(([code, name]) => `<option value="${code}">${name}</option>`).join(''));
const where = () => Object.fromEntries(PLACE.map(k => [k, $('cm-' + k).value.trim()]));
PLACE.slice(1).forEach(k => attachSuggest($('cm-' + k), () => suggestions(k, where())));
attachSuggest($('cm-venue'), () => suggestions('school'));
const prefill = () => {
  const user = auth.currentUser(); if (!user) return;
  const last = store.listMeets().filter(ms => store.isOwner(ms.meet.id)).pop();
  PLACE.forEach(k => { const el = $('cm-' + k); if (!el.value) el.value = user[k] || (last && last.meet[k]) || ''; });
};

// Start from one of this director's own meets. Also opened as create-meet.html#copy=ID from the director page.
const source = () => store.listMeets().find(ms => ms.meet.id === $('cm-from').value && store.isOwner(ms.meet.id));
const initials = $('cm-initials');
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
function lockInitials() { // full names were erased in the old meet, so its roster can only be copied as initials
  const from = source(), must = !!from && !!from.meet.initials && $('cm-rosters').checked;
  if (must) initials.checked = true; else if (initials.disabled) initials.checked = false;
  initials.disabled = must;
}
function pickSource() {
  const from = source();
  $('cm-copy').hidden = !from; $('cm-ev-set').hidden = !!from;
  if (from) {
    $('cm-copy-what').textContent = plural(from.events.length, 'event') + ' (' + from.events.map(e => e.name).join(', ') + '), with their flights, formats, heights, school colors and team points.';
    $('cm-rosters-t').textContent = 'Copy the rosters too (' + plural(from.athletes || 0, 'entry').replace('entrys', 'entries') + ')';
    $('cm-name').value = from.meet.name; $('cm-venue').value = from.meet.venue === '—' ? '' : from.meet.venue || '';
    PLACE.forEach(k => { $('cm-' + k).value = from.meet[k] || ''; });
  }
  lockInitials();
}
function fillSources() {
  const mine = store.listMeets().filter(ms => store.isOwner(ms.meet.id) && ms.events.length).reverse(), now = $('cm-from').value;
  $('cm-from').replaceChildren(new Option('A blank meet', ''), ...mine.map(ms => new Option('A copy of ' + ms.meet.name + (ms.meet.date ? ', ' + ms.meet.date : ''), ms.meet.id)));
  $('cm-from-row').hidden = !mine.length;
  const want = now || new URLSearchParams(location.hash.slice(1)).get('copy');
  if (want && mine.some(ms => ms.meet.id === want)) { $('cm-from').value = want; if (!now) pickSource(); }
}
$('cm-from').addEventListener('change', pickSource);
$('cm-rosters').addEventListener('change', lockInitials);
store.loadList().then(() => { fillSources(); prefill(); }, () => {});

const gate = () => {
  const user = auth.currentUser();
  const waiting = !!user && !!user.unverified;
  $('cm-main').hidden = !user || waiting; $('cm-gate').hidden = !!user; $('cm-wait').hidden = !waiting;
  const limit = auth.meetLimit(), full = !!limit && !limit.left;
  $('cm-limit').hidden = !limit || full; $('cm-full').hidden = !full || !done.hidden; form.hidden = full || !done.hidden;
  if (limit) {
    $('cm-limit').textContent = `You can create up to ${limit.perDay} meets a day.` + (limit.left < limit.perDay ? ` ${limit.left} left today.` : '');
    $('cm-full-text').textContent = limitText(limit);
  }
  fillSources(); prefill();
  if (user && user.school && !$('cm-venue').value) $('cm-venue').value = user.school;
};
$('cm-signin').addEventListener('click', () => ls.set('fel-after-login', JSON.stringify({ page: 'create-meet', ts: Date.now() })));
auth.subscribe(gate);

const longDate = iso => { const [y, m, d] = iso.split('-'); return new Date(+y, +m - 1, +d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); };
form.addEventListener('input', () => { err.textContent = ''; });
form.addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('cm-name').value.trim(), venue = $('cm-venue').value.trim(), iso = $('cm-date').value;
  const from = source();
  const events = from ? from.events : [...form.querySelectorAll('input[name=events]:checked')].map(x => ({ name: x.value, kind: x.dataset.kind, format: 'final3' }));
  if (!name) { err.textContent = 'Give the meet a name.'; $('cm-name').focus(); return; }
  if (!events.length) { err.textContent = 'Pick at least one field event.'; form.querySelector('input[name=events]').focus(); return; }
  const date = iso ? longDate(iso) : '';
  submit.disabled = true;
  try {
    const made = await store.createMeet({ name, venue, date, dateISO: iso || null, ...(from ? { copyFrom: from.meet.id, rosters: $('cm-rosters').checked } : { events }), initials: $('cm-initials').checked, ...where() });
    store.openMeet(made.id);
    $('done-setup').href = 'scoring.html#meet=' + made.id + '&tab=setup';
    $('done-live').href = 'live.html#meet=' + made.id;
    $('done-name').textContent = name;
    $('done-meta').textContent = [[venue, date].filter(Boolean).join('  |  '), events.length + (events.length === 1 ? ' event' : ' events')].filter(Boolean).join(' · ');
    $('done-code').textContent = made.code;
    form.hidden = true; done.hidden = false; $('cm-limit').hidden = $('cm-full').hidden = true; $('done-setup').focus();
  } catch (x) { if (x.banned) { location.href = 'director.html'; return; } err.textContent = x.message; if (x.status === 429) auth.load().catch(() => {}); }
  submit.disabled = false;
});
$('create-another').addEventListener('click', () => { form.reset(); done.hidden = true; form.hidden = false; history.replaceState(null, '', location.pathname); pickSource(); gate(); $('cm-name').focus(); });
