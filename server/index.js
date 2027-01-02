// Field Events Live server: pages, accounts, saved results and live updates in one process.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { applyOp, blankMeet, copyMeet, summarize, OpError, OWNER_OPS } from '../shared/ops.js';
import { Storage } from './storage.js';
import { newMeetCode } from './codes.js';
import { Mailer } from './mail.js';
import { Accounts, publicUser } from './accounts.js';
import { createDemoSite } from './demo-site.js';
import { findings, meetFindings, schoolEmail, meetsLeft, countMeet, MEETS_A_DAY, LIMIT_DAYS } from './spam-check.js';
import { addToRoster, editOnRoster } from './team-roster.js';
import { Captcha } from './captcha.js';
import { addDemo, DEMO_LOGIN, freshDemo } from './demo.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
// Free email anyone can sign up for.
const ANYONE = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'mail.com', 'zoho.com', 'yandex.com']);
const MAX_MEETS_PER_DIRECTOR = 200;

// Allows `max` tries per address in each window.
function limiter(max, windowMs, message) {
  const seen = new Map();
  const live = (ip, now) => { for (const [k, v] of seen) if (now - v.start > windowMs) seen.delete(k); return seen.get(ip); };
  return {
    check(ip) { const s = live(ip, Date.now()); if (s && s.n >= max) throw new OpError(message, 429); },
    count(ip) { const now = Date.now(), s = live(ip, now); if (s) s.n++; else seen.set(ip, { start: now, n: 1 }); },
  };
}

export async function createServer({ dataDir, demo = false, demoId, temporary = false, mailer = new Mailer() }) {
  const storage = new Storage(dataDir, { temporary });
  const accounts = new Accounts(storage);
  accounts.endWaiting();
  const meets = storage.loadMeets();
  // Save first, then adopt: nobody is told a mark is in until it is on disk.
  const commit = rec => { storage.saveMeet(rec); meets.set(rec.state.meet.id, rec); };
  if (demo) await addDemo({ accounts, meets, commit });

  const newCode = () => newMeetCode(new Set([...meets.values()].map(r => r.code)));

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    // Pages may load only from this site. Older Safari needs the live connection's address spelled out.
    const host = /^[\w.-]+(:\d+)?$/.test(req.get('host') || '') ? ` ws://${req.get('host')} wss://${req.get('host')}` : '';
    res.set({
      'Content-Security-Policy': `default-src 'self'; connect-src 'self'${host}; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self' https://milpitasxctf.com https://www.milpitasxctf.com`,
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (process.env.FLY_APP_NAME) res.set('Strict-Transport-Security', 'max-age=31536000');
    // Keep athletes' results out of search engines. The home and privacy pages may be found.
    if (!['/', '/index.html', '/privacy.html'].includes(req.path) && !/^\/(css|js|img|fonts)\//.test(req.path)) res.set('X-Robots-Tag', 'noindex');
    next();
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Changes must be JSON, which another website cannot send with a director's sign-in.
    if (req.method === 'POST' && !req.is('application/json')) throw new OpError('Send JSON', 415);
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  const ip = req => (process.env.FLY_APP_NAME && req.get('fly-client-ip')) || req.socket.remoteAddress;
  // A whole school can share one Wi-Fi address, so these leave room for honest typos.
  const codeTries = limiter(30, 10 * 60e3, 'Too many wrong codes. Wait 10 minutes.');
  const signInTries = limiter(20, 10 * 60e3, 'Too many tries. Wait 10 minutes.');
  const signUps = limiter(10, 60 * 60e3, 'Too many new accounts from this network. Try again in an hour.');

  // How many accounts came from this network in the last day, with this one. Addresses stay in memory and are never saved.
  let joined = [];
  const nearby = from => { joined = joined.filter(j => Date.now() - j.at < 864e5); return joined.filter(j => j.ip === from).length + 1; };

  const mailsFrom = limiter(10, 60 * 60e3, 'Too many emails asked for. Try again in an hour.');
  const mailsTo = limiter(3, 60 * 60e3, 'We already sent a few emails to that address. Check your spam folder, or try again in an hour.');

  const captcha = new Captcha(t => accounts.sign(t));
  const user = req => accounts.sessionUser(req.get('cookie'));
  // What someone banned is told. Not the exact findings, which would teach a spammer what to change.
  const banInfo = u => ({ auto: !!u.bannedWhy, appeal: !u.appeal ? 'open' : u.appeal.declined ? 'declined' : 'sent' });
  const banError = u => Object.assign(new OpError('This account has been turned off.', 403), { banned: banInfo(u) });
  const needUser = req => user(req) || (() => { const u = accounts.sessionAny(req.get('cookie')); throw u ? banError(u) : new OpError('Sign in first.', 401); })();
  const find = id => meets.get(id) || (() => { throw new OpError('That meet no longer exists', 404); })();
  const owns = (req, rec) => { const u = user(req); return !!u && u.id === rec.ownerId; };
  const needScorer = (req, rec) => {
    if (!owns(req, rec) && !accounts.validMeetToken(rec, req.get('x-meet-token'))) throw new OpError('The meet code changed. Enter the new one.', 401);
  };
  // Accounts that look like spam and that no admin has checked yet. Someone who hasn't confirmed their email can't do anything, so they can wait.
  const fresh = (u, list) => list.filter(f => !(u.reviewed || []).includes(f.key));
  const toReview = () => {
    const theirs = new Map();
    for (const r of meets.values()) if (r.ownerId) theirs.set(r.ownerId, [...(theirs.get(r.ownerId) || []), r]);
    return accounts.storage.users().filter(u => !u.admin && !u.banned && !u.unverified)
      .map(u => ({ id: u.id, why: fresh(u, findings(u, theirs.get(u.id) || [])) })).filter(x => x.why.length);
  };
  const appeals = () => accounts.storage.users().filter(u => u.banned && u.appeal && !u.appeal.declined);
  const isSchool = u => schoolEmail(u.email, storage.trusted());
  const meetsOf = id => [...meets.values()].filter(r => r.ownerId === id);
  const hasMarks = s => s.events.some(e => e.flights.some(f => [...Object.values(f.marks || {}), ...Object.values(f.attempts || {})].some(x => Object.values(x).some(Boolean))));
  // Bans the account if what it just did added something new and serious. Older findings only go to Review, so an
  // update to these checks never turns off someone who did nothing. Returns the banned account, or null.
  const autoBan = (id, found, before = []) => {
    if (demo) return null;
    const u = accounts.byId(id), old = new Set(before.map(f => f.key));
    if (u.admin || u.banned || isSchool(u)) return null;
    const why = fresh(u, found).filter(f => !f.soft && !old.has(f.key));
    if (!why.length) return null;
    const now = accounts.ban(id, true, why);
    // A meet with marks keeps its code: if this was a mistake, its officials can finish scoring.
    for (const rec of meetsOf(id)) if (!hasMarks(rec.state)) commit({ ...rec, code: newCode() });
    storage.addLog({ by: 'auto', what: 'auto-ban', user: id });
    return now;
  };
  const me = u => ({
    user: publicUser(u) || null,
    owned: u ? [...meets.values()].filter(r => r.ownerId === u.id).map(r => ({ id: r.state.meet.id, code: r.code })) : [],
    demo: demo ? { ...DEMO_LOGIN, ...(demoId && { id: demoId }) } : null, // id: lets a second phone join this visitor's copy
    ...(u && !demo && { limit: { left: meetsLeft(u), perDay: MEETS_A_DAY, days: LIMIT_DAYS } }), // new meets today
    mail: mailer.on, // confirmation emails and "Forgot password?" are on
    ...(u && u.admin && { review: toReview().length + appeals().length }),
  });

  app.get('/healthz', (req, res) => res.json({ ok: true }));

  // ── Accounts ──
  app.get('/api/me', (req, res) => {
    const u = accounts.sessionAny(req.get('cookie'));
    res.json(u && u.banned ? { ...me(null), banned: banInfo(u) } : me(u));
  });
  app.get('/api/captcha', (req, res) => res.json(captcha.challenge()));
  app.post('/api/appeal', (req, res) => {
    const u = accounts.sessionAny(req.get('cookie'));
    if (!u || !u.banned) throw new OpError('Sign in first.', 401);
    res.json({ ...me(null), banned: banInfo(accounts.appeal(u.id, (req.body || {}).text)) });
  });
  const signedIn = (res, u) => {
    res.set('Set-Cookie', accounts.cookie(accounts.session(u)));
    if (u.banned) throw banError(u); // the cookie only lets them appeal
    res.json(me(u));
  };
  const sendLink = (kind, u) => mailer.send(kind, u, accounts.linkToken(kind, u, kind === 'reset' ? 60 * 60e3 : 3 * 864e5)).catch(e => { console.error(e); return false; });
  const needMail = () => { if (!mailer.on) throw new OpError('Email isn’t set up on this site. Ask the person who runs it.', 404); };
  app.post('/api/account/send-confirm', async (req, res) => {
    needMail();
    const u = needUser(req);
    if (!u.unverified) return res.json(me(u));
    mailsFrom.check(ip(req)); mailsTo.check(u.email); mailsFrom.count(ip(req)); mailsTo.count(u.email);
    if (!(await sendLink('confirm', u))) throw new OpError('The email could not be sent. Try again in a few minutes.', 502);
    res.json(me(u));
  });
  app.post('/api/account/confirm', (req, res) => {
    signInTries.check(ip(req)); signInTries.count(ip(req));
    accounts.confirmEmail((req.body || {}).token);
    res.json(me(user(req)));
  });
  // Answers the same, just as fast, whether or not the address has an account.
  app.post('/api/password/forgot', (req, res) => {
    needMail();
    mailsFrom.check(ip(req)); mailsFrom.count(ip(req));
    const email = String((req.body || {}).email || '').trim().toLowerCase().slice(0, 200);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new OpError('Enter a valid email address.');
    const u = accounts.storage.users().find(x => x.email === email);
    mailsTo.check(email); mailsTo.count(email);
    if (u && !u.banned) setImmediate(() => sendLink('reset', u));
    res.json({ ok: true });
  });
  app.post('/api/password/reset', async (req, res) => {
    signInTries.check(ip(req)); signInTries.count(ip(req));
    signedIn(res, await accounts.resetByLink((req.body || {}).token, (req.body || {}).password));
  });
  app.post('/api/signup', async (req, res) => {
    if (demo) throw new OpError('This is a demo, so you can’t make a real account here. Use the demo account.', 403);
    signUps.check(ip(req));
    const b = req.body || {}, giveBack = captcha.take(b.captcha), school = schoolEmail(String(b.email || '').trim().toLowerCase(), storage.trusted());
    // Counted before anything slow, so sign-ups sent at the same moment all count. School addresses don't: a whole staff can join at once.
    const join = { ip: ip(req), at: Date.now() }, signUp = { nearby: school ? 1 : nearby(join.ip), ...(b.website && { trap: true }) };
    if (!school) joined.push(join);
    let u;
    try { u = await accounts.signUp(b, undefined, { unverified: mailer.on, signUp }); } catch (e) { giveBack(); joined = joined.filter(j => j !== join); throw e; }
    signUps.count(ip(req));
    u = autoBan(u.id, findings(u, [])) || u;
    if (mailer.on && !u.banned) { mailsTo.count(u.email); sendLink('confirm', u); } // not waited for: a mail problem never blocks signing up
    signedIn(res, u);
  });
  app.post('/api/signin', async (req, res) => {
    signInTries.check(ip(req));
    signInTries.count(ip(req));
    signedIn(res, await accounts.signIn((req.body || {}).email, (req.body || {}).password));
  });
  app.post('/api/signout', (req, res) => res.set('Set-Cookie', accounts.cookie('')).json(me(null)));
  app.post('/api/profile', (req, res) => {
    const old = needUser(req), u = accounts.updateProfile(old.id, req.body || {}), banned = autoBan(u.id, findings(u, []), findings(old, []));
    if (banned) throw banError(banned);
    res.json(me(u));
  });

  app.post('/api/guide', (req, res) => res.json(me(accounts.setGuide(needUser(req).id, req.body || {}))));
  app.post('/api/picture', (req, res) => res.json(me(accounts.setPicture(needUser(req).id, (req.body || {}).image))));
  // Only the director sees their own picture. The address changes with every new one.
  app.get('/api/picture', (req, res) => {
    const u = needUser(req);
    if (!u.picture) throw new OpError('No picture', 404);
    res.set({ 'Cache-Control': req.query.v === u.picture ? 'private, max-age=31536000, immutable' : 'no-store', Vary: 'Cookie' }).type('jpeg').send(fs.readFileSync(storage.pictureFile(u.id)));
  });

  // A director's team roster. Only they can see it. Adding athletes to a meet is a separate step.
  const needRoster = req => { const u = needUser(req); if (u.unverified) throw new OpError('Confirm your email first. The link is in the email we sent you.', 403); return u; };
  const rosterRoute = (path, change) => app.post('/api/roster' + path, (req, res) => {
    const u = needRoster(req), athletes = change(storage.roster(u.id), req.body || {});
    storage.saveRoster(u.id, athletes);
    res.json({ athletes });
  });
  app.get('/api/roster', (req, res) => res.json({ athletes: storage.roster(needRoster(req).id) }));
  rosterRoute('/add', (list, b) => addToRoster(list, b.list));
  rosterRoute('/edit', (list, b) => editOnRoster(list, b.id, b.athlete));
  rosterRoute('/remove', (list, b) => (b.all === true ? [] : list.filter(a => a.id !== b.id)));

  app.post('/api/my-list', (req, res) => res.json(me(accounts.shareList(needUser(req).id, (req.body || {}).on === true))));
  app.post('/api/account/password', async (req, res) => {
    const u = needUser(req), b = req.body || {};
    signInTries.check(ip(req)); signInTries.count(ip(req));
    await accounts.checkPassword(u, b.old);
    signedIn(res, await accounts.changePassword(u.id, b.password)); // other devices are signed out
  });
  app.post('/api/account/delete', async (req, res) => {
    const u = needUser(req), b = req.body || {};
    signInTries.check(ip(req)); signInTries.count(ip(req));
    await accounts.checkPassword(u, b.password);
    if (b.meets !== 'keep' && b.meets !== 'delete') throw new OpError('Choose what happens to your meets.');
    for (const [id, rec] of [...meets]) {
      if (rec.ownerId !== u.id) continue;
      if (b.meets === 'delete') eraseMeet(id); else commit({ ...rec, ownerId: null });
    }
    accounts.deleteUser(u.id);
    res.set('Set-Cookie', accounts.cookie('')).json(me(null));
  });

  // ── Site admin: server/make-admin.js is the only way to become one ──
  const needAdmin = req => { const u = needUser(req); if (!u.admin) throw new OpError('Only a site admin can do that.', 403); return u; };
  const log = (admin, what, { user: id, meet } = {}) => storage.addLog({ by: admin.id, what, ...(id && { user: id }), ...(meet && { meet: { id: meet.id, name: meet.name } }) });
  const adminView = () => {
    const names = new Map(accounts.storage.users().map(u => [u.id, u.name])), nameOf = id => (id === 'auto' ? 'The spam check' : id ? names.get(id) || 'a deleted account' : null);
    const recs = [...meets.values()].sort((a, b) => b.createdAt - a.createdAt);
    return {
      users: accounts.storage.users().map(u => ({
        id: u.id, name: u.name, email: u.email, school: u.school, city: u.city, state: u.state, createdAt: u.createdAt,
        admin: !!u.admin, banned: u.banned || null, unverified: !!u.unverified, schoolEmail: isSchool(u),
        ...(u.bannedWhy && { why: u.bannedWhy.map(f => f.text) }), ...(u.appeal && { appeal: u.appeal }), meets: recs.filter(r => r.ownerId === u.id).length,
      })).sort((a, b) => b.createdAt - a.createdAt),
      review: toReview(),
      trusted: storage.trusted(),
      meets: recs.map(r => ({
        id: r.state.meet.id, name: r.state.meet.name, venue: r.state.meet.venue, date: r.state.meet.date, ownerId: r.ownerId, createdAt: r.createdAt,
        events: r.state.events.length, athletes: r.state.events.reduce((n, e) => n + e.flights.reduce((k, f) => k + f.athletes.length, 0), 0), initials: !!r.state.meet.initials,
      })),
      log: storage.log().slice(0, 200).map(e => ({ ts: e.ts, what: e.what, by: nameOf(e.by), user: nameOf(e.user), meet: e.meet ? e.meet.name : null })),
    };
  };
  app.get('/api/admin', (req, res) => { needAdmin(req); res.json(adminView()); });
  app.post('/api/admin/ban', (req, res) => {
    const admin = needAdmin(req), { user: id, on } = req.body || {};
    if (typeof on !== 'boolean') throw new OpError('Choose ban or unban.');
    // Unbanning settles what was found, so the same thing doesn't ban them again.
    if (!on) accounts.setReviewed(id, findings(accounts.byId(id), meetsOf(id)).concat(accounts.byId(id).bannedWhy || []).map(f => f.key));
    accounts.ban(id, on);
    // They know their meets' codes, so those stop working too.
    if (on) for (const rec of [...meets.values()]) if (rec.ownerId === id) commit({ ...rec, code: newCode() });
    log(admin, on ? 'ban' : 'unban', { user: id });
    res.json(adminView());
  });
  app.post('/api/admin/decline-appeal', (req, res) => {
    const admin = needAdmin(req), { user: id } = req.body || {};
    accounts.declineAppeal(id);
    log(admin, 'decline-appeal', { user: id });
    res.json(adminView());
  });
  app.post('/api/admin/trusted', (req, res) => {
    const admin = needAdmin(req), { domain, on } = req.body || {}, d = String(domain || '').trim().toLowerCase().replace(/^.*@/, '');
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(d) || d.length > 100) throw new OpError('Type a domain like myschool.org.');
    if (on && ANYONE.has(d)) throw new OpError('Anyone can get an address there, so it can’t be trusted.');
    const list = storage.trusted().filter(x => x !== d);
    if (on && list.length >= 500) throw new OpError('That list is full.');
    storage.saveTrusted(on ? [...list, d].sort() : list);
    log(admin, on ? 'trust' : 'untrust');
    res.json(adminView());
  });
  app.post('/api/admin/approve', (req, res) => {
    const admin = needAdmin(req), { user: id } = req.body || {};
    accounts.approve(id);
    log(admin, 'approve', { user: id });
    res.json(adminView());
  });
  // "Looks fine": only what the admin was shown is settled, so anything found since then still comes up.
  app.post('/api/admin/reviewed', (req, res) => {
    const admin = needAdmin(req), { user: id, keys } = req.body || {};
    accounts.byId(id);
    const known = (toReview().find(x => x.id === id) || { why: [] }).why.map(f => f.key);
    accounts.setReviewed(id, known.filter(k => Array.isArray(keys) && keys.includes(k)));
    log(admin, 'reviewed', { user: id });
    res.json(adminView());
  });
  app.post('/api/admin/reset-password', async (req, res) => {
    const admin = needAdmin(req), { user: id } = req.body || {};
    const password = await accounts.resetPassword(id);
    log(admin, 'reset-password', { user: id });
    res.json({ ...adminView(), password });
  });
  app.post('/api/admin/give-meet', (req, res) => {
    const admin = needAdmin(req), { user: id, meet } = req.body || {};
    const rec = find(meet), to = accounts.byId(id);
    if (to.banned) throw new OpError('That director is banned. Unban them first.');
    if (to.unverified) throw new OpError('That director hasn’t confirmed their email yet.');
    if (to.id === rec.ownerId) throw new OpError('That director already has this meet.');
    commit({ ...rec, ownerId: to.id });
    log(admin, 'give-meet', { user: id, meet: rec.state.meet });
    res.json(adminView());
  });
  app.post('/api/admin/delete-meet', (req, res) => {
    const admin = needAdmin(req), id = (req.body || {}).meet, { meet } = find(id).state;
    eraseMeet(id);
    log(admin, 'delete-meet', { meet });
    res.json(adminView());
  });
  // Every meet, in the form restore-backup.js reads. No accounts or passwords.
  app.post('/api/admin/backup', (req, res) => {
    const admin = needAdmin(req);
    log(admin, 'backup');
    res.json({ app: 'field-events-live', version: 1, savedAt: new Date().toISOString(), meets: [...meets.values()].map(({ done, ...rec }) => rec) }); // eslint-disable-line no-unused-vars
  });

  // ── Meets: reading is open to everyone and never includes a code ──
  app.get('/api/meets', (req, res) => {
    // New meets of automatically banned accounts aren't listed, so spam never shows. Ones with marks stay.
    const off = new Set(accounts.storage.users().filter(u => u.banned && u.bannedWhy).map(u => u.id));
    res.json([...meets.values()].filter(r => !off.has(r.ownerId) || hasMarks(r.state)).sort((a, b) => a.createdAt - b.createdAt).map(r => summarize(r.state)));
  });
  // A list a director chose to share. Shows their school, never their own name.
  app.get('/api/lists/:id', (req, res) => {
    const u = accounts.listOwner(req.params.id);
    if (!u) throw new OpError('This list is no longer shared.', 404);
    res.json({ school: u.school, meets: [...meets.values()].filter(r => r.ownerId === u.id).map(r => r.state.meet.id) });
  });
  app.get('/api/meets/:id', (req, res) => res.json(find(req.params.id).state));

  app.post('/api/meets', (req, res) => {
    const u = needUser(req), b = req.body || {};
    if (u.unverified) throw new OpError('Confirm your email first. The link is in the email we sent you.', 403);
    if ([...meets.values()].filter(r => r.ownerId === u.id).length >= MAX_MEETS_PER_DIRECTOR) throw new OpError('This account has too many meets. Delete one first.');
    if (!demo && !meetsLeft(u)) throw new OpError(`You’ve created ${MEETS_A_DAY} meets today, which is the limit. You can create more after midnight Pacific time.`, 429);
    const from = b.copyFrom == null ? null : find(b.copyFrom);
    if (from && from.ownerId !== u.id) throw new OpError('You can only copy your own meets.', 403);
    if (from) b.events = [];
    if (!Array.isArray(b.events) || b.events.length > 60) throw new OpError('Pick at least one field event.');
    const id = 'm-' + crypto.randomBytes(6).toString('hex');
    let state = blankMeet(id, b);
    b.events.forEach((e, i) => {
      const args = { id: `e-${id}-${i}`, flightId: `f-${id}-${i}`, name: e && e.name, kind: e && e.kind, format: e && e.format };
      state = applyOp(state, { name: 'addEvent', args }, Date.now());
    });
    if (from) state = copyMeet(state, from.state, b.rosters === true);
    const rec = { code: newCode(), ownerId: u.id, createdAt: Date.now(), state, done: [] };
    const before = findings(u, meetsOf(u.id));
    commit(rec);
    const now = accounts.patch(u.id, { made: countMeet(u) });
    const banned = autoBan(u.id, findings(now, meetsOf(u.id)), before);
    if (banned) throw banError(banned);
    res.json({ id, code: rec.code, meetsLeft: demo ? null : meetsLeft(now) });
  });

  // An official enters a code; the answer is the meet it opens and this device's key to it.
  app.post('/api/unlock', (req, res) => {
    codeTries.check(ip(req));
    const code = String((req.body || {}).code || '').toUpperCase();
    const rec = [...meets.values()].find(r => r.code === code);
    if (!rec) { codeTries.count(ip(req)); throw new OpError('That code doesn’t match any meet', 404); }
    res.json({ id: rec.state.meet.id, code: rec.code, token: accounts.meetToken(rec) });
  });
  app.post('/api/meets/:id/check', (req, res) => { const rec = find(req.params.id); needScorer(req, rec); res.json({ code: rec.code }); });

  // ── Meets: changes need the meet's key or its director's sign-in ──
  app.post('/api/meets/:id/op', (req, res) => {
    const rec = find(req.params.id), { id, op } = req.body || {};
    // A site admin may protect names on any meet, and nothing else without its code.
    const u = user(req), names = !!op && OWNER_OPS.has(op.name), admin = names && u && u.admin && !owns(req, rec) ? u : null;
    if (!admin) needScorer(req, rec);
    if (names && !admin && !owns(req, rec)) throw new OpError('Only the meet’s director can do that.', 403);
    if (typeof id !== 'string' || !/^[\w-]{8,80}$/.test(id)) throw new OpError('Bad change id');
    if (!rec.done.includes(id)) { // a resend after a dropped connection is not applied twice
      const state = applyOp(rec.state, op, Date.now());
      commit({ ...rec, state, done: [...rec.done, id].slice(-2000) });
      broadcast(state);
      // Only the director's own changes can ban them. What someone else types with the code goes to Review.
      if (owns(req, rec)) autoBan(rec.ownerId, meetFindings(state), meetFindings(rec.state));
      if (admin) log(admin, op.name === 'useInitials' ? 'initials' : 'hide-name', { meet: state.meet });
    }
    res.json(find(req.params.id).state);
  });
  app.post('/api/meets/:id/new-code', (req, res) => {
    const rec = find(req.params.id); needScorer(req, rec);
    const next = { ...rec, code: newCode() };
    commit(next);
    res.json({ id: req.params.id, code: next.code, token: accounts.meetToken(next) });
  });
  app.post('/api/meets/:id/delete', (req, res) => {
    const rec = find(req.params.id);
    if (!owns(req, rec)) throw new OpError('Only the meet’s director can delete it.', 403);
    eraseMeet(req.params.id);
    res.json({ ok: true });
  });
  if (demo) app.post('/api/meets/demo/reset', (req, res) => {
    const rec = find('demo'); needScorer(req, rec);
    const state = { ...freshDemo(), rev: rec.state.rev + 1 };
    commit({ ...rec, state });
    broadcast(state);
    res.json(state);
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  if (!demo) app.get('/demo.html', (req, res) => res.redirect('/')); // the demo's start page belongs to the demo site
  app.use(express.static(PUBLIC, { setHeaders: r => r.set('Cache-Control', 'no-cache') }));
  app.use((req, res) => res.status(404).type('text').send('Page not found'));

  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    const known = err instanceof OpError || (err.status >= 400 && err.status < 500);
    if (!known) console.error(err);
    res.status(known ? err.status : 500).json({ ...(err.banned && { banned: err.banned }), error: err instanceof OpError ? err.message : known ? 'That request was not valid' : 'The server could not save that' });
  });

  function eraseMeet(id) {
    storage.deleteMeet(id);
    meets.delete(id);
    for (const c of wss.clients) if (c.meetId === id) c.close(4004, 'deleted');
  }

  // ── Live updates: each page follows one meet ──
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  const broadcast = state => {
    const msg = JSON.stringify(state);
    for (const c of wss.clients) if (c.meetId === state.meet.id && c.readyState === WebSocket.OPEN) c.send(msg);
  };
  wss.on('connection', (ws, req) => {
    ws.on('error', () => {});
    ws.meetId = new URL(req.url, 'http://x').searchParams.get('meet');
    const rec = meets.get(ws.meetId);
    if (!rec) return ws.close(4004, 'deleted');
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.send(JSON.stringify(rec.state));
  });
  const beat = setInterval(() => {
    for (const c of wss.clients) { if (!c.alive) c.terminate(); else { c.alive = false; c.ping(); } }
  }, 25e3);
  server.on('close', () => clearInterval(beat));
  server.stop = () => { for (const c of wss.clients) c.terminate(); server.close(); server.closeAllConnections(); };
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  const server = process.env.DEMO_SITE === '1' ? await createDemoSite({ dir: os.tmpdir(), createServer }) : await createServer({ dataDir: process.env.DATA_DIR || 'data', demo: process.env.DEMO === '1' });
  server.listen(port, '0.0.0.0', () => console.log(`Field Events Live is on http://localhost:${port}`));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.stop(); process.exit(0); });
}
