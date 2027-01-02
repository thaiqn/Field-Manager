import crypto from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { Resend } from 'resend';
import { Mailer } from '../server/mail.js';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { execFileSync } from 'node:child_process';
import { createServer } from '../server/index.js';
import { createDemoSite } from '../server/demo-site.js';
import { applyOp, blankMeet } from '../shared/ops.js';
import { rank } from '../client/suggest.js';
import { shortName } from '../shared/ops.js';
import { eventResults, pointsFor, teamPoints, fmtPoints } from '../shared/results.js';
import { hasWind } from '../shared/events.js';
import { marks as M } from '../shared/marks.js';
import { hytek } from '../client/hytek-export.js';
import { findings, schoolEmail, today, countMeet, meetsLeft } from '../server/spam-check.js';
import { guessTeamColumns, readTeam, teamFor, teamEntries, teamName } from '../shared/team.js';
import { tickerMeets } from '../shared/ticker.js';
import { parseSeed, parseTable, guessColumns, listEvents, matchEvent, readRoster } from '../shared/roster.js';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fel-'));
let n = 0;
// Everything saved on disk, as one string.
const allData = d => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => fs.readFileSync(path.join(f.parentPath, f.name), 'utf8')).join('\n');
// What a browser does when someone ticks "I'm not a robot".
async function solve(url) {
  const { salt, goal, sig, most } = await (await fetch(url + '/api/captcha')).json();
  for (let n = 0; n < most; n++) if (crypto.createHash('sha256').update(salt + '.' + n).digest('hex') === goal) return { salt, goal, sig, n };
}
async function start(dataDir = dir(), opts = {}) {
  const s = await createServer({ dataDir, ...opts });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + s.address().port;
  const call = async (p, body, headers = {}) => {
    if (p === '/signup' && !('captcha' in body)) body = { ...body, captcha: await solve(url) };
    const r = await fetch(url + '/api' + p, body === undefined ? { headers } : { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  const op = (id, name, args, headers, changeId = 'change-' + String(n++).padStart(6, '0')) => call(`/meets/${id}/op`, { id: changeId, op: { name, args } }, headers);
  const signUp = async email => ({ cookie: (await call('/signup', { name: 'Test Coach', email, password: 'long-enough', school: 'Test High', city: 'Town', state: 'CA' })).cookie });
  return { url, call, op, signUp, dataDir, stop: () => new Promise(r => { s.on('close', r); s.stop(); }) };
}
const MEET = { name: 'Home Meet', venue: 'Track', date: '', dateISO: null, events: [{ name: 'Boys Shot Put', kind: 'horizontal', format: 'final3' }, { name: 'Girls High Jump', kind: 'vertical', format: 'five-alive' }] };
// A meet with a director, an unlocked official and one athlete per event.
async function withMeet(a) {
  const director = await a.signUp('coach@example.com');
  const { id, code } = (await a.call('/meets', MEET, director)).body;
  const official = { 'x-meet-token': (await a.call('/unlock', { code })).body.token };
  const [shot, high] = (await a.call('/meets/' + id)).body.events.map(e => ({ eid: e.id, fid: e.flights[0].id }));
  await a.op(id, 'addAthlete', { ...shot, id: 'a-shot1', name: 'Shot Athlete', team: 'MHS', bib: '1', seedM: 12 }, official);
  await a.op(id, 'addAthlete', { ...high, id: 'a-high1', name: 'High Athlete', team: 'MHS', bib: '2', seedM: 1.4 }, official);
  return { id, code, director, official, shot, high, mark: (v, round = 0) => ({ ...shot, athleteId: 'a-shot1', round, entry: { t: 'mark', v } }) };
}

test('marks, codes, unlocked phones and sign-ins survive a restart', async () => {
  let a = await start(); const m = await withMeet(a);
  assert.equal((await a.op(m.id, 'recordMark', m.mark(12.34), m.official)).status, 200);
  await a.stop(); a = await start(a.dataDir);
  assert.equal((await a.call('/meets/' + m.id)).body.events[0].flights[0].marks['a-shot1'][0].v, 12.34);
  assert.deepEqual((await a.call('/me', undefined, m.director)).body.owned, [{ id: m.id, code: m.code }]);
  assert.equal((await a.op(m.id, 'recordMark', m.mark(12.5, 1), m.official)).status, 200);
  await a.stop();
});

test('spectators get live updates and never see a code, an email or a password', async () => {
  const a = await start(), m = await withMeet(a);
  const ws = new WebSocket(a.url.replace('http', 'ws') + '/ws?meet=' + m.id);
  const messages = []; ws.on('message', d => messages.push(String(d)));
  await new Promise(r => ws.once('message', r));
  const next = new Promise(r => ws.once('message', r));
  await a.op(m.id, 'recordMark', m.mark(10), m.official); await next;
  assert.match(messages[1], /"v":10/);
  const seen = messages.join('') + JSON.stringify([(await a.call('/meets')).body, (await a.call('/meets/' + m.id)).body, (await a.call('/me')).body]);
  for (const secret of [m.code, 'coach@example.com', 'long-enough', 'ownerId']) assert.ok(!seen.includes(secret), secret);
  assert.ok(!fs.readFileSync(path.join(a.dataDir, 'users.json'), 'utf8').includes('long-enough'));
  await a.stop();
});

test('only this meet’s officials and director can change it; only the director can delete it', async () => {
  const a = await start(), m = await withMeet(a), other = await a.signUp('other@example.com');
  const theirs = (await a.call('/meets', MEET, other)).body;
  const theirToken = { 'x-meet-token': (await a.call('/unlock', { code: theirs.code })).body.token };
  for (const h of [{}, other, theirToken, { 'x-meet-token': 'x' }, { cookie: 'fel_session=x.1.y' }]) {
    assert.equal((await a.op(m.id, 'recordMark', m.mark(9), h)).status, 401);
    assert.equal((await a.call(`/meets/${m.id}/new-code`, {}, h)).status, 401);
  }
  assert.equal((await a.op(m.id, 'recordMark', m.mark(9), m.director)).status, 200);
  for (const h of [{}, other, m.official]) assert.equal((await a.call(`/meets/${m.id}/delete`, {}, h)).status, 403);
  assert.equal((await a.call('/meets', MEET)).status, 401);
  assert.equal((await a.call(`/meets/${m.id}/delete`, {}, m.director)).status, 200);
  assert.equal((await a.call('/meets/' + m.id)).status, 404);
  assert.ok(!allData(a.dataDir).includes('Shot Athlete'));
  await a.stop();
});

test('a new code stops the old code and phones that used it', async () => {
  const a = await start(), m = await withMeet(a);
  const next = (await a.call(`/meets/${m.id}/new-code`, {}, m.director)).body;
  assert.equal((await a.call('/unlock', { code: m.code })).status, 404);
  assert.equal((await a.op(m.id, 'recordMark', m.mark(9), m.official)).status, 401);
  assert.equal((await a.op(m.id, 'recordMark', m.mark(9), { 'x-meet-token': next.token })).status, 200);
  await a.stop();
});

test('a resent change is applied once; the same jump scored by two officials is refused', async () => {
  const a = await start(), m = await withMeet(a);
  const miss = { ...m.high, athleteId: 'a-high1', heightIdx: 0, prev: '', next: 'X' };
  assert.equal((await a.op(m.id, 'setBarAttempt', miss, m.official, 'same-id-123')).status, 200);
  assert.equal((await a.op(m.id, 'setBarAttempt', miss, m.official, 'same-id-123')).status, 200);
  assert.equal((await a.op(m.id, 'setBarAttempt', miss, m.official)).status, 409);
  assert.equal((await a.call('/meets/' + m.id)).body.events[1].flights[0].attempts['a-high1'][0], 'X');
  await a.stop();
});

test('bad input is refused and changes nothing', async () => {
  const a = await start(), m = await withMeet(a), before = (await a.call('/meets/' + m.id)).body;
  const bad = [['recordMark', m.mark(-1)], ['recordMark', m.mark(3, 99)], ['recordMark', m.mark(3, 3)], ['recordMark', { ...m.mark(3), athleteId: '__proto__' }],
    ['constructor', {}], ['setTeamColor', { team: 'MHS', hex: 'red;x' }], ['addEvent', { id: m.shot.eid, flightId: 'f-zzzz1', name: 'x', kind: 'vertical' }]];
  for (const [name, args] of bad) { const r = await a.op(m.id, name, args, m.official); assert.ok(r.status >= 400 && r.status < 500, name + r.status); }
  assert.deepEqual((await a.call('/meets/' + m.id)).body, before);
  const form = await fetch(a.url + `/api/meets/${m.id}/delete`, { method: 'POST', headers: m.director, body: 'x=1' });
  assert.equal(form.status, 415);
  await a.stop();
});

test('accounts: wrong passwords, repeated emails, signing out and guessing limits', async () => {
  const a = await start(); await a.signUp('coach@example.com');
  assert.ok((await a.call('/signup', { name: 'B', email: 'Coach@Example.com', password: 'long-enough' })).status >= 400);
  assert.ok((await a.call('/signup', { name: 'B', email: 'b@example.com', password: 'short' })).status >= 400);
  assert.ok((await a.call('/signin', { email: 'coach@example.com', password: 'nope' })).status >= 400);
  assert.equal((await a.call('/signin', { email: 'COACH@example.com', password: 'long-enough' })).status, 200);
  for (let i = 0; i < 20; i++) await a.call('/signin', { email: 'coach@example.com', password: 'nope' });
  assert.equal((await a.call('/signin', { email: 'coach@example.com', password: 'long-enough' })).status, 429);
  for (let i = 0; i < 30; i++) await a.call('/unlock', { code: 'WRONG!' });
  assert.equal((await a.call('/unlock', { code: 'WRONG!' })).status, 429);
  await a.stop();
});

test('top finishers go to one Finals, and corrections re-pick them until Finals start', async () => {
  const a = await start(), m = await withMeet(a), go = (name, args) => a.op(m.id, name, args, m.official);
  const ev = async () => (await a.call('/meets/' + m.id)).body.events[0];
  await go('setFinalsSize', { eid: m.shot.eid, size: 1 });
  await go('addAthlete', { ...m.shot, id: 'a-shot2', name: 'Two', team: 'LAHS', bib: '3', seedM: 11 });
  for (const r of [0, 1, 2]) { await go('recordMark', m.mark(10, r)); await go('recordMark', { ...m.mark(11, r), athleteId: 'a-shot2' }); }
  assert.deepEqual((await ev()).finals.athleteIds, ['a-shot2']);
  await go('recordMark', m.mark(12, 2));
  assert.deepEqual((await ev()).finals.athleteIds, ['a-shot1']);
  const final = { ...m.mark(13, 3), fid: m.shot.eid + '-finals' };
  assert.equal((await go('recordMark', { ...final, athleteId: 'a-shot2' })).status, 409);
  assert.equal((await go('recordMark', final)).status, 200);
  await go('recordMark', { ...m.mark(14, 2), athleteId: 'a-shot2' });
  assert.deepEqual((await ev()).finals.athleteIds, ['a-shot1']);
  assert.equal((await go('setEventFormat', { eid: m.shot.eid, format: 'open4' })).status, 409);
  await a.stop();
});

test('demo meets exist only in demo mode', async () => {
  const live = await start();
  assert.deepEqual((await live.call('/meets')).body, []);
  assert.equal((await live.call('/me')).body.demo, null);
  await live.stop();
  const demo = await start(dir(), { demo: true });
  assert.equal((await demo.call('/meets')).body.length, 2);
  const { token } = (await demo.call('/unlock', { code: 'TROJAN' })).body;
  assert.equal((await demo.call('/meets/demo/reset', {}, { 'x-meet-token': token })).status, 200);
  await demo.stop();
});

test('a damaged meet file, or Fly without its volume, stops startup', async () => {
  const d = dir(); await (await start(d)).stop();
  fs.writeFileSync(path.join(d, 'meets', 'm-1.json'), '{"half');
  await assert.rejects(createServer({ dataDir: d }));
  process.env.FLY_APP_NAME = 'x';
  const onRoot = path.join('/', 'fel-test-' + process.pid);
  try { await assert.rejects(createServer({ dataDir: onRoot }), /not on a Fly volume/); }
  finally { delete process.env.FLY_APP_NAME; fs.rmSync(onRoot, { recursive: true, force: true }); }
});

test('short names keep only a first initial and the last name', () => {
  for (const [full, short] of [['Anna Lee', 'A. Lee'], ['anna  marie lee', 'A. lee'], ['Lee, Anna', 'A. Lee'], ['Mary De La Cruz', 'M. De La Cruz'], ['Jean-Luc Picard', 'J. Picard'],
    ['Sam Hill Jr.', 'S. Hill Jr.'], ['Ana García-López', 'A. García-López'], ['Cher', 'C.'], ['A. Lee', 'A. Lee'], ['Élodie Roy', 'É. Roy']]) assert.equal(shortName(full), short);
});

test('initials and hidden names: director only, full names leave the stored data, marks stay', async () => {
  const a = await start(), m = await withMeet(a);
  await a.op(m.id, 'recordMark', m.mark(12.34), m.official);
  for (const [op, args] of [['useInitials', {}], ['hideAthlete', { ...m.shot, athleteId: 'a-shot1' }]]) assert.equal((await a.op(m.id, op, args, m.official)).status, 403);
  await a.op(m.id, 'addAthlete', { ...m.shot, id: 'a-shot2', name: 'Secret Person', team: 'MHS', bib: 'LEAGUE-778812', seedM: 11 }, m.official);
  await a.op(m.id, 'hideAthlete', { ...m.shot, athleteId: 'a-shot2' }, m.director);
  assert.ok(!/Secret|778812/.test(allData(a.dataDir)));
  await a.op(m.id, 'useInitials', {}, m.director);
  await a.op(m.id, 'addAthlete', { ...m.shot, id: 'a-shot3', name: 'Later Arrival', team: 'MHS', bib: '', seedM: 11 }, m.official);
  const f = (await a.call('/meets/' + m.id)).body.events[0].flights[0];
  assert.deepEqual(f.athletes.map(x => x.name), ['S. Athlete', 'Athlete hidden', 'L. Arrival']);
  assert.equal(f.marks['a-shot1'][0].v, 12.34);
  assert.ok(!/Shot Athlete|High Athlete|Later/.test(allData(a.dataDir)));
  await a.stop();
});

test('location and league fields: saved, checked, and kept when an older page leaves them out', async () => {
  const a = await start(), m = await withMeet(a), base = { name: 'Home Meet', venue: 'Track', date: '', dateISO: null };
  assert.equal((await a.op(m.id, 'updateMeet', { ...base, state: 'CA', section: 'CIF Central Coast', league: 'SCVAL', city: 'Milpitas' }, m.official)).status, 200);
  await a.op(m.id, 'updateMeet', { ...base, name: 'Renamed' }, m.official);
  const meet = (await a.call('/meets')).body[0].meet;
  assert.deepEqual([meet.name, meet.state, meet.league], ['Renamed', 'CA', 'SCVAL']);
  assert.equal((await a.op(m.id, 'updateMeet', { ...base, state: 'ZZ' }, m.official)).status, 400);
  const made = (await a.call('/meets', { ...MEET, state: 'CA', division: 'Division 1', initials: true }, m.director)).body;
  const got = (await a.call('/meets/' + made.id)).body.meet;
  assert.deepEqual([got.state, got.division, got.initials], ['CA', 'Division 1', true]);
  await a.stop();
});

test('a shared list shows one director’s meets and school, and stops when they say so', async () => {
  const a = await start(), m = await withMeet(a), other = await a.signUp('other@example.com');
  await a.call('/meets', MEET, other);
  assert.equal((await a.call('/my-list', { on: true })).status, 401);
  const { listId } = (await a.call('/my-list', { on: true }, m.director)).body.user;
  assert.deepEqual((await a.call('/lists/' + listId)).body, { school: 'Test High', meets: [m.id] });
  await a.call('/my-list', { on: false }, m.director);
  for (const id of [listId, 'null', 'undefined']) assert.equal((await a.call('/lists/' + id)).status, 404);
  await a.stop();
});

test('deleting an account needs the password, erases the person, and keeps or deletes their meets', async () => {
  for (const meets of ['keep', 'delete']) {
    const a = await start(), m = await withMeet(a);
    assert.equal((await a.call('/account/delete', { password: 'wrong', meets }, m.director)).status, 403);
    assert.equal((await a.call('/account/delete', { password: 'long-enough' }, m.director)).status, 400);
    assert.equal((await a.call('/account/delete', { password: 'long-enough', meets }, m.director)).status, 200);
    assert.ok(!/coach@example|Test Coach/.test(allData(a.dataDir)));
    assert.equal((await a.call('/me', undefined, m.director)).body.user, null);
    assert.equal((await a.call('/meets/' + m.id)).status, meets === 'keep' ? 200 : 404);
    assert.equal((await a.op(m.id, 'recordMark', m.mark(9), m.official)).status, meets === 'keep' ? 200 : 404);
    assert.equal((await a.call(`/meets/${m.id}/delete`, {}, m.director)).status, meets === 'keep' ? 403 : 404);
    await a.stop();
  }
});

test('pages may load only from this site, and results stay out of search engines', async () => {
  const a = await start();
  for (const f of fs.readdirSync('public').filter(x => x.endsWith('.html'))) {
    const html = fs.readFileSync('public/' + f, 'utf8');
    assert.ok(!/(src|href)="(https?:)?\/\/(?!((live|demo)\.)?milpitasxctf\.com)/.test(html), f);
    assert.match((await fetch(a.url + '/' + f)).headers.get('content-security-policy'), /^default-src 'self';/);
  }
  assert.equal((await fetch(a.url + '/live.html')).headers.get('x-robots-tag'), 'noindex');
  assert.equal((await fetch(a.url + '/privacy.html')).headers.get('x-robots-tag'), null);
  await a.stop();
});

test('a profile keeps its section, league and division, also when an older page leaves them out', async () => {
  const a = await start(), m = await withMeet(a), base = { name: 'Test Coach', school: 'Test High', city: 'Milpitas', state: 'CA' };
  const save = async p => (await a.call('/profile', p, m.director)).body.user;
  const got = await save({ ...base, section: 'CIF  Central Coast ', league: 'SCVAL', division: 'De Anza' });
  assert.deepEqual([got.section, got.league, got.division], ['CIF Central Coast', 'SCVAL', 'De Anza']);
  assert.equal((await save(base)).league, 'SCVAL');
  assert.equal((await save({ ...base, league: '' })).league, '');
  const fresh = (await a.call('/signup', { ...base, email: 'new@example.com', password: 'long-enough', league: 'BVAL' })).body.user;
  assert.deepEqual([fresh.league, fresh.section], ['BVAL', '']);
  await a.stop();
});

test('new directors start with the guide, and their progress is kept', async () => {
  const a = await start(), who = await a.signUp('new@example.com');
  const guide = async () => (await a.call('/me', undefined, who)).body.user.guide;
  assert.deepEqual(await guide(), { done: [], hidden: false });
  await a.call('/guide', { done: ['share', 'practice', 'practice', 'nonsense', {}], hidden: 'yes' }, who);
  assert.deepEqual(await guide(), { done: ['practice', 'share'], hidden: false });
  await a.call('/guide', { done: ['practice'], hidden: true }, who);
  assert.deepEqual(await guide(), { done: ['practice'], hidden: true });
  assert.equal((await a.call('/guide', { done: [] })).status, 401);
  // Accounts from before the guide don't have one until they ask for it.
  const file = path.join(a.dataDir, 'users.json'), users = JSON.parse(fs.readFileSync(file, 'utf8'));
  await a.stop();
  fs.writeFileSync(file, JSON.stringify(Array.isArray(users) ? users.map(({ guide: _, ...u }) => u) : users)); // eslint-disable-line no-unused-vars
  const b = await start(a.dataDir);
  assert.equal((await b.call('/me', undefined, who)).body.user.guide, null);
  await b.stop();
});

test('spam check: points out odd accounts, leaves real names alone', () => {
  const u = { name: 'Pat Lee', school: 'Milpitas High School', city: 'Milpitas', email: 'pat@example.com' }, keys = (x, meets = []) => findings({ ...u, ...x }, meets).map(f => f.key.split(':')[0]);
  for (const name of ['Pat Lee', 'Ng', 'Loan Nguyen', 'Mike Krzyzewski', 'DeShawn McKnight', 'Hirschfeld Schwartz', 'MacKenzie LaRue', 'Lynch', 'José Ñandú', 'J.R. Smith', '李小龍', 'Robert St. John III']) assert.deepEqual(keys({ name }), [], name);
  for (const school of ['PS 118', 'St. Mary’s', 'Cristo Rey', 'MVHS', 'Wm. S. Hart High']) assert.deepEqual(keys({ school }), [], school);
  assert.deepEqual(keys({ name: 'xkjhdfgq' }), ['name']);
  assert.deepEqual(keys({ name: 'BfGotRwQaZe' }), ['name']);
  assert.deepEqual(keys({ name: 'Win at www.example.test' }), ['name']);
  assert.deepEqual(keys({ school: 'Best Casino Bonus' }), ['school']);
  assert.deepEqual(keys({ email: 'a@mail.yopmail.com' }), ['email']);
  assert.deepEqual(keys({ signUp: { trap: true, nearby: 4 } }), ['trap', 'network']);
  assert.deepEqual(keys({ signUp: { nearby: 3 } }), []);
  const meet = (id, name, createdAt) => ({ createdAt, state: { meet: { id, name, venue: 'Track' }, events: [] } });
  assert.deepEqual([keys({ made: { hits: 3 } }), keys({ made: { hits: 4, lastHit: 'x' } })], [[], ['limit']]);
  assert.deepEqual(keys({}, [meet('m1', 'Buy at shop.xyz', 1)]), ['meet']);
});

const coach = (email, more) => ({ name: 'Pat Lee', email, password: 'long-enough', school: 'Test High', city: 'Town', state: 'CA', ...more });
async function withBoss(opts) {
  const a = await start(undefined, opts), boss = await a.signUp('boss@example.com');
  execFileSync(process.execPath, ['server/make-admin.js', 'boss@example.com'], { env: { ...process.env, DATA_DIR: a.dataDir }, stdio: 'pipe' });
  const admin = async () => (await a.call('/admin', undefined, boss)).body, act = (p, b) => a.call('/admin/' + p, b, boss);
  return { a, boss, admin, act, find: async email => (await admin()).users.find(u => u.email === email) };
}

test('school and district emails are recognized, lookalikes are not', () => {
  for (const d of ['stanford.edu', 'musd.org', 'fuhsd.org', 'sjusd.org', 'staff.sfusd.k12.ca.us', 'sanleandro.k12.ca.us', 'seattleschools.org', 'austinisd.org', 'sduhsd.net']) assert.ok(schoolEmail('a@' + d), d);
  for (const d of ['gmail.com', 'tradeusd.com', 'stanford.edu.co', 'myk12.ca', 'k12.ca.us.evil.com', 'bcp.org']) assert.ok(!schoolEmail('a@' + d), d);
  assert.ok(schoolEmail('a@staff.bcp.org', ['bcp.org']) && !schoolEmail('a@notbcp.org', ['bcp.org']));
});

test('sign-up needs a captcha answer that works once', async () => {
  const a = await start(), go = (email, captcha, more) => a.call('/signup', coach(email, { captcha, ...more }));
  assert.equal((await go('a@example.com', null)).status, 428);
  const answer = await solve(a.url);
  assert.equal((await go('a@example.com', { ...answer, n: answer.n + 1 })).status, 428);
  assert.equal((await go('a@example.com', { ...answer, salt: '00.9999999999999' })).status, 428);
  assert.equal((await go('a@example.com', answer, { password: 'short' })).status, 400); // a typo doesn't use it up
  assert.equal((await go('a@example.com', answer)).status, 200);
  assert.equal((await go('b@example.com', answer)).status, 428);
  await a.stop();
});

test('spam is banned automatically; the person can appeal once and an admin can unban', async () => {
  const { a, boss, admin, act, find } = await withBoss();
  const bot = await a.call('/signup', coach('bot@example.com', { website: 'x' })), who = { cookie: bot.cookie };
  assert.deepEqual([bot.status, bot.body.banned], [403, { auto: true, appeal: 'open' }]);
  assert.ok(!/trap|hidden/.test(JSON.stringify(bot.body))); // not told what gave it away
  // The cookie is only good for the message and the appeal.
  const mine = (await a.call('/me', undefined, who)).body;
  assert.deepEqual([mine.user, mine.owned, mine.banned.appeal], [null, [], 'open']);
  for (const [p, b] of [['/meets', MEET], ['/profile', coach('x')], ['/picture', { image: null }], ['/account/password', {}]]) assert.equal((await a.call(p, b, who)).status, 403, p);
  assert.equal((await a.call('/appeal', { text: 'Hello there, I coach' })).status, 401);
  assert.equal((await a.call('/appeal', { text: 'hi' }, who)).status, 400);
  assert.equal((await a.call('/appeal', { text: 'I coach jumps at Test High.' }, who)).body.banned.appeal, 'sent');
  assert.equal((await a.call('/appeal', { text: 'I coach jumps at Test High.' }, who)).status, 409);
  let u = await find('bot@example.com');
  assert.deepEqual([u.appeal.text, u.why.length, (await a.call('/me', undefined, boss)).body.review], ['I coach jumps at Test High.', 1, 1]);
  await act('decline-appeal', { user: u.id });
  const signIn = () => a.call('/signin', { email: 'bot@example.com', password: 'long-enough' });
  const again = await signIn();
  assert.deepEqual([again.status, again.body.banned.appeal], [403, 'declined']);
  assert.equal((await a.call('/signin', { email: 'bot@example.com', password: 'wrong-one' })).body.banned, undefined);
  await act('ban', { user: u.id, on: false });
  assert.equal((await signIn()).status, 200);
  assert.equal((await a.call('/meets', MEET, who)).status, 200); // what was found before is settled
  assert.ok(!('appeal' in (await find('bot@example.com'))));
  // Something new bans again, with a new appeal.
  assert.equal((await a.call('/profile', coach('', { name: 'Free casino' }), who)).body.banned.appeal, 'open');
  assert.equal((await admin()).log[0].by, 'The spam check');
  await a.stop();
});

test('meets: links ban the director who typed them, not one whose officials did; meets with marks keep their code', async () => {
  const { a, find, admin } = await withBoss(), dir = { cookie: (await a.call('/signup', coach('d@example.com'))).cookie };
  const m = (await a.call('/meets', MEET, dir)).body, empty = (await a.call('/meets', MEET, dir)).body;
  const ev = (await a.call('/meets/' + m.id)).body.events[0], at = { eid: ev.id, fid: ev.flights[0].id };
  const official = { 'x-meet-token': (await a.call('/unlock', { code: m.code })).body.token };
  const typed = await a.op(m.id, 'addAthlete', { ...at, id: 'a-athlete1', name: 'Go to spam.xyz', team: 'MHS', bib: '1', seedM: 12 }, official);
  assert.equal(typed.status, 200, JSON.stringify(typed.body));
  assert.ok(!(await find('d@example.com')).banned);
  assert.equal((await admin()).review.length, 1);
  await a.op(m.id, 'recordMark', { ...at, athleteId: 'a-athlete1', round: 0, entry: { t: 'mark', v: 9 } }, official);
  assert.ok(!(await find('d@example.com')).banned); // the director's own later changes aren't blamed for it either
  await a.op(empty.id, 'updateMeet', { name: 'Win at www.spam.test', venue: 'x', date: '' }, dir);
  assert.ok((await find('d@example.com')).banned);
  assert.equal((await a.call('/unlock', { code: m.code })).status, 200);
  assert.equal((await a.call('/unlock', { code: empty.code })).status, 404);
  assert.deepEqual((await a.call('/meets')).body.map(x => x.meet.id), [m.id]);
  await a.stop();
});

test('meets are counted by Pacific day, and days in a row at the limit add up', () => {
  assert.equal(today(Date.UTC(2027, 0, 2, 7, 59)), '2027-01-01'); assert.equal(today(Date.UTC(2027, 0, 2, 8)), '2027-01-02');
  const u = {}, go = (day, n) => { while (n--) u.made = countMeet(u, day); return u.made.hits || 0; };
  assert.deepEqual([go('2026-12-30', 12), go('2026-12-31', 12), go('2027-01-01', 11), go('2027-01-01', 1)], [1, 2, 2, 3]);
  assert.equal(meetsLeft(u, '2027-01-01'), 0); assert.equal(meetsLeft(u, '2027-01-02'), 12);
  assert.equal(go('2027-01-02', 3), 3); // a day under the limit
  assert.equal(go('2027-01-03', 12), 1); // starts over
});

test('12 meets a day: then creating is paused, and the fourth day in a row bans', async () => {
  const { a, find, admin, act } = await withBoss(), file = path.join(a.dataDir, 'users.json');
  const who = { cookie: (await a.call('/signup', coach('d@example.com'))).cookie }, school = { cookie: (await a.call('/signup', coach('d@musd.org'))).cookie };
  const make = (h = who) => a.call('/meets', MEET, h), left = async () => (await a.call('/me', undefined, who)).body.limit.left;
  // As if it were later: moves the count back, and sets how many days in a row came before.
  const set = (email, made) => fs.writeFileSync(file, JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8')).map(u => (u.email === email ? { ...u, made } : u))));
  assert.equal(await left(), 12);
  const first = await make();
  assert.deepEqual([first.body.meetsLeft, await left()], [11, 11]);
  await a.call(`/meets/${first.body.id}/delete`, {}, who);
  assert.equal(await left(), 11); // deleting doesn't give one back
  const day = today(), before = new Date(Date.parse(day + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10), near = hits => ({ day, n: 11, hits, lastHit: before });
  set('d@example.com', near(2));
  assert.equal((await make()).status, 200);
  const over = await make();
  assert.equal(over.status, 429); assert.match(over.body.error, /midnight Pacific/);
  const d = await find('d@example.com');
  assert.ok(!d.banned && (await admin()).review.length === 0); // only paused
  set('d@example.com', near(3));
  assert.equal((await make()).body.banned.auto, true);
  await act('ban', { user: d.id, on: false });
  set('d@example.com', { ...near(0) });
  assert.equal((await make()).status, 200); // the days start over after an unban
  set('d@musd.org', near(3));
  assert.equal((await make(school)).status, 200); // flagged only, and still limited
  assert.equal((await make(school)).status, 429);
  assert.match((await admin()).review[0].why[0].text, /4 days in a row/);
  await a.stop();
});

test('the demo never bans anyone', async () => {
  const a = await start(undefined, { demo: true }), { email, password } = (await a.call('/me')).body.demo;
  const who = { cookie: (await a.call('/signin', { email, password })).cookie };
  assert.equal((await a.op('demo', 'updateMeet', { name: 'Casino at www.spam.test', venue: 'x', date: '' }, who)).status, 200);
  for (let i = 0; i < 13; i++) assert.equal((await a.call('/meets', MEET, who)).status, 200);
  assert.ok((await a.call('/me', undefined, who)).body.user);
  await a.stop();
});

test('limits: the fourth account from a network in a day; school emails are only flagged', async () => {
  const { a, find, admin, act } = await withBoss(), join = async (email, more) => a.call('/signup', coach(email, more));
  for (const e of ['s1@musd.org', 's2@musd.org', 's3@musd.org']) assert.equal((await join(e)).status, 200); // a staff joining together
  const two = await join('two@example.com');
  assert.deepEqual([two.status, (await join('three@example.com')).status, (await join('four@example.com')).status], [200, 200, 403]);
  assert.ok(!fs.readFileSync(path.join(a.dataDir, 'users.json'), 'utf8').includes('127.0.0.1'));
  const school = await join('coach@musd.org', { website: 'x' }), { id, schoolEmail: known } = await find('coach@musd.org');
  assert.ok(school.status === 200 && known);
  assert.deepEqual((await admin()).review.find(x => x.id === id).why.map(f => f.key), ['trap']);
  await act('reviewed', { user: id, keys: ['made-up'] });
  assert.equal((await admin()).review.length, 1);
  await act('reviewed', { user: id, keys: ['trap'] });
  assert.equal((await admin()).review.length, 0);
  // Admins can trust more domains, but not free email.
  assert.equal((await act('trusted', { domain: 'gmail.com', on: true })).status, 400);
  assert.deepEqual((await act('trusted', { domain: 'Coach@BCP.org', on: true })).body.trusted, ['bcp.org']);
  assert.equal((await join('xk@bcp.org', { name: 'xkjhdfgq' })).status, 200);
  await a.stop();
});

test('someone left waiting by an earlier version is let in, and old findings are only flagged', async () => {
  const { a, boss } = await withBoss(), dir = await a.signUp('old@example.com'), file = path.join(a.dataDir, 'users.json');
  await a.stop();
  fs.writeFileSync(file, JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8')).map(u => (u.email === 'old@example.com' ? { ...u, pending: true, league: 'league.org' } : u))));
  const b = await start(a.dataDir);
  assert.equal((await b.call('/meets', MEET, dir)).status, 200);
  assert.ok(!fs.readFileSync(file, 'utf8').includes('pending'));
  assert.equal((await b.call('/admin', undefined, boss)).body.review.length, 1);
  await b.stop();
});

test('suggestions match the start of a name first, then later words and notes', () => {
  const o = ['Los Altos', 'San Jose', 'Milpitas', 'Altadena'].map(value => ({ value })).concat({ value: 'SCVAL', note: 'Santa Clara Valley' });
  assert.deepEqual(rank(o, 'alt').map(x => x.value), ['Altadena', 'Los Altos']);
  assert.deepEqual(rank(o, 'santa cl').map(x => x.value), ['SCVAL']);
  assert.equal(rank(o, '').length, 5);
  assert.deepEqual(rank(Array(50).fill(o[0]), ''), []);
});

test('a school can have up to two colors', () => {
  let s = blankMeet('m-colors', { name: 'Home Meet' });
  const set = args => { s = applyOp(s, { name: 'setTeamColor', args: { team: 'MHS', ...args } }, 1); return [s.meet.teamColors.MHS, s.meet.teamColors2.MHS]; };
  assert.deepEqual(set({ hex: '#111111', hex2: '#FFCC00' }), ['#111111', '#FFCC00']);
  assert.deepEqual(set({ hex: '#222222' }), ['#222222', '#FFCC00']); // an older open page sends one color
  assert.deepEqual(set({ hex: '#222222', hex2: null }), ['#222222', undefined]);
  assert.deepEqual(set({ hex: '#aabbcc', hex2: '#AABBCC' }), ['#aabbcc', undefined]);
  set({ hex: '#111111', hex2: '#FFCC00' });
  assert.deepEqual(set({ hex: null }), [undefined, undefined]);
  assert.throws(() => set({ hex: '#111111', hex2: 'red;x' }));
});

test('site admin: only the server script makes one; bans sign out and lock meets; any meet can be deleted', async () => {
  const a = await start(), m = await withMeet(a);
  const boss = await a.signUp('boss@example.com');
  const script = (...args) => execFileSync(process.execPath, ['server/make-admin.js', ...args], { env: { ...process.env, DATA_DIR: a.dataDir }, stdio: 'pipe' }).toString();
  const users = async () => (await a.call('/admin', undefined, boss)).body.users;
  const tries = [['/admin', undefined], ['/admin/ban', { user: 'x', on: true }], ['/admin/delete-meet', { meet: m.id }]];
  for (const [p, b] of tries) { assert.equal((await a.call(p, b)).status, 401); assert.equal((await a.call(p, b, m.director)).status, 403); }
  // Nothing sent by a page can set the admin or banned flags.
  const sneaky = { name: 'B', school: 'S', city: 'C', state: 'CA', admin: true, banned: 1 };
  assert.ok(!(await a.call('/profile', sneaky, boss)).body.user.admin);
  assert.ok(!(await a.call('/signup', { ...sneaky, email: 'sneak@example.com', password: 'long-enough' })).body.user.admin);
  assert.equal((await a.call('/admin', undefined, boss)).status, 403);
  assert.throws(() => script('nobody@example.com'));
  script('boss@example.com');
  assert.equal((await a.call('/me', undefined, boss)).body.user.admin, true);
  assert.ok(!JSON.stringify((await a.call('/admin', undefined, boss)).body).match(/hash|salt|"code"/));

  const coach = (await users()).find(u => u.email === 'coach@example.com'), me = (await users()).find(u => u.admin);
  const { listId } = (await a.call('/my-list', { on: true }, m.director)).body.user;
  assert.equal((await a.call('/admin/ban', { user: me.id, on: true }, boss)).status, 403);
  assert.equal((await a.call('/admin/ban', { user: coach.id, on: true }, boss)).status, 200);
  assert.equal((await a.call('/me', undefined, m.director)).body.user, null);
  const signIn = () => a.call('/signin', { email: 'coach@example.com', password: 'long-enough' });
  assert.equal((await signIn()).status, 403);
  assert.equal((await a.call('/signin', { email: 'coach@example.com', password: 'wrong-one' })).status, 401); // doesn't reveal the ban
  assert.equal((await a.call('/lists/' + listId)).status, 404);
  assert.equal((await a.op(m.id, 'recordMark', m.mark(9), m.official)).status, 401);
  assert.equal((await a.call('/unlock', { code: m.code })).status, 404);
  assert.equal((await a.call('/meets/' + m.id)).status, 200);
  await a.call('/admin/ban', { user: coach.id, on: false }, boss);
  const back = await signIn();
  assert.equal(back.status, 200); assert.equal(back.body.owned[0].id, m.id);

  const left = (await a.call('/admin/delete-meet', { meet: m.id }, boss)).body;
  assert.equal(left.meets.length, 0);
  assert.equal((await a.call('/meets/' + m.id)).status, 404);
  assert.ok(!allData(a.dataDir).includes('Shot Athlete'));
  script('boss@example.com', 'remove');
  assert.equal((await a.call('/admin', undefined, boss)).status, 403);
  await a.stop();
});

test('editing an athlete keeps their marks and can fix the same person in other events', async () => {
  const a = await start(), m = await withMeet(a);
  await a.op(m.id, 'addAthlete', { ...m.high, id: 'a-shot2', name: 'Shot Athlete', team: 'MHS', bib: '1', seedM: 1.5 }, m.official);
  await a.op(m.id, 'recordMark', m.mark(12.5), m.official);
  const edit = (args, who = m.official) => a.op(m.id, 'editAthlete', { ...m.shot, athleteId: 'a-shot1', ...args }, who);
  assert.equal((await edit({ name: 'X' }, {})).status, 401);
  let s = (await edit({ name: 'Shot Fixed', team: 'Los Altos', everywhere: true })).body;
  const [shot, high] = s.events.map(e => e.flights[0]);
  assert.deepEqual(shot.athletes[0], { id: 'a-shot1', name: 'Shot Fixed', team: 'Los Altos', bib: '1', seedM: 12 });
  assert.equal(shot.marks['a-shot1'][0].v, 12.5);
  assert.deepEqual(high.athletes.map(x => [x.name, x.seedM]), [['High Athlete', 1.4], ['Shot Fixed', 1.5]]);
  s = (await edit({ seedM: 13, bib: '' })).body;
  assert.equal(s.events[0].flights[0].athletes[0].seedM, 13); assert.equal(s.events[0].flights[0].athletes[0].bib, '—');
  assert.equal(s.events[1].flights[0].athletes[1].bib, '1');
  assert.equal((await edit({ name: ' ' })).status, 400);
  await a.op(m.id, 'useInitials', {}, m.director);
  assert.equal((await edit({ name: 'Anna Lee' })).body.events[0].flights[0].athletes[0].name, 'A. Lee');
  await a.op(m.id, 'hideAthlete', { ...m.shot, athleteId: 'a-shot1' }, m.director);
  assert.equal((await edit({ name: 'Back Again' })).status, 409);
  assert.equal((await edit({ team: 'MHS' })).status, 200);
  await a.stop();
});

test('a batch of athletes is added whole or not at all', async () => {
  const a = await start(), m = await withMeet(a);
  const one = (id, x) => ({ ...m.shot, id, name: 'New ' + id, team: '', bib: '', seedM: 0, ...x });
  assert.equal((await a.op(m.id, 'addAthletes', { list: [one('a-new1'), one('a-new2', { name: '' })] }, m.official)).status, 400);
  assert.equal((await a.op(m.id, 'addAthletes', { list: [] }, m.official)).status, 400);
  assert.equal((await a.call('/meets/' + m.id)).body.events[0].flights[0].athletes.length, 1);
  // The largest batch the page sends fits in one request.
  const long = Array.from({ length: 99 }, (_, i) => one('a-' + 'x'.repeat(18) + String(i).padStart(2, '0'), { name: 'N'.repeat(60), team: 'T'.repeat(40), bib: 'B'.repeat(20) }));
  assert.equal((await a.op(m.id, 'addAthletes', { list: long }, m.official)).status, 200);
  assert.equal((await a.op(m.id, 'addAthletes', { list: [one('a-over')] }, m.official)).status, 400);
  await a.stop();
});

test('roster import reads spreadsheets, seeds and event names, and says what it left out', () => {
  const near = (s, m) => assert.ok(Math.abs(parseSeed(s).m - m) < 0.001, s + ' ' + parseSeed(s).m);
  for (const s of ['16-04.75', '16\' 4.75"', '16’4.75”', '16ft 4.75in', '16-4 3/4']) near(s, 4.9974);
  near('5.02m', 5.02); near('5-02', 1.5748); near('42\'', 12.8016);
  assert.match(parseSeed('2-May').note, /date/); near('2-May', 1.5748);
  for (const s of ['', 'NT', 'nm', '-']) assert.deepEqual(parseSeed(s), { m: 0 });
  for (const s of ['16', '16-13', 'hello', '900-00']) { assert.equal(parseSeed(s).m, 0); assert.ok(parseSeed(s).note); }

  const events = [
    { id: 'e-lj', name: 'Girls Long Jump', flights: [{ id: 'f-1', name: 'Flight 1', athletes: [{ name: 'Already Here', team: 'MHS' }] }, { id: 'f-2', name: 'Flight 2', athletes: [] }] },
    { id: 'e-hj', name: 'Boys High Jump', flights: [{ id: 'f-3', name: 'Varsity', athletes: [] }] },
  ];
  assert.equal(matchEvent(events, 'LJ', 'F').id, 'e-lj'); assert.equal(matchEvent(events, "Men's HJ").id, 'e-hj');
  assert.equal(matchEvent(events, 'JV Girls Long Jump'), null); assert.equal(matchEvent(events, '100m', 'F'), null);

  const csv = 'Last Name,First Name,School,Sex,Event,Flight,Seed\r\nLee,Anna,"High, Milpitas",F,Long Jump,2,16\' 4.75"\r\nHere,Already,MHS,F,LJ,,\r\nLee,Anna,"High, Milpitas",F,LJ,,\r\nPark,Jo,MHS,M,Discus,,120-06\r\nRun,Fast,MHS,M,100m,,11.20\r\n,,MHS,F,LJ,,\r\n';
  const table = parseTable(csv), cols = guessColumns(table), labels = listEvents(table, cols, events);
  assert.deepEqual(labels.map(l => [l.label, l.to, l.count]), [['F Long Jump', 'e-lj', 1], ['F LJ', 'e-lj', 3], ['M Discus', 'new', 1], ['M 100m', 'skip', 1]]);
  const by = k => Object.fromEntries(labels.map(l => [l.key, l[k]]));
  const r = readRoster(table, cols, { events, targets: by('to'), newNames: by('name') });
  assert.deepEqual(r.entries.map(e => [e.name, e.team, e.target, e.flight]), [['Anna Lee', 'High, Milpitas', 'e-lj', { id: 'f-2' }], ['Jo Park', 'MHS', 'new', { name: '' }]]);
  assert.deepEqual(r.problems.map(p => p.row), [3, 4, 7]); assert.equal(r.skipped, 1);

  const plain = parseTable('Anna Lee\tMilpitas\n"Park, Jo"\tLos Altos'), c2 = guessColumns(plain);
  assert.equal(c2.header, false);
  assert.deepEqual(readRoster(plain, c2, { events, into: 'e-hj' }).entries.map(e => [e.name, e.team, e.flight.id]), [['Anna Lee', 'Milpitas', 'f-3'], ['Jo Park', 'Los Altos', 'f-3']]);
});

test('site admin: password reset, handing over a meet, names, log, backup and restore', async () => {
  const a = await start(), m = await withMeet(a);
  const boss = await a.signUp('boss@example.com');
  const script = (file, ...args) => execFileSync(process.execPath, ['server/' + file, ...args], { env: { ...process.env, DATA_DIR: a.dataDir }, stdio: 'pipe' }).toString();
  script('make-admin.js', 'boss@example.com');
  const act = (p, b, who = boss) => a.call('/admin/' + p, b, who);
  const id = async email => (await a.call('/admin', undefined, boss)).body.users.find(u => u.email === email).id;

  // Nobody waits for an admin.
  const late = await a.signUp('new@example.com'), newId = await id('new@example.com');
  await a.call('/profile', { name: 'New', school: 'S', city: 'C', state: 'CA' }, late);
  for (const [p, b] of [['approve', { user: newId }], ['reviewed', { user: newId, keys: [] }], ['reset-password', { user: newId }], ['give-meet', { user: newId, meet: m.id }], ['backup', {}]]) {
    assert.equal((await act(p, b, m.director)).status, 403); assert.equal((await act(p, b, {})).status, 401);
  }
  assert.equal((await a.call('/meets', MEET, late)).status, 200);

  // A reset signs them out. They can then choose their own password.
  const { password } = (await act('reset-password', { user: newId })).body;
  assert.equal((await a.call('/me', undefined, late)).body.user, null);
  const again = await a.call('/signin', { email: 'new@example.com', password });
  assert.equal(again.status, 200);
  assert.equal((await act('reset-password', { user: await id('boss@example.com') })).status, 403);
  const change = (old, next) => a.call('/account/password', { old, password: next }, { cookie: again.cookie });
  assert.equal((await change('wrong-one', 'my-own-password')).status, 403);
  assert.equal((await change(password, 'short')).status, 400);
  const mine = { cookie: (await change(password, 'my-own-password')).cookie };
  assert.equal((await a.call('/me', undefined, { cookie: again.cookie })).body.user, null);

  // Handing over a meet keeps its code.
  await act('give-meet', { meet: m.id, user: newId });
  assert.deepEqual((await a.call('/me', undefined, mine)).body.owned.find(x => x.id === m.id), { id: m.id, code: m.code });
  assert.equal((await a.op(m.id, 'useInitials', {}, m.director)).status, 401);

  // Names on any meet, but nothing else without the code.
  assert.equal((await a.op(m.id, 'recordMark', m.mark(9), boss)).status, 401);
  assert.equal((await a.op(m.id, 'hideAthlete', { ...m.shot, athleteId: 'a-shot1' }, boss)).status, 200);
  assert.equal((await a.op(m.id, 'useInitials', {}, boss)).body.events[1].flights[0].athletes[0].name, 'H. Athlete');

  // Backup, delete, restore.
  const backup = (await act('backup', {})).body, file = path.join(a.dataDir, 'up.json');
  assert.ok(!JSON.stringify(backup).match(/hash|salt|@example/));
  await act('delete-meet', { meet: m.id });
  const view = (await a.call('/admin', undefined, boss)).body;
  assert.deepEqual(view.log.map(e => e.what), ['delete-meet', 'backup', 'initials', 'hide-name', 'give-meet', 'reset-password']);
  assert.equal(view.log[0].meet, 'Home Meet');
  assert.ok(!fs.readFileSync(path.join(a.dataDir, 'admin-log.json'), 'utf8').match(/Athlete|@|New/));
  await a.stop();
  fs.writeFileSync(file, JSON.stringify(backup));
  assert.match(script('restore-backup.js', file), /1 restored/);
  assert.match(script('restore-backup.js', file), /0 restored/);
  fs.writeFileSync(file, JSON.stringify({ ...backup, meets: [{ code: 'ABCDEF', state: { meet: { id: '../x', name: 'x' }, events: [] } }] }));
  assert.throws(() => script('restore-backup.js', file)); fs.rmSync(file);
  const b = await start(a.dataDir);
  assert.equal((await b.call('/unlock', { code: m.code })).body.id, m.id);
  await b.stop();
});

test('email: new directors confirm their address, and a reset link works once', async () => {
  const sent = [], mailer = { on: true, ok: true, send: async (kind, u, token) => { sent.push({ kind, to: u.email, token }); return mailer.ok; } };
  const a = await start(undefined, { mailer }), last = () => sent[sent.length - 1], tick = () => new Promise(r => setTimeout(r, 30));
  mailer.ok = false; // a mail problem doesn't block signing up
  const c = await a.signUp('coach@example.com');
  mailer.ok = true;
  assert.equal((await a.call('/me', undefined, c)).body.user.unverified, true);
  assert.deepEqual([last().kind, last().to], ['confirm', 'coach@example.com']);
  assert.equal((await a.call('/meets', MEET, c)).status, 403);
  await a.call('/profile', { name: 'N', school: 'S', city: 'C', state: 'CA', unverified: false }, c);
  assert.equal((await a.call('/meets', MEET, c)).status, 403);
  const confirm = last().token;
  assert.equal((await a.call('/account/confirm', { token: confirm.slice(0, -1) + (confirm.endsWith('0') ? '1' : '0') })).status, 410);
  assert.equal((await a.call('/password/reset', { token: confirm, password: 'another-long-one' })).status, 410); // one kind of link can't do the other's job
  assert.equal((await a.call('/account/send-confirm', {}, c)).status, 200);
  assert.equal((await a.call('/account/confirm', { token: confirm })).status, 200);
  assert.equal((await a.call('/meets', MEET, c)).status, 200);

  // Same answer with or without an account, and nothing is sent to strangers.
  const n = sent.length;
  const known = await a.call('/password/forgot', { email: 'Coach@Example.com ' }), unknown = await a.call('/password/forgot', { email: 'nobody@example.com' });
  await tick();
  assert.deepEqual([known.status, known.body], [unknown.status, unknown.body]);
  assert.equal(sent.length, n + 1); assert.equal(last().kind, 'reset');
  const use = password => a.call('/password/reset', { token: last().token, password });
  assert.equal((await use('short')).status, 400);
  const two = await Promise.all([use('first-new-password'), use('other-new-password')]);
  assert.deepEqual(two.map(x => x.status).sort(), [200, 410]);
  assert.equal((await a.call('/me', undefined, c)).body.user, null); // earlier sign-ins end
  assert.equal((await a.call('/signin', { email: 'coach@example.com', password: 'long-enough' })).status, 401);
  // Only a few emails an hour to one address.
  assert.equal((await a.call('/password/forgot', { email: 'coach@example.com' })).status, 429);
  await a.stop();

  const b = await start(a.dataDir, { mailer: { on: false } }); // no key: everything works as before
  assert.equal((await b.call('/password/forgot', { email: 'coach@example.com' })).status, 404);
  assert.ok(!(await b.call('/me', undefined, await b.signUp('plain@example.com'))).body.user.unverified);
  await b.stop();
});

test('email: retries use one key, and give up on a refusal', async () => {
  const seen = []; let replies = [];
  const s = http.createServer((req, res) => { let d = ''; req.on('data', x => { d += x; }).on('end', () => { seen.push({ key: req.headers['idempotency-key'], body: JSON.parse(d) }); const [code, body] = replies.shift(); res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body)); }); });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const m = new Mailer('re_test'); m.resend = new Resend('re_test', { baseUrl: 'http://127.0.0.1:' + s.address().port });
  replies = [[500, { name: 'application_error', statusCode: 500, message: 'x' }], [200, { id: 'x1' }]];
  assert.equal(await m.send('reset', { id: 'u-1', email: 'c@example.com' }, 'TOKEN'), true);
  assert.equal(seen.length, 2); assert.equal(seen[0].key, seen[1].key);
  assert.match(seen[0].body.text, /^[^]*https:\/\/live\.milpitasxctf\.com\/director\.html#reset=TOKEN/);
  replies = [[403, { name: 'validation_error', statusCode: 403, message: 'The domain is not verified' }]];
  assert.equal(await m.send('confirm', { id: 'u-1', email: 'c@example.com' }, 'T'), false);
  assert.equal(seen.length, 3); s.close();
});

test('wind is saved with a jump, and a wind-aided mark wins places but not records', async () => {
  const a = await start(), m = await withMeet(a);
  const put = entry => a.op(m.id, 'recordMark', { ...m.mark(5), entry }, m.official);
  assert.equal((await put({ t: 'mark', v: 5, w: 2.14 })).body.events[0].flights[0].marks['a-shot1'][0].w, 2.1);
  for (const w of ['1', 21, NaN, {}]) assert.equal((await put({ t: 'mark', v: 5, w })).status, w !== w ? 200 : 400, String(w)); // NaN is sent as null: no wind
  assert.deepEqual((await put({ t: 'foul', w: 1 })).body.events[0].flights[0].marks['a-shot1'][0], { t: 'foul' });
  await a.stop();
  const ath = [{ id: 'x', prM: 5 }, { id: 'y' }], rows = M.rankHorizontal(ath, { x: [{ t: 'mark', v: 5.5, w: 2.1 }, { t: 'mark', v: 4.9, w: 2 }], y: [{ t: 'mark', v: 5.2, w: -1 }] });
  assert.deepEqual(rows.map(r => [r.athlete.id, r.place, r.aided]), [['x', 1, true], ['y', 2, false]]);
  assert.deepEqual(M.rowBadges(rows[0], 5.1), ['W']); assert.deepEqual(M.rowBadges(rows[1], 5.1), ['MR']);
  assert.equal(M.fmtWind(-1.2), '−1.2'); assert.equal(M.fmtWind(0), '0.0');
  const ev = (name, kind = 'horizontal') => hasWind({ name, kind });
  assert.deepEqual([ev('JV Girls LJ'), ev('Boys Triple Jump'), ev('Boys Shot Put'), ev('Girls High Jump', 'vertical')], [true, true, false, false]);
});

// Girls long jump (two flights, finals) and high jump, with scoring.
function pointsMeet() {
  let s = blankMeet('m-1', { name: 'Dual' });
  const op = (name, args) => { s = applyOp(s, { name, args }, 1); };
  op('addEvent', { id: 'e-long', flightId: 'f-long1', name: 'Girls Long Jump', kind: 'horizontal', format: 'open4' });
  op('addFlight', { eid: 'e-long', id: 'f-long2', name: 'Flight 2' });
  op('addEvent', { id: 'e-high', flightId: 'f-high1', name: 'Boys High Jump', kind: 'vertical', format: 'standard' });
  const add = (eid, fid, id, team) => op('addAthlete', { eid, fid, id, name: 'Jo ' + id.slice(2), team, bib: '', seedM: 0 });
  const mark = (fid, id, v) => { add('e-long', fid, id, id.endsWith('b') ? 'Beta' : 'Alpha'); op('recordMark', { eid: 'e-long', fid, athleteId: id, round: 0, entry: v ? { t: 'mark', v, w: 1.3 } : { t: 'foul' } }); };
  mark('f-long1', 'a-one-a', 5); mark('f-long2', 'a-two-b', 5.2); mark('f-long1', 'a-thr-a', 4.8); mark('f-long2', 'a-fou-b', 4.8); mark('f-long1', 'a-fiv-b', 0);
  add('e-high', 'f-high1', 'a-six-a', 'Alpha');
  return { s, op: (n, a) => { op(n, a); return s; } };
}

test('team points: places run across flights, ties share points, no mark scores nothing', () => {
  const { op } = pointsMeet();
  assert.throws(() => op('setScoring', { places: [3, 5] })); assert.throws(() => op('setScoring', { places: 'x' })); assert.throws(() => op('setScoring', { places: [0] })); assert.throws(() => op('setScoring', { places: Array(17).fill(1) }));
  const s = op('setScoring', { places: [5, 3, 1] });
  assert.deepEqual(eventResults(s.events[0])[0].rows.map(r => [r.athlete.id, r.place]), [['a-two-b', 1], ['a-one-a', 2], ['a-thr-a', 3], ['a-fou-b', 3]]);
  const [girls, boys] = teamPoints(s);
  assert.equal(girls.name, 'Girls'); assert.deepEqual(girls.teams.map(t => [t.team, t.points, t.place]), [['Beta', 5.5, 1], ['Alpha', 3.5, 2]]);
  assert.equal(boys.name, 'Boys'); assert.deepEqual([boys.teams, boys.done, boys.going], [[], 0, 0]);
  const three = [1, 2, 2, 2].map((place, i) => ({ place, athlete: { id: 'z' + i } }));
  assert.equal(pointsFor(three, [10, 8, 6, 4]).z3, 6); assert.deepEqual([0.5, 5.5, 10, 4 / 3].map(fmtPoints), ['½', '5½', '10', '1.33']);
  assert.equal(op('setScoring', { places: [] }).meet.scoring, undefined);
  const line = hytek.buildResults(s, 'metric').split(/\r?\n/).find(l => l.startsWith('E;') && l.includes('two-b'));
  assert.equal(line.split(';')[12], '1.3'); assert.equal(line.split(';')[13], '1');
});

test('copying a meet: same events and settings, no marks, rosters only when asked, own meets only', async () => {
  const a = await start(), m = await withMeet(a), other = await a.signUp('other@example.com');
  await a.op(m.id, 'recordMark', m.mark(12), m.official);
  await a.op(m.id, 'setScoring', { places: [5, 3, 1] }, m.official);
  await a.op(m.id, 'setTeamColor', { team: 'MHS', color: '#0022FF' }, m.official);
  await a.op(m.id, 'addFlight', { eid: m.shot.eid, id: 'f-second', name: 'Girls B' }, m.official);
  await a.op(m.id, 'addAthlete', { ...m.shot, id: 'a-gone1', name: 'Private Person', team: 'MHS', bib: '9', seedM: 1 }, m.official);
  await a.op(m.id, 'hideAthlete', { ...m.shot, athleteId: 'a-gone1' }, m.director);
  const old = (await a.call('/meets/' + m.id)).body, copy = (who, more) => a.call('/meets', { name: 'Next Meet', venue: 'Track', date: 'May 1', copyFrom: m.id, ...more }, who);
  assert.equal((await copy(other)).status, 403); assert.equal((await copy({})).status, 401); assert.equal((await copy(m.director, { copyFrom: 'm-nope' })).status, 404);
  const made = (await copy(m.director, { rosters: true })).body, s = (await a.call('/meets/' + made.id)).body;
  assert.notEqual(made.code, m.code); assert.equal(s.meet.name, 'Next Meet'); assert.equal(s.meet.date, 'May 1');
  assert.deepEqual(s.meet.scoring, [5, 3, 1]); assert.deepEqual(s.meet.teamColors, old.meet.teamColors);
  assert.deepEqual(s.events.map(e => [e.name, e.kind, e.format, e.finalsSize, e.flights.map(f => f.name)]), old.events.map(e => [e.name, e.kind, e.format, e.finalsSize, e.flights.map(f => f.name)]));
  assert.deepEqual(s.events[1].flights[0].heights, old.events[1].flights[0].heights); assert.equal(s.events[1].flights[0].fiveAlive, old.events[1].flights[0].fiveAlive);
  assert.deepEqual(s.events.flatMap(e => e.flights.flatMap(f => f.athletes.map(x => x.name))), ['Shot Athlete', 'High Athlete']);
  assert.deepEqual(s.events[0].flights[0].marks, {}); assert.ok(!JSON.stringify(s).includes('a-shot1'));
  // The copy can be scored, and the old meet doesn't change.
  const f = s.events[0].flights[0];
  assert.equal((await a.op(made.id, 'recordMark', { eid: s.events[0].id, fid: f.id, athleteId: f.athletes[0].id, round: 0, entry: { t: 'mark', v: 9 } }, m.director)).status, 200);
  assert.deepEqual((await a.call('/meets/' + m.id)).body, old);
  const bare = (await a.call('/meets/' + (await copy(m.director)).body.id)).body;
  assert.equal(bare.events.length, 2); assert.ok(bare.events.every(e => e.flights.every(x => !x.athletes.length)));
  // Initials stay initials.
  const short = (await a.call('/meets/' + (await copy(m.director, { rosters: true, initials: true })).body.id)).body;
  assert.equal(short.events[0].flights[0].athletes[0].name, 'S. Athlete');
  await a.op(m.id, 'useInitials', {}, m.director);
  assert.equal((await a.call('/meets/' + (await copy(m.director, { rosters: true })).body.id)).body.meet.initials, true);
  await a.stop();
});

test('the demo site gives every visitor a private copy that a second phone can join', async () => {
  const demo = await createDemoSite({ dir: dir(), createServer, idleMs: 1000, maxCopies: 3 });
  await new Promise(r => demo.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + demo.address().port;
  const get = (p, cookie = '') => fetch(url + p, { headers: { cookie }, redirect: 'manual' });
  const post = (p, body, cookie, headers) => fetch(url + '/api' + p, { method: 'POST', headers: { 'content-type': 'application/json', cookie, ...headers }, body: JSON.stringify(body) });
  const visit = async () => (await get('/demo.html')).headers.get('set-cookie').split(';')[0];
  const names = async c => (await (await get('/api/meets', c)).json()).map(m => m.meet.name);
  const home = await get('/');
  assert.equal(home.status, 302); assert.equal(home.headers.get('location'), '/demo.html');
  assert.equal((await get('/api/meets')).status, 400); assert.equal(demo.copies.size, 0);
  const a = await visit(), b = await visit(), id = a.split('=')[1];
  assert.equal((await names(a)).length, 2); assert.equal((await (await get('/api/me', a)).json()).demo.id, id);
  const signIn = await post('/signin', { email: 'director@demo.meet', password: 'trackfield' }, a);
  const both = a + '; ' + signIn.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('/meets', MEET, both)).status, 200);
  assert.equal((await names(a)).length, 3); assert.equal((await names(b)).length, 2);
  assert.equal((await post('/signup', { name: 'X', email: 'x@example.com', password: 'long-enough', school: 'Y' }, a)).status, 403);
  // A second phone joins, and can only be sent to this site's own pages.
  const join = await get(`/join/${id}?to=${encodeURIComponent('/scoring.html#code=TROJAN')}`);
  assert.equal(join.headers.get('location'), '/scoring.html#code=TROJAN'); assert.equal(join.headers.get('set-cookie').split(';')[0], a);
  for (const to of ['//evil.example', 'https://evil.example', '/\\evil.example/x.html']) assert.equal((await get(`/join/${id}?to=${encodeURIComponent(to)}`)).headers.get('location'), '/demo.html');
  // Live updates stay inside the copy.
  const { token } = await (await post('/unlock', { code: 'TROJAN' }, a)).json();
  const open = async cookie => { const ws = new WebSocket(url.replace('http', 'ws') + '/ws?meet=demo', { headers: { cookie } }), got = []; ws.on('message', d => got.push(JSON.parse(d))); await new Promise(r => ws.once('message', r)); return { ws, got }; };
  const wa = await open(a), wb = await open(b), next = new Promise(r => wa.ws.once('message', r));
  assert.equal((await post('/meets/demo/op', { id: 'change-demo1', op: { name: 'setScoring', args: { places: [5, 3, 1] } } }, a, { 'x-meet-token': token })).status, 200);
  await next; assert.deepEqual(wa.got[1].meet.scoring, [5, 3, 1]); assert.equal(wb.got.length, 1);
  // Copies in use are kept; idle ones, and ones started over, are erased from disk.
  const folder = id2 => demo.copies.get(id2.split('=')[1]).dir, da = folder(a), dbb = folder(b);
  demo.sweep(Date.now() + 5000); assert.equal(demo.copies.size, 2);
  await post('/demo/start-over', {}, a); assert.equal(fs.existsSync(da), false); assert.equal((await names(a)).length, 2);
  wb.ws.close(); await new Promise(r => setTimeout(r, 50)); demo.sweep(Date.now() + 5000); await new Promise(r => setTimeout(r, 50));
  assert.equal(fs.existsSync(dbb), false);
  // Full: the longest idle copy makes room.
  for (let i = 0; i < 5; i++) await names(await visit());
  assert.equal(demo.copies.size, 3);
  demo.stop();
});

test('the demo start page is not on the real site', async () => {
  const a = await start();
  const r = await fetch(a.url + '/demo.html', { redirect: 'manual' });
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/');
  await a.stop();
});

test('a director can set a display name and a picture that only they can see', async () => {
  const a = await start(), m = await withMeet(a), other = await a.signUp('other@example.com');
  const base = { name: 'Test Coach', school: 'S', city: 'C', state: 'CA' };
  assert.equal((await a.call('/profile', { ...base, displayName: '  Coach   T ' }, m.director)).body.user.displayName, 'Coach T');
  assert.equal((await a.call('/profile', base, m.director)).body.user.displayName, 'Coach T'); // an older page leaves it out
  assert.equal((await a.call('/profile', { ...base, displayName: '' }, m.director)).body.user.displayName, '');
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]), image = jpeg.toString('base64');
  const see = (v, who) => fetch(a.url + '/api/picture?v=' + v, { headers: who });
  assert.equal((await a.call('/picture', { image })).status, 401);
  for (const bad of ['', 'x', 5, undefined, Buffer.from('<svg onload=alert(1)>'.repeat(20)).toString('base64'), Buffer.concat([jpeg, Buffer.alloc(45000)]).toString('base64')]) assert.equal((await a.call('/picture', { image: bad }, m.director)).status, 400);
  const first = (await a.call('/picture', { image }, m.director)).body.user.picture, second = (await a.call('/picture', { image }, m.director)).body.user.picture;
  assert.notEqual(first, second);
  const got = await see(second, m.director);
  assert.equal(got.headers.get('content-type'), 'image/jpeg'); assert.match(got.headers.get('cache-control'), /^private/); assert.ok(Buffer.from(await got.arrayBuffer()).equals(jpeg));
  assert.equal((await see(second, other)).status, 404); assert.equal((await see(second, {})).status, 401);
  const files = () => fs.readdirSync(path.join(a.dataDir, 'pictures'));
  assert.equal(files().length, 1);
  assert.equal((await a.call('/picture', { image: null }, m.director)).body.user.picture, null); assert.equal(files().length, 0);
  await a.call('/picture', { image }, m.director);
  assert.equal((await a.call('/account/delete', { password: 'long-enough', meets: 'keep' }, m.director)).status, 200); assert.equal(files().length, 0);
  await a.stop();
});

test('a team roster belongs to one director, is checked, and goes when the account goes', async () => {
  const a = await start(), me = await a.signUp('coach@example.com'), other = await a.signUp('other@example.com');
  const ann = { name: ' Ann  Lee ', gender: 'Girls', level: 'JV', events: ['Discus', 'Long Jump', '100m'], bib: '7', grade: 9 };
  assert.equal((await a.call('/roster')).status, 401);
  assert.deepEqual((await a.call('/roster', undefined, me)).body, { athletes: [] });
  const [saved] = (await a.call('/roster/add', { list: [ann] }, me)).body.athletes;
  assert.deepEqual({ ...saved, id: 0 }, { id: 0, name: 'Ann Lee', gender: 'Girls', level: 'JV', events: ['Long Jump', 'Discus'], bib: '7' });
  for (const bad of [{ name: '' }, { gender: 'x' }, { level: 'Frosh' }, { name: 'x'.repeat(61) }]) assert.equal((await a.call('/roster/add', { list: [{ ...ann, name: 'Bo', ...bad }] }, me)).status, 400);
  assert.equal((await a.call('/roster/add', { list: [{ ...ann, name: 'Cy' }, ann] }, me)).status, 409); // all or none
  assert.equal((await a.call('/roster', undefined, me)).body.athletes.length, 1);
  assert.deepEqual((await a.call('/roster', undefined, other)).body.athletes, []);
  assert.equal((await a.call('/roster/edit', { id: saved.id, athlete: ann }, other)).status, 404);
  assert.equal((await a.call('/roster/edit', { id: saved.id, athlete: { ...ann, level: 'Varsity' } }, me)).body.athletes[0].level, 'Varsity');
  assert.ok(allData(a.dataDir).includes('Ann Lee'));
  assert.equal((await a.call('/account/delete', { password: 'long-enough', meets: 'keep' }, me)).status, 200);
  assert.ok(!allData(a.dataDir).includes('Ann Lee'));
  await a.stop();
});

test('a pasted team list is read: short names, one row per event, running events and missing details', () => {
  const read = (text, more) => { const t = parseTable(text); return readTeam(t, guessTeamColumns(t), more); };
  let r = read('Last,First,Sex,Team,Event\nLee,Ann,F,V,"LJ, TJ, 100m"\nLee,Ann,F,V,HJ\nOrtiz,Sam,M,JV,Shot; Disc\nKim,Bo,M,F/S,\n,,M,V,LJ');
  assert.deepEqual(r.athletes.map(a => [a.name, a.gender, a.level, a.events.join()]), [['Ann Lee', 'Girls', 'Varsity', 'Long Jump,Triple Jump,High Jump'], ['Sam Ortiz', 'Boys', 'JV', 'Shot Put,Discus'], ['Bo Kim', 'Boys', 'JV', '']]);
  assert.deepEqual([r.dropped, r.younger, r.problems.map(p => p.row)], [['100m'], 1, [6]]);
  r = read('Name\tEvents\nAnn Lee\tJV Girls LJ\nBo Kim\t800 m', { fill: { gender: 'Boys' }, team: [{ name: 'ann lee', gender: 'Girls', bib: '' }] });
  assert.deepEqual([r.noGender, r.noLevel, r.athletes.map(a => a.name + a.gender + a.level), r.problems.length], [1, 1, ['Bo KimBoys'], 1]);
});

test('roster athletes go into the events, levels and flights they belong to', () => {
  const ev = (id, name, flights = [{ id: 'f' + id, name: 'Flight 1', athletes: [] }]) => ({ id, name, flights });
  const who = (name, gender, level, ...events) => ({ id: name, name, gender, level, events, bib: '' });
  const team = [who('V', 'Girls', 'Varsity', 'Long Jump', 'Discus'), who('J', 'Girls', 'JV', 'Long Jump', 'Discus'), who('B', 'Boys', 'Varsity', 'Long Jump', 'Shot Put')];
  const state = { meet: {}, events: [ev('1', 'Girls Long Jump', [{ id: 'f1', name: 'Flight 1', athletes: [{ name: 'v', team: 'Milpitas' }] }]), ev('2', 'JV Girls LJ'), ev('3', 'Girls Discus'), ev('4', 'Frosh Girls Discus'), ev('5', 'Boys Shot Put', [{ id: 'a', name: 'JV', athletes: [] }, { id: 'b', name: 'Varsity', athletes: [] }])] };
  assert.equal(teamName(state, 'Milpitas High School'), 'Milpitas');
  const out = teamFor(state, team, 'Milpitas');
  assert.deepEqual(out.map(g => g.list.map(x => x.athlete.name + (x.already ? '*' : '')).join()), ['V*', 'J', 'V', 'J', 'B']);
  assert.equal(out[3].sure, false);
  assert.equal(teamFor({ ...state, events: [ev('1', 'Girls Long Jump')] }, team, 'X')[0].list.length, 2); // no JV event, so everyone
  assert.equal(teamEntries([{ event: state.events[4], athlete: team[2] }], 'M')[0].flight.id, 'b');
  const full = ev('9', 'Girls Discus', [{ id: 'x', name: 'Flight 1', athletes: Array(99).fill({ name: '', team: '' }) }]);
  assert.deepEqual(teamEntries([team[0], team[1]].map(athlete => ({ event: full, athlete })), 'M').map(e => e.flight), [{ id: 'x' }, { name: 'Flight 2' }]);
});

test('the home page ticker shows live meets, or else what is coming up and the latest results', () => {
  const meet = (id, dateISO, ...status) => ({ meet: { id, name: id, dateISO }, events: status.map(s => ({ status: s })) });
  const now = new Date(2027, 0, 1, 18), rest = [meet('later', '2027-02-20', 'upcoming'), meet('undated', null, 'upcoming'), meet('now', '2027-01-01', 'upcoming'), meet('old', '2026-03-01', 'final'), meet('newer', '2026-12-30', 'final', 'upcoming'), meet('never held', '2026-12-01', 'upcoming')];
  assert.deepEqual(tickerMeets(rest, now), { live: false, chips: [{ id: 'now', name: 'now', note: 'Today' }, { id: 'later', name: 'later', note: 'Feb 20' }, { id: 'undated', name: 'undated', note: 'Coming up' }, { id: 'newer', name: 'newer', note: 'Results' }, { id: 'old', name: 'old', note: 'Results' }] });
  assert.deepEqual(tickerMeets([...rest, meet('on', '2027-01-01', 'live', 'final')], now), { live: true, chips: [{ id: 'on', name: 'on', note: '' }] });
  assert.deepEqual(tickerMeets([], now), { live: false, chips: [] });
});

test('earlier results can be fixed, and scoreboards call it a correction', () => {
  let s = blankMeet('m-fix', { name: 'Fix' });
  const op = (name, args) => { s = applyOp(s, { name, args }, 1); return s.lastChange; };
  op('addEvent', { id: 'e-fixhj', flightId: 'f-fixhj', name: 'Girls High Jump', kind: 'vertical' });
  op('addAthlete', { eid: 'e-fixhj', fid: 'f-fixhj', id: 'a-fixhj', name: 'Ana Lee', team: 'MHS', seedM: 1.5 });
  const bar = (heightIdx, prev, next) => op('setBarAttempt', { eid: 'e-fixhj', fid: 'f-fixhj', athleteId: 'a-fixhj', heightIdx, prev, next }).corrected;
  assert.equal(bar(0, '', 'X'), false);
  assert.equal(bar(0, 'X', 'XO'), false);
  op('setBar', { eid: 'e-fixhj', fid: 'f-fixhj', heightIdx: 1 });
  assert.equal(bar(1, '', 'O'), false);
  assert.equal(bar(0, 'XO', 'O'), true);
  assert.throws(() => bar(0, 'XO', 'X'), /already changed/);
  assert.deepEqual(s.events[0].flights[0].attempts['a-fixhj'], { 0: 'O', 1: 'O' });

  op('addEvent', { id: 'e-fixsp', flightId: 'f-fixsp', name: 'Girls Long Jump', kind: 'horizontal', format: 'open4' });
  op('addAthlete', { eid: 'e-fixsp', fid: 'f-fixsp', id: 'a-fixsp', name: 'Ana Lee', team: 'MHS', seedM: 1.5 });
  const mark = (round, entry) => op('recordMark', { eid: 'e-fixsp', fid: 'f-fixsp', athleteId: 'a-fixsp', round, entry }).corrected;
  assert.equal(mark(0, { t: 'mark', v: 5 }), false);
  assert.equal(mark(1, { t: 'foul' }), false);
  assert.equal(mark(0, { t: 'mark', v: 5, w: 1.2 }), false);
  assert.equal(mark(0, { t: 'mark', v: 5.1 }), true);
});
