// roster.js: turns a pasted or uploaded entry list into athletes ready to add to a meet.
// Nothing here changes a meet. The page shows the result for review first.
import { marks } from './marks.js';
import { shortName, MAX_PER_FLIGHT } from './ops.js';

export const MAX_ROWS = 2000;
export const COLUMNS = [
  ['name', 'Name'], ['first', 'First name'], ['last', 'Last name'], ['team', 'School'], ['event', 'Event'],
  ['gender', 'Gender'], ['flight', 'Flight'], ['seed', 'Seed mark'], ['bib', 'Bib / league ID'],
];

// ── Rows and columns ──────────────────────────────────────────
// Reads tabs (copied from a spreadsheet), commas or semicolons. A cell may be quoted only from its first character,
// so a mark like 16' 4.75" is kept as typed.
export function parseTable(source) {
  const src = String(source).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const first = src.split('\n').find(l => l.trim()) || '';
  const count = ch => first.replace(/"[^"]*"/g, '').split(ch).length;
  const sep = first.includes('\t') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows = []; let row = [], cell = '', quoted = false, start = true;
  const endCell = () => { row.push(cell.replace(/\s+/g, ' ').trim()); cell = ''; start = true; };
  const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && start) { quoted = true; start = false; } else if (c === sep) endCell();
    else if (c === '\n') endRow();
    else { cell += c; if (c !== ' ') start = false; }
  }
  endRow();
  return rows;
}

const HEADERS = {
  first: /^(first|first ?name|given ?name|fname)$/, last: /^(last|last ?name|surname|family ?name|lname)$/,
  name: /^(name|athlete|athletes?'?s? ?name|full ?name|competitor|student|student ?name)$/,
  team: /^(team|school|team ?name|school ?name|club|team ?\/ ?school|school ?\/ ?team|affiliation)$/,
  event: /^(event|events|event ?name|discipline)$/, gender: /^(gender|sex|division ?gender|m ?\/ ?f|g ?\/ ?b|b ?\/ ?g)$/,
  flight: /^(flight|flight ?(#|no\.?|number)|heat)$/,
  seed: /^(seed|seed ?mark|seed ?marks|entry ?mark|mark|best|pr|pb|sb|season ?best)( ?\(.*\))?$/,
  bib: /^(bib|bib ?(#|no\.?|number)|number|no\.?|#|league ?id ?#?|id|bib ?#? ?\/ ?league ?id ?#?)$/,
};
// Which column holds what: { name: 0, team: 1, … }. Without a heading row, assumes name, school, event, seed, bib.
export function guessColumns(rows) {
  const columns = {};
  (rows[0] || []).forEach((h, i) => {
    const k = Object.keys(HEADERS).find(x => columns[x] === undefined && HEADERS[x].test(h.toLowerCase().trim()));
    if (k) columns[k] = i;
  });
  const who = columns.name !== undefined || columns.first !== undefined || columns.last !== undefined;
  if (who && Object.keys(columns).length >= Math.min(2, rows[0].length)) return { header: true, columns };
  const wide = Math.max(0, ...rows.slice(0, 20).map(r => r.length));
  return { header: false, columns: Object.fromEntries(['name', 'team', 'event', 'seed', 'bib'].slice(0, wide).map((k, i) => [k, i])) };
}

// ── Seed marks ────────────────────────────────────────────────
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const feet = (ft, inch) => (inch < 12 && ft * 12 + inch <= 120 / 0.0254 ? marks.fi(ft, inch) : null);
// -> { m: meters } with 0 for no seed, plus `note` when it is worth a look or couldn't be read.
export function parseSeed(source) {
  const t = String(source ?? '').trim().replace(/[’‘′`]/g, "'").replace(/[“”″]|''/g, '"').replace(/[–—]/g, '-').replace(/,(?=\d{1,2}\s*m?$)/, '.');
  if (!t || /^(nt|nm|nh|nd|ns|n\/a|none|-+|0|0-0?0(\.0+)?)$/i.test(t)) return { m: 0 };
  const unread = { m: 0, note: 'Couldn’t read the seed “' + t + '”, so it is left blank' };
  const ok = (m, note) => (m == null || !(m > 0 && m <= 120) ? unread : { m: +m.toFixed(4), ...(note && { note }) });
  let r;
  if ((r = /^(\d{1,3}(?:\.\d+)?)\s*(?:m|meters?|metres?)$/i.exec(t))) return ok(+r[1]);
  // 16-04.75, 16' 4.75", 16ft 4in, 16-4 3/4, 42'
  r = /^(\d{1,3})\s*(?:-|'|ft\.?|feet)\s*-?\s*(?:(\d{1,2}(?:\.\d+)?)(?:\s+([123])\/([24]))?\s*(?:"|in\.?|inches)?)?$/i.exec(t);
  if (r && (r[2] !== undefined || !/-$/.test(t))) return ok(feet(+r[1], +(r[2] || 0) + (r[3] ? r[3] / r[4] : 0)));
  // Spreadsheets turn 5-02 into a date.
  const day = /^(\d{1,2})-([a-z]{3})$/i.exec(t) || (/^([a-z]{3})-(\d{1,2})$/i.exec(t) || []).slice(1).reverse();
  const month = day && MONTHS.indexOf(String(day[day.length - 1]).toLowerCase()) + 1;
  if (month) { const inch = +day[day.length - 2]; return ok(feet(month, inch), 'The spreadsheet changed a seed into the date “' + t + '”. It was read as ' + month + '-' + String(inch).padStart(2, '0')); }
  if (/^\d{1,2}\.\d{2}$/.test(t)) return ok(+t, 'The seed “' + t + '” was read as meters');
  return unread;
}

// ── Events ────────────────────────────────────────────────────
const DISCIPLINES = [
  ['Long Jump', /\b(long ?jump|lj)\b/], ['Triple Jump', /\b(triple ?jump|tj)\b/], ['High Jump', /\b(high ?jump|hj)\b/, 'vertical'], ['Pole Vault', /\b(pole ?vault|pv)\b/, 'vertical'],
  ['Shot Put', /\b(shot ?put|shot|sp)\b/], ['Discus', /\b(discus( throw)?|disc|dt)\b/], ['Javelin', /\b(javelin( throw)?|jav|jt)\b/], ['Hammer', /\b(hammer( throw)?|ht)\b/], ['Weight Throw', /\b(weight( throw)?|wt)\b/],
];
const gender = t => (/\b(girls?|women'?s?|womens|female|w|f|g)\b/.test(t) ? 'Girls' : /\b(boys?|men'?s?|mens|male|m|b)\b/.test(t) ? 'Boys' : '');
const LEVELS = [['JV', /\b(jv|junior varsity)\b/], ['Frosh-Soph', /\b(f\/?s|frosh.?soph\w*|fr.?so|freshm[ae]n.?sophomores?)\b/], ['Frosh', /\b(frosh|freshm[ae]n)\b/], ['Varsity', /\b(varsity|var)\b/]];
export function readEvent(label, who = '') {
  const t = String(label).toLowerCase().replace(/[_.]/g, ' '), d = DISCIPLINES.find(x => x[1].test(t));
  const level = (LEVELS.find(x => x[1].test(t)) || [''])[0];
  return { who: gender(t) || gender(String(who).toLowerCase()), what: d ? d[0] : '', kind: d && d[2] ? 'vertical' : 'horizontal', level };
}
const squash = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// The meet's event a label most likely means, or null.
export function matchEvent(events, label, who) {
  const exact = events.filter(e => squash(e.name) === squash([who, label].filter(Boolean).join(' ')) || squash(e.name) === squash(label));
  if (exact.length === 1) return exact[0];
  const want = readEvent(label, who);
  if (!want.what) return null;
  const fits = events.filter(e => {
    const h = readEvent(e.name);
    return h.what === want.what && (!want.who || !h.who || h.who === want.who) && (h.level || 'Varsity') === (want.level || 'Varsity');
  });
  return fits.length === 1 ? fits[0] : null;
}
// Event labels in the list, each with a first guess: an event id, 'new', 'skip' (not a field event) or '' (please choose).
export function listEvents(table, { header, columns }, events) {
  const found = new Map();
  if (columns.event === undefined) return [];
  table.slice(header ? 1 : 0, MAX_ROWS + 1).forEach(r => {
    const label = r[columns.event] || '', who = columns.gender === undefined ? '' : r[columns.gender] || '', key = eventKey(label, who);
    if (!found.has(key)) {
      const hit = label && matchEvent(events, label, who), e = readEvent(label, who);
      const name = e.what ? [e.who, e.level === 'Varsity' ? '' : e.level, e.what].filter(Boolean).join(' ') : label;
      found.set(key, { key, label: [gender(label.toLowerCase()) ? '' : who, label].filter(Boolean).join(' ') || '(blank)', name, kind: e.kind, count: 0, to: hit ? hit.id : e.what && e.who ? 'new' : e.what || !label ? '' : 'skip' });
    }
    found.get(key).count++;
  });
  return [...found.values()];
}
export const eventKey = (label, who) => squash(who) + '|' + squash(label);

// ── Athletes ──────────────────────────────────────────────────
const person = raw => {
  const [last, first, more] = raw.split(/\s*,\s*/);
  return first && more === undefined && !/^(jr|sr|ii|iii|iv)\.?$/i.test(first) ? first + ' ' + last : raw;
};
// Puts everything together. `targets` maps an event key to an event id, 'new' or 'skip'; `into` is the event for a list with no event column.
// -> { entries: [{ row, target, flight, name, team, bib, seedM }], problems: [{ row, text }], waiting: rows whose event is not chosen }
export function readRoster(table, { header, columns }, { events, targets = {}, newNames = {}, into, initials }) {
  const entries = [], problems = [], seen = new Set(); let waiting = 0, skipped = 0;
  const shown = n => squash(initials ? shortName(n) : n);
  const already = new Set(events.flatMap(e => e.flights.flatMap(f => f.athletes.map(a => [e.id, squash(a.name), squash(a.team)].join('|')))));
  const room = new Map(events.flatMap(e => e.flights.map(f => [e.id + '|' + f.id, MAX_PER_FLIGHT - f.athletes.length])));
  const rows = table.slice(header ? 1 : 0);
  if (rows.length > MAX_ROWS) problems.push({ row: MAX_ROWS + 1 + (header ? 1 : 0), text: 'Only the first ' + MAX_ROWS + ' rows were read' });
  rows.slice(0, MAX_ROWS).forEach((r, i) => {
    const row = i + (header ? 2 : 1), get = k => (columns[k] === undefined ? '' : r[columns[k]] || ''), no = text => problems.push({ row, text });
    const name = person(get('name') || [get('first'), get('last')].filter(Boolean).join(' ')), team = get('team'), bib = get('bib').replace(/^#\s*/, '');
    const target = columns.event === undefined ? into : targets[eventKey(get('event'), get('gender'))];
    if (target === 'skip') { skipped++; return; }
    if (!name) return no('No name, so this row is left out');
    if (!target) { waiting++; return; }
    if (name.length > 60) return no('The name is longer than 60 characters, so this row is left out');
    if (team.length > 40) return no(name + ': the school is longer than 40 characters, so this row is left out');
    if (bib.length > 20) return no(name + ': the bib or ID is longer than 20 characters, so this row is left out');
    const key0 = eventKey(get('event'), get('gender')), where = target === 'new' ? 'new ' + squash(newNames[key0] || '') : target, school = squash(team || '—');
    const key = [where, squash(name), school].join('|');
    if (already.has([target, shown(name), school].join('|'))) return no(name + ' is already in this event, so this row is left out');
    if (seen.has(key)) return no(name + ' is listed twice for this event, so the second row is left out');
    const seed = parseSeed(get('seed')), ev = events.find(e => e.id === target), flight = pickFlight(ev, get('flight')), spot = where + '|' + (flight.id || flight.name || '');
    const left = room.has(spot) ? room.get(spot) : MAX_PER_FLIGHT;
    if (left < 1) return no(name + ': that flight already has ' + MAX_PER_FLIGHT + ' athletes, so this row is left out');
    room.set(spot, left - 1); seen.add(key);
    if (seed.note) no(name + ': ' + seed.note.charAt(0).toLowerCase() + seed.note.slice(1));
    entries.push({ row, target, event: key0, flight, name, team, bib, seedM: seed.m });
  });
  return { entries, problems, waiting, skipped };
}
// "2", "Flight 2" or a flight's name. { id } for one the event has, { name } for one to add.
function pickFlight(ev, label) {
  const n = (/^(?:flight\s*)?#?(\d{1,2})$/i.exec(label) || [])[1], name = (n ? 'Flight ' + +n : label).slice(0, 30);
  if (!ev) return { name };
  if (!label) return { id: ev.flights[0].id };
  const hit = ev.flights.find(f => squash(f.name) === squash(name)) || (n && ev.flights[n - 1]);
  return hit ? { id: hit.id } : { name };
}
