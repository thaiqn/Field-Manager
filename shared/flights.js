// flights.js: what state each flight and event is in, and the Finals flight built from the event.
import { marks as M } from './marks.js';

// ── Status helpers ──────────────────────────────────────────────
export function flightStatus(flight) {
  const started = M.flightStarted(flight);
  if (!started) return 'upcoming';
  if (flight.type === 'vertical') {
    return M.vertNextUp(flight) ? 'live' : 'final';
  }
  return M.horizNextUp(flight) ? 'live' : 'final';
}
// ── 3+3 finals: the Finals flight is assembled from the event ────
// Prelim flights hold attempts 1–3; ev.finals.marks hold attempts 4–6 for the qualifiers.
export function finalsFlight(ev) {
  if (!ev || ev.kind === 'vertical' || ev.format !== 'final3' || !ev.finals || !ev.finals.athleteIds) return null;
  const athletes = [], marks = {};
  ev.finals.athleteIds.forEach(id => {
    for (const f of ev.flights) {
      const a = f.athletes.find(x => x.id === id);
      if (a) {
        athletes.push(Object.assign({}, a, { flightName: f.name }));
        const pre = (f.marks[id] || []).slice(0, 3);
        while (pre.length < 3) pre.push(null);
        marks[id] = pre.concat(ev.finals.marks[id] || []);
        break;
      }
    }
  });
  return { id: ev.id + '-finals', name: 'Finals', type: 'horizontal', finals: true, rounds: 6, format: 'final3', athletes, marks };
}
// Every flight to show for an event, Finals last once it exists.
export function eventFlights(ev) { const f = finalsFlight(ev); return f ? ev.flights.concat([f]) : ev.flights; }
export function finalistIds(ev) { return (ev && ev.format === 'final3' && ev.finals && ev.finals.athleteIds) || null; }

export function eventStatus(ev) {
  if (ev.status) return ev.status; // from a meet list, where the server has worked it out
  const st = eventFlights(ev).map(flightStatus);
  if (st.some(s => s === 'live')) return 'live';
  if (st.length && st.every(s => s === 'final')) return 'final';
  return 'upcoming';
}
