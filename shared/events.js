// events.js: what an event's name says: "JV Girls LJ" -> girls, JV, long jump.
const DISCIPLINES = [
  ['Long Jump', /\b(long ?jump|lj)\b/], ['Triple Jump', /\b(triple ?jump|tj)\b/], ['High Jump', /\b(high ?jump|hj)\b/, 'vertical'], ['Pole Vault', /\b(pole ?vault|pv)\b/, 'vertical'],
  ['Shot Put', /\b(shot ?put|shot|sp)\b/], ['Discus', /\b(discus( throw)?|disc|dt)\b/], ['Javelin', /\b(javelin( throw)?|jav|jt)\b/], ['Hammer', /\b(hammer( throw)?|ht)\b/], ['Weight Throw', /\b(weight( throw)?|wt)\b/],
];
export const gender = t => (/\b(girls?|women'?s?|womens|female|w|f|g)\b/.test(t) ? 'Girls' : /\b(boys?|men'?s?|mens|male|m|b)\b/.test(t) ? 'Boys' : '');
const LEVELS = [['JV', /\b(jv|junior varsity)\b/], ['Frosh-Soph', /\b(f\/?s|frosh.?soph\w*|fr.?so|freshm[ae]n.?sophomores?)\b/], ['Frosh', /\b(frosh|freshm[ae]n)\b/], ['Varsity', /\b(varsity|var)\b/]];
export function readEvent(label, who = '') {
  const t = String(label).toLowerCase().replace(/[_.]/g, ' '), d = DISCIPLINES.find(x => x[1].test(t));
  const level = (LEVELS.find(x => x[1].test(t)) || [''])[0];
  return { who: gender(t) || gender(String(who).toLowerCase()), what: d ? d[0] : '', kind: d && d[2] ? 'vertical' : 'horizontal', level };
}
// Wind is read only for the long and triple jump.
export const hasWind = ev => ev.kind === 'horizontal' && ['Long Jump', 'Triple Jump'].includes(readEvent(ev.name).what);
// The field events a director can give an athlete.
export const EVENT_NAMES = DISCIPLINES.map(d => d[0]);
// Every field event named in "LJ, TJ / 100m", and the words that are something else: { events, rest: ['100m'] }.
export function eventNames(text) {
  let left = String(text).toLowerCase().replace(/[_.]/g, ' ');
  const events = DISCIPLINES.filter(([, re]) => { const before = left; left = left.replace(new RegExp(re.source, 'g'), ','); return left !== before; }).map(d => d[0]);
  for (const [, re] of LEVELS) left = left.replace(new RegExp(re.source, 'g'), ' ');
  const rest = left.replace(/\b(girls?|boys?|women'?s?|men'?s?|and|none|n\/a)\b/g, ' ').split(/[,;/&+|]/).map(w => w.replace(/\s+/g, ' ').trim()).filter(w => /[a-z0-9]/.test(w));
  return { events, rest };
}
