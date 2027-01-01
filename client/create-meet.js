// create-meet.js: the Create a meet form. Needs a signed-in director.
import './home.js';
import { auth } from './auth.js';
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
store.loadList().then(prefill, () => {});

const gate = () => {
  const user = auth.currentUser();
  const waiting = !!user && !!(user.pending || user.unverified);
  if (waiting && user.unverified) {
    $('cm-wait-title').textContent = 'Confirm your email first';
    $('cm-wait-text').textContent = 'We sent you an email with a link. Open it, then reload this page. You can send it again from your director page.';
  }
  $('cm-main').hidden = !user || waiting; $('cm-gate').hidden = !!user; $('cm-wait').hidden = !waiting;
  prefill();
  if (user && user.school && !$('cm-venue').value) $('cm-venue').value = user.school;
};
$('cm-signin').addEventListener('click', () => ls.set('fel-after-login', JSON.stringify({ page: 'create-meet', ts: Date.now() })));
auth.subscribe(gate);

const longDate = iso => { const [y, m, d] = iso.split('-'); return new Date(+y, +m - 1, +d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); };
form.addEventListener('input', () => { err.textContent = ''; });
form.addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('cm-name').value.trim(), venue = $('cm-venue').value.trim(), iso = $('cm-date').value;
  const events = [...form.querySelectorAll('input[name=events]:checked')].map(x => ({ name: x.value, kind: x.dataset.kind, format: 'final3' }));
  if (!name) { err.textContent = 'Give the meet a name.'; $('cm-name').focus(); return; }
  if (!events.length) { err.textContent = 'Pick at least one field event.'; form.querySelector('input[name=events]').focus(); return; }
  const date = iso ? longDate(iso) : '';
  submit.disabled = true;
  try {
    const made = await store.createMeet({ name, venue, date, dateISO: iso || null, events, initials: $('cm-initials').checked, ...where() });
    store.openMeet(made.id);
    $('done-setup').href = 'scoring.html#meet=' + made.id + '&tab=setup';
    $('done-live').href = 'live.html#meet=' + made.id;
    $('done-name').textContent = name;
    $('done-meta').textContent = [[venue, date].filter(Boolean).join('  |  '), events.length + (events.length === 1 ? ' event' : ' events')].filter(Boolean).join(' · ');
    $('done-code').textContent = made.code;
    form.hidden = true; done.hidden = false; $('done-setup').focus();
  } catch (x) { err.textContent = x.message; }
  submit.disabled = false;
});
$('create-another').addEventListener('click', () => { form.reset(); done.hidden = true; form.hidden = false; gate(); $('cm-name').focus(); });
