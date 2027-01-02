// accounts.js: meet director accounts, passwords and signed tokens.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { OpError } from '../shared/ops.js';
import { US_STATES } from '../shared/us-states.js';

const scrypt = promisify(crypto.scrypt);
const SESSION_DAYS = 90;
const GUIDE_STEPS = ['practice', 'officials', 'share']; // the other steps are read from the director's meets
const clean = (v, max) => String(v ?? '').trim().slice(0, max);

export async function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: (await scrypt(String(password), salt, 32, { N: 32768, r: 8, maxmem: 64 * 1024 * 1024 })).toString('hex') };
}
// Easy to read out: no letters or digits that look alike.
export function randomPassword() {
  const from = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => from[crypto.randomInt(from.length)]).join('')).join('-');
}
export function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 8) throw new OpError('Use at least 8 characters for the password.');
  if (password.length > 200) throw new OpError('That password is too long.');
}
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

function profile(p) {
  const school = clean(p.school, 80), city = clean(p.city, 60), state = clean(p.state, 2).toUpperCase();
  if (!school) throw new OpError('Enter your school.');
  if (!city) throw new OpError('Enter your city.');
  if (!US_STATES.some(s => s[0] === state)) throw new OpError('Choose your state.');
  const extra = {}; // optional, and left as they are when a page doesn't send them
  for (const k of ['section', 'league', 'division']) if (p[k] !== undefined) extra[k] = clean(p[k], 60).replace(/\s+/g, ' ');
  return { school, city, state, ...extra };
}
export const publicUser = u => u && { id: u.id, name: u.name, displayName: u.displayName || '', picture: u.picture || null, email: u.email, school: u.school, city: u.city, state: u.state, section: u.section || '', league: u.league || '', division: u.division || '', listId: u.listId || null, guide: u.guide || null, ...(u.admin && { admin: true }), ...(u.unverified && { unverified: true }) };

export class Accounts {
  constructor(storage) { this.storage = storage; }
  sign(text) { return crypto.createHmac('sha256', this.storage.secret).update(text).digest('hex'); }

  // An official's key for one meet. A new code makes every earlier key stop working.
  meetToken(rec) { return this.sign('meet:' + rec.state.meet.id + ':' + rec.code); }
  validMeetToken(rec, token) { return !!token && same(token, this.meetToken(rec)); }

  // A password change makes earlier sign-ins stop working, because part of the hash is signed in.
  session(u) { const body = u.id + '.' + (Date.now() + SESSION_DAYS * 864e5); return body + '.' + this.sign('user:' + body + ':' + u.hash); }
  sessionUser(cookieHeader) { const u = this.sessionAny(cookieHeader); return u && !u.banned ? u : null; }
  // Also someone banned, who can only read why and appeal.
  sessionAny(cookieHeader) {
    const m = /(?:^|;\s*)fel_session=([^;]+)/.exec(cookieHeader || '');
    if (!m) return null;
    const [id, exp, sig] = m[1].split('.');
    const u = this.storage.users().find(x => x.id === id);
    return u && Number(exp) > Date.now() && same(sig, this.sign('user:' + id + '.' + exp + ':' + u.hash)) ? u : null;
  }
  cookie(value) {
    return `fel_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${value ? SESSION_DAYS * 86400 : 0}` + (process.env.FLY_APP_NAME ? '; Secure' : '');
  }

  async signUp(p, id = 'u-' + crypto.randomBytes(8).toString('hex'), { unverified = false, signUp = null } = {}) { // signUp: what spam-check.js looks at
    const name = clean(p.name, 80), email = clean(p.email, 200).toLowerCase();
    if (!name) throw new OpError('Enter your name.');
    const where = profile(p);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new OpError('Enter a valid email address.');
    checkPassword(p.password);
    const taken = () => this.storage.users().some(u => u.email === email);
    const exists = 'There is already an account for that email. Sign in instead.';
    if (taken()) throw new OpError(exists, 409);
    const secret = await hashPassword(p.password);
    if (taken()) throw new OpError(exists, 409); // someone signed up with it while we were hashing
    const u = { id, name, email, ...where, ...secret, createdAt: Date.now(), guide: { done: [], hidden: false }, ...(unverified && { unverified: true }), ...(signUp && { signUp }) };
    this.storage.saveUsers([...this.storage.users(), u]);
    return u;
  }
  async signIn(email, password) {
    const u = this.storage.users().find(x => x.email === clean(email, 200).toLowerCase());
    const { hash } = await hashPassword(String(password ?? '').slice(0, 200), u ? u.salt : '00'); // same work either way
    if (!u || !same(hash, u.hash)) throw new OpError('That email and password don’t match an account.', 401);
    return u;
  }
  byId(id) { return this.storage.users().find(u => u.id === id) || (() => { throw new OpError('That account no longer exists.', 404); })(); }
  patch(id, change) { this.storage.saveUsers(this.storage.users().map(u => (u.id === id ? { ...u, ...change } : u))); return this.byId(id); }
  // Lets in someone whose confirmation email never arrived: the admin is vouching for them.
  approve(id) { this.byId(id); this.patch(id, { unverified: undefined }); }
  // New directors used to wait for approval. Anyone still waiting when that ended is let in.
  endWaiting() {
    const all = this.storage.users();
    if (all.some(u => u.pending)) this.storage.saveUsers(all.map(({ pending, ...u }) => u)); // eslint-disable-line no-unused-vars
  }
  // Remembers which findings an admin has looked at and found fine.
  setReviewed(id, keys) { const u = this.byId(id); return this.patch(id, { reviewed: [...new Set([...(u.reviewed || []), ...keys])].slice(-200) }); }

  // Links sent by email. The signature covers what the link is allowed to change, so nothing needs to be stored:
  // a reset link stops working once the password has changed.
  linkToken(kind, u, ms) { const body = u.id + '.' + (Date.now() + ms); return body + '.' + this.linkSign(kind, body, u); }
  linkSign(kind, body, u) { return this.sign(`${kind}:${body}:${u.email}:${kind === 'reset' ? u.hash : ''}`); }
  linkUser(kind, token) {
    const [id, exp, sig] = String(token ?? '').split('.'), u = this.storage.users().find(x => x.id === id);
    if (!u || u.banned || !(Number(exp) > Date.now()) || !same(sig, this.linkSign(kind, id + '.' + exp, u))) {
      throw new OpError(kind === 'reset' ? 'This link has expired or was already used. Ask for a new one.' : 'This link has expired. Sign in and send a new one.', 410);
    }
    return u;
  }
  confirmEmail(token) { const u = this.linkUser('confirm', token); return u.unverified ? this.patch(u.id, { unverified: undefined }) : u; }
  // Using the link also proves the address is theirs.
  async resetByLink(token, next) {
    checkPassword(next);
    const secret = await hashPassword(next), u = this.linkUser('reset', token); // checked last, so one link can't be used twice at once
    return this.patch(u.id, { ...secret, unverified: undefined });
  }
  async changePassword(id, next) {
    checkPassword(next);
    const secret = await hashPassword(next);
    return this.patch(id, secret);
  }
  // A new random password, shown once to the admin who asked for it.
  async resetPassword(id) {
    if (this.byId(id).admin) throw new OpError('A site admin’s password can’t be reset here.', 403);
    const password = randomPassword();
    await this.changePassword(id, password);
    return password;
  }
  async checkPassword(u, password) {
    const { hash } = await hashPassword(String(password ?? '').slice(0, 200), u.salt);
    if (!same(hash, u.hash)) throw new OpError('That password is not right.', 403);
  }
  // Ends every sign-in and stops new ones. Unbanning needs the person to sign in again.
  // why: the findings behind an automatic ban. A new ban can be appealed once, whoever made it.
  ban(id, on, why) {
    const u = this.byId(id);
    if (u.admin) throw new OpError('Site admins can’t be banned.', 403);
    if (!on) return this.patch(id, { banned: null, bannedWhy: undefined, appeal: undefined, made: u.made && { ...u.made, hits: 0 } });
    return u.banned ? u : this.patch(id, { banned: Date.now(), bannedWhy: why, appeal: undefined });
  }
  appeal(id, text) {
    const u = this.byId(id), words = clean(text, 1000);
    if (u.appeal) throw new OpError('You already appealed.', 409);
    if (words.length < 10) throw new OpError('Write a sentence or two about who you are and your school.');
    return this.patch(id, { appeal: { text: words, at: Date.now() } });
  }
  declineAppeal(id) {
    const u = this.byId(id);
    if (!u.banned || !u.appeal) throw new OpError('There is no appeal to answer.', 409);
    return this.patch(id, { appeal: { ...u.appeal, declined: Date.now() } });
  }
  // The page sends a small square JPEG it has already cropped. null removes the picture.
  setPicture(id, base64) {
    this.byId(id);
    if (base64 === null) { const u = this.patch(id, { picture: undefined }); this.storage.deletePicture(id); return u; }
    const data = typeof base64 === 'string' && base64.length <= 55000 ? Buffer.from(base64, 'base64') : null;
    if (!data || data.length < 100 || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new OpError('That picture can’t be used. Try another one.');
    this.storage.savePicture(id, data);
    return this.patch(id, { picture: crypto.randomBytes(6).toString('hex') }); // a new value each time, so pages load the new one
  }
  // The getting started guide: which steps the director ticked off, and whether they closed it.
  setGuide(id, p) {
    const done = Array.isArray(p.done) ? GUIDE_STEPS.filter(k => p.done.includes(k)) : [];
    return this.patch(id, { guide: { done, hidden: p.hidden === true } });
  }
  deleteUser(id) { this.storage.deletePicture(id); this.storage.deleteRoster(id); this.storage.saveUsers(this.storage.users().filter(u => u.id !== id)); }
  // A director's public list of meets has its own random address, made when they choose to share it.
  shareList(id, on) {
    this.storage.saveUsers(this.storage.users().map(u => (u.id !== id ? u : { ...u, listId: on ? u.listId || crypto.randomBytes(6).toString('hex') : null })));
    return this.storage.users().find(u => u.id === id);
  }
  listOwner(listId) { return this.storage.users().find(u => u.listId && u.listId === listId && !u.banned); }
  updateProfile(id, p) {
    const name = clean(p.name, 80);
    if (!name) throw new OpError('Enter your name.');
    const where = profile(p);
    if (p.displayName !== undefined) where.displayName = clean(p.displayName, 40).replace(/\s+/g, ' ');
    return this.patch(id, { name, ...where });
  }
}
