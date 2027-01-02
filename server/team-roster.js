// team-roster.js: checks every change to a director's team roster.
import crypto from 'node:crypto';
import { OpError } from '../shared/ops.js';
import { EVENT_NAMES } from '../shared/events.js';
import { GENDERS, TEAM_LEVELS, MAX_TEAM, samePerson } from '../shared/team.js';

const text = (v, max, what) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); if (t.length > max) throw new OpError(`The ${what} is too long.`); return t; };
function athlete(a) {
  const { name, gender, level, events, bib } = a || {}, n = text(name, 60, 'name');
  if (!n) throw new OpError('Enter a name.');
  if (!GENDERS.includes(gender)) throw new OpError('Choose girls or boys.');
  if (!TEAM_LEVELS.includes(level)) throw new OpError('Choose varsity or JV.');
  return { name: n, gender, level, events: EVENT_NAMES.filter(e => Array.isArray(events) && events.includes(e)), bib: text(bib, 20, 'bib or ID') };
}
const twice = a => { throw new OpError(`${a.name} is already on your roster.`, 409); };

// All of them are added or none are.
export function addToRoster(roster, list) {
  if (!Array.isArray(list) || !list.length || list.length > 100) throw new OpError('Add between 1 and 100 athletes at a time.');
  if (roster.length + list.length > MAX_TEAM) throw new OpError(`A roster can have up to ${MAX_TEAM} athletes.`);
  const next = [...roster];
  for (const x of list) { const a = athlete(x); if (next.some(o => samePerson(o, a))) twice(a); next.push({ id: 'r-' + crypto.randomBytes(6).toString('hex'), ...a }); }
  return next;
}
export function editOnRoster(roster, id, change) {
  if (!roster.some(a => a.id === id)) throw new OpError('That athlete is no longer on your roster.', 404);
  const a = athlete(change);
  if (roster.some(o => o.id !== id && samePerson(o, a))) twice(a);
  return roster.map(o => (o.id === id ? { id, ...a } : o));
}
