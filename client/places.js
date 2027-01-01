// places.js: suggestions for school, section, league, division and city, so the same place is spelled one way.
// Every field also takes anything typed; these only save typing.
import { store } from './store.js';

// California's ten CIF sections. Other states use what earlier meets there entered.
const CA_SECTIONS = ['Central', 'Central Coast', 'Los Angeles City', 'North Coast', 'Northern', 'Oakland', 'Sac-Joaquin', 'San Diego', 'San Francisco', 'Southern'].map(s => 'CIF ' + s);
// [what is saved, a note that is shown and can also be typed]
const CA_LEAGUES = {
  'CIF Central Coast': [['BVAL', 'Blossom Valley'], ['PAL', 'Peninsula'], ['PCAL', 'Pacific Coast'], ['PSAL', 'Private Schools'], ['SCCAL', 'Santa Cruz Coast'], ['SCVAL', 'Santa Clara Valley'], ['WBAL', 'West Bay'], ['WCAL', 'West Catholic']],
  'CIF North Coast': ['Bay Counties League', 'Bay Valley Athletic League', 'Diablo Athletic League', 'East Bay Athletic League', 'Marin County Athletic League', 'Mission Valley Athletic League', 'North Bay League', 'Tri-County Athletic League', 'Vine Valley Athletic League', 'West Alameda County Conference'].map(n => [n]),
};
const DIVISIONS = ['Division 1', 'Division 2', 'Division 3', 'Division 4', 'Division 5'];
const SCVAL_DIVISIONS = ['De Anza', 'El Camino'];

export function distinct(values) {
  const seen = new Map();
  values.forEach(v => { if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v); });
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

const cities = {}; // state -> promise of its city names, loaded the first time they are needed
const citiesIn = state => {
  if (!/^[A-Z]{2}$/.test(state || '')) return [];
  cities[state] = cities[state] || fetch('places/' + state + '.json').then(r => (r.ok ? r.json() : []), () => { delete cities[state]; return []; });
  return cities[state];
};

// `where` holds the other fields, such as { state, section, league }. Resolves to [{ value, note }].
export async function suggestions(field, where = {}) {
  const meets = store.listMeets();
  if (field === 'school') return distinct(meets.flatMap(ms => [ms.meet.venue !== '—' && ms.meet.venue, ...ms.teams.map(t => t[0])])).map(value => ({ value }));
  const { state, section, league } = where, ca = !state || state === 'CA';
  const used = meets.map(ms => ms.meet).filter(m => !state || !m.state || m.state === state).map(m => m[field]);
  let known = [];
  if (field === 'city') known = await citiesIn(state);
  if (field === 'section' && ca) known = CA_SECTIONS;
  if (field === 'division') known = [...(league === 'SCVAL' ? SCVAL_DIVISIONS : []), ...DIVISIONS];
  const notes = new Map(field === 'league' && ca ? (CA_LEAGUES[section] || (section ? [] : Object.values(CA_LEAGUES).flat())) : []);
  return distinct([...known, ...notes.keys(), ...used]).map(value => ({ value, note: notes.get(value) }));
}
