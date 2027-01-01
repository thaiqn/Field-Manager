// landing.js: the home page. Fills the director link and points to a meet that is live right now.
import './home.js';
import { api, ls } from './api.js';

// Opens the code screen even where the address loses its #access.
document.querySelectorAll('[data-score]').forEach(a => a.addEventListener('click', () => ls.set('fel-open-access', Date.now())));

const line = document.getElementById('live-now'), usual = line.textContent;
async function check() {
  let live;
  try { live = (await api('/meets')).filter(ms => ms.events.some(e => e.status === 'live')); } catch { return; }
  const text = !live.length ? usual : live.length === 1 ? 'Live now: ' + live[0].meet.name : live.length + ' meets live now';
  if (line.textContent === text) return;
  line.textContent = '';
  if (!live.length) { line.textContent = text; return; }
  const a = document.createElement('a');
  a.href = live.length === 1 ? 'live.html#meet=' + live[0].meet.id : 'results.html';
  a.textContent = text;
  line.append(a);
}
check();
setInterval(() => { if (!document.hidden) check(); }, 30000);
