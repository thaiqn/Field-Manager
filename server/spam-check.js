// spam-check.js: signs that a director account is spam. Each finding is { key, text, soft? }. On the live site a new
// finding bans the account (see autoBan in index.js), except soft ones and anyone with a school or district email:
// those are only pointed out to site admins. A key an admin has looked at is settled; anything new gets a new key.
const LINK = /https?:|www\.|\b(?:t\.me|bit\.ly|wa\.me)\b|\b[a-z0-9-]+\.(?:com|net|org|info|biz|ru|cn|xyz|top|shop|store|online|site|club|vip|link|click)\b/i;
const WORDS = /\b(?:casinos?|crypto|bitcoin|forex|viagra|cialis|porn|escorts?|onlyfans|whatsapp|telegram|sportsbook|sports betting|payday|backlinks?|seo services?|free money)\b/i;
// Well-known addresses that stop working after a few minutes. New ones appear all the time, so this can't catch them all.
const THROWAWAY = new Set(['mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'sharklasers.com', 'grr.la', '10minutemail.com', '10minutemail.net', 'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmail.net', 'tempmailo.com', 'tempail.com', 'tempr.email', 'tmpmail.org', 'tmpmail.net', '1secmail.com', '1secmail.net', '1secmail.org', 'yopmail.com', 'yopmail.net', 'yopmail.fr', 'trashmail.com', 'trash-mail.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'moakt.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'burnermail.io', 'mailnesia.com', 'mailcatch.com', 'discard.email', 'spamgourmet.com', 'inboxkitten.com', 'mytemp.email']);
export const SAME_NETWORK = 4; // accounts from one network in a day. A school's coaches can share one, so a few are fine.
export const MEETS_A_DAY = 12; // after this, creating meets is paused until the next day
export const LIMIT_DAYS = 4;   // reaching that limit this many days in a row is treated as spam

// Meets a director created: { day, n: that day's count, hits: days in a row at the limit, lastHit }. Kept apart from the
// meets, so deleting one doesn't give a turn back. Days change at midnight Pacific time.
export const today = (at = Date.now()) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
const dayBefore = day => new Date(Date.parse(day + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
export const meetsLeft = (u, day = today()) => (u.made && u.made.day === day ? Math.max(0, MEETS_A_DAY - u.made.n) : MEETS_A_DAY);
export function countMeet(u, day = today()) {
  const old = u.made || {}, made = { ...old, day, n: old.day === day ? old.n + 1 : 1 };
  return made.n === MEETS_A_DAY ? { ...made, hits: old.lastHit === dayBefore(day) ? (old.hits || 0) + 1 : 1, lastHit: day } : made;
}

const quote = t => '“' + (t.length > 60 ? t.slice(0, 57) + '…' : t) + '”';
const spammy = t => (LINK.test(t) ? 'a link' : WORDS.test(t) ? 'a word often used in spam' : null);
// Typed at random: a long word without vowels, a very long run of consonants, or capitals scattered through a word.
// Only for plain letters, so names in other alphabets or with accents are never judged.
function random(text) {
  return String(text).split(/[\s'’.-]+/).some(w => /^[a-z]{6,}$/i.test(w) && (!/[aeiouy]/i.test(w) || /[^aeiouy]{7,}/i.test(w) || (w.match(/[a-z][A-Z]/g) || []).length >= 3));
}

// School and district addresses. .edu and .k12.xx.us can't be bought by just anyone. Many districts use names like
// fuhsd.org, so those count too, but never under .com. Site admins can add others on the admin page.
export const schoolEmail = (email, extra = []) => {
  const d = String(email).split('@')[1] || '';
  return /\.edu$/.test(d) || /(^|\.)k12\.[a-z]{2}\.us$/.test(d) || /(usd|hsd|esd|isd|csd|psd|k12|schools?|district)\.(org|net|us)$/.test(d) || extra.some(x => d === x || d.endsWith('.' + x));
};

// A spam word or link in anything a meet shows. Separate, so one change to a meet can be checked by itself.
export function meetFindings({ meet, events }) {
  const texts = [meet.name, meet.venue, meet.city, meet.section, meet.league, meet.division];
  for (const e of events) { texts.push(e.name); for (const f of e.flights) { texts.push(f.name); for (const a of f.athletes) texts.push(a.name, a.team); } }
  return [...new Set(texts)].filter(t => t && spammy(t)).map(t => ({ key: `meet:${meet.id}:${t}`, text: `The meet ${quote(meet.name)} has ${spammy(t)}: ${quote(t)}.` }));
}

// meets: this director's own, as stored ({ createdAt, state }).
export function findings(u, meets) {
  const out = [], add = (key, text, soft) => { if (!out.some(f => f.key === key)) out.push({ key, text, ...(soft && { soft }) }); };
  const signUp = u.signUp || {}, domain = u.email.split('@')[1] || '';
  if (signUp.trap) add('trap', 'Filled in a hidden field that only automated programs see.');
  if (signUp.nearby >= SAME_NETWORK) add('network', `One of at least ${signUp.nearby} accounts made from the same network within a day.`);
  if (THROWAWAY.has(domain) || THROWAWAY.has(domain.split('.').slice(-2).join('.'))) add('email:' + domain, `Uses a throwaway email address (${domain}).`);
  for (const [label, text] of [['name', u.name], ['school', u.school], ['city', u.city], ['section', u.section], ['league', u.league], ['division', u.division]]) {
    if (!text) continue;
    const why = spammy(text);
    if (why) add(`${label}:${text}`, `The ${label} has ${why}: ${quote(text)}.`);
    else if ((label === 'name' || label === 'school') && random(text)) add(`${label}:${text}`, `The ${label} looks like random letters: ${quote(text)}.`);
  }
  if (/\d{3}/.test(u.name)) add('digits:' + u.name, `The name has a long number in it: ${quote(u.name)}.`, true);
  if (u.name.toLowerCase() === (u.school || '').toLowerCase()) add('same:' + u.name, 'The name and the school are the same.', true);

  const { hits = 0, lastHit } = u.made || {};
  if (hits >= LIMIT_DAYS) add('limit:' + lastHit, `Reached the limit of ${MEETS_A_DAY} new meets ${hits} days in a row.`);
  return out.concat(meets.flatMap(r => meetFindings(r.state)));
}
