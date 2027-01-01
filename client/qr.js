// qr.js: a page to print with a QR code, either for live results or for officials. Address: qr.html#for=live&meet=ID
import qrcode from 'qrcode-generator';
import { auth } from './auth.js';
import { store, boot } from './store.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const params = () => new URLSearchParams(location.hash.slice(1));

function code(address) {
  const qr = qrcode(0, 'M'); qr.addData(address); qr.make();
  const n = qr.getModuleCount(), quiet = 4; let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', `0 0 ${n + quiet * 2} ${n + quiet * 2}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR code'); svg.setAttribute('shape-rendering', 'crispEdges');
  path.setAttribute('d', d); path.setAttribute('fill', '#000'); svg.appendChild(path);
  return svg;
}

function draw() {
  const { meet } = store.get(), officials = params().get('for') === 'officials', root = $('root');
  root.textContent = '';
  $('qr-print').hidden = true; $('qr-tip').textContent = '';
  if (!meet.id) { root.append(el('p', 'empty-note', 'That meet no longer exists.')); return; }
  $('qr-back').href = 'scoring.html#tab=setup&meet=' + meet.id;
  for (const k of ['live', 'officials']) {
    const a = $('qr-tab-' + k), on = (k === 'officials') === officials;
    a.href = '#for=' + k + '&meet=' + meet.id; a.className = on ? 'on' : ''; if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const key = store.codeFor(meet.id);
  if (officials && !key) { root.append(el('p', 'empty-note', 'Unlock this meet on the Scoring page first, then come back to print its officials code.')); return; }
  const demo = auth.demoLogin(), demoId = demo && demo.id; // on the demo site, the other phone must join this visitor's copy
  const link = to => location.origin + (demoId ? '/join/' + demoId + '?to=' + encodeURIComponent(to) : to);
  const card = el('section', 'qr-card');
  card.append(
    el('p', 'qr-k', officials ? 'Officials only' : 'Live results'),
    el('h1', 'qr-t', officials ? 'Scan to score' : 'Scan to follow every mark'),
    el('p', 'qr-m', [meet.name, meet.venue !== '—' && meet.venue, meet.date].filter(Boolean).join('  |  ')),
    code(link(officials ? '/scoring.html#code=' + key : '/live.html#meet=' + meet.id)),
    el('p', 'qr-d', officials ? 'Point your phone’s camera at the code. Scoring opens for this meet.' : 'Point your phone’s camera at the code. No app, no sign-in.'),
  );
  const alt = el('p', 'qr-a');
  if (demoId) alt.append('The other phone joins your copy of the demo, so a mark saved there shows up here.');
  else if (officials) alt.append('Or go to ', el('strong', '', location.host), ', tap Scoring and enter ', el('strong', 'qr-code', key));
  else alt.append('Or go to ', el('strong', '', location.host), ' and find the meet under Live results.');
  card.append(alt);
  root.append(card);
  $('qr-print').hidden = false;
  $('qr-tip').textContent = demoId ? 'Anyone who scans this can see and change your copy of the demo.' : officials
    ? 'Anyone with this page can change results, so hand it to officials and don’t post it. If you press New code in Setup, this page stops working and you need to print a new one.'
    : 'Safe to post anywhere. It only shows results.';
}

$('qr-print').addEventListener('click', () => window.print());
boot({ follow: true }).then(() => {
  const asked = params().get('meet');
  if (asked && store.get().meet.id !== asked) { $('root').append(el('p', 'empty-note', 'That meet no longer exists.')); $('qr-print').hidden = true; return; }
  let last = ''; // redraw only when something on the page changed
  const check = () => { const now = JSON.stringify([store.get().meet, store.codeFor(store.get().meet.id), location.hash]); if (now !== last) { last = now; draw(); } };
  store.subscribe(check); window.addEventListener('hashchange', check); check();
});
