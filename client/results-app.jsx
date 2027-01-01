// results-app.jsx — Meet Results: every meet, "Live & upcoming" and "Past".
// Picking one opens Live Results for that meet. No codes, scoring links or delete here.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { eventStatus } from '../shared/flights.js';
import { store as S, boot } from './store.js';
import { useMeetState, ThemeToggle, DirectorLink, AutoNote } from './shared-ui.jsx';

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
  return (
    <li>
      <a className="ml-row" href={'live.html#meet=' + m.id} onClick={() => S.openMeet(m.id)}>
        <span className="ml-id">
          <span className="ml-name">{m.name}{row.live && <span className="ml-live">Live</span>}</span>
          <span className="ml-meta">{bits.join(' · ')}</span>
        </span>
        <span className="ml-go" aria-hidden="true">→</span>
      </a>
    </li>
  );
}
function MeetList() {
  useMeetState(); // re-render when the list changes
  const { cur, past } = groupMeets(S.listMeets());
  return (
    <div data-screen-label="Meet list">
      <header className="app-top">
        <div className="app-top-inner">
          <div className="app-top-bar">
            <a className="app-top-kicker ml-home" href="index.html">← Home</a>
            <div className="app-top-actions"><DirectorLink /><ThemeToggle /></div>
          </div>
          <h1 className="app-top-title">Meet results</h1>
          <div className="app-top-meta"><span>Pick a meet to follow its field events live.</span></div>
        </div>
      </header>
      <div className="app-shell">
        {!cur.length && !past.length && <div className="empty-note">No meets published yet.</div>}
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
      </div>
    </div>
  );
}

boot().then(() => createRoot(document.getElementById('root')).render(<MeetList />));
