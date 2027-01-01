// follow.jsx: athletes this phone follows on Live results. Only their ids are kept, and only in this browser.
import React from 'react';
import { ls } from './api.js';
import { marks as M } from '../shared/marks.js';
import { readEvent } from '../shared/events.js';
import { eventResults } from '../shared/results.js';
import { eventFlights, finalsFlight, flightStatus, eventStatus, finalistIds } from '../shared/flights.js';
import { horizQueue, ordinal, TeamName } from './shared-ui.jsx';

const KEY = 'fel-follow'; // { [meetId]: [athleteId] }
const MAX_MEETS = 30;     // the oldest drop off, so this never piles up

const everyone = state => state.events.flatMap(event => event.flights.flatMap(f => f.athletes.map(athlete => ({ event, athlete }))));
// The same person in other events: same name and school, and not one in a girls event and one in a boys event.
function sameIds(state, id) {
  const all = everyone(state), me = all.find(x => x.athlete.id === id);
  if (!me) return [];
  if (me.athlete.hidden) return [id];
  const who = readEvent(me.event.name).who;
  return all.filter(({ event, athlete: a }) => {
    const w = readEvent(event.name).who;
    return a.id === id || (!a.hidden && a.name === me.athlete.name && a.team === me.athlete.team && (!w || !who || w === who));
  }).map(x => x.athlete.id);
}

export function useFollow(state) {
  const meetId = state.meet.id;
  const [ids, setIds] = React.useState(() => ls.json(KEY, {})[meetId] || []);
  const groups = []; // one list of athlete ids per followed person
  ids.forEach(id => { if (!groups.some(g => g.includes(id))) { const g = sameIds(state, id); if (g.length) groups.push(g); } });
  const followed = new Set(groups.flat());
  const toggle = id => {
    const next = followed.has(id) ? ids.filter(x => !sameIds(state, id).includes(x)) : ids.concat(id);
    const { [meetId]: _, ...rest } = ls.json(KEY, {});
    const kept = Object.entries(rest).slice(-(MAX_MEETS - 1));
    ls.set(KEY, JSON.stringify(Object.fromEntries(next.length ? [...kept, [meetId, next]] : kept)));
    setIds(next);
  };
  return { groups, has: id => followed.has(id), toggle };
}

// What this athlete does next in one event. -> { text, now }
export function nextFor(event, flight, id, units) {
  const status = flightStatus(flight);
  if (status === 'upcoming') return { text: eventStatus(event) === 'upcoming' ? 'Not started' : flight.name + ' hasn’t started' };
  const vert = flight.type === 'vertical', bar = vert && M.fmtHeight(flight.heights[flight.curHeightIdx], units);
  if (vert && M.isEliminated(flight.heights, flight.attempts[id] || {})) return { text: 'Finished' };
  if (status === 'final') return { text: !flight.finals && event.format === 'final3' && !finalistIds(event) && eventStatus(event) === 'live' ? 'Done for now' : 'Finished' };
  const q = vert ? M.vertQueue(flight) : horizQueue(flight), i = q.findIndex(x => x.athleteId === id);
  if (i < 0) return { text: vert ? 'Done at ' + bar + ', waiting for the next height' : 'Attempts done' };
  const what = vert ? 'attempt ' + q[i].attempt + ' at ' + bar : 'attempt ' + (q[i].round + 1) + ' of ' + flight.rounds;
  if (i === 0) return { text: 'Up now: ' + what, now: true };
  if (i === 1) return { text: 'On deck: ' + what, now: true };
  return { text: 'Up after ' + i + ' others: ' + what };
}

export function FollowStar({ follow, athlete }) {
  const on = follow.has(athlete.id);
  return (
    <button type="button" className={'fw-star' + (on ? ' on' : '')} aria-pressed={on} aria-label={'Follow ' + athlete.name} title={on ? 'Stop following' : 'Follow'} onClick={() => follow.toggle(athlete.id)}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" strokeWidth="1.9" strokeLinejoin="round"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17.1 6.6 20l1.1-6.1L3.2 9.6l6.1-.8z" /></svg>
    </button>
  );
}

export function FollowPanel({ state, follow, units, onOpen }) {
  if (!follow.groups.length) return <p className="fw-hint">Tap the star next to a name to keep that athlete at the top.</p>;
  return (
    <section className="fw" aria-label="Athletes you follow">
      {follow.groups.map(ids => {
        const entries = state.events.flatMap(event => {
          const id = ids.find(x => event.flights.some(f => f.athletes.some(a => a.id === x)));
          if (!id) return [];
          const home = event.flights.find(f => f.athletes.some(a => a.id === id)), fin = finalsFlight(event);
          const flight = fin && fin.athletes.some(a => a.id === id) ? fin : home;
          const row = eventResults(event).flatMap(g => g.rows).find(r => r.athlete.id === id);
          return [{ event, flight, id, row, athlete: home.athletes.find(a => a.id === id), next: nextFor(event, flight, id, units) }];
        });
        const a = entries[0].athlete;
        return (
          <div className="fw-card" key={ids[0]}>
            <div className="fw-top">
              <div><div className="fw-name">{a.name}</div><div className="fw-team"><TeamName team={a.team} /></div></div>
              <FollowStar follow={follow} athlete={a} />
            </div>
            {entries.map(({ event, flight, row, next }) => (
              <button type="button" className="fw-ev" key={event.id} onClick={() => onOpen(event.id, flight.id)}>
                <span className="fw-ev-name">{event.name}</span>
                <span className="fw-ev-best">{row ? (event.kind === 'vertical' ? M.fmtHeight : M.fmtMark)(row.best, units) + ' · ' + ordinal(row.place) + (eventStatus(event) === 'final' ? '' : ' so far') : 'No mark yet'}</span>
                <span className={'fw-next' + (next.now ? ' now' : '')}>{next.text}</span>
              </button>
            ))}
          </div>
        );
      })}
    </section>
  );
}
