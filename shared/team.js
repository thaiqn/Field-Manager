// team.js: a director's own roster: who is on the team, their gender, varsity or JV, and the field events they do.
// Used to read a pasted list, and to work out who goes in which event of a meet.
import { readEvent, gender, eventNames, EVENT_NAMES } from './events.js';
import { MAX_ROWS, guessColumns, person, squash } from './roster.js';
import { shortName, MAX_PER_FLIGHT } from './ops.js';

export const GENDERS = ['Girls', 'Boys'], TEAM_LEVELS = ['Varsity', 'JV'];
export const MAX_TEAM = 500;
export const TEAM_COLUMNS = [['name', 'Name'], ['first', 'First name'], ['last', 'Last name'], ['gender', 'Gender'], ['level', 'Varsity or JV'], ['event', 'Events'], ['bib', 'Bib / league ID']];
const HEADERS = { level: /^(level|squad|team|team ?level|v ?\/ ?jv|varsity ?(\/|or) ?jv|jv ?\/ ?v(arsity)?)$/, team: null };
export const guessTeamColumns = rows => guessColumns(rows, HEADERS, ['name', 'gender', 'level', 'event', 'bib']);

// Same person: the same name and gender, unless both have a bib and the bibs differ.
export const samePerson = (a, b) => squash(a.name) === squash(b.name) && a.gender === b.gender && !(a.bib && b.bib && a.bib !== b.bib);

// Rows -> { athletes, problems: [{ row, text }], noGender, noLevel, dropped: words that aren't field events }.
// Someone listed once per event becomes one athlete. `fill` is used for rows that don't say: { gender, level }.
export function readTeam(table, { header, columns }, { team = [], fill = {} } = {}) {
  const athletes = [], problems = [], dropped = new Set(), rows = table.slice(header ? 1 : 0); let noGender = 0, noLevel = 0, younger = 0;
  if (rows.length > MAX_ROWS) problems.push({ row: MAX_ROWS + 1 + (header ? 1 : 0), text: 'Only the first ' + MAX_ROWS + ' rows were read' });
  rows.slice(0, MAX_ROWS).forEach((r, i) => {
    const row = i + (header ? 2 : 1), get = k => (columns[k] === undefined ? '' : r[columns[k]] || ''), no = text => problems.push({ row, text });
    const name = person(get('name') || [get('first'), get('last')].filter(Boolean).join(' ')), bib = get('bib').replace(/^#\s*/, '');
    if (!name) return no('No name, so this row is left out');
    if (name.length > 60) return no('The name is longer than 60 characters, so this row is left out');
    if (bib.length > 20) return no(name + ': the bib or ID is longer than 20 characters, so this row is left out');
    const found = eventNames(get('event')), inEvent = readEvent(get('event')).level;
    found.rest.forEach(w => dropped.add(w));
    const says = gender(get('gender').toLowerCase()) || (/\b(girls?|women)\b/i.test(get('event')) ? 'Girls' : /\b(boys?|men)\b/i.test(get('event')) ? 'Boys' : '');
    const lv = /^v$/i.test(get('level')) ? 'Varsity' : readEvent(get('level')).level || inEvent;
    if (!says) noGender++;
    if (!lv) noLevel++;
    if (/^Frosh/.test(lv)) younger++;
    const a = { row, name, gender: says || fill.gender || '', level: lv ? (lv === 'Varsity' ? 'Varsity' : 'JV') : fill.level || '', events: found.events, bib };
    if (team.some(x => samePerson(x, a))) return no(name + ' is already on your roster, so this row is left out');
    const twin = athletes.find(x => samePerson(x, a));
    if (!twin) { athletes.push(a); return; }
    twin.events = EVENT_NAMES.filter(e => twin.events.includes(e) || a.events.includes(e));
    twin.bib = twin.bib || bib;
    if (a.level === 'Varsity') twin.level = 'Varsity';
  });
  return { athletes, problems, noGender, noLevel, younger, dropped: [...dropped] };
}

// ── From the roster into a meet ───────────────────────────────
// What this school is called in the meet, so "Milpitas High School" joins the "Milpitas" already there.
const bare = s => squash(s).replace(/ (high school|high|hs)$/, '');
export function teamName(state, school) {
  const used = new Set(state.events.flatMap(e => e.flights.flatMap(f => f.athletes.map(a => a.team))));
  return [...used].find(t => squash(t) === squash(school)) || [...used].find(t => bare(t) === bare(school)) || school.slice(0, 40).trim();
}
// Who on the roster does each event: [{ event, sure, list: [{ athlete, already }] }].
// "JV Girls LJ" takes JV. An event with no level takes varsity when the meet also has a JV one, and everyone when it doesn't.
// sure is false for frosh events, because the roster doesn't say who is a freshman or sophomore.
export function teamFor(state, athletes, team) {
  const all = state.events.map(event => ({ event, is: readEvent(event.name) }));
  return all.map(({ event, is }) => {
    const split = !is.level && all.some(x => x.event !== event && x.is.what === is.what && x.is.who === is.who && x.is.level && x.is.level !== 'Varsity');
    const levels = is.level ? [is.level === 'Varsity' ? 'Varsity' : 'JV'] : split ? ['Varsity'] : TEAM_LEVELS;
    const shown = n => squash(state.meet.initials ? shortName(n) : n);
    const inIt = new Set(event.flights.flatMap(f => f.athletes.map(a => squash(a.name) + '|' + squash(a.team))));
    const list = !is.what ? [] : athletes.filter(a => a.events.includes(is.what) && (!is.who || a.gender === is.who) && levels.includes(a.level))
      .map(athlete => ({ athlete, already: inIt.has(shown(athlete.name) + '|' + squash(team || '—')) }));
    return { event, sure: !/^Frosh/.test(is.level), list };
  });
}
// The chosen athletes as entries for store.importRoster. A flight named JV or Varsity gets its own athletes; otherwise the first flight.
export function teamEntries(picked, team) {
  const size = new Map();
  return picked.map(({ event, athlete }) => {
    const own = event.flights.find(f => readEvent(f.name).level === athlete.level), key = f => event.id + '|' + f;
    let flight = own || event.flights[0], name = '';
    for (let n = event.flights.length + 1, at = flight; ; n++) {
      const k = key(at ? at.id : name), now = size.has(k) ? size.get(k) : at ? at.athletes.length : 0;
      if (now < MAX_PER_FLIGHT) { size.set(k, now + 1); break; }
      at = flight = null; name = 'Flight ' + n;
    }
    return { target: event.id, flight: flight ? { id: flight.id } : { name }, name: athlete.name, team, bib: athlete.bib, seedM: 0 };
  });
}
