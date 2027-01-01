// print-app.jsx: results on a plain page to print, post or save as a PDF. Address: print.html#meet=ID
import React from 'react';
import { createRoot } from 'react-dom/client';
import { store as S, boot } from './store.js';
import { marks as M } from '../shared/marks.js';
import { eventResults, pointsFor, teamPoints, fmtPoints, hasTried } from '../shared/results.js';
import { eventStatus } from '../shared/flights.js';
import { hasWind } from '../shared/events.js';
import { useMeetState, useUnits, SegUnits } from './shared-ui.jsx';

const dash = v => (v && v !== '—' ? v : '');
function attempt(e, units) {
  if (!e) return '–';
  if (e.t !== 'mark') return e.t === 'foul' ? 'X' : 'P';
  return M.fmtMark(e.v, units) + (e.w != null ? ` (${M.fmtWind(e.w)})` : '');
}
const series = (r, units) => (r.heights
  ? r.heights.map((h, i) => (r.attempts[i] ? M.fmtHeight(h, units) + ' ' + r.attempts[i] : '')).filter(Boolean)
  : r.attempts.map(e => attempt(e, units))).join(r.heights ? ',  ' : '   ');

function EventTable({ event, group, units, attempts, scoring }) {
  const vert = event.kind === 'vertical', wind = hasWind(event) && group.rows.some(r => r.wind != null);
  const pts = scoring ? pointsFor(group.rows, scoring) : {}, done = eventStatus(event) === 'final';
  const cols = 4 + (wind ? 1 : 0) + (scoring ? 1 : 0);
  // Listed for a started event: who tried with no mark counts as NM, and anyone who never took an attempt is left off.
  const noMark = group.noMark.filter(hasTried);
  const row = (r, place) => (
    <tbody key={r.athlete.id}>
      <tr>
        <td className="pr-n">{place}</td><td><strong>{r.athlete.name}</strong></td><td>{dash(r.athlete.team)}</td>
        <td className="pr-r"><strong>{r.best == null ? (vert ? 'NH' : 'NM') : (vert ? M.fmtHeight : M.fmtMark)(r.best, units)}</strong></td>
        {wind && <td className="pr-r">{r.best != null && r.wind != null ? M.fmtWind(r.wind) + (r.aided ? ' w' : '') : ''}</td>}
        {scoring && <td className="pr-r">{pts[r.athlete.id] ? fmtPoints(pts[r.athlete.id]) : ''}</td>}
      </tr>
      {attempts && <tr className="pr-att"><td></td><td colSpan={cols - 1}>{series(r, units)}</td></tr>}
    </tbody>
  );
  return (
    <section className="pr-event">
      <table>
        <caption>{group.name}{!done && <span>Results so far</span>}{event.recordM ? <small>Meet record {(vert ? M.fmtHeight : M.fmtMark)(event.recordM, units)}</small> : null}</caption>
        <thead><tr><th className="pr-n">Place</th><th>Athlete</th><th>School</th><th className="pr-r">{vert ? 'Height' : 'Mark'}</th>{wind && <th className="pr-r">Wind</th>}{scoring && <th className="pr-r">Points</th>}</tr></thead>
        {group.rows.map(r => row(r, r.place))}
        {noMark.map(r => row(r, ''))}
      </table>
      {wind && group.rows.some(r => r.aided) && <p>w = wind-aided, more than 2.0 m/s. Counts for places, not as a record.</p>}
    </section>
  );
}

function PrintPage() {
  const state = useMeetState(), { meet } = state;
  const [units, setUnits] = useUnits('imperial');
  const [attempts, setAttempts] = React.useState(true);
  const [only, setOnly] = React.useState('');
  React.useEffect(() => { document.title = (meet.name || 'Meet') + ' results'; }, [meet.name]); // also the PDF's file name
  const asked = new URLSearchParams(location.hash.slice(1)).get('meet');
  if (!meet.id || (asked && asked !== meet.id) || S.status().gone) return <p className="empty-note">That meet no longer exists. <a href="results.html">All meets</a></p>;
  const scoring = meet.scoring, groups = state.events.flatMap(event => eventResults(event).map(group => ({ event, group }))).filter(x => !only || x.event.id === only);
  const shown = groups.filter(x => x.group.started), waiting = groups.filter(x => !x.group.started);
  return (
    <React.Fragment>
      <div className="page-bar pr-bar"><a className="back-link" href={'live.html#meet=' + meet.id}>← Live results</a><button type="button" className="btn btn-primary btn-sm" disabled={!shown.length} onClick={() => window.print()}>Print or save as PDF</button></div>
      <div className="pr-opts">
        <SegUnits units={units} onChange={setUnits} light />
        <label>Events <select value={only} onChange={e => setOnly(e.target.value)}><option value="">All events</option>{state.events.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
        <label><input type="checkbox" checked={attempts} onChange={e => setAttempts(e.target.checked)} /> Show every attempt</label>
      </div>
      <article className="pr-paper">
        <header><h1>{meet.name}</h1><p>{[dash(meet.venue), meet.date, 'Field event results'].filter(Boolean).join('  |  ')}</p></header>
        {scoring && !only && shown.length > 0 && (
          <section className="pr-teams">
            <h2>Team points, field events only</h2>
            <div>{teamPoints(state).filter(t => t.teams.length).map(t => (
              <table key={t.name}><caption>{t.name}{t.done < t.total && <span>{t.done} of {t.total} events finished</span>}</caption>
                <tbody>{t.teams.map(x => <tr key={x.team}><td className="pr-n">{x.place}</td><td>{x.team}</td><td className="pr-r"><strong>{fmtPoints(x.points)}</strong></td></tr>)}</tbody></table>
            ))}</div>
          </section>
        )}
        {shown.map(({ event, group }) => <EventTable key={event.id + group.name} {...{ event, group, units, attempts, scoring }} />)}
        {!shown.length && <p>No marks yet.</p>}
        {shown.length > 0 && waiting.length > 0 && <p>Not started: {waiting.map(x => x.group.name).join(', ')}.</p>}
        <footer>{location.host} · {attempts && 'X foul or miss, O clear, P pass. '}As of {new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</footer>
      </article>
    </React.Fragment>
  );
}
boot({ follow: true }).then(() => createRoot(document.getElementById('root')).render(<PrintPage />));
