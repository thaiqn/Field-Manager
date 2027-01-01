// landing.js: the home page. Fills the director link and points to a meet that is live right now.
import './home.js';
import { api, ls } from './api.js';

// Opens the code screen even where the address loses its #access.
document.querySelectorAll('[data-score]').forEach(a => a.addEventListener('click', () => ls.set('fel-open-access', Date.now())));

// Live meets, one chip each. When they don't fit on the line they scroll past as a ticker.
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
  let live;
  try { live = (await api('/meets')).filter(ms => ms.events.some(e => e.status === 'live')).map(ms => ms.meet); } catch { return; }
  const key = JSON.stringify(live.map(m => [m.id, m.name]));
  if (key === shown) return;
  shown = key;
  label.textContent = live.length ? 'Live now' : usual;
  box.classList.toggle('is-live', live.length > 0);
  tick.hidden = !live.length;
  list.replaceChildren(...live.map(m => {
    const li = document.createElement('li'), a = document.createElement('a');
    a.href = 'live.html#meet=' + encodeURIComponent(m.id); a.textContent = m.name;
    li.append(a);
    return li;
  }));
  fit();
}
check();
setInterval(() => { if (!document.hidden) check(); }, 30000);
