// places.js: suggestions for a meet's section, league, division and city, so the same place is spelled one way.
import { store } from './store.js';

// California's ten CIF sections. Other states use what earlier meets there entered.
const CA_SECTIONS = ['Central', 'Central Coast', 'Los Angeles City', 'North Coast', 'Northern', 'Oakland', 'Sac-Joaquin', 'San Diego', 'San Francisco', 'Southern'].map(s => 'CIF ' + s);

export function distinct(values) {
  const seen = new Map();
  values.forEach(v => { if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v); });
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}
export function suggestions(field, state) {
  const used = store.listMeets().map(ms => ms.meet).filter(m => !state || !m.state || m.state === state).map(m => m[field]);
  return distinct([...(field === 'section' && state === 'CA' ? CA_SECTIONS : []), ...(field === 'division' ? [1, 2, 3, 4, 5].map(n => 'Division ' + n) : []), ...used]);
}
