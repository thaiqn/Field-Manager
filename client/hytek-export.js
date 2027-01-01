// hytek-export.js — results export in Hy-Tek's semi-colon delimited format.
// Imports into Track & Field Meet Manager via
// File / Import / Semi-Colon Delimited Rosters/Entries File.
// Spec: H header record + one 33-field E record per individual field-event result.
import { marks as M } from '../shared/marks.js';

// English field mark per Hy-Tek examples: 12'10.25, 14'10, 11'
function hyMark(meters, units) {
  if (units === 'metric') return meters.toFixed(2);
  const totalIn = Math.floor(M.toInches(meters) / 0.25 + 0.01) * 0.25;
  const ft = Math.floor(totalIn / 12);
  const rem = +(totalIn - ft * 12).toFixed(2);
  return ft + "'" + (rem ? (rem % 1 === 0 ? rem.toFixed(0) : rem) : '');
}

function eventCode(name) {
  const n = name.toLowerCase();
  if (n.includes('triple')) return 'TJ';
  if (n.includes('long')) return 'LJ';
  if (n.includes('high')) return 'HJ';
  if (n.includes('pole')) return 'PV';
  if (n.includes('shot')) return 'SP';
  if (n.includes('discus')) return 'DC';
  if (n.includes('javelin')) return 'JT';
  if (n.includes('hammer')) return 'HT';
  return 'LJ';
}
function eventGender(name) {
  const n = name.toLowerCase();
  if (/\b(girls|women|female)\b/.test(n)) return 'F';
  if (/\b(boys|men|male)\b/.test(n)) return 'M';
  return 'X';
}
function splitName(full) {
  const parts = full.trim().split(/\s+/);
  if (parts.length === 1) return { first: '', last: parts[0] };
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] };
}
const clean = (s, max) => String(s == null ? '' : s).replace(/;/g, ',').slice(0, max);
function hyDate(dateStr) {
  const d = new Date(dateStr);
  if (isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return p(d.getMonth() + 1) + '/' + p(d.getDate()) + '/' + d.getFullYear();
}

// 33-field E record (Individual Event Result).
function eRecord({ evNum, ev, flightIdx, flightName, row, units }) {
  const a = row.athlete;
  const nm = splitName(a.name);
  const g = eventGender(ev.name);
  let mark;
  if (row.best != null) mark = hyMark(row.best, units);
  else mark = ev.kind === 'vertical' ? 'NH' : 'ND';
  const f = new Array(34).fill('');
  f[1] = 'E';
  f[2] = 'F';                                  // field event
  f[3] = evNum;                                // event number
  f[5] = eventCode(ev.name);                   // event code
  f[6] = g;                                    // event gender
  f[9] = clean(flightName, 15);                // division name
  f[10] = 'F';                                 // round = finals
  f[11] = mark;                                // result mark
  f[12] = units === 'metric' ? 'M' : 'E';      // measurement
  if (row.best != null && row.wind != null) f[13] = row.wind.toFixed(1); // wind, m/s
  f[14] = row.overallPlace;                    // overall place
  f[15] = row.place;                           // heat (flight) place
  f[16] = flightIdx + 1;                       // heat (flight) number
  f[23] = clean(nm.last, 20);
  f[24] = clean(nm.first, 20);
  f[26] = g;                                   // athlete gender
  f[28] = clean(a.team, 4).toUpperCase();      // team code
  f[29] = clean(a.team, 25);                   // team name
  f[32] = /^.{1,5}$/.test(a.bib) && a.bib !== '—' ? clean(a.bib, 5) : ''; // Hy-Tek allows 5 characters;                    // competitor #
  return f.slice(1).join(';');
}

// Overall places for multi-flight horizontal events: rank the union.
function buildResults(state, units) {
  const lines = [];
  lines.push(['H', clean(state.meet.name, 45), hyDate(state.meet.date), hyDate(state.meet.date),
    'Field Events Live (prototype)', hyDate(new Date().toDateString()),
    clean(state.meet.venue, 100)].join(';'));

  state.events.forEach((ev, ei) => {
    const evNum = ei + 1;
    if (ev.kind === 'horizontal') {
      // 3+3 finals: attempts 1–3 on the flight, 4–6 for finalists on the event
      const fin = ev.format === 'final3' && ev.finals && ev.finals.athleteIds ? ev.finals.marks || {} : null;
      const all = (fl, id) => fin && fin[id] ? (fl.marks[id] || []).slice(0, 3).concat([null, null, null]).slice(0, 3).concat(fin[id]) : (fl.marks[id] || []);
      // union ranking across flights for overall place
      const union = [];
      const unionMarks = {};
      ev.flights.forEach(fl => fl.athletes.forEach(a => {
        union.push(a);
        unionMarks[a.id] = all(fl, a.id);
      }));
      const overall = M.rankHorizontal(union, unionMarks);
      const overallPlace = {};
      overall.forEach(r => { overallPlace[r.athlete.id] = r.place; });

      ev.flights.forEach((fl, fi) => {
        const flMarks = {}; fl.athletes.forEach(a => { flMarks[a.id] = all(fl, a.id); });
        M.rankHorizontal(fl.athletes, flMarks).forEach(r => {
          const attempted = (flMarks[r.athlete.id] || []).some(e => e);
          if (!attempted) return; // no result to report
          r.overallPlace = overallPlace[r.athlete.id];
          lines.push(eRecord({ evNum, ev, flightIdx: fi, flightName: fl.name, row: r, units }));
        });
      });
    } else {
      ev.flights.forEach((fl, fi) => {
        M.rankVertical(fl.athletes, fl.heights, fl.attempts).forEach(r => {
          const attempted = Object.keys(fl.attempts[r.athlete.id] || {}).length > 0;
          if (!attempted) return;
          r.overallPlace = r.place;
          lines.push(eRecord({ evNum, ev, flightIdx: fi, flightName: fl.name, row: r, units }));
        });
      });
    }
  });
  return lines.join('\r\n') + '\r\n';
}

function download(state, units) {
  const text = buildResults(state, units);
  const blob = new Blob([text], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = state.meet.name.replace(/[^\w]+/g, '-').toLowerCase() + '-hytek-results.txt';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  return text;
}

export const hytek = { buildResults, download, hyMark, eventCode };
