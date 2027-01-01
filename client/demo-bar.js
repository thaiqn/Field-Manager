// demo-bar.js: the strip at the top of every page on the demo site. Loaded only there.
import { api, ls } from './api.js';

if (!/\/display\.html$/.test(location.pathname)) { // the big screen stays clean
  const bar = document.createElement('div');
  bar.className = 'demo-bar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Demo');
  const say = document.createElement('p');
  say.innerHTML = '<strong>Demo.</strong> The athletes are made up. Only you see your changes, and they’re erased after you leave.';
  const acts = document.createElement('div');
  const link = (text, href) => { const a = document.createElement('a'); a.textContent = text; a.href = href; return a; };
  const again = document.createElement('button');
  again.type = 'button'; again.textContent = 'Start over';
  again.addEventListener('click', async () => {
    again.disabled = true;
    try {
      await api('/demo/start-over', {});
      ls.keys().filter(k => k.startsWith('fel-') && k !== 'fel-theme' && k !== 'fel-units').forEach(ls.del);
      location.href = 'demo.html';
    } catch (e) { say.textContent = e.message; again.disabled = false; }
  });
  acts.append(...(/\/demo\.html$/.test(location.pathname) ? [] : [link('Demo home', 'demo.html')]), link('Use a second phone', 'qr.html#for=officials&meet=demo'), again);
  bar.append(say, acts);
  document.body.prepend(bar);
}
