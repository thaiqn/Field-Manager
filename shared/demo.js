// demo.js: two sample meets for trying the app out (npm run demo). Never loaded on the live site.
import { marks } from './marks.js';
const fi = marks.fi;

// ── Demo seed ─────────────────────────────────────────────────
export function seedDemo() {
  let nextId = 1;
  const id = p => p + '-' + (nextId++);

  const ath = (name, team, bib, seedM, extra) =>
    Object.assign({ id: id('a'), name, team, bib, seedM }, extra || {});

  // Girls Long Jump — flight 1, mid round 4 (finals, reverse-rank order)
  const lj1 = [
    ath('Maya Patel', 'Milpitas', 214, fi(17, 2.5), { prM: fi(17, 2.5) }),
    ath('Jordan Lee', 'Milpitas', 208, fi(17, 0)),
    ath('Sofia Alvarez', 'Santa Clara', 317, fi(16, 6), { sbM: fi(16, 8) }),
    ath('Kendall Brooks', 'Palo Alto', 121, fi(16, 9)),
    ath('Riya Shah', 'Milpitas', 221, fi(16, 0)),
    ath('Amara Okafor', 'Fremont', 402, fi(16, 1)),
  ];
  const m = v => ({ t: 'mark', v });
  const F = { t: 'foul' }, P = { t: 'pass' };
  const ljMarks = {};
  ljMarks[lj1[0].id] = [m(fi(17, 1.5)), F, m(fi(17, 8.25))];           // 1st — PR
  ljMarks[lj1[1].id] = [m(fi(16, 9)), m(fi(16, 11.5)), F];             // 2nd
  ljMarks[lj1[2].id] = [m(fi(16, 7.25)), m(fi(16, 10)), m(fi(16, 4.5))]; // 3rd — SB
  ljMarks[lj1[3].id] = [F, m(fi(16, 8.75)), m(fi(16, 2))];             // 4th
  ljMarks[lj1[4].id] = [m(fi(15, 11)), P, m(fi(16, 1.25))];            // 5th
  ljMarks[lj1[5].id] = [m(fi(15, 8.5)), m(fi(15, 10)), F];             // 6th

  // Girls Long Jump — flight 2, prelims done
  const lj2 = [
    ath('Naomi Castillo', 'Palo Alto', 134, fi(15, 6)),
    ath('Beth Liang', 'Milpitas', 230, fi(15, 4)),
    ath('Harper Quinn', 'Fremont', 415, fi(15, 1)),
    ath('Zoe Mendez', 'Santa Clara', 322, fi(14, 10)),
  ];
  const lj2Marks = {};
  lj2Marks[lj2[0].id] = [m(fi(15, 7)), F, m(fi(15, 9.5))];
  lj2Marks[lj2[1].id] = [m(fi(15, 2)), m(fi(15, 5.25)), P];
  lj2Marks[lj2[2].id] = [F, m(fi(15, 0)), m(fi(15, 8))];
  lj2Marks[lj2[3].id] = [m(fi(14, 6)), F, m(fi(14, 11))];
  // Finals (top 8 across both flights), round 4 under way — reverse order of standing
  const ljFinals = {};
  ljFinals[lj2[2].id] = [F];                 // Harper, 8th after prelims
  ljFinals[lj2[0].id] = [m(fi(15, 11))];     // Naomi, 7th

  // Boys Triple Jump — not started
  const tj = [
    ath('Devon Carter', 'Milpitas', 102, fi(42, 6)),
    ath('Luis Herrera', 'Santa Clara', 311, fi(41, 9)),
    ath('Sam Nakamura', 'Milpitas', 118, fi(41, 2)),
    ath('Eli Thompson', 'Palo Alto', 145, fi(40, 7)),
    ath('Andre Bishop', 'Fremont', 421, fi(39, 11)),
  ];

  // Boys Shot Put — complete; winner breaks the meet record (MR badge)
  const sp = [
    ath('Marcus Webb', 'Milpitas', 110, fi(50, 2), { prM: fi(51, 6) }),
    ath('Tomas Riva', 'Palo Alto', 152, fi(48, 10)),
    ath('DeShawn Cole', 'Fremont', 433, fi(47, 5), { sbM: fi(47, 8) }),
    ath('Pete Okonkwo', 'Santa Clara', 308, fi(45, 0)),
    ath('Vik Sandhu', 'Milpitas', 125, fi(43, 7)),
  ];
  const spMarks = {};
  spMarks[sp[0].id] = [m(fi(49, 8)), m(fi(50, 11)), F, m(fi(51, 4.5)), m(fi(52, 3.5)), F];   // MR
  spMarks[sp[1].id] = [m(fi(47, 6)), m(fi(48, 4.25)), m(fi(48, 9)), F, m(fi(49, 1.5)), m(fi(48, 0))];
  spMarks[sp[2].id] = [F, m(fi(46, 11)), m(fi(47, 10.5)), m(fi(47, 2)), F, m(fi(47, 6.75))]; // SB
  spMarks[sp[3].id] = [m(fi(44, 3)), m(fi(44, 10.25)), m(fi(43, 8)), m(fi(45, 1)), F, m(fi(44, 6))];
  spMarks[sp[4].id] = [m(fi(42, 1)), F, m(fi(43, 5.5)), P, m(fi(42, 9)), m(fi(43, 0.25))];
  // prelims = attempts 1–3 on the flight; finals = attempts 4–6 on the event
  const spPrelim = {}, spFinals = {};
  Object.keys(spMarks).forEach(k => { spPrelim[k] = spMarks[k].slice(0, 3); spFinals[k] = spMarks[k].slice(3); });

  // Girls High Jump — in progress, bar at 5-02
  const hj = [
    ath('Grace Kim', 'Santa Clara', 305, fi(5, 1), { prM: fi(5, 1) }),
    ath('Tessa Wong', 'Milpitas', 217, fi(5, 0)),
    ath('Dani Foster', 'Palo Alto', 140, fi(4, 11)),
    ath('Lily Tran', 'Milpitas', 226, fi(4, 9)),
    ath('Priya Nair', 'Fremont', 410, fi(4, 8)),
  ];
  const hjHeights = [fi(4, 6), fi(4, 8), fi(4, 10), fi(5, 0), fi(5, 2), fi(5, 4)];
  const hjAtt = {};
  hjAtt[hj[0].id] = { 0: 'O', 1: 'O', 2: 'XO', 3: 'O', 4: 'XX' };
  hjAtt[hj[1].id] = { 0: 'P', 1: 'O', 2: 'O', 3: 'XO', 4: 'X' };
  hjAtt[hj[2].id] = { 0: 'O', 1: 'XO', 2: 'XXO', 3: 'XXX' };
  hjAtt[hj[3].id] = { 0: 'O', 1: 'O', 2: 'XXX' };
  hjAtt[hj[4].id] = { 0: 'XO', 1: 'XXX' };

  return {
    rev: 1,
    lastChange: null,
    meet: { name: 'MVAL Championships', venue: 'Milpitas High School', date: 'May 8, 2026', code: 'TROJAN' },
    events: [
      {
        id: id('e'), name: 'Girls Long Jump', kind: 'horizontal', recordM: fi(18, 4.5),
        format: 'final3', finalsSize: 8, finals: { athleteIds: null, marks: ljFinals },
        flights: [
          { id: id('f'), name: 'Flight 1', type: 'horizontal', rounds: 3, format: 'final3', athletes: lj1, marks: ljMarks },
          { id: id('f'), name: 'Flight 2', type: 'horizontal', rounds: 3, format: 'final3', athletes: lj2, marks: lj2Marks },
        ],
      },
      {
        id: id('e'), name: 'Girls High Jump', kind: 'vertical', recordM: fi(5, 6),
        flights: [
          { id: id('f'), name: 'Varsity', type: 'vertical', athletes: hj, heights: hjHeights, curHeightIdx: 4, attempts: hjAtt },
        ],
      },
      {
        id: id('e'), name: 'Boys Triple Jump', kind: 'horizontal', recordM: fi(45, 8),
        format: 'final3', finalsSize: 9, finals: { athleteIds: null, marks: {} },
        flights: [
          { id: id('f'), name: 'Flight 1', type: 'horizontal', rounds: 3, format: 'final3', athletes: tj, marks: {} },
        ],
      },
      {
        id: id('e'), name: 'Boys Shot Put', kind: 'horizontal', recordM: fi(51, 9),
        format: 'final3', finalsSize: 9, finals: { athleteIds: null, marks: spFinals },
        flights: [
          { id: id('f'), name: 'Flight 1', type: 'horizontal', rounds: 3, format: 'final3', athletes: sp, marks: spPrelim },
        ],
      },
    ],
  };
}

// ── Second demo: a meet that is already over ───────────────────
// Deterministic, so every browser shows the same results.
export function seedPast() {
  let n = 1, r = 20260314;
  const id = p => 'p' + p + '-' + (n++);
  const rnd = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648; };
  const q = v => Math.floor(v / 0.25 + 1e-6) * 0.25;                     // to the quarter inch
  const ath = (name, team, bib, seedM) => ({ id: id('a'), name, team, bib, seedM });
  const mark = (seedIn) => {                                             // one attempt near the seed
    const x = rnd();
    if (x < 0.16) return { t: 'foul' };
    if (x < 0.20) return { t: 'pass' };
    return { t: 'mark', v: fi(0, q(seedIn * (0.93 + rnd() * 0.10))) };
  };
  const toIn = m => m / 0.0254;
  const attempts = (a, k) => Array.from({ length: k }, () => mark(toIn(a.seedM)));

  // Horizontal 3+3 event: prelims on the flights, finals for the top N on the event
  function finalsEvent(name, recordM, size, flights) {
    const ev = { id: id('e'), name, kind: 'horizontal', recordM, format: 'final3', finalsSize: size, finals: { athleteIds: null, marks: {} }, flights: [] };
    const all = [], prelim = {};
    flights.forEach((roster, i) => {
      const marks = {};
      roster.forEach(a => { marks[a.id] = attempts(a, 3); prelim[a.id] = marks[a.id]; all.push(a); });
      ev.flights.push({ id: id('f'), name: 'Flight ' + (i + 1), type: 'horizontal', rounds: 3, format: 'final3', athletes: roster, marks });
    });
    const qual = marks.rankHorizontal(all, prelim).filter(x => x.best != null && x.place <= size).map(x => x.athlete);
    ev.finals.athleteIds = qual.map(a => a.id);
    qual.forEach(a => { ev.finals.marks[a.id] = attempts(a, 3); });
    return ev;
  }
  function open4Event(name, recordM, roster) {
    const marks = {}; roster.forEach(a => { marks[a.id] = attempts(a, 4); });
    return { id: id('e'), name, kind: 'horizontal', recordM, format: 'open4', finalsSize: 9, finals: { athleteIds: null, marks: {} },
      flights: [{ id: id('f'), name: 'Flight 1', type: 'horizontal', rounds: 4, format: 'open4', athletes: roster, marks }] };
  }
  // High jump: each jumper clears up to their limit, then three misses
  function hjEvent(name, recordM, heights, roster, limits) {
    const attemptsBy = {};
    roster.forEach((a, i) => {
      const rec = {};
      for (let h = 0; h < heights.length; h++) {
        if (heights[h] <= limits[i]) { const x = rnd(); rec[h] = x < 0.6 ? 'O' : x < 0.88 ? 'XO' : 'XXO'; if (h === 0 && rnd() < 0.3) rec[h] = 'P'; }
        else { rec[h] = 'XXX'; break; }
      }
      attemptsBy[a.id] = rec;
    });
    const last = Math.max.apply(null, Object.values(attemptsBy).map(rec => Math.max.apply(null, Object.keys(rec).map(Number))));
    return { id: id('e'), name, kind: 'vertical', recordM,
      flights: [{ id: id('f'), name: 'Varsity', type: 'vertical', athletes: roster, heights, curHeightIdx: last, attempts: attemptsBy }] };
  }

  const bLJ1 = [
    ath('Marco Diaz', 'Los Altos', 512, fi(21, 4)), ath('Ethan Park', 'Palo Alto', 133, fi(20, 11)),
    ath('Jamal Reed', 'Mountain View', 618, fi(20, 7)), ath('Owen Brooks', 'Saratoga', 707, fi(20, 2)),
    ath('Leo Nguyen', 'Milpitas', 241, fi(19, 10)), ath('Caleb Ross', 'Gunn', 822, fi(19, 6)),
  ];
  const bLJ2 = [
    ath('Isaac Moreno', 'Los Gatos', 905, fi(19, 4)), ath('Tyler Kim', 'Fremont', 433, fi(19, 1)),
    ath('Noah Patel', 'Los Altos', 518, fi(18, 9)), ath('Ryan Cho', 'Palo Alto', 141, fi(18, 6)),
    ath('Aiden Lopez', 'Gunn', 829, fi(18, 2)),
  ];
  const gSP = [
    ath('Hannah Fields', 'Saratoga', 711, fi(38, 2)), ath('Maria Santos', 'Los Gatos', 912, fi(37, 5)),
    ath('Ava Johnson', 'Mountain View', 624, fi(36, 9)), ath('Chloe Wu', 'Palo Alto', 150, fi(35, 11)),
    ath('Priya Raman', 'Milpitas', 255, fi(35, 0)), ath('Ella Brown', 'Gunn', 834, fi(34, 4)),
    ath('Sara Ali', 'Fremont', 440, fi(33, 8)), ath('Jade Lin', 'Los Altos', 523, fi(32, 10)),
    ath('Nora Kelly', 'Saratoga', 716, fi(31, 7)),
  ];
  const gTJ = [
    ath('Kayla Young', 'Palo Alto', 158, fi(35, 8)), ath('Mia Torres', 'Los Altos', 527, fi(34, 11)),
    ath('Zara Ahmed', 'Mountain View', 631, fi(34, 3)), ath('Lily Chen', 'Milpitas', 262, fi(33, 7)),
    ath('Grace Hall', 'Gunn', 840, fi(32, 9)), ath('Emma Diaz', 'Los Gatos', 918, fi(31, 11)),
  ];
  const bHJ = [
    ath('Daniel Ortiz', 'Los Altos', 531, fi(6, 2)), ath('Chris Lee', 'Palo Alto', 162, fi(6, 0)),
    ath('Ben Carter', 'Saratoga', 720, fi(5, 10)), ath('Sam Rivera', 'Gunn', 846, fi(5, 8)),
    ath('Alex Tran', 'Milpitas', 268, fi(5, 8)), ath('Mason Gray', 'Fremont', 447, fi(5, 6)),
  ];
  const hjHeights = [fi(5, 4), fi(5, 6), fi(5, 8), fi(5, 10), fi(6, 0), fi(6, 2), fi(6, 4)];
  const hjLimits = [fi(6, 2), fi(6, 0), fi(5, 10), fi(5, 8), fi(5, 8), fi(5, 6)];

  return {
    rev: 1, lastChange: null,
    meet: { id: 'demo-past', name: 'Santa Clara Valley Invitational', venue: 'Palo Alto High School', date: 'March 14, 2026', dateISO: '2026-03-14', code: 'VALLEY', finalsV2: true },
    events: [
      finalsEvent('Boys Long Jump', fi(22, 1), 8, [bLJ1, bLJ2]),
      finalsEvent('Girls Shot Put', fi(39, 6), 8, [gSP]),
      open4Event('Girls Triple Jump', fi(36, 4), gTJ),
      hjEvent('Boys High Jump', fi(6, 4), hjHeights, bHJ, hjLimits),
    ],
  };
}

// Boys High Jump in 5-alive format, part way through the second height.
export function seedFiveAlive() {
  let n = 1;
  const id = p => 'h5' + p + '-' + (n++);
  const ath = (name, team, bib, seedM) => ({ id: id('a'), name, team, bib, seedM });
  const roster = [
    ath('Andre Bishop', 'Fremont', 421, fi(6, 0)), ath('Devon Carter', 'Milpitas', 102, fi(5, 10)),
    ath('Luis Herrera', 'Santa Clara', 311, fi(5, 10)), ath('Sam Nakamura', 'Milpitas', 118, fi(5, 8)),
    ath('Eli Thompson', 'Palo Alto', 145, fi(5, 8)), ath('Marcus Webb', 'Milpitas', 110, fi(5, 6)),
    ath('Tomas Riva', 'Palo Alto', 152, fi(5, 6)), ath('DeShawn Cole', 'Fremont', 433, fi(5, 4)),
    ath('Pete Okonkwo', 'Santa Clara', 308, fi(5, 4)),
  ];
  const first = ['P', 'O', 'O', 'XO', 'O', 'O', 'XO', 'O', 'XXO'];
  const second = ['O', 'XO', 'X', 'X', 'X', 'X', '', '', ''];
  const attempts = {};
  roster.forEach((a, i) => { attempts[a.id] = { 0: first[i] }; if (second[i]) attempts[a.id][1] = second[i]; });
  return {
    id: id('e'), name: 'Boys High Jump', kind: 'vertical', recordM: fi(6, 5), vertFormat: 'five-alive',
    flights: [{ id: id('f'), name: 'Varsity', type: 'vertical', fiveAlive: true, athletes: roster,
      heights: [fi(5, 4), fi(5, 6), fi(5, 8), fi(5, 10), fi(6, 0), fi(6, 2)], curHeightIdx: 1, attempts }],
  };
}
