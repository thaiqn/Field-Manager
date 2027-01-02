// store.js: the meet this page is showing, the list of meets, and every change to them.
// Changes show at once, are kept on this device until the server confirms them, and resend after a dropout.
import { api, ls } from './api.js';
import { auth } from './auth.js';
import { applyOp, hasFinalsMarks, PLACE_FIELDS } from '../shared/ops.js';

const KEYS = 'fel-meet-keys';  // { [meetId]: { code, token } } for meets unlocked with a code
const LAST = 'fel-last-meet', OP = 'fel-op-';
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => b.toString(36).padStart(2, '0')).join('');

const NO_MEET = { rev: 0, lastChange: null, meet: { id: null, name: '', venue: '', date: '' }, events: [] };
let activeId = null, server = null, state = NO_MEET; // server = last confirmed copy; state = that plus waiting changes
let list = [], online = true, flushing = false, notice = '', gone = false;
let memory = {}, seq = 0;
const listeners = new Set();
const emit = () => listeners.forEach(fn => { try { fn(state); } catch (e) { console.error(e); } });

// ── Who may score ─────────────────────────────────────────────
const keys = () => ls.json(KEYS, {});
const setKey = (id, key) => { const k = keys(); if (key) k[id] = key; else delete k[id]; ls.set(KEYS, JSON.stringify(k)); };
const owned = id => auth.owned().find(m => m.id === id);
const codeFor = id => { const k = owned(id) || keys()[id]; return k ? k.code : null; };
const canScore = id => !!id && (!!owned(id) || !!keys()[id]);
const headers = id => { const k = keys()[id]; return k ? { 'X-Meet-Token': k.token } : {}; };

// ── Waiting changes, one per key so two open tabs cannot overwrite each other's ──
const pending = () => {
  const all = { ...memory };
  ls.keys().filter(k => k.startsWith(OP)).forEach(k => { const v = ls.json(k, null); if (v) all[k] = v; else ls.del(k); });
  return Object.keys(all).sort().map(k => ({ key: k, ...all[k] }));
};
const drop = key => { ls.del(key); delete memory[key]; };

function rebuild() {
  if (server) {
    let s = server;
    for (const p of pending()) if (p.meetId === activeId) { try { s = applyOp(s, p.op, p.ts); } catch {} }
    state = s;
  } else state = NO_MEET;
  emit();
}
function receive(next) {
  if (next.meet.id !== activeId || (server && next.rev < server.rev)) return;
  // Highlight by this device's clock; phones' clocks are often off.
  if (next.lastChange) {
    const ts = !server ? 0 : next.rev > server.rev ? Date.now() : server.lastChange ? server.lastChange.ts : 0;
    next.lastChange = { ...next.lastChange, ts };
  }
  server = next;
  rebuild();
}

async function flush() {
  if (flushing) return;
  flushing = true;
  const blocked = new Set(); // meets whose key no longer works: their changes wait for the new code
  try {
    for (let p; (p = pending().find(x => !blocked.has(x.meetId)));) {
      if (!canScore(p.meetId)) { blocked.add(p.meetId); continue; }
      try {
        const next = await api('/meets/' + p.meetId + '/op', { id: p.id, op: p.op }, headers(p.meetId));
        drop(p.key); receive(next); rebuild();
      } catch (e) {
        if (e.status === 0) break; // offline: everything stays queued and is retried below
        if (e.status === 401) {
          if (owned(p.meetId)) await auth.load().catch(() => {});
          setKey(p.meetId, null); blocked.add(p.meetId);
          notice = canScore(p.meetId) ? '' : auth.banned() ? 'Your account was turned off. Open the Director page to appeal.' : 'The meet code changed. Enter the new one to send waiting changes.';
          rebuild(); continue;
        }
        if (e.status === 429 || e.status >= 500) { notice = e.message; rebuild(); break; }
        notice = 'Not saved: ' + e.message; drop(p.key); rebuild();
      }
    }
  } finally { flushing = false; }
}

function send(name, args) {
  const op = { name, args }, ts = Date.now();
  try { applyOp(state, op, ts); } catch (e) { notice = 'Not saved: ' + e.message; rebuild(); return false; }
  const id = uid(), key = OP + ts + '-' + String(seq++).padStart(6, '0') + '-' + id;
  const waiting = { id, meetId: activeId, op, ts };
  if (!ls.set(key, JSON.stringify(waiting))) memory[key] = waiting;
  notice = '';
  rebuild(); flush();
  return true;
}

// ── Live connection ───────────────────────────────────────────
let ws = null;
function connect() {
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); ws = null; }
  if (!activeId) return;
  const sock = ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws?meet=' + encodeURIComponent(activeId));
  sock.onmessage = e => { online = true; receive(JSON.parse(e.data)); flush(); };
  sock.onclose = e => {
    if (e.code === 4004) { gone = true; list = list.filter(m => m.meet.id !== activeId); emit(); return; }
    online = false; emit();
    setTimeout(() => { if (ws === sock) connect(); }, 1500 + Math.random() * 1500);
  };
}
async function loadList() { list = await api('/meets'); }
async function poll() { // catches a live connection that has silently died, and keeps meet lists current
  try {
    if (activeId && !gone) receive(await api('/meets/' + activeId)); else { await loadList(); emit(); }
    if (!online && (!activeId || (ws && ws.readyState === 1))) { online = true; emit(); }
    flush();
  } catch (e) { if (e.status === 0 && online) { online = false; emit(); } }
}

async function setActive(id) {
  const next = await api('/meets/' + id);
  activeId = id; server = null; gone = false;
  ls.set(LAST, id);
  receive(next); connect(); flush();
  return true;
}
const hashMeet = () => { try { return new URLSearchParams(location.hash.slice(1)).get('meet'); } catch { return null; } };
const isoOf = (date, old) => {
  if (date === old.date) return old.dateISO;
  const d = new Date(date);
  return /\d{4}/.test(date) && !isNaN(d) ? [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-') : null;
};

// Call once per page before drawing it. Waits for the server, retrying while there is no connection.
// follow: this page shows one meet (the one in the address, or the last one opened here).
export async function boot({ follow } = {}) {
  for (;;) {
    try {
      await Promise.all([auth.load(), loadList()]);
      if (follow) {
        const has = id => id && list.some(m => m.meet.id === id);
        const id = [hashMeet(), ls.get(LAST), list[0] && list[0].meet.id].find(has);
        if (id) await setActive(id);
        if (id && keys()[id] && !owned(id)) { // has the code changed since this device unlocked it?
          await api('/meets/' + id + '/check', {}, headers(id)).catch(e => { if (e.status === 401) setKey(id, null); else if (e.status === 0) throw e; });
        }
      }
      break;
    } catch (e) {
      const root = document.getElementById('root');
      if (root && !root.firstChild) root.innerHTML = '<p class="empty-note" role="status">No connection. Trying again…</p>';
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  setInterval(poll, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  window.addEventListener('storage', rebuild);
  window.addEventListener('hashchange', () => { const id = hashMeet(); if (follow && id && id !== activeId) location.reload(); });
  auth.subscribe(emit);
  flush();
}

export const store = {
  get: () => state,
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  status: () => ({ online, notice, waiting: pending().filter(p => p.meetId === activeId).length, gone }),
  clearNotice() { notice = ''; emit(); },

  // ── Meets ──
  // Lists hold summaries ({ meet, events: [{ id, name, status }], teams }), not full results.
  listMeets: () => list,
  loadList,
  sharedList: id => api('/lists/' + encodeURIComponent(id)), // { school, meets: [ids] }
  openMeet(id) { ls.set(LAST, id); },
  setActive: id => setActive(id).catch(e => { notice = e.message; emit(); return false; }),
  canScore,
  isOwner: id => !!owned(id),
  codeFor,
  // Resolves to { id }, or { error } to show. With `meetId`, the code must be for that meet.
  async unlock(code, meetId) {
    try {
      const r = await api('/unlock', { code });
      if (meetId && r.id !== meetId) return { error: 'other-meet' };
      setKey(r.id, { code: r.code, token: r.token });
      notice = ''; emit(); flush();
      return { id: r.id };
    } catch (e) { return { error: e.message }; }
  },
  lock(id) { setKey(id, null); emit(); },
  async createMeet(m) {
    const made = await api('/meets', m);
    auth.setOwned(made.id, made.code); auth.setMeetsLeft(made.meetsLeft);
    return made;
  },
  async deleteMeet(id) {
    try {
      await api('/meets/' + id + '/delete', {});
      pending().filter(p => p.meetId === id).forEach(p => drop(p.key));
      setKey(id, null); auth.setOwned(id, null);
      list = list.filter(m => m.meet.id !== id); gone = true; emit();
      return true;
    } catch (e) { notice = 'Not deleted: ' + e.message; emit(); return false; }
  },
  async regenerateCode() {
    const id = activeId;
    try {
      const r = await api('/meets/' + id + '/new-code', {}, headers(id));
      if (owned(id)) auth.setOwned(id, r.code); else setKey(id, { code: r.code, token: r.token });
      notice = '';
    } catch (e) { notice = 'The code was not changed: ' + e.message; }
    emit();
  },
  demoReset: () => (auth.demoLogin() && activeId === 'demo'
    ? () => api('/meets/demo/reset', {}, headers('demo')).then(receive, e => { notice = e.message; emit(); }) : null),

  // ── Scoring ──
  // entry = { t: 'mark', v: meters } | { t: 'foul' } | { t: 'pass' } | null (clear)
  recordMark: (eid, fid, athleteId, round, entry) => send('recordMark', { eid, fid, athleteId, round, entry }),
  // result = 'O' | 'X' | 'P'
  vertRecord(eid, fid, athleteId, result) {
    const f = store.findFlight(eid, fid), h = f.curHeightIdx, prev = (f.attempts[athleteId] || {})[h] || '';
    return send('setBarAttempt', { eid, fid, athleteId, heightIdx: h, prev, next: result === 'P' ? 'P' : prev + result });
  },
  vertUndo(eid, fid, athleteId) {
    const f = store.findFlight(eid, fid), h = f.curHeightIdx, prev = (f.attempts[athleteId] || {})[h] || '';
    return !!prev && send('setBarAttempt', { eid, fid, athleteId, heightIdx: h, prev, next: prev.slice(0, -1) });
  },
  // Replaces everything at one height. prev: what the official saw there.
  vertCorrect: (eid, fid, athleteId, heightIdx, prev, next) => send('setBarAttempt', { eid, fid, athleteId, heightIdx, prev, next }),
  setBar: (eid, fid, heightIdx) => send('setBar', { eid, fid, heightIdx }),
  addHeight: (eid, fid, meters) => send('addHeight', { eid, fid, meters }),

  // ── Setup ──
  findFlight: (eid, fid) => { const ev = state.events.find(e => e.id === eid); return ev && ev.flights.find(f => f.id === fid); },
  updateMeet(next) {
    const old = state.meet, { name, venue, date } = next;
    const where = Object.fromEntries(PLACE_FIELDS.filter(k => (next[k] || '') !== (old[k] || '')).map(k => [k, next[k] || '']));
    if (name === old.name && venue === old.venue && date === old.date && !Object.keys(where).length) return true;
    return send('updateMeet', { name, venue, date, dateISO: isoOf(date, old), ...where });
  },
  setTeamColors: (team, [hex = null, hex2 = null]) => send('setTeamColor', { team, hex, hex2 }),
  setScoring: places => send('setScoring', { places }),
  addEvent: (name, kind, format) => send('addEvent', { id: 'e-' + uid(), flightId: 'f-' + uid(), name, kind, format }),
  addFlight: (eid, name) => send('addFlight', { eid, id: 'f-' + uid(), name }),
  setEventFormat: (eid, format) => send('setEventFormat', { eid, format }),
  setVertFormat: (eid, format) => send('setVertFormat', { eid, format }),
  setFinalsSize: (eid, size) => send('setFinalsSize', { eid, size }),
  hasFinalsMarks: eid => { const ev = state.events.find(e => e.id === eid); return !!ev && hasFinalsMarks(ev); },
  useInitials: () => send('useInitials', {}),
  hideAthlete: (eid, fid, athleteId) => send('hideAthlete', { eid, fid, athleteId }),
  addAthlete: (eid, fid, a) => send('addAthlete', { eid, fid, id: 'a-' + uid(), ...a }),
  editAthlete: (eid, fid, athleteId, change) => send('editAthlete', { eid, fid, athleteId, ...change }),
  // From readRoster(): adds any new events and flights first, then the athletes. Resolves to how many were added.
  importRoster(entries, newEvents) {
    const made = {}, list = [];
    const key = s => s.trim().toLowerCase();
    for (const e of entries) {
      let eid = e.target;
      if (eid === 'new') {
        const n = newEvents[e.event], k = key(n.name);
        if (!made[k]) {
          made[k] = 'e-' + uid();
          if (!send('addEvent', { id: made[k], flightId: 'f-' + uid(), name: n.name, kind: n.kind, format: n.kind === 'vertical' ? 'standard' : 'final3', flightName: e.flight.name })) return 0;
        }
        eid = made[k];
      }
      const ev = state.events.find(x => x.id === eid);
      const named = () => state.events.find(x => x.id === eid).flights.find(f => key(f.name) === key(e.flight.name));
      if (!ev) return 0;
      let fid = e.flight.id || (e.flight.name ? (named() || {}).id : ev.flights[0].id);
      if (!fid) { if (!send('addFlight', { eid, id: 'f-' + uid(), name: e.flight.name })) return 0; fid = named().id; }
      list.push({ eid, fid, id: 'a-' + uid(), name: e.name, team: e.team, bib: e.bib, seedM: e.seedM });
    }
    let added = 0;
    for (let i = 0; i < list.length; i += 100) { const part = list.slice(i, i + 100); if (!send('addAthletes', { list: part })) break; added += part.length; }
    return added;
  },
  removeAthlete: (eid, fid, athleteId) => send('removeAthlete', { eid, fid, athleteId }),
};
