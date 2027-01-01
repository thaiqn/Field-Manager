// spectator-app.jsx — read-only live results view (direction A + C hero).
import React from 'react';
import { createRoot } from 'react-dom/client';
import { store as S, boot } from './store.js';
import {
  useMeetState, useUnits, AppTop, SegUnits, Chips,
  OfficialsDialog, AutoNote, SiteFooter, HorizBoard, VertBoard, flightStatus, eventStatus, combineFlights, canCombine, eventFlights, finalsFlight,
} from './shared-ui.jsx';


// Live Results needs a meet (#meet=<id>). Without one, go to the Meet Results list.
function SpectatorRoot() {
  const state = useMeetState();
  const want = new URLSearchParams(location.hash.slice(1)).get('meet');
  const known = want && state.meet.id === want && !S.status().gone;
  React.useEffect(() => { if (!known) location.replace('results.html'); }, [known]);
  if (!known) return <p className="empty-note">Opening the meet list… <a href="results.html">Meet results</a></p>;
  return <SpectatorApp />;
}

function SpectatorApp() {
  const state = useMeetState();
  const [units, setUnits] = useUnits('imperial');
  const [officials, setOfficials] = React.useState(false);

  const [eventId, setEventId] = React.useState(() => {
    // an event named in the address (e.g. from Scoring's Live view) wins
    try {
      const want = new URLSearchParams(location.hash.slice(1)).get('event');
      if (want && state.events.some(e => e.id === want)) return want;
    } catch (e) {}
    // otherwise open on a live event if there is one
    const live = state.events.find(e => eventStatus(e) === 'live');
    return (live || state.events[0]) && (live || state.events[0]).id;
  });
  const event = state.events.find(e => e.id === eventId) || state.events[0];
  const [flightId, setFlightId] = React.useState(() => {
    try { return new URLSearchParams(location.hash.slice(1)).get('flight'); } catch (e) { return null; }
  });
  const COMBINED = '__combined';
  const showCombined = event && flightId === COMBINED && canCombine(event);
  const flight = event && (showCombined ? combineFlights(event) :
    eventFlights(event).find(f => f.id === flightId) ||
    eventFlights(event).find(f => flightStatus(f) === 'live') ||
    finalsFlight(event) ||   // finished 3+3 event: open on the final results
    event.flights[0]);
  // Sort + school filter stay put while switching events and flights.
  const [view, setView] = React.useState({ sort: 'placement', hidden: [] });

  const firstEvent = React.useRef(eventId);
  React.useEffect(() => { if (eventId !== firstEvent.current) { firstEvent.current = eventId; setFlightId(null); } }, [eventId]);


  // tick so the "just-changed" pulse window expires naturally
  const [, force] = React.useReducer(x => x + 1, 0);
  React.useEffect(() => {
    if (!state.lastChange) return;
    const t = setTimeout(force, 4200);
    return () => clearTimeout(t);
  }, [state.rev]);

  if (!event || !flight) return <div className="app-shell"><a className="ml-back" href="results.html">← All meets</a><div className="empty-note">No events published yet{state.meet.name && ' for ' + state.meet.name}.</div><SiteFooter /></div>;
  const anyLive = state.events.some(e => eventStatus(e) === 'live');

  return (
    <div className={'pulse-on'} data-screen-label="Spectator view">
      <AppTop kicker={anyLive ? 'Live results' : 'Results'} live={anyLive} meet={state.meet}>
        <SegUnits units={units} onChange={setUnits} />
        <button type="button" className="btn-officials" aria-haspopup="dialog" onClick={() => setOfficials(true)}>
          <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" /></svg>
          Officials
        </button>
        <a
          className="btn-display" target="_blank" rel="noopener" onClick={() => S.openMeet(state.meet.id)}
          href={'display.html#meet=' + state.meet.id + '&event=' + event.id + (flight && !flight.combined ? '&flight=' + flight.id : '')}
          title="Open the scoreboard-only Display view in a new tab (for a big screen)"
        >
          <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="4" width="19" height="13" rx="1.5"/><path d="M8 21h8M12 17v4"/></svg>
          Display<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </AppTop>
      <div className="app-shell">
        <a className="ml-back" href="results.html">← All meets</a>
        <Chips
          items={state.events.map(e => ({ id: e.id, label: e.name, status: eventStatus(e) }))}
          value={event.id} onChange={setEventId}
        />
        {eventFlights(event).length > 1 && (
          <Chips
            items={eventFlights(event).map(f => ({ id: f.id, label: f.name, status: flightStatus(f) }))
              .concat(canCombine(event) ? [{ id: COMBINED, label: 'Combined', status: null }] : [])}
            value={showCombined ? COMBINED : flight.id} onChange={setFlightId}
          />
        )}

        {flight.type === 'horizontal' ? (
          <HorizBoard event={event} flight={flight} units={units} showHero lastChange={state.lastChange} view={view} onView={setView} />
        ) : (
          <VertBoard event={event} flight={flight} units={units} showHero lastChange={state.lastChange} view={view} onView={setView} />
        )}

        <AutoNote />
        <SiteFooter />
      </div>

      {officials && (
        <OfficialsDialog
          meet={state.meet} onClose={() => setOfficials(false)}
          href={'scoring.html#meet=' + state.meet.id + '&event=' + event.id + (flight && !flight.combined ? '&flight=' + flight.id : '')}
        />
      )}
    </div>
  );
}

boot({ follow: true }).then(() => createRoot(document.getElementById('root')).render(<SpectatorRoot />));
