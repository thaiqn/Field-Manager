// display-app.jsx — "Display": scoreboard-only view for a big screen (27in widescreen and up).
// Fills the screen with no scrolling. Address: display.html#meet=<id>&event=<id>&flight=<id>
// (event/flight optional: it follows the live event and flight by itself).
import React from 'react';
import { createRoot } from 'react-dom/client';
import { marks as M } from '../shared/marks.js';
import { store as S, boot } from './store.js';
import {
  useMeetState, useUnits, ThemeToggle, flightStatus, eventStatus, horizQueue, athleteById,
  attInfo, bestIdxOf, upcomingAthletes, teamColor, TeamName, TeamFlag, ordinal, Badges, eventFlights,
  useJustIn, JustInBar, justInWhat, finalsFlight, fiveAliveInfo, AliveTag, DirectorLink,
} from './shared-ui.jsx';

function readHash() {
  try { const h = new URLSearchParams(location.hash.slice(1)); return { event: h.get('event'), flight: h.get('flight') }; }
  catch (e) { return {}; }
}
function writeHash(patch) {
  try {
    const h = new URLSearchParams(location.hash.slice(1));
    Object.keys(patch).forEach(k => (patch[k] ? h.set(k, patch[k]) : h.delete(k)));
    history.replaceState(null, '', '#' + h.toString());
  } catch (e) {}
}

// ── Attempt cells ───────────────────────────────────────────────
function Cells({ flight, athleteId, units, nowRound, size, justIdx }) {
  const marks = flight.marks[athleteId] || [];
  const bi = bestIdxOf(marks);
  return (
    <div className={'dsp-cells dsp-cells-' + size}>
      {Array.from({ length: flight.rounds }).map((_, i) => {
        const x = attInfo(marks[i], i, bi, units, i === nowRound);
        return (
          <span key={i} className={x.cls + (flight.finals && i < 3 ? ' va-att-prelim' : '') + (i === justIdx ? ' justin-cell' : '')}>
            <span aria-hidden={x.sr ? 'true' : undefined}>{x.text}</span>
            {x.sr && <span className="sr-only">{x.sr}</span>}
            {x.wind && <small>{x.wind}</small>}
          </span>
        );
      })}
    </div>
  );
}
function Tries({ tries, live, size, justIdx }) {
  return (
    <div className={'dsp-cells dsp-cells-' + size + ' dsp-tries'}>
      {[0, 1, 2].map(i => {
        const r = tries[i];
        const nw = i === justIdx ? ' justin-cell' : '';
        if (r === 'X') return <span key={i} className={'va-att is-foul' + nw}><span aria-hidden="true">X</span><span className="sr-only">miss</span></span>;
        if (r === 'O') return <span key={i} className={'va-att is-best' + nw}>O</span>;
        if (live && i === tries.length) return <span key={i} className="va-att is-now">- Now -<span className="sr-only"> attempt in progress</span></span>;
        return <span key={i} className="va-att is-pending"><span className="sr-only">not taken</span></span>;
      })}
    </div>
  );
}

// ── Side cards (On Deck / On Hold) ──────────────────────────────
function SideCard({ label, note, athlete, children, stats }) {
  return (
    <section className="dsp-side" aria-label={label}>
      <div className="dsp-side-k">{label}{athlete && note ? <span className="dsp-side-note"> · {note}</span> : null}</div>
      {athlete ? (
        <React.Fragment>
          <div className="dsp-side-name">{athlete.name} <span className="dsp-side-team" style={{ color: teamColor(athlete.team) }}><TeamFlag team={athlete.team} />{athlete.team}</span></div>
          {stats && <dl className="dsp-stats">{stats.map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}</dl>}
          {children}
        </React.Fragment>
      ) : <div className="dsp-side-name dsp-none">—</div>}
    </section>
  );
}

// ── Standings strip ─────────────────────────────────────────────
// Standings re-order slowly: each row slides from its old spot to its new one (ease-in-out).
function useFlip(keys) {
  const refs = React.useRef(new Map());
  const prev = React.useRef(new Map());
  React.useLayoutEffect(() => {
    const next = new Map();
    refs.current.forEach((el, k) => { if (el) next.set(k, el.getBoundingClientRect().top); });
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    next.forEach((top, k) => {
      const el = refs.current.get(k);
      const was = prev.current.get(k);
      if (!el) return;
      if (was == null) {                       // new to the top N: fade in
        if (prev.current.size && !reduce) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-in-out' });
        return;
      }
      const dy = was - top;
      if (Math.abs(dy) < 1 || reduce) return;
      el.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'translateY(0)' }],
        { duration: 1600, easing: 'cubic-bezier(.45, 0, .55, 1)' });   // ease-in + ease-out ramps
      if (dy > 0) el.animate([{ backgroundColor: 'rgba(253,184,20,.28)' }, { backgroundColor: 'rgba(253,184,20,0)' }],
        { duration: 3200, easing: 'ease-in-out' });                    // moved up: soft gold wash
    });
    prev.current = next;
  }, [keys]);
  return k => el => { if (el) refs.current.set(k, el); else refs.current.delete(k); };
}
function Standings({ rows, units, vertical, started, event, max, fa }) {
  const shown = rows.slice(0, max);
  const refFor = useFlip(shown.map(r => r.athlete.id + ':' + r.place).join('|'));
  const fmt = vertical ? M.fmtHeight : M.fmtMark;
  return (
    <section className="dsp-stand" aria-label="Standings">
      <div className="dsp-stand-h">
        <span>Standings</span>
        {rows.length > shown.length && <span className="dsp-stand-more">Top {shown.length} of {rows.length}</span>}
      </div>
      <ol className="dsp-stand-list" style={{ '--rows': max }}>
        {shown.map(r => {
          const a = r.athlete;
          const badges = started ? M.rowBadges(r, event.recordM) : [];
          return (
            <li key={a.id} ref={refFor(a.id)} className={'dsp-st' + (vertical && r.out ? ' is-out' : '') + (fa && fa.ids.has(a.id) ? ' is-alive' : '')}>
              <span className="dsp-st-place">{started && r.best != null ? r.place : '·'}</span>
              <span className="dsp-st-id">
                <span className="dsp-st-name">{a.name}{fa && <AliveTag fa={fa} id={a.id} />}{badges.length > 0 && <Badges kinds={badges} />}</span>
                <span className="dsp-st-team"><TeamName team={a.team} />{vertical && started ? (r.out ? ' · out' : ' · in') : ''}</span>
              </span>
              <span className="dsp-st-mark">{r.best != null ? fmt(r.best, units) : started ? '—' : fmt(a.seedM, units)}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ── Horizontal (distance) display ───────────────────────────────
function HorizDisplay({ event, flight, units, lastChange }) {
  const ranked = M.rankHorizontal(flight.athletes, flight.marks);
  const queue = horizQueue(flight);
  const status = flightStatus(flight);
  const just = useJustIn(flight, lastChange);
  const hero = just ? athleteById(flight, just.athleteId) : (queue.length ? athleteById(flight, queue[0].athleteId) : null);
  const round = just ? just.round : (queue.length ? queue[0].round : null);
  const [deck, hold] = upcomingAthletes(flight, queue, 2, just ? just.athleteId : undefined);
  const rowOf = a => a && ranked.find(r => r.athlete.id === a.id);
  const nextRoundOf = a => { const q = a && queue.find(x => x.athleteId === a.id); return q ? q.round : null; };
  const sideStats = a => {
    const r = rowOf(a);
    return [
      ['Best today', r && r.best != null ? M.fmtMark(r.best, units) : 'No mark'],
      ['Place', r && r.best != null ? ordinal(r.place) : '—'],
      ['Seed', M.fmtMark(a.seedM, units)],
    ];
  };
  const noteOf = a => { const nr = nextRoundOf(a); return nr != null ? 'Attempt ' + (nr + 1) + ' of ' + flight.rounds : null; };

  if (!hero || (!just && status !== 'live')) return <FinalBoard event={event} ranked={ranked} units={units} status={status} />;
  const heroRow = rowOf(hero);
  const heroBadges = heroRow ? M.rowBadges(heroRow, event.recordM) : [];
  const marks = flight.marks[hero.id] || [];
  const isBest = just && just.entry.t === 'mark' && bestIdxOf(marks) === just.round;
  const topRight = !just
    ? (heroRow && heroRow.best != null ? 'Best Mark Today · ' + ordinal(heroRow.place) : 'No mark yet')
    : just.entry.t === 'mark' && isBest ? 'New best today · now ' + ordinal(heroRow.place)
    : heroRow && heroRow.best != null ? 'Best today ' + M.fmtMark(heroRow.best, units) + ' · ' + ordinal(heroRow.place) : 'No mark yet';
  return (
    <div className="dsp-main">
      <section className={'dsp-now' + (just ? ' is-justin' : '')} aria-label={just ? 'Just in' : 'Up now'} key={just ? just.ts : 'now'}>
        <div className="dsp-now-top">
          {just
            ? <span className="justin-k"><span className="justin-dot" aria-hidden="true" />Just in · Attempt {round + 1} of {flight.rounds}</span>
            : <span>Up Now · Attempt {round + 1} of {flight.rounds}</span>}
          <span>{topRight}</span>
        </div>
        <div className="dsp-now-row">
          <div className="dsp-now-id">
            <div className="dsp-now-name">{hero.name}</div>
            <div className="dsp-now-team"><strong>{hero.team}</strong> · Seed {M.fmtMark(hero.seedM, units)}{heroBadges.length > 0 && <Badges kinds={heroBadges} />}</div>
          </div>
          {just
            ? <div className={'dsp-now-big justin-mark is-' + just.entry.t} aria-live="polite">{justInWhat(just, units)}</div>
            : <div className="dsp-now-big">{heroRow && heroRow.best != null ? M.fmtMark(heroRow.best, units) : '—'}</div>}
        </div>
        <Cells flight={flight} athleteId={hero.id} units={units} nowRound={just ? null : round} size="lg" justIdx={just ? just.round : null} />
        {just && <JustInBar hold={just} />}
      </section>
      <div className="dsp-sides">
        <SideCard label="On Deck" note={deck && noteOf(deck)} athlete={deck} stats={deck && sideStats(deck)}>
          {deck && <Cells flight={flight} athleteId={deck.id} units={units} size="sm" />}
        </SideCard>
        <SideCard label="On Hold" note={hold && noteOf(hold)} athlete={hold} stats={hold && sideStats(hold)}>
          {hold && <Cells flight={flight} athleteId={hold.id} units={units} size="sm" />}
        </SideCard>
      </div>
      <Standings rows={ranked} units={units} started event={event} max={10} />
    </div>
  );
}

// ── Vertical (bar height) display ───────────────────────────────
function VertDisplay({ event, flight, units, lastChange }) {
  const ranked = M.rankVertical(flight.athletes, flight.heights, flight.attempts);
  const status = flightStatus(flight);
  const cur = flight.curHeightIdx;
  const just = useJustIn(flight, lastChange);
  const q = status === 'live' ? M.vertQueue(flight) : [];
  const fa = fiveAliveInfo(flight, status);
  const faNote = x => (fa && x ? (x.alive ? ' · 5-alive' : ' · joins 5-alive next') : '');
  const triesAt = (id, h) => ((flight.attempts[id] || {})[h] || '').split('').filter(c => c !== 'P');
  const rowOf = id => ranked.find(r => r.athlete.id === id);
  const hero = just ? athleteById(flight, just.athleteId) : (q[0] ? athleteById(flight, q[0].athleteId) : null);
  const hIdx = just ? just.heightIdx : cur;
  const bar = M.fmtHeight(flight.heights[hIdx], units);
  const curBar = M.fmtHeight(flight.heights[cur], units);
  const rest = just ? q.filter(x => x.athleteId !== just.athleteId) : q.slice(1);
  const deckQ = rest[0], holdQ = rest[1];
  const deck = deckQ ? athleteById(flight, deckQ.athleteId) : null;
  const hold = holdQ ? athleteById(flight, holdQ.athleteId) : null;
  const sideStats = a => {
    const r = rowOf(a.id);
    const st = r ? M.vertStats(flight.heights, flight.attempts[a.id] || {}) : null;
    return [
      ['Cleared', r && r.best != null ? M.fmtHeight(r.best, units) : 'None yet'],
      ['Place', r && r.best != null ? ordinal(r.place) : '—'],
      ['Total misses', st ? String(st.totalMisses) : '0'],
    ];
  };
  if (!hero) return <FinalBoard event={event} ranked={ranked} units={units} status={status} vertical />;
  const heroRow = rowOf(hero.id);
  const heroBadges = heroRow ? M.rowBadges(heroRow, event.recordM) : [];
  const tries = triesAt(hero.id, hIdx);
  return (
    <div className="dsp-main">
      <section className={'dsp-now' + (just ? ' is-justin' : '')} aria-label={just ? 'Just in' : 'Up now'} key={just ? just.ts : 'now'}>
        <div className="dsp-now-top">
          {just
            ? <span className="justin-k"><span className="justin-dot" aria-hidden="true" />Just in · Attempt {tries.length || 1} of 3 at {bar}</span>
            : <span>Up Now · Attempt {q[0].attempt} of 3{fa ? ' · 5-alive' : ''}</span>}
          <span>{heroRow && heroRow.best != null ? 'Cleared ' + M.fmtHeight(heroRow.best, units) + ' · ' + ordinal(heroRow.place) : 'No height cleared yet'}</span>
        </div>
        <div className="dsp-now-row">
          <div className="dsp-now-id">
            <div className="dsp-now-name">{hero.name}</div>
            <div className="dsp-now-team"><strong>{hero.team}</strong> · Seed {M.fmtHeight(hero.seedM, units)}{heroBadges.length > 0 && <Badges kinds={heroBadges} />}</div>
          </div>
          <div className="dsp-now-bar">
            {just
              ? <div className={'dsp-now-name justin-mark is-' + (just.result === 'O' ? 'mark' : just.result === 'X' ? 'foul' : 'pass')} aria-live="polite">{justInWhat(just, units)}</div>
              : <div className="dsp-now-name">{bar}</div>}
            <div className="dsp-now-team">{just ? 'at ' + bar : 'Bar height'}</div>
          </div>
        </div>
        <Tries tries={tries} live={!just} size="lg" justIdx={just ? tries.length - 1 : null} />
        {just && <JustInBar hold={just} />}
      </section>
      <div className="dsp-sides">
        <SideCard label="On Deck" note={deckQ && 'Attempt ' + deckQ.attempt + ' of 3 at ' + curBar + faNote(deckQ)} athlete={deck} stats={deck && sideStats(deck)}>
          {deck && <Tries tries={triesAt(deck.id, cur)} size="sm" />}
        </SideCard>
        <SideCard label="On Hold" note={holdQ && 'Attempt ' + holdQ.attempt + ' of 3 at ' + curBar + faNote(holdQ)} athlete={hold} stats={hold && sideStats(hold)}>
          {hold && <Tries tries={triesAt(hold.id, cur)} size="sm" />}
        </SideCard>
      </div>
      <Standings rows={ranked} units={units} vertical started event={event} max={10} fa={fa} />
    </div>
  );
}

// Not live: show the field (final results, or the start list) large.
function FinalBoard({ event, ranked, units, status, vertical }) {
  const started = status !== 'upcoming';
  return (
    <div className="dsp-main dsp-main-final">
      <div className="dsp-final-banner">{status === 'final' ? 'Final results' : 'Starting soon · Start list'}</div>
      <Standings rows={ranked} units={units} vertical={vertical} started={started} event={event} max={12} />
    </div>
  );
}

// ── Controls (fade out when the mouse is idle) ──────────────────
function useIdle(ms) {
  const [idle, setIdle] = React.useState(false);
  React.useEffect(() => {
    let t;
    const wake = () => { setIdle(false); clearTimeout(t); t = setTimeout(() => setIdle(true), ms); };
    ['mousemove', 'keydown', 'touchstart', 'focusin'].forEach(e => window.addEventListener(e, wake));
    wake();
    return () => { clearTimeout(t); ['mousemove', 'keydown', 'touchstart', 'focusin'].forEach(e => window.removeEventListener(e, wake)); };
  }, [ms]);
  return idle;
}

function DisplayApp() {
  const state = useMeetState();
  const [units, setUnits] = useUnits('imperial');
  const [sel, setSel] = React.useState(readHash);
  const idle = useIdle(3500);
  const [clock, setClock] = React.useState(() => new Date());
  React.useEffect(() => { const t = setInterval(() => setClock(new Date()), 15000); return () => clearInterval(t); }, []);
  React.useEffect(() => { // keep #meet in the address so the screen survives a reload
    writeHash({ meet: state.meet.id });
  }, [state.meet.id]);

  // Follow the live event/flight unless one is pinned in the address.
  const liveEv = state.events.find(e => eventStatus(e) === 'live');
  const event = state.events.find(e => e.id === sel.event) || liveEv || state.events[0];
  const flight = event && (eventFlights(event).find(f => f.id === sel.flight) ||
    eventFlights(event).find(f => flightStatus(f) === 'live') || finalsFlight(event) || event.flights[0]);
  const pick = patch => { const next = Object.assign({}, sel, patch); setSel(next); writeHash(next); };

  const fullscreen = () => {
    const d = document;
    if (d.fullscreenElement) d.exitFullscreen && d.exitFullscreen();
    else d.documentElement.requestFullscreen && d.documentElement.requestFullscreen().catch(() => {});
  };

  if (!event || !flight) return <div className="dsp dsp-empty">No events published yet{state.meet.name && ' for ' + state.meet.name}.</div>;
  const status = flightStatus(flight);
  const eyebrow = flight.type === 'vertical'
    ? (status === 'live' ? 'Live · ' + (flight.fiveAlive ? '5-alive · ' : '') + 'Bar at ' + M.fmtHeight(flight.heights[flight.curHeightIdx], units) : status === 'final' ? 'Final' : 'Upcoming')
    : (status === 'live' ? 'Live · Round ' + (M.horizCurRound(flight) + 1) + ' of ' + flight.rounds : status === 'final' ? 'Final' : 'Upcoming');
  const fullHref = 'live.html#meet=' + state.meet.id;

  return (
    <div className={'dsp pulse-on' + (idle ? ' is-idle' : '')} data-screen-label="Display">
      <header className="dsp-head">
        <div className="dsp-head-id">
          <div className="dsp-meet">{state.meet.name}</div>
          <h1 className="dsp-event">{event.name}{eventFlights(event).length > 1 ? <span className="dsp-flight"> · {flight.name}</span> : null}</h1>
        </div>
        <div className="dsp-head-right">
          <div className={'dsp-status' + (status === 'live' ? ' is-live' : '')}>
            {status === 'live' && <span className="live-dot"></span>}{eyebrow}
          </div>
          <div className="dsp-meta">
            {event.recordM ? 'Meet Record ' + (flight.type === 'vertical' ? M.fmtHeight : M.fmtMark)(event.recordM, units) + ' · ' : ''}
            {clock.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          </div>
        </div>
      </header>

      {flight.type === 'vertical'
        ? <VertDisplay event={event} flight={flight} units={units} lastChange={state.lastChange} />
        : <HorizDisplay event={event} flight={flight} units={units} lastChange={state.lastChange} />}

      <nav className="dsp-controls" aria-label="Display controls">
        <a className="dsp-ctl dsp-ctl-link" href={fullHref} onClick={() => S.openMeet(state.meet.id)}>← Full results</a>
        <label className="dsp-ctl-field">
          <span className="sr-only">Event</span>
          <select value={sel.event || ''} onChange={e => pick({ event: e.target.value || null, flight: null })}>
            <option value="">Follow live event</option>
            {state.events.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </label>
        {eventFlights(event).length > 1 && (
          <label className="dsp-ctl-field">
            <span className="sr-only">Flight</span>
            <select value={sel.flight || ''} onChange={e => pick({ flight: e.target.value || null })}>
              <option value="">Follow live flight</option>
              {eventFlights(event).map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
        )}
        <div className="seg" role="group" aria-label="Units">
          <button type="button" className={units === 'imperial' ? 'on' : ''} aria-pressed={units === 'imperial'} onClick={() => setUnits('imperial')}>ft-in</button>
          <button type="button" className={units === 'metric' ? 'on' : ''} aria-pressed={units === 'metric'} onClick={() => setUnits('metric')}>m</button>
        </div>
        <DirectorLink className="dsp-ctl" />
        <ThemeToggle />
        <button type="button" className="dsp-ctl" onClick={fullscreen}>Full screen</button>
        <a className="dsp-ctl dsp-ctl-link" href="privacy.html">Privacy</a>
      </nav>
    </div>
  );
}

boot({ follow: true }).then(() => createRoot(document.getElementById('root')).render(<DisplayApp />));
