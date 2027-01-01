// results-app.jsx — Meet Results: every meet, "Live & upcoming" and "Past".
// Picking one opens Live Results for that meet. No codes, scoring links or delete here.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { eventStatus } from '../shared/flights.js';
import { store as S, boot } from './store.js';
import { US_STATES } from '../shared/us-states.js';
import { distinct } from './places.js';
import { useMeetState, ThemeToggle, DirectorLink, AutoNote, SiteFooter, PLACE_LABELS } from './shared-ui.jsx';

// ── Meet list ───────────────────────────────────────────────────
function meetTime(m) {
  if (m.dateISO) { const p = m.dateISO.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getTime(); }
  const t = Date.parse(m.date);
  return isNaN(t) ? null : t;
}
function meetIsLive(ms) { return ms.events.some(e => eventStatus(e) === 'live'); }
function groupMeets(list) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const cur = [], past = [];
  list.forEach(ms => {
    const t = meetTime(ms.meet);
    const live = meetIsLive(ms);
    const row = { ms, t, live };
    if (live || t == null || t >= today.getTime()) cur.push(row); else past.push(row);
  });
  cur.sort((a, b) => (b.live - a.live) || ((a.t == null) - (b.t == null)) || (a.t - b.t));
  past.sort((a, b) => b.t - a.t);
  return { cur, past };
}
function MeetRow({ row }) {
  const m = row.ms.meet;
  const n = row.ms.events.length;
  const bits = [m.venue && m.venue !== '—' ? m.venue : null, m.date, n + (n === 1 ? ' event' : ' events')].filter(Boolean);
  const where = [[m.city, m.state].filter(Boolean).join(', '), m.section, m.league, m.division].filter(Boolean);
  return (
    <li>
      <a className="ml-row" href={'live.html#meet=' + m.id} onClick={() => S.openMeet(m.id)}>
        <span className="ml-id">
          <span className="ml-name">{m.name}{row.live && <span className="ml-live">Live</span>}</span>
          <span className="ml-meta">{bits.join(' · ')}</span>
          {where.length > 0 && <span className="ml-meta">{where.join(' · ')}</span>}
        </span>
        <span className="ml-go" aria-hidden="true">→</span>
      </a>
    </li>
  );
}

// ── Search and filters, kept in the address so a filtered list can be sent to someone ──
const FILTERS = ['state', 'section', 'league', 'division', 'city', 'year'];
const LABELS = { ...PLACE_LABELS, year: 'Year' };
const stateName = code => (US_STATES.find(s => s[0] === code) || [])[1] || code;
const valueOf = (m, k) => (k === 'year' ? (/\d{4}/.exec(m.dateISO || m.date) || [''])[0] : m[k] || '');
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const searchText = ms => plain([ms.meet.name, ms.meet.venue, ms.meet.date, ...FILTERS.map(k => valueOf(ms.meet, k)), ms.meet.state ? stateName(ms.meet.state) : '',
  ...ms.teams.map(t => t[0]), ...ms.events.map(e => e.name)].join(' '));
function matches(ms, view, skip) {
  return FILTERS.every(k => k === skip || !view[k] || same(valueOf(ms.meet, k), view[k]))
    && plain(view.q).split(/\s+/).every(w => !w || searchText(ms).includes(w));
}
function readAddress() {
  const h = new URLSearchParams(location.hash.slice(1));
  return Object.fromEntries(['q', 'list', ...FILTERS].map(k => [k, h.get(k) || '']));
}

function MeetList() {
  useMeetState(); // re-render when the list changes
  const [view, setView] = React.useState(readAddress);
  const [shared, setShared] = React.useState(null); // { school, meets } | { error }
  const [open, setOpen] = React.useState(() => FILTERS.some(k => view[k]));
  React.useEffect(() => {
    const on = () => setView(readAddress());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  React.useEffect(() => {
    if (!view.list) { setShared(null); return; }
    let stop = false;
    const load = () => S.sharedList(view.list).then(r => { if (!stop) setShared(r); }, e => { if (!stop && e.status) setShared({ error: e.message }); });
    load();
    const t = setInterval(load, 30000);
    return () => { stop = true; clearInterval(t); };
  }, [view.list]);
  const change = patch => {
    const next = { ...view, ...patch };
    setView(next);
    const h = new URLSearchParams(Object.entries(next).filter(([, v]) => v)).toString();
    try { history.replaceState(null, '', location.pathname + (h ? '#' + h : '')); } catch { /* the address is only a convenience */ }
  };

  const all = S.listMeets().filter(ms => !view.list || (shared && shared.meets && shared.meets.includes(ms.meet.id)));
  const found = all.filter(ms => matches(ms, view));
  const { cur, past } = groupMeets(found);
  const on = FILTERS.filter(k => view[k]);
  const narrowed = on.length > 0 || !!view.q.trim();
  const clear = () => change(Object.fromEntries(['q', ...FILTERS].map(k => [k, ''])));
  const options = k => distinct([...all.filter(ms => matches(ms, view, k)).map(ms => valueOf(ms.meet, k)), view[k]]);
  const title = !view.list ? 'Meet results' : shared && shared.school ? shared.school + ' meets' : 'Shared meets';
  const waiting = view.list && !shared;
  return (
    <div data-screen-label="Meet list">
      <header className="app-top">
        <div className="app-top-inner">
          <div className="app-top-bar">
            <a className="app-top-kicker ml-home" href="index.html">← Home</a>
            <div className="app-top-actions"><DirectorLink /><ThemeToggle /></div>
          </div>
          <h1 className="app-top-title">{title}</h1>
          <div className="app-top-meta"><span>{view.list ? <a href="results.html">See every meet</a> : 'Pick a meet to follow its field events live.'}</span></div>
        </div>
      </header>
      <main className="app-shell">
        <form className="mf" role="search" aria-label="Find a meet" onSubmit={e => e.preventDefault()}>
          <div className="mf-top">
            <div className="form-field mf-q">
              <label htmlFor="mf-q">Search</label>
              <input id="mf-q" type="search" value={view.q} placeholder="Meet, school, city or league" autoComplete="off" onChange={e => change({ q: e.target.value })} />
            </div>
            <button type="button" className="btn btn-outline mf-toggle" aria-expanded={open} aria-controls="mf-filters" onClick={() => setOpen(!open)}>Filters{on.length ? ' (' + on.length + ')' : ''}</button>
          </div>
          <div className={'mf-filters' + (open ? ' is-open' : '')} id="mf-filters">
            {FILTERS.map(k => {
              const opts = options(k);
              const value = opts.find(o => same(o, view[k])) || '';
              return (
                <div className="form-field" key={k}>
                  <label htmlFor={'mf-' + k}>{LABELS[k]}</label>
                  <select id={'mf-' + k} value={value} disabled={!opts.length} onChange={e => change({ [k]: e.target.value })}>
                    <option value="">{opts.length ? 'Any' : 'None listed'}</option>
                    {opts.map(o => <option key={o} value={o}>{k === 'state' ? stateName(o) : o}</option>)}
                  </select>
                </div>
              );
            })}
          </div>
          <div className="mf-count">
            <span role="status">{narrowed && !waiting ? found.length + ' of ' + all.length + (all.length === 1 ? ' meet' : ' meets') : ''}</span>
            {narrowed && <button type="button" className="link-btn" onClick={clear}>Clear search and filters</button>}
          </div>
        </form>
        {waiting ? <div className="empty-note">Loading…</div>
          : shared && shared.error ? <div className="empty-note">{shared.error} <a href="results.html">See every meet</a></div>
            : !all.length ? <div className="empty-note">No meets published yet.</div>
              : !found.length ? <div className="empty-note">No meets match. Try fewer filters or a shorter search.</div> : null}
        {cur.length > 0 && (
          <section className="ml-group" aria-labelledby="ml-cur">
            <h2 className="ml-h" id="ml-cur">Live &amp; upcoming</h2>
            <ul className="ml-list">{cur.map(r => <MeetRow key={r.ms.meet.id} row={r} />)}</ul>
          </section>
        )}
        {past.length > 0 && (
          <section className="ml-group" aria-labelledby="ml-past">
            <h2 className="ml-h" id="ml-past">Past</h2>
            <ul className="ml-list">{past.map(r => <MeetRow key={r.ms.meet.id} row={r} />)}</ul>
          </section>
        )}
        <AutoNote />
        <SiteFooter />
      </main>
    </div>
  );
}

boot().then(() => createRoot(document.getElementById('root')).render(<MeetList />));
