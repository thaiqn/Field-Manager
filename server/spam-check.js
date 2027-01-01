// spam-check.js: signs that a director account may be spam. It only points accounts out to site admins. It never
// blocks anyone, so a wrong guess costs an admin one tap. Each finding is { key, text }; a key an admin has already
// looked at is not shown again, and anything new gets a new key.
const LINK = /https?:|www\.|\b(?:t\.me|bit\.ly|wa\.me)\b|\b[a-z0-9-]+\.(?:com|net|org|info|biz|ru|cn|xyz|top|shop|store|online|site|club|vip|link|click|live)\b/i;
const WORDS = /\b(?:casinos?|crypto|bitcoin|forex|viagra|cialis|porn|xxx|escorts?|onlyfans|whatsapp|telegram|sportsbook|sports betting|payday|backlinks?|seo services?|free money|jackpot)\b/i;
// Well-known addresses that stop working after a few minutes. New ones appear all the time, so this can't catch them all.
const THROWAWAY = new Set(['mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'sharklasers.com', 'grr.la', '10minutemail.com', '10minutemail.net', 'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmail.net', 'tempmailo.com', 'tempail.com', 'tempr.email', 'tmpmail.org', 'tmpmail.net', '1secmail.com', '1secmail.net', '1secmail.org', 'yopmail.com', 'yopmail.net', 'yopmail.fr', 'trashmail.com', 'trash-mail.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'moakt.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'burnermail.io', 'mailnesia.com', 'mailcatch.com', 'discard.email', 'spamgourmet.com', 'inboxkitten.com', 'mytemp.email']);
const DAY = 864e5;
export const SAME_NETWORK = 4; // accounts from one network in a day. A school's coaches can share one, so a few are fine.
const MANY_MEETS = 8; // in a day

const quote = t => '“' + (t.length > 60 ? t.slice(0, 57) + '…' : t) + '”';
const spammy = t => (LINK.test(t) ? 'a link' : WORDS.test(t) ? 'a word often used in spam' : null);
// Typed at random: a long word without vowels, a very long run of consonants, or capitals scattered through a word.
// Only for plain letters, so names in other alphabets or with accents are never judged.
function random(text) {
  return String(text).split(/[\s'’.-]+/).some(w => /^[a-z]{6,}$/i.test(w) && (!/[aeiouy]/i.test(w) || /[^aeiouy]{7,}/i.test(w) || (w.match(/[a-z][A-Z]/g) || []).length >= 3));
}

// meets: this director's own, as stored ({ createdAt, state }).
export function findings(u, meets) {
  const out = [], add = (key, text) => { if (!out.some(f => f.key === key)) out.push({ key, text }); };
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
  if (/\d{3}/.test(u.name)) add('digits:' + u.name, `The name has a long number in it: ${quote(u.name)}.`);
  if (u.name.toLowerCase() === (u.school || '').toLowerCase()) add('same:' + u.name, 'The name and the school are the same.');

  const times = meets.map(r => r.createdAt).sort((a, b) => a - b);
  const most = Math.max(0, ...times.map((t, i) => times.filter((x, k) => k >= i && x - t < DAY).length));
  if (most >= MANY_MEETS) add('many:' + Math.floor(most / MANY_MEETS), `Created ${most} meets within a day.`);
  for (const { state } of meets) {
    const { meet } = state, texts = [meet.name, meet.venue, meet.city, meet.section, meet.league, meet.division];
    for (const e of state.events) { texts.push(e.name); for (const f of e.flights) { texts.push(f.name); for (const a of f.athletes) texts.push(a.name, a.team); } }
    const bad = texts.find(t => t && spammy(t)); // one per meet is enough to go and look
    if (bad) add(`meet:${meet.id}:${bad}`, `The meet ${quote(meet.name)} has ${spammy(bad)}: ${quote(bad)}.`);
  }
  return out;
}
