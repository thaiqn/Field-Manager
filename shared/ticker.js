// ticker.js: which meets the home page lists. Meets that are live now, or when none are, the next ones and the latest results.
const NEXT = 8, LATEST = 4;
const day = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');

// -> { live, chips: [{ id, name, note }] }
export function tickerMeets(meets, now) {
  const today = day(now), has = (ms, s) => ms.events.some(e => e.status === s), iso = ms => ms.meet.dateISO || '';
  const chip = (ms, note) => ({ id: ms.meet.id, name: ms.meet.name, note });
  const live = meets.filter(ms => has(ms, 'live'));
  if (live.length) return { live: true, chips: live.map(ms => chip(ms, '')) };
  const when = ms => (!iso(ms) ? 'Coming up' : iso(ms) === today ? 'Today' : new Date(iso(ms) + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  // A meet that has passed without any results isn't listed.
  const next = meets.filter(ms => !has(ms, 'final') && (!iso(ms) || iso(ms) >= today)).sort((a, b) => (iso(a) || '9').localeCompare(iso(b) || '9')).slice(0, NEXT);
  const done = meets.filter(ms => has(ms, 'final')).sort((a, b) => iso(b).localeCompare(iso(a))).slice(0, LATEST);
  return { live: false, chips: [...next.map(ms => chip(ms, when(ms))), ...done.map(ms => chip(ms, 'Results'))] };
}
