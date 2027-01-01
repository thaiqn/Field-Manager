import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { execFileSync } from 'node:child_process';
import { createServer } from '../server/index.js';
import { applyOp, blankMeet } from '../shared/ops.js';
import { rank } from '../client/suggest.js';
import { shortName } from '../shared/ops.js';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fel-'));
let n = 0;
// Everything saved on disk, as one string.
const allData = d => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => fs.readFileSync(path.join(f.parentPath, f.name), 'utf8')).join('\n');
async function start(dataDir = dir(), opts = {}) {
  const s = await createServer({ dataDir, ...opts });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + s.address().port;
  const call = async (p, body, headers = {}) => {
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
    assert.ok(!/(src|href)="(https?:)?\/\/(?!milpitasxctf\.com)/.test(html), f);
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
