// demo.js: sample meets and a demo director, only when the server is started with DEMO=1.
import { hasWind, readEvent } from '../shared/events.js';
import { addToRoster } from './team-roster.js';
import { seedDemo, seedPast, seedFiveAlive } from '../shared/demo.js';

export const DEMO_LOGIN = { email: 'director@demo.meet', password: 'trackfield' };

const WHERE = {
  demo: { state: 'CA', city: 'Milpitas', section: 'CIF Central Coast', league: 'MVAL', division: 'Division 1' },
  'demo-past': { state: 'CA', city: 'Palo Alto', section: 'CIF Central Coast', league: '', division: '' },
};

// The seeds predate server storage: codes live beside the meet, never in it.
function toState(seed, id) {
  const { code, ownerId, finalsV2, ...meet } = seed.meet; // eslint-disable-line no-unused-vars
  return { ...seed, meet: { ...meet, id, dateISO: meet.dateISO || null, ...WHERE[id] } };
}
export function freshDemo() {
  const s = toState(seedDemo(), 'demo');
  s.events.push(seedFiveAlive());
  s.events.forEach(ev => { if (ev.kind === 'vertical' && !ev.vertFormat) ev.vertFormat = 'standard'; });
  // Show off team points and wind: a few jumps carry a reading, and one is wind-aided.
  s.meet.scoring = [10, 8, 6, 4, 2, 1];
  const winds = [1.2, 0.4, -0.6, 1.8, 0.9, 2.3, 1.1, -0.2];
  s.events.filter(hasWind).forEach(ev => ev.flights.forEach(f => Object.values(f.marks).flat().filter(m => m && m.t === 'mark').forEach((m, i) => { m.w = winds[i % winds.length]; })));
  const today = new Date();
  s.meet.date = today.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'long' });
  s.meet.dateISO = today.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  const prelims = ev => ev.flights.flatMap(f => f.athletes.map(a => ({ id: a.id, best: Math.max(0, ...(f.marks[a.id] || []).map(m => (m && m.v) || 0)) })));
  s.events.forEach(ev => { // finals already under way need their finalists
    if (ev.finals && Object.keys(ev.finals.marks).length) ev.finals.athleteIds = prelims(ev).sort((a, b) => b.best - a.best).slice(0, ev.finalsSize).map(a => a.id);
  });
  return s;
}

// The demo school's roster: everyone it has in the demo meet, and a few who aren't entered yet.
const EXTRA = [['Priya Nair', 'Girls', 'Varsity', ['Long Jump', 'Triple Jump']], ['Elena Ruiz', 'Girls', 'JV', ['Long Jump', 'High Jump']], ['Chloe Park', 'Girls', 'JV', ['Shot Put', 'Discus']],
  ['Noah Tran', 'Boys', 'Varsity', ['Triple Jump', 'Long Jump']], ['Owen Diaz', 'Boys', 'JV', ['Shot Put', 'Discus']], ['Kai Foster', 'Boys', 'JV', ['Triple Jump', 'High Jump']]];
function demoRoster(state) {
  const team = new Map();
  for (const ev of state.events) {
    const { who, what } = readEvent(ev.name);
    for (const a of ev.flights.flatMap(f => f.athletes)) {
      if (a.team !== 'Milpitas' || !who || !what) continue;
      const x = team.get(a.name) || { name: a.name, gender: who, level: 'Varsity', events: [], bib: String(a.bib) };
      team.set(a.name, { ...x, events: [...x.events, what] });
    }
  }
  return addToRoster([], [...team.values(), ...EXTRA.map(([name, gender, level, events]) => ({ name, gender, level, events }))]);
}

export async function addDemo({ accounts, meets, commit }) {
  let u = accounts.storage.users().find(x => x.email === DEMO_LOGIN.email);
  if (!u) u = await accounts.signUp({ ...DEMO_LOGIN, name: 'Demo Director', school: 'Milpitas High School', city: 'Milpitas', state: 'CA' }, 'u-demo');
  if (meets.size) return;
  const state = freshDemo();
  accounts.storage.saveRoster(u.id, demoRoster(state));
  commit({ code: 'TROJAN', ownerId: u.id, createdAt: 1, state, done: [] });
  commit({ code: 'VALLEY', ownerId: u.id, createdAt: 2, state: toState(seedPast(), 'demo-past'), done: [] });
}
