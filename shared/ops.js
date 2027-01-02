// ops.js: every allowed change to a meet, with its checks.
// Shared by the server (which decides) and the browser (which previews the same change instantly).
import { marks } from './marks.js';
import { eventStatus } from './flights.js';
import { US_STATES } from './us-states.js';
const { fi, rankHorizontal } = marks;

export class OpError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const bad = (m, s) => { throw new OpError(m, s); };

const text = (v, max, label, required) => {
  if (v == null) v = '';
  if (typeof v !== 'string') bad(label + ' must be text');
  v = v.trim();
  if (required && !v) bad(label + ' is required');
  if (v.length > max) bad(label + ' is too long');
  return v;
};
const num = (v, min, max, label) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) bad(label + ' is out of range');
  return v;
};
const int = (v, min, max, label) => { if (!Number.isInteger(v)) bad(label + ' must be a whole number'); return num(v, min, max, label); };
const isoDate = v => (v == null || v === '' ? null : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : bad('Date is not valid'));
const attemptFormat = v => (v === 'open4' || v === 'final3' ? v : bad('Unknown attempt format'));
const jumpOrder = v => (v === 'five-alive' ? v : 'standard');

// Where a meet belongs, used by the filters on Meet results. Every field is optional.
export const PLACE_FIELDS = ['state', 'section', 'league', 'division', 'city'];
function place(p) {
  const out = {};
  for (const k of PLACE_FIELDS) {
    if (p[k] === undefined) continue; // not sent: leave it as it is
    out[k] = text(p[k], 60, k[0].toUpperCase() + k.slice(1)).replace(/\s+/g, ' ');
  }
  if (out.state && !US_STATES.some(s => s[0] === out.state)) bad('Unknown state');
  return out;
}

// "Anna Lee" -> "A. Lee". Keeps only the first initial and the last name; middle names go too.
const PARTICLES = new Set(['de', 'del', 'della', 'der', 'di', 'da', 'dos', 'du', 'la', 'le', 'van', 'von', 'den', 'ter', 'bin', 'al', 'el', 'st', 'st.']);
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;
export function shortName(name) {
  let n = name.trim().replace(/\s+/g, ' ');
  const [last, first] = n.split(/\s*,\s*/);
  if (first && !SUFFIX.test(first)) n = first + ' ' + last; // "Lee, Anna"
  const parts = n.replace(/,/g, '').split(' ').filter(Boolean);
  if (!parts.length) return '';
  const initial = (Array.from(parts[0].replace(/^[^\p{L}\p{N}]+/u, ''))[0] || '').toUpperCase() + '.';
  let end = parts.length;
  while (end > 2 && SUFFIX.test(parts[end - 1])) end--;
  let i = end - 1;
  while (i > 1 && PARTICLES.has(parts[i - 1].toLowerCase())) i--;
  return i < 1 ? initial : [initial, ...parts.slice(i)].join(' ');
}
const HIDDEN_NAME = 'Athlete hidden';
// Changes that cannot be undone: only the meet's director or a site admin may make them.
export const OWNER_OPS = new Set(['useInitials', 'hideAthlete']);

// 3 + 3 events: attempts 1–3 are on each flight, attempts 4–6 on the event (ev.finals.marks).
const PRELIMS = 3;

export function blankMeet(id, { name, venue, date, dateISO, initials, ...where } = {}) {
  return {
    rev: 1, lastChange: null,
    meet: {
      id, name: text(name, 80, 'Meet name', true), venue: text(venue, 80, 'Venue') || '—',
      date: text(date, 40, 'Date') || 'Date TBD', dateISO: isoDate(dateISO),
      ...place(where), ...(initials === true && { initials: true }),
    },
    events: [],
  };
}

const allIds = s => new Set(s.events.flatMap(e => [e.id, ...e.flights.flatMap(f => [f.id, ...f.athletes.map(a => a.id)])]));
const uniqueId = (s, id) => {
  if (typeof id !== 'string' || !/^[aef]-[a-z0-9-]{4,60}$/.test(id)) bad('Bad id');
  if (allIds(s).has(id)) bad('Duplicate id', 409);
  return id;
};
const event = (s, id) => s.events.find(e => e.id === id) || bad('That event no longer exists', 404);
const flight = (s, a, type) => {
  const f = event(s, a.eid).flights.find(x => x.id === a.fid) || bad('That flight no longer exists', 404);
  if (type && f.type !== type) bad('Wrong kind of event');
  return f;
};
// Everywhere a meet lists this name with this school.
export const sameAthlete = (s, { name, team }) => s.events.flatMap(ev => ev.flights.flatMap(f =>
  f.athletes.filter(x => !x.hidden && x.name === name && x.team === team).map(x => ({ event: ev, flight: f, athlete: x }))));
export const MAX_PER_FLIGHT = 100;
const cleanName = (s, v) => { const n = text(v, 60, 'Name', true); return s.meet.initials ? shortName(n) : n; };
const cleanTeam = v => text(v, 40, 'Team') || '—';
const cleanBib = v => text(v, 20, 'Bib / league ID') || '—';
const athlete = (f, id) => f.athletes.find(a => a.id === id) || bad('That athlete is no longer in this flight', 404);

export function hasFinalsMarks(ev) {
  return !!ev.finals && Object.values(ev.finals.marks).some(a => a.some(Boolean));
}
function prelimsComplete(ev) {
  const all = ev.flights.flatMap(f => f.athletes.map(a => f.marks[a.id] || []));
  return all.length > 0 && all.every(m => m[0] && m[1] && m[2]);
}
function qualifiers(ev) {
  const athletes = [], marksById = {};
  ev.flights.forEach(f => f.athletes.forEach(a => { athletes.push(a); marksById[a.id] = (f.marks[a.id] || []).slice(0, PRELIMS); }));
  return rankHorizontal(athletes, marksById).filter(r => r.best != null && r.place <= ev.finalsSize).map(r => r.athlete.id);
}
// When every flight has finished its prelims, the top finalsSize (ties included) become the Finals.
// Corrections re-pick them until the first finals mark is in; after that the finalists are fixed.
function updateFinals(s) {
  s.events.forEach(ev => {
    if (ev.kind !== 'horizontal' || ev.format !== 'final3' || hasFinalsMarks(ev)) return;
    ev.finals.athleteIds = prelimsComplete(ev) ? qualifiers(ev) : null;
  });
}

function makeFlight(ev, id, name) {
  return ev.kind === 'vertical'
    ? { id, name, type: 'vertical', fiveAlive: ev.vertFormat === 'five-alive', athletes: [], heights: [fi(4, 6), fi(4, 8), fi(4, 10)], curHeightIdx: 0, attempts: {} }
    : { id, name, type: 'horizontal', rounds: ev.format === 'open4' ? 4 : PRELIMS, format: ev.format, athletes: [], marks: {} };
}
function entry(e) {
  if (e == null) return null;
  if (e.t === 'mark') return { t: 'mark', v: num(e.v, 0.01, 120, 'Mark'), ...(e.w != null && { w: Math.round(num(e.w, -20, 20, 'Wind') * 10) / 10 + 0 }) }; // w: wind in m/s, + behind the jumper
  if (e.t === 'foul' || e.t === 'pass') return { t: e.t };
  return bad('Unknown attempt result');
}
function setAttempt(marksById, athleteId, i, e) {
  const arr = marksById[athleteId] || (marksById[athleteId] = []);
  while (arr.length < i) arr.push(null);
  const old = arr[i];
  arr[i] = e;
  return !!old && !!e && (old.t !== e.t || old.v !== e.v); // replaced a different result. Adding the wind later doesn't count
}

// Each op changes `s` in place and returns details used to highlight the change.
const ops = {
  // fid may be '<eventId>-finals': attempts 4–6 go to the event's finals,
  // and corrections to attempts 1–3 go back to the athlete's own flight.
  recordMark(s, a) {
    const ev = event(s, a.eid), e = entry(a.entry);
    const done = { type: 'mark', eid: a.eid, fid: a.fid, athleteId: a.athleteId, round: a.round };
    if (a.fid === ev.id + '-finals') {
      if (ev.format !== 'final3' || !ev.finals.athleteIds || !ev.finals.athleteIds.includes(a.athleteId)) bad('That athlete is not in the Finals', 409);
      int(a.round, 0, 5, 'Attempt');
      if (a.round >= PRELIMS) return { ...done, corrected: setAttempt(ev.finals.marks, a.athleteId, a.round - PRELIMS, e) };
      const own = ev.flights.find(f => f.athletes.some(x => x.id === a.athleteId)) || bad('That athlete is no longer in this event', 404);
      return { ...done, corrected: setAttempt(own.marks, a.athleteId, a.round, e) };
    }
    const f = flight(s, a, 'horizontal'); athlete(f, a.athleteId);
    return { ...done, corrected: setAttempt(f.marks, a.athleteId, int(a.round, 0, f.rounds - 1, 'Attempt'), e) };
  },
  // `prev` is what the official saw. If someone else scored the same jump first, refuse instead of doubling it.
  setBarAttempt(s, a) {
    const f = flight(s, a, 'vertical'); athlete(f, a.athleteId);
    int(a.heightIdx, 0, f.heights.length - 1, 'Height');
    if (typeof a.next !== 'string' || !/^(|P|X{1,3}|X{0,2}O)$/.test(a.next)) bad('Unknown attempt result');
    const rec = f.attempts[a.athleteId] || (f.attempts[a.athleteId] = {});
    if ((rec[a.heightIdx] || '') !== a.prev) bad('Another official already changed this attempt', 409);
    if (a.next) rec[a.heightIdx] = a.next; else delete rec[a.heightIdx];
    return { type: 'vert', eid: a.eid, fid: a.fid, athleteId: a.athleteId, heightIdx: a.heightIdx, corrected: a.heightIdx !== f.curHeightIdx || !a.next.startsWith(a.prev) };
  },
  setBar(s, a) {
    const f = flight(s, a, 'vertical');
    f.curHeightIdx = int(a.heightIdx, 0, f.heights.length - 1, 'Height');
    return { type: 'bar', eid: a.eid, fid: a.fid };
  },
  addHeight(s, a) {
    const f = flight(s, a, 'vertical');
    num(a.meters, 0.1, 10, 'Height');
    if (f.heights.length >= 40) bad('Too many heights');
    if (a.meters <= f.heights[f.heights.length - 1]) bad('Another official already raised the bar', 409);
    f.heights.push(a.meters);
    return { type: 'bar', eid: a.eid, fid: a.fid };
  },
  updateMeet(s, a) {
    Object.assign(s.meet, {
      name: text(a.name, 80, 'Meet name', true), venue: text(a.venue, 80, 'Venue'),
      date: text(a.date, 40, 'Date'), dateISO: isoDate(a.dateISO), ...place(a),
    });
    return { type: 'meet' };
  },
  // Keeps only the short form of every name, now and for athletes added later. There is no way back.
  useInitials(s) {
    s.meet.initials = true;
    s.events.forEach(ev => ev.flights.forEach(f => f.athletes.forEach(a => { if (!a.hidden) a.name = shortName(a.name); })));
    return { type: 'meet' };
  },
  // Erases who the athlete is but keeps their school and marks, so places stay right.
  hideAthlete(s, a) {
    Object.assign(athlete(flight(s, a), a.athleteId), { name: HIDDEN_NAME, bib: '—', hidden: true });
    return { type: 'setup' };
  },
  // School colours on results. `hex` colours the name, or null goes back to the default.
  // `hex2` is an optional second colour; when a page doesn't send it, it stays as it is.
  setTeamColor(s, a) {
    const team = text(a.team, 40, 'School', true);
    for (const c of [a.hex, a.hex2]) if (c != null && !/^#[0-9a-f]{6}$/i.test(c)) bad('Unknown color');
    const colors = new Map(Object.entries(s.meet.teamColors || {})), second = new Map(Object.entries(s.meet.teamColors2 || {}));
    if (a.hex) colors.set(team, a.hex); else colors.delete(team);
    if (a.hex2) second.set(team, a.hex2); else if (a.hex2 === null) second.delete(team);
    if (!a.hex || (second.get(team) || '').toLowerCase() === a.hex.toLowerCase()) second.delete(team);
    if (colors.size > 200) bad('Too many school colors');
    s.meet.teamColors = Object.fromEntries(colors);
    s.meet.teamColors2 = Object.fromEntries(second);
    return { type: 'meet' };
  },
  // Points for 1st, 2nd and so on, for the Team points table. An empty list turns it off.
  setScoring(s, a) {
    if (!Array.isArray(a.places) || a.places.length > 16) bad('Use up to 16 scoring places');
    a.places.forEach((p, i) => { num(p, 0, 100, 'Points'); if (i && p > a.places[i - 1]) bad('Points can’t go up for a lower place'); });
    if (a.places.length && !a.places[0]) bad('First place needs points');
    if (a.places.length) s.meet.scoring = a.places.map(p => Math.round(p * 10) / 10); else delete s.meet.scoring;
    return { type: 'meet' };
  },
  addEvent(s, a) {
    if (s.events.length >= 60) bad('Too many events');
    const kind = a.kind === 'vertical' || a.kind === 'horizontal' ? a.kind : bad('Unknown event kind');
    const ev = { id: uniqueId(s, a.id), name: text(a.name, 60, 'Event name', true), kind, recordM: null, flights: [] };
    if (kind === 'horizontal') Object.assign(ev, { format: attemptFormat(a.format), finalsSize: 9, finals: { athleteIds: null, marks: {} } });
    else ev.vertFormat = jumpOrder(a.format);
    ev.flights.push(makeFlight(ev, uniqueId(s, a.flightId), text(a.flightName, 30, 'Flight name') || (kind === 'vertical' ? 'Varsity' : 'Flight 1')));
    s.events.push(ev);
    return { type: 'setup' };
  },
  addFlight(s, a) {
    const ev = event(s, a.eid);
    if (ev.flights.length >= 30) bad('Too many flights');
    if (ev.kind === 'horizontal' && hasFinalsMarks(ev)) bad('Finals have started, so flights cannot be added', 409);
    ev.flights.push(makeFlight(ev, uniqueId(s, a.id), text(a.name, 30, 'Flight name', true)));
    return { type: 'setup' };
  },
  // 'final3' (3 per flight, then finals) or 'open4' (4 attempts, no finals) for the whole event.
  setEventFormat(s, a) {
    const ev = event(s, a.eid);
    if (ev.kind !== 'horizontal') bad('Wrong kind of event');
    if (hasFinalsMarks(ev)) bad('Finals have started, so the format is locked', 409);
    ev.format = attemptFormat(a.format);
    ev.finals = { athleteIds: null, marks: {} };
    ev.flights.forEach(f => {
      f.format = ev.format; f.rounds = ev.format === 'open4' ? 4 : PRELIMS;
      Object.values(f.marks).forEach(m => { if (m.length > f.rounds) m.length = f.rounds; });
    });
    return { type: 'setup' };
  },
  setVertFormat(s, a) {
    const ev = event(s, a.eid);
    if (ev.kind !== 'vertical') bad('Wrong kind of event');
    ev.vertFormat = jumpOrder(a.format);
    ev.flights.forEach(f => { f.fiveAlive = ev.vertFormat === 'five-alive'; });
    return { type: 'setup' };
  },
  setFinalsSize(s, a) {
    const ev = event(s, a.eid);
    if (ev.kind !== 'horizontal') bad('Wrong kind of event');
    if (hasFinalsMarks(ev)) bad('Finals have started, so the number is locked', 409);
    ev.finalsSize = int(a.size, 1, 50, 'Number of finalists');
    return { type: 'setup' };
  },
  addAthlete(s, a) {
    const f = flight(s, a);
    if (f.athletes.length >= MAX_PER_FLIGHT) bad('This flight is full');
    f.athletes.push({ id: uniqueId(s, a.id), name: cleanName(s, a.name), team: cleanTeam(a.team), bib: cleanBib(a.bib), seedM: num(a.seedM, 0, 120, 'Seed') });
    return { type: 'setup' };
  },
  // Several at once, for a roster import. All of them are added or none are.
  addAthletes(s, a) {
    if (!Array.isArray(a.list) || !a.list.length || a.list.length > 200) bad('Add between 1 and 200 athletes at a time');
    a.list.forEach(x => ops.addAthlete(s, x || {}));
    return { type: 'setup' };
  },
  // Fixes an athlete's details. Marks stay, because they belong to the athlete's id. A field that isn't sent stays as it is.
  // everywhere: also fix the name, school and bib wherever else this meet lists the same name and school.
  editAthlete(s, a) {
    const f = flight(s, a), who = athlete(f, a.athleteId), was = { name: who.name, team: who.team };
    if (who.hidden && (a.name !== undefined || a.bib !== undefined)) bad('This athlete’s name was hidden and can’t be added back', 409);
    const next = {
      ...(a.name !== undefined && { name: cleanName(s, a.name) }),
      ...(a.team !== undefined && { team: cleanTeam(a.team) }),
      ...(a.bib !== undefined && { bib: cleanBib(a.bib) }),
    };
    if (a.everywhere === true && !who.hidden) sameAthlete(s, was).forEach(x => Object.assign(x.athlete, next));
    Object.assign(who, next, a.seedM !== undefined && { seedM: num(a.seedM, 0, 120, 'Seed') });
    return { type: 'setup' };
  },
  removeAthlete(s, a) {
    const ev = event(s, a.eid), f = flight(s, a); athlete(f, a.athleteId);
    f.athletes = f.athletes.filter(x => x.id !== a.athleteId);
    if (f.marks) delete f.marks[a.athleteId];
    if (f.attempts) delete f.attempts[a.athleteId];
    if (ev.finals) {
      delete ev.finals.marks[a.athleteId];
      if (ev.finals.athleteIds) ev.finals.athleteIds = ev.finals.athleteIds.filter(id => id !== a.athleteId);
    }
    return { type: 'setup' };
  },
};

// Returns a new state; the one passed in is never touched, so a refused change leaves nothing half-done.
export function applyOp(state, op, ts) {
  if (!op || !Object.hasOwn(ops, op.name)) bad('Unknown change');
  const s = JSON.parse(JSON.stringify(state));
  const change = ops[op.name](s, op.args || {});
  updateFinals(s);
  s.rev = (state.rev || 0) + 1;
  s.lastChange = { ...change, ts, rev: s.rev };
  return s;
}

// A new meet made from an old one: the same events, flights, formats and settings, with no marks.
// Athletes come along only when asked. Hidden ones never do.
export function copyMeet(state, from, rosters) {
  const s = JSON.parse(JSON.stringify(state)), src = from.meet, id = s.meet.id; let n = 0;
  for (const k of ['teamColors', 'teamColors2', 'scoring']) if (src[k]) s.meet[k] = JSON.parse(JSON.stringify(src[k]));
  if (rosters && src.initials) s.meet.initials = true; // the full names are gone, so the copy can't show them
  s.events = from.events.map(old => {
    const ev = { id: `e-${id}-c${n++}`, name: old.name, kind: old.kind, recordM: old.recordM || null, flights: [] };
    if (ev.kind === 'horizontal') Object.assign(ev, { format: old.format, finalsSize: old.finalsSize, finals: { athleteIds: null, marks: {} } });
    else ev.vertFormat = jumpOrder(old.vertFormat);
    ev.flights = old.flights.map(f => ({
      ...makeFlight(ev, `f-${id}-c${n++}`, f.name),
      ...(f.type === 'vertical' && { heights: f.heights.slice() }),
      athletes: !rosters ? [] : f.athletes.filter(a => !a.hidden).map(a => ({ id: `a-${id}-c${n++}`, name: s.meet.initials && !src.initials ? shortName(a.name) : a.name, team: a.team, bib: a.bib, seedM: a.seedM })),
    }));
    return ev;
  });
  return s;
}

// What lists of meets need: no athletes or marks.
export function summarize(s) {
  const teams = {};
  s.events.forEach(e => e.flights.forEach(f => f.athletes.forEach(a => { if (a.team !== '—') teams[a.team] = (teams[a.team] || 0) + 1; })));
  return {
    summary: true, meet: s.meet, teams: Object.entries(teams),
    events: s.events.map(e => ({ id: e.id, name: e.name, status: eventStatus(e) })),
    athletes: s.events.reduce((n, e) => n + e.flights.reduce((k, f) => k + f.athletes.filter(a => !a.hidden).length, 0), 0),
  };
}
