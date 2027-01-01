// results.js: final places for an event, and team points for the meet. Used by Team points, Print results and the live page.
import { marks as M } from './marks.js';
import { finalsFlight, eventStatus } from './flights.js';
import { readEvent } from './events.js';

// Common scoring tables. A director can also type their own.
export const SCORING = [
  { id: 'dual', label: 'Dual meet, 3 places', places: [5, 3, 1] },
  { id: 'six', label: 'Invitational, 6 places', places: [10, 8, 6, 4, 2, 1] },
  { id: 'eight', label: 'Invitational, 8 places', places: [10, 8, 6, 5, 4, 3, 2, 1] },
];

// -> [{ level, name, rows: [{ athlete, place, best, wind, aided, attempts, flight }], noMark: [row] }]
// Distance events are one field across flights, finals included. Bar events are split only when a flight's name is a level, like JV.
export function eventResults(ev) {
  const who = readEvent(ev.name);
  if (ev.kind === 'horizontal') {
    const fin = finalsFlight(ev), athletes = [], marks = {}, flightOf = {};
    ev.flights.forEach(f => f.athletes.forEach(a => { athletes.push(a); marks[a.id] = (fin && fin.marks[a.id]) || f.marks[a.id] || []; flightOf[a.id] = f.name; }));
    return [group(who.level, ev.name, M.rankHorizontal(athletes, marks).map(r => ({ ...r, attempts: marks[r.athlete.id], flight: flightOf[r.athlete.id] })))];
  }
  const levels = new Map();
  ev.flights.forEach(f => { const l = readEvent(f.name).level; if (!levels.has(l)) levels.set(l, []); levels.get(l).push(f); });
  return [...levels].map(([level, flights]) => {
    const rows = flights.flatMap(f => M.rankVertical(f.athletes, f.heights, f.attempts).map(r => ({ ...r, attempts: f.attempts[r.athlete.id] || {}, heights: f.heights, flight: f.name })));
    if (flights.length > 1) { // flights can use different bars, so compare the heights themselves
      const cmp = (x, y) => ((y.best || 0) - (x.best || 0)) || (x.missesAtBest - y.missesAtBest) || (x.totalMisses - y.totalMisses);
      rows.sort(cmp).forEach((r, i) => { r.place = i && cmp(rows[i - 1], r) === 0 ? rows[i - 1].place : i + 1; });
    }
    return group(level || who.level, ev.name + (levels.size > 1 && level ? ', ' + level : ''), rows);
  });
}
const tried = r => (Array.isArray(r.attempts) ? r.attempts.some(Boolean) : Object.values(r.attempts).some(Boolean));
const group = (level, name, rows) => ({ level: level === 'Varsity' ? '' : level, name, rows: rows.filter(r => r.best != null), noMark: rows.filter(r => r.best == null), started: rows.some(tried) });
export const hasTried = tried;

// Points for each row's athlete id. Athletes who tie share the points for the places they cover.
export function pointsFor(rows, places) {
  const out = {};
  for (let i = 0; i < rows.length;) {
    let j = i; while (j < rows.length && rows[j].place === rows[i].place) j++;
    const each = places.slice(i, j).reduce((a, b) => a + b, 0) / (j - i);
    for (; i < j; i++) if (each) out[rows[i].athlete.id] = each;
  }
  return out;
}
export const fmtPoints = n => String(Math.round(n * 100) / 100).replace(/^0?(\d*)\.5$/, '$1½');

// Girls and boys score separately, and so do levels such as JV.
// -> [{ name, done, going, teams: [{ team, points, place, by: [{ event, points }] }] }]
export function teamPoints(state) {
  const places = state.meet.scoring || [], tables = new Map();
  state.events.forEach(ev => eventResults(ev).forEach(g => {
    const name = [readEvent(ev.name).who || 'Mixed', g.level].filter(Boolean).join(' ');
    if (!tables.has(name)) tables.set(name, { name, done: 0, going: 0, total: 0, teams: new Map() });
    const t = tables.get(name); t.total++;
    if (!g.started) return;
    if (eventStatus(ev) === 'final') t.done++; else t.going++;
    const pts = pointsFor(g.rows, places);
    g.rows.forEach(({ athlete: a }) => {
      if (a.team === '—') return;
      if (!t.teams.has(a.team)) t.teams.set(a.team, { team: a.team, points: 0, by: [] });
      if (!pts[a.id]) return;
      const row = t.teams.get(a.team), had = row.by.find(x => x.event === g.name);
      row.points += pts[a.id];
      if (had) had.points += pts[a.id]; else row.by.push({ event: g.name, points: pts[a.id] });
    });
  }));
  return [...tables.values()].map(t => {
    const teams = [...t.teams.values()].sort((a, b) => b.points - a.points || a.team.localeCompare(b.team));
    teams.forEach((x, i) => { x.place = i && Math.abs(teams[i - 1].points - x.points) < 1e-9 ? teams[i - 1].place : i + 1; });
    return { ...t, teams };
  });
}
