// landing.js: the home page. Fills the director link and points to a meet that is live right now.
import './home.js';
import { api, ls } from './api.js';
import { tickerMeets } from '../shared/ticker.js';

// Opens the code screen even where the address loses its #access.
document.querySelectorAll('[data-score]').forEach(a => a.addEventListener('click', () => ls.set('fel-open-access', Date.now())));

// Meets, one chip each: the live ones, or else what is coming up and the latest results. When they don't fit on the line they scroll past as a ticker.
const box = document.getElementById('live-now'), label = box.querySelector('.lp-now-k'), usual = label.textContent;
const tick = box.querySelector('.lp-tick'), track = box.querySelector('.lp-track'), list = box.querySelector('.lp-chips'), pause = box.querySelector('.lp-pause');
const SPEED = 45; // pixels a second
let shown = '';

function fit() {
  const copy = track.children[1];
  if (copy) copy.remove();
  tick.classList.remove('is-moving');
  const moving = list.children.length > 1 && list.scrollWidth > tick.clientWidth + 1;
  if (moving) {
    const again = list.cloneNode(true); // a second copy, so the loop has no gap
    again.setAttribute('aria-hidden', 'true');
    again.querySelectorAll('a').forEach(a => { a.tabIndex = -1; });
    track.append(again);
    track.style.setProperty('--time', Math.round(list.offsetWidth / SPEED) + 's');
    tick.classList.add('is-moving');
  }
  pause.hidden = !moving;
}
pause.addEventListener('click', () => { pause.textContent = tick.classList.toggle('is-paused') ? 'Play' : 'Pause'; });
let width = 0;
new ResizeObserver(() => { if (tick.clientWidth !== width) { width = tick.clientWidth; fit(); } }).observe(tick);

async function check() {
  let found;
  try { found = tickerMeets(await api('/meets'), new Date()); } catch { return; }
  const key = JSON.stringify(found);
  if (key === shown) return;
  shown = key;
  const { live, chips } = found;
  label.textContent = live ? 'Live now' : chips.length ? 'Meets' : usual;
  box.classList.toggle('is-live', live);
  box.classList.toggle('has-meets', chips.length > 0);
  tick.hidden = !chips.length;
  list.replaceChildren(...chips.map(m => {
    const li = document.createElement('li'), a = document.createElement('a');
    a.href = 'live.html#meet=' + encodeURIComponent(m.id);
    if (m.note) { const when = document.createElement('span'); when.className = 'lp-when'; when.textContent = m.note; a.append(when, ' '); }
    a.append(m.name);
    li.append(a);
    return li;
  }));
  fit();
}
check();
setInterval(() => { if (!document.hidden) check(); }, 30000);
