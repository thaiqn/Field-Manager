// shared-ui.jsx — components shared by the official + spectator views.
import React from 'react';
import { marks as M } from '../shared/marks.js';
import { flightStatus, eventStatus, finalsFlight, eventFlights, finalistIds } from '../shared/flights.js';
import { store as S } from './store.js';
import { auth, shownName, pictureOf } from './auth.js';

// ── Hooks ───────────────────────────────────────────────────────
function useMeetState() {
  const [state, setState] = React.useState(S.get());
  React.useEffect(() => {
    const on = s => setState(Object.assign({}, s));
    on(S.get()); // anything that changed before this component was listening
    return S.subscribe(on);
  }, []);
  return state;
}
function useUnits(initial) {
  const [units, setUnitsRaw] = React.useState(() => {
    try { return localStorage.getItem('fel-units') || initial || 'imperial'; } catch (e) { return 'imperial'; }
  });
  const setUnits = u => { setUnitsRaw(u); try { localStorage.setItem('fel-units', u); } catch (e) {} };
  return [units, setUnits];
}

// Pending (athlete, round) cells in jump order; [0] is up now.
function horizQueue(flight) {
  const q = [];
  for (let r = 0; r < flight.rounds; r++) {
    for (const id of M.horizOrder(flight, r)) {
      const arr = flight.marks[id] || [];
      if (!arr[r]) q.push({ athleteId: id, round: r });
    }
  }
  return q;
}
function athleteById(flight, id) { return flight.athletes.find(a => a.id === id); }


// ── School colours ──────────────────────────────────────────────
// Directors can set a colour per school (meet.teamColors). It is shown as chosen where it
// reads well, and nudged lighter/darker where needed so text keeps 4.5:1 contrast.
function hexToRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgbToHex(r, g, b) { return '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase(); }
function lum(rgb) { const c = rgb.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
function rgbToHsl([r, g, b]) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
function hslToRgb([h, s, l]) { if (!s) return [l * 255, l * 255, l * 255]; const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; }; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255]; }
function readableOn(hex, bgHex, target) {
  const fg = hexToRgb(hex), bg = hexToRgb(bgHex); if (!fg || !bg) return hex;
  if (contrast(fg, bg) >= (target || 4.5)) return hex.toUpperCase();
  const hsl = rgbToHsl(fg); const lighter = lum(bg) < .5;
  for (let i = 0; i < 50; i++) {
    hsl[2] = Math.max(0, Math.min(1, hsl[2] + (lighter ? .02 : -.02)));
    const rgb = hslToRgb(hsl);
    if (contrast(rgb, bg) >= (target || 4.5)) return rgbToHex(...rgb);
  }
  return lighter ? '#FFFFFF' : '#000000';
}
const TEAM_BG = { light: '#FFFFFF', dark: '#0E0E0E', strip: '#1E1E1E' };
function customTeamColor(team) { const m = S.get().meet.teamColors || {}; return m[team] || null; }
// Default accents for the dark on-deck strip (used when no colour has been set).
const TEAM_COLORS = {
  'Milpitas': '#D4D4D4',
  'Los Gatos': '#FF6A3D',
  'Los Altos': '#6E9BFF',
  'Santa Clara': '#FF6A3D',
  'Palo Alto': '#6E9BFF',
  'Fremont': '#4CC38A',
};
const TEAM_FALLBACK = ['#FF6A3D', '#6E9BFF', '#4CC38A', '#E879C6', '#FECB50'];
// Colour for a school name on the dark strip / Display side cards.
function teamColor(team) {
  const c = customTeamColor(team);
  if (c) return readableOn(c, TEAM_BG.strip);
  if (!team) return '#D4D4D4';
  if (TEAM_COLORS[team]) return TEAM_COLORS[team];
  let h = 0; for (let i = 0; i < team.length; i++) h = (h * 31 + team.charCodeAt(i)) >>> 0;
  return TEAM_FALLBACK[h % TEAM_FALLBACK.length];
}
// Both school colours, exactly as chosen, in front of the name. Shown only when a second colour is set.
function TeamFlag({ team }) {
  const c = customTeamColor(team), c2 = (S.get().meet.teamColors2 || {})[team];
  return c && c2 ? <span className="team-flag" aria-hidden="true" style={{ '--c1': c, '--c2': c2 }}></span> : null;
}
// A school name on the page background: uses the director's colour, made readable in both themes.
function TeamName({ team }) {
  const c = customTeamColor(team);
  if (!c) return team;
  return <span className="team-ink" style={{ '--team-l': readableOn(c, TEAM_BG.light), '--team-d': readableOn(c, TEAM_BG.dark) }}><TeamFlag team={team} />{team}</span>;
}
function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

// ── Light / dark toggle (app/theme.js does the work) ───────────
function ThemeToggle() {
  const T = window.FEL.theme;
  const [mode, setMode] = React.useState(() => (T ? T.get() : 'light'));
  React.useEffect(() => {
    const on = () => setMode(T.get());
    window.addEventListener('fel-theme', on);
    return () => window.removeEventListener('fel-theme', on);
  }, []);
  if (!T) return null;
  const dark = mode === 'dark';
  return (
    <button
      type="button" className="theme-toggle" aria-pressed={dark}
      aria-label={dark ? 'Dark mode on. Switch to light mode' : 'Dark mode off. Switch to dark mode'}
      onClick={() => T.toggle()}
    >
      <span style={{ display: 'inline-flex' }} dangerouslySetInnerHTML={{ __html: dark ? T.icons.sun : T.icons.moon }} />
      <span>{dark ? 'Light' : 'Dark'}</span>
    </button>
  );
}

// ── Meet director sign-in ───────────────────────────────────────
function useDirector() {
  const [user, setUser] = React.useState(auth.currentUser);
  React.useEffect(() => auth.subscribe(() => setUser(auth.currentUser())), []);
  return user;
}
// The director's picture, or the first letter of their name.
function Face({ user }) {
  return user.picture ? <img className="face" src={pictureOf(user)} alt="" /> : <span className="face" aria-hidden="true">{shownName(user)[0].toUpperCase()}</span>;
}
function DirectorLink({ className }) {
  const user = useDirector();
  if (!user) return null;
  return (
    <a className={'btn-director' + (className ? ' ' + className : '')} href="director.html" aria-label={'Director panel, signed in as ' + shownName(user)}>
      <Face user={user} /><span className="who">{shownName(user)}</span>
    </a>
  );
}

// ── Dialogs ─────────────────────────────────────────────────────
// Keeps keyboard focus inside, closes on Escape or a click outside, then returns focus.
function Dialog({ titleId, onClose, children }) {
  const box = React.useRef(null);
  React.useEffect(() => {
    const before = document.activeElement;
    const el = box.current;
    const first = el && el.querySelector('input, button, [href]');
    if (first) first.focus();
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab' || !el) return;
      const f = [...el.querySelectorAll('input, button, [href], select, textarea')].filter(x => !x.disabled);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      if (before && before.focus) before.focus();
    };
  }, []);
  return (
    <div className="dlg-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlg" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={box}>{children}</div>
    </div>
  );
}
// "Officials" on Live results: opens scoring for this meet, asking for its code if needed.
function OfficialsDialog({ meet, href, onClose }) {
  const user = useDirector();
  const [code, setCode] = React.useState('');
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const go = () => { S.openMeet(meet.id); location.href = href; };
  const submit = async e => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c.length !== 6) { setErr('Codes are 6 letters or numbers.'); return; }
    setBusy(true);
    const r = await S.unlock(c, meet.id);
    setBusy(false);
    if (r.id) { go(); return; }
    setErr(r.error === 'other-meet' || /match any meet/.test(r.error) ? 'That code isn’t for ' + meet.name + '. Check with your meet director.' : r.error);
    setCode('');
  };
  return (
    <Dialog titleId="off-title" onClose={onClose}>
      <div className="dlg-k">Officials</div>
      <h2 className="dlg-title" id="off-title">Score {meet.name}</h2>
      {S.canScore(meet.id) ? (
        <React.Fragment>
          <p className="dlg-text">{S.isOwner(meet.id) ? 'You’re signed in as this meet’s director.' : 'This device has already been unlocked with this meet’s code.'}</p>
          <div className="dlg-actions">
            <button type="button" className="btn btn-primary" onClick={go}>Open scoring →</button>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          </div>
        </React.Fragment>
      ) : (
        <form onSubmit={submit} noValidate>
          <p className="dlg-text">Enter the 6-character officials code from the meet director. Spectators don’t need a code.</p>
          <label className="dlg-label" htmlFor="off-code">Officials code</label>
          <input
            id="off-code" className="dlg-code" value={code} maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck="false"
            aria-invalid={!!err} aria-describedby={err ? 'off-err' : undefined}
            onChange={e => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); setErr(''); }}
          />
          <p className="dlg-err" id="off-err" role="alert">{err}</p>
          <div className="dlg-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>Unlock scoring →</button>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          </div>
          {!user && <p className="dlg-foot">Meet director? <a href="director.html">Sign in</a> to score your meets without a code.</p>}
        </form>
      )}
    </Dialog>
  );
}
// The line under results: says so when live updates have stopped.
function AutoNote() {
  const { online } = S.status();
  return <p className="auto-note" role="status">{online ? 'Updates automatically — no refresh needed' : 'No connection. Reconnecting…'}</p>;
}

// Under every page.
function SiteFooter() {
  return <footer className="site-foot"><a href="index.html">Field Events Live</a><a href="privacy.html">Privacy</a></footer>;
}
// Where a meet belongs: the same five fields in Setup and on Meet results.
const PLACE_LABELS = { state: 'State', section: 'Section', league: 'League', division: 'Division', city: 'City' };

// ── App chrome ──────────────────────────────────────────────────
function AppTop({ kicker, live, meet, children, after }) {
  return (
    <header className="app-top">
      <div className="app-top-inner">
        <div className="app-top-bar">
          <div className="app-top-kicker">
            {live && <span className="live-dot"></span>}
            <span>{kicker}</span>
          </div>
          <div className="app-top-actions">{children}<DirectorLink /><ThemeToggle />{after}</div>
        </div>
        <h1 className="app-top-title">{meet.name}</h1>
        <div className="app-top-meta">
          <span>{meet.venue}</span>
          <span className="app-top-div" aria-hidden="true"></span>
          <span>{meet.date}</span>
        </div>
      </div>
    </header>
  );
}
// The top of pages that aren't about one meet.
function PageTop({ title, actions = <DirectorLink />, children }) {
  return (
    <header className="app-top">
      <div className="app-top-inner">
        <div className="app-top-bar">
          <a className="app-top-kicker ml-home" href="index.html">← Home</a>
          <div className="app-top-actions">{actions}<ThemeToggle /></div>
        </div>
        <h1 className="app-top-title">{title}</h1>
        {children && <div className="app-top-meta"><span>{children}</span></div>}
      </div>
    </header>
  );
}
// Tap once to arm, tap again within 5 seconds to do it. Used instead of pop-up confirmations.
function ConfirmButton({ className, armedLabel, onConfirm, disabled, children, ...rest }) {
  const [armed, setArmed] = React.useState(false);
  React.useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button" {...rest} disabled={disabled} className={className + (armed ? ' is-armed' : '')} aria-live="polite"
      onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}
      onBlur={() => setArmed(false)}
    >{armed ? armedLabel : children}</button>
  );
}

function SegUnits({ units, onChange, light }) {
  return (
    <div className={'seg' + (light ? ' seg-light' : '')} role="group" aria-label="Units">
      <button type="button" className={units === 'imperial' ? 'on' : ''} aria-pressed={units === 'imperial'} onClick={() => onChange('imperial')}>ft-in</button>
      <button type="button" className={units === 'metric' ? 'on' : ''} aria-pressed={units === 'metric'} onClick={() => onChange('metric')}>m</button>
    </div>
  );
}
function Chips({ items, value, onChange }) {
  return (
    <div className="chips">
      {items.map(it => (
        <button key={it.id} type="button" aria-pressed={it.id === value} className={'chip' + (it.id === value ? ' on' : '')} onClick={() => onChange(it.id)}>
          {it.status === 'live' && <span className="chip-dot" aria-label="live"></span>}
          <span>{it.label}</span>
          {it.status === 'final' && <span className="chip-done" aria-label="final">✓</span>}
        </button>
      ))}
    </div>
  );
}
function Badges({ kinds }) {
  return <span className="badges">{kinds.map(k => <Badge key={k} kind={k} />)}</span>;
}
function Badge({ kind }) {
  if (kind === 'MR') return <span className="badge-mr">Meet Record</span>;
  if (kind === 'PR') return <span className="badge-pr">New PR</span>;
  if (kind === 'SB') return <span className="badge-sb">Season Best</span>;
  if (kind === 'W') return <span className="badge-w" title="More than 2.0 m/s of tailwind. It counts for places, not as a record.">Wind-aided</span>;
  if (kind === 'Q') return <span className="badge-q">Finalist</span>;
  return null;
}

// ── Attempt cell ────────────────────────────────────────────────
function attInfo(entry, i, bestIdx, units, isNow) {
  if (isNow) return { cls: 'va-att is-now', text: '- Now -' };
  if (!entry) return { cls: 'va-att is-pending', text: '', sr: 'pending' };
  if (entry.t === 'foul') return { cls: 'va-att is-foul', text: 'x', sr: 'foul' };
  if (entry.t === 'pass') return { cls: 'va-att is-pass', text: 'P', sr: 'pass' };
  const wind = entry.w != null ? M.fmtWind(entry.w) + (M.isAided(entry) ? ' w' : '') : '';
  return { cls: 'va-att' + (i === bestIdx ? ' is-best' : '') + (wind ? ' has-wind' : ''), text: M.fmtMark(entry.v, units), wind };
}
function AttText({ x }) {
  return (
    <React.Fragment>
      <span aria-hidden={x.sr ? 'true' : undefined}>{x.text}</span>
      {x.sr && <span className="sr-only">{x.sr}</span>}
      {x.wind && <small><span className="sr-only">wind </span>{x.wind}</small>}
    </React.Fragment>
  );
}
function bestIdxOf(attempts) {
  let bi = -1, bv = -1;
  (attempts || []).forEach((a, i) => { if (a && a.t === 'mark' && a.v > bv) { bv = a.v; bi = i; } });
  return bi;
}
// Distinct athletes in jump order after the one up now: [onDeck, onHold]
// Distinct athletes coming up, skipping `skipId` (default: whoever is up now).
function upcomingAthletes(flight, queue, n, skipId) {
  const out = [];
  const skip = skipId !== undefined ? skipId : (queue.length ? queue[0].athleteId : null);
  const seen = new Set(skip ? [skip] : []);
  for (const q of queue) {
    if (seen.has(q.athleteId)) continue;
    seen.add(q.athleteId);
    const a = athleteById(flight, q.athleteId);
    if (a) out.push(a);
    if (out.length >= n) break;
  }
  return out;
}

function NextCell({ label, athlete, note }) {
  return (
    <div className="hero-next-cell">
      <div className="hero-next-k">{label}{athlete && note ? <span className="hero-next-note"> · {note}</span> : null}</div>
      <div className="hero-next-v">
        {athlete ? athlete.name : '—'}
        {athlete && <small style={{ color: teamColor(athlete.team) }}><TeamFlag team={athlete.team} />{athlete.team}</small>}
      </div>
    </div>
  );
}

// ── Hero card: now up + on deck / on hold ───────────────────────
// ── "Just in": hold the scoreboard on a new mark for 8 s ─────────
const LINGER_MS = 8000;
// Returns the mark/attempt just saved for this flight (while it is under 8 s old), else null.
function useJustIn(flight, lastChange) {
  const [, force] = React.useReducer(x => x + 1, 0);
  let hold = null;
  if (flight && lastChange && lastChange.fid === flight.id) {
    const left = LINGER_MS - (Date.now() - lastChange.ts);
    if (left > 0 && lastChange.type === 'mark') {
      const entry = (flight.marks[lastChange.athleteId] || [])[lastChange.round];
      if (entry) hold = { kind: 'mark', athleteId: lastChange.athleteId, round: lastChange.round, entry, corrected: lastChange.corrected, ts: lastChange.ts, left };
    } else if (left > 0 && lastChange.type === 'vert') {
      const tries = ((flight.attempts || {})[lastChange.athleteId] || {})[lastChange.heightIdx] || '';
      if (tries) hold = { kind: 'vert', athleteId: lastChange.athleteId, heightIdx: lastChange.heightIdx, tries, result: tries.slice(-1), corrected: lastChange.corrected, ts: lastChange.ts, left };
    }
  }
  React.useEffect(() => {
    if (!hold) return;
    const t = setTimeout(force, hold.left + 40);
    return () => clearTimeout(t);
  }, [hold && hold.ts]);
  return hold;
}
// Countdown strip along the bottom of the card while a new mark is held.
function JustInBar({ hold }) {
  return <div className="justin-bar" aria-hidden="true" style={{ '--left': hold.left + 'ms', '--done': 1 - hold.left / LINGER_MS }} />;
}
function justInWhat(hold, units) {
  if (hold.kind === 'vert') return hold.result === 'O' ? 'Cleared' : hold.result === 'X' ? 'Miss' : 'Pass';
  const e = hold.entry;
  return e.t === 'foul' ? 'Foul' : e.t === 'pass' ? 'Pass' : M.fmtMark(e.v, units);
}

// What a distance event's main card shows: the mark just saved while it is held, otherwise who is up now.
function horizNow(flight, queue, ranked, just, units) {
  const at = just || queue[0], athlete = at && athleteById(flight, at.athleteId);
  if (!athlete) return null;
  const row = ranked.find(r => r.athlete.id === athlete.id), has = !!row && row.best != null;
  const newBest = just && just.entry.t === 'mark' && bestIdxOf(flight.marks[athlete.id]) === just.round;
  return {
    athlete, row, round: at.round,
    note: !has ? 'No mark yet' : !just ? 'Best Mark Today · ' + ordinal(row.place)
      : newBest ? 'New best today · now ' + ordinal(row.place) : 'Best today ' + M.fmtMark(row.best, units) + ' · ' + ordinal(row.place),
    mark: just ? justInWhat(just, units) : has ? M.fmtMark(row.best, units) : '—',
    markClass: just ? ' justin-mark is-' + just.entry.t : '',
  };
}
function JustInLabel({ hold, children }) {
  return <span className="justin-k"><span className="justin-dot" aria-hidden="true" />{hold.corrected ? 'Corrected' : 'Just in'} · {children}</span>;
}
// One athlete's attempts in a distance event. nowRound: the one being taken. justIdx: the one just saved.
function AttemptCells({ flight, athleteId, units, nowRound, justIdx }) {
  const marks = flight.marks[athleteId] || [], best = bestIdxOf(marks);
  return Array.from({ length: flight.rounds }, (_, i) => {
    const x = attInfo(marks[i], i, best, units, i === nowRound);
    return <span key={i} className={x.cls + (flight.finals && i < 3 ? ' va-att-prelim' : '') + (i === justIdx ? ' justin-cell' : '')}><AttText x={x} /></span>;
  });
}
// What 'XO' and the like mean at one height.
function triesText(s) {
  if (!s) return 'no attempts';
  if (s === 'P') return 'passed';
  const n = s.replace('O', '').length, misses = n + (n === 1 ? ' miss' : ' misses');
  return !s.endsWith('O') ? misses : n ? 'cleared after ' + misses : 'cleared on the first try';
}
// One athlete's three tries at a height.
function TryCells({ tries, live, justIdx }) {
  return [0, 1, 2].map(i => {
    const r = tries[i], now = i === justIdx ? ' justin-cell' : '';
    if (r === 'X') return <span key={i} className={'va-att is-foul' + now}><span aria-hidden="true">X</span><span className="sr-only">miss</span></span>;
    if (r === 'O') return <span key={i} className={'va-att is-best' + now}>O</span>;
    if (live && i === tries.length) return <span key={i} className="va-att is-now">- Now -<span className="sr-only"> attempt in progress</span></span>;
    return <span key={i} className="va-att is-pending"><span className="sr-only">not taken</span></span>;
  });
}

function HeroCard({ flight, units, queue, ranked, just }) {
  const now = horizNow(flight, queue, ranked, just, units);
  if (!now) return null;
  const { athlete, round } = now, [deck, hold] = upcomingAthletes(flight, queue, 2, just ? athlete.id : undefined);
  return (
    <div className={'vc-hero-wrap' + (just ? ' is-justin' : '')} key={just ? just.ts : 'now'}>
      <div className="vc-hero">
        <div className="vc-hero-top">
          {just ? <JustInLabel hold={just}>Attempt {round + 1} of {flight.rounds}</JustInLabel> : <span>Up Now · Attempt {round + 1} of {flight.rounds}</span>}
          <span>{now.note}</span>
        </div>
        <div className="vc-hero-row">
          <div className="vc-hero-id">
            <div className="vc-hero-name">{athlete.name}</div>
            <div className="vc-hero-team"><strong>{athlete.team}</strong> · Seed {M.fmtMark(athlete.seedM, units)}</div>
          </div>
          <div className={'vc-hero-mark' + now.markClass} aria-live={just ? 'polite' : undefined}>{now.mark}</div>
        </div>
        <div className="vc-hero-atts va-atts"><AttemptCells flight={flight} athleteId={athlete.id} units={units} nowRound={just ? null : round} justIdx={just ? round : null} /></div>
        {just && <JustInBar hold={just} />}
      </div>
      <div className="hero-next">
        <NextCell label="On Deck" athlete={deck} />
        <NextCell label="On Hold" athlete={hold} />
      </div>
    </div>
  );
}

// ── Leaderboard view: sort + school filter ──────────────────────
// rows: [{athlete, place, ...}] in standing order. ctx.order(athleteId) gives jump order.
function lastName(n) { const p = String(n || '').trim().split(/\s+/); return (p.length > 1 ? p[p.length - 1] + ' ' + p.slice(0, -1).join(' ') : p[0] || '').toLowerCase(); }
const byStanding = (a, b) => a._i - b._i;
const BOARD_SORTS = {
  placement: { label: 'Placement', apply: rows => rows },
  seed:      { label: 'Seed', apply: rows => rows.slice().sort((a, b) => ((b.athlete.seedM || 0) - (a.athlete.seedM || 0)) || byStanding(a, b)) },
  order:     { label: 'Attempt order', apply: (rows, ctx) => rows.slice().sort((a, b) => (ctx.order(a.athlete.id) - ctx.order(b.athlete.id)) || byStanding(a, b)) },
  name:      { label: 'Name (A–Z)', apply: rows => rows.slice().sort((a, b) => lastName(a.athlete.name).localeCompare(lastName(b.athlete.name)) || byStanding(a, b)) },
  nameDesc:  { label: 'Name (Z–A)', apply: rows => rows.slice().sort((a, b) => lastName(b.athlete.name).localeCompare(lastName(a.athlete.name)) || byStanding(a, b)) },
  school:    { label: 'School (A–Z)', apply: rows => rows.slice().sort((a, b) => String(a.athlete.team).localeCompare(String(b.athlete.team)) || byStanding(a, b)) },
  schoolDesc:{ label: 'School (Z–A)', apply: rows => rows.slice().sort((a, b) => String(b.athlete.team).localeCompare(String(a.athlete.team)) || byStanding(a, b)) },
};
function applyView(ranked, view, ctx) {
  const rows = ranked.map((r, i) => Object.assign({ _i: i }, r));
  const sorted = (BOARD_SORTS[view.sort] || BOARD_SORTS.placement).apply(rows, ctx);
  return sorted.filter(r => view.hidden.indexOf(r.athlete.team) < 0);
}
// Board view state: controlled by the page (so it survives event switches) or local.
function useBoardView(view, onView) {
  const [local, setLocal] = React.useState({ sort: 'placement', hidden: [] });
  return view && onView ? [view, onView] : [local, setLocal];
}

function SchoolFilter({ teams, hidden, onChange, idBase }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!open) return;
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const shown = teams.filter(t => hidden.indexOf(t) < 0).length;
  const label = shown === teams.length ? 'All schools' : shown === 0 ? 'No schools' : shown + ' of ' + teams.length + ' schools';
  const toggle = t => onChange(hidden.indexOf(t) >= 0 ? hidden.filter(x => x !== t) : hidden.concat(t));
  return (
    <div className="bd-filter" ref={ref}>
      <button type="button" className="bd-filter-btn" aria-expanded={open} aria-controls={idBase + '-schools'} onClick={() => setOpen(o => !o)}>
        <span>{label}</span>
      </button>
      {open && (
        <div className="bd-filter-pop" id={idBase + '-schools'} role="group" aria-label="Schools to show">
          <div className="bd-filter-quick">
            <button type="button" onClick={() => onChange([])}>Show all</button>
            <button type="button" onClick={() => onChange(teams.slice())}>Hide all</button>
          </div>
          {teams.map(t => (
            <label key={t} className="bd-filter-opt">
              <input type="checkbox" checked={hidden.indexOf(t) < 0} onChange={() => toggle(t)} />
              <span>{t}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function BoardControls({ view, onView, teams, idBase, sorts }) {
  return (
    <div className="bd-sort">
      <label htmlFor={idBase + '-sort'}>Sort by</label>
      <div className="bd-select">
        <select id={idBase + '-sort'} value={view.sort} onChange={e => onView(Object.assign({}, view, { sort: e.target.value }))}>
          {(sorts || Object.keys(BOARD_SORTS)).map(k => <option key={k} value={k}>{BOARD_SORTS[k].label}</option>)}
        </select>
      </div>
      {teams.length > 1 && (
        <SchoolFilter teams={teams} hidden={view.hidden} idBase={idBase} onChange={h => onView(Object.assign({}, view, { hidden: h }))} />
      )}
    </div>
  );
}
// Widen the place column when any shown place has 2+ digits.
function placesClass(rows) {
  const max = rows.reduce((m, r) => Math.max(m, r.place || 0), 0);
  return max >= 100 ? ' places-3' : max >= 10 ? ' places-2' : '';
}
function teamsOf(athletes) { return Array.from(new Set(athletes.map(a => a.team))).sort((a, b) => String(a).localeCompare(String(b))); }
function FilteredNote({ total, shown, onReset }) {
  if (shown === total) return null;
  return (
    <div className="bd-filtered">
      Showing {shown} of {total} athletes. <button type="button" className="link-btn" onClick={onReset}>Show all schools</button>
    </div>
  );
}

// ── Combined standings: every horizontal flight of an event as one field ──
function combineFlights(event) {
  const fl = event.flights.filter(f => f.type === 'horizontal');
  const athletes = [], marks = {};
  fl.forEach((f, fi) => f.athletes.forEach((a, ai) => {
    athletes.push(Object.assign({}, a, { flightName: f.name, _ord: fi * 1000 + ai }));
    marks[a.id] = f.marks[a.id] || [];
  }));
  const live = fl.some(f => flightStatus(f) === 'live');
  const started = fl.some(f => M.flightStarted(f));
  const allFinal = fl.length && fl.every(f => flightStatus(f) === 'final');
  return {
    id: event.id + '-combined', name: 'Combined', type: 'horizontal', combined: true,
    rounds: Math.max.apply(null, fl.map(f => f.rounds)), format: fl[0] ? fl[0].format : 'final3',
    athletes, marks, flightCount: fl.length,
    status: live ? 'live' : allFinal ? 'final' : started ? 'live' : 'upcoming',
  };
}
function canCombine(event) { return event.flights.filter(f => f.type === 'horizontal').length > 1; }

function BoardHead({ status, eyebrow, title, meta }) {
  return (
    <div className="bd-head">
      <div className={'bd-eyebrow' + (status === 'live' ? ' is-live' : '')}>
        {status === 'live' && <span className="live-dot"></span>}
        <span>{status === 'final' ? 'Final' : eyebrow}</span>
      </div>
      <h2 className="bd-title">{title}</h2>
      <div className="bd-meta">{meta}</div>
    </div>
  );
}

// ── Horizontal board ────────────────────────────────────────────
function HorizBoard({ star, event, flight, units, showHero, lastChange, interactive, selected, onSelect, view: viewProp, onView }) {
  const combined = !!flight.combined;
  const ranked = M.rankHorizontal(flight.athletes, flight.marks);
  const [view, setView] = useBoardView(viewProp, onView);
  const queue = combined ? [] : horizQueue(flight);
  const status = combined ? flight.status : flightStatus(flight);
  const curRoundForOrder = combined ? 0 : M.horizCurRound(flight);
  const orderIds = combined ? null : M.horizOrder(flight, curRoundForOrder);
  const ctx = { order: id => combined ? (flight.athletes.find(a => a.id === id) || {})._ord : orderIds.indexOf(id) };
  const rows = applyView(ranked, view, ctx);
  const teams = teamsOf(flight.athletes);
  const started = status !== 'upcoming';
  const curRound = M.horizCurRound(flight);
  const [deck] = upcomingAthletes(flight, queue, 1);
  const hold = useJustIn(combined ? null : flight, lastChange);
  const now = queue.length ? athleteById(flight, queue[0].athleteId) : null;
  const fresh = lastChange && (combined ? flight.athletes.some(a => a.id === lastChange.athleteId) : lastChange.fid === flight.id) && (Date.now() - lastChange.ts) < 4000;
  const qualified = finalistIds(event);
  const fmtLabel = flight.format === 'open4' ? '4 Attempts'
    : flight.finals ? 'Finals · attempts 1–3 from prelims, 4–6 in finals'
    : 'Prelims · top ' + (event.finalsSize || 9) + ' advance to finals';

  return (
    <div className={'board' + placesClass(rows)}>
      <BoardHead
        status={status}
        eyebrow={combined ? (status === 'live' ? 'Live · Combined standings' : 'Combined standings') : status === 'live' ? 'Live · Round ' + (curRound + 1) + ' of ' + flight.rounds : 'Upcoming'}
        title={event.name}
        meta={<React.Fragment><strong>{flight.athletes.length} Athletes</strong>{combined ? ' · ' + flight.flightCount + ' flights combined' : ' · ' + fmtLabel}{event.recordM ? ' · Meet Record ' + M.fmtMark(event.recordM, units) : ''}</React.Fragment>}
      />

      {!combined && showHero && (status === 'live' || hold) && (
        <HeroCard flight={flight} units={units} queue={queue} ranked={ranked} just={hold} />
      )}

      {!combined && !showHero && status === 'live' && now && (
        <div className="hero-next hero-next-solo">
          <NextCell label="Up Now" athlete={now} />
          <NextCell label="On Deck" athlete={deck} />
        </div>
      )}

      {!started && (
        <div className="empty-note">
          <span className="mono">Awaiting first round</span>
          Roster and seed marks below — results appear here live.
        </div>
      )}

      <BoardControls view={view} onView={setView} teams={teams} idBase={'b-' + flight.id} />
      <FilteredNote total={ranked.length} shown={rows.length} onReset={() => setView(Object.assign({}, view, { hidden: [] }))} />

      <div className="bd-rows">
        {rows.map(r => {
          const a = r.athlete;
          const bi = bestIdxOf(flight.marks[a.id]);
          const badges = (started ? M.rowBadges(r, event.recordM) : [])
            .concat(!flight.finals && qualified && qualified.indexOf(a.id) >= 0 ? ['Q'] : []);
          const rowChanged = fresh && lastChange.athleteId === a.id;
          const isSel = interactive && selected && selected.athleteId === a.id;
          const hasMark = started && r.best != null;
          return (
            <div
              key={a.id}
              className={'va-row' + (rowChanged ? ' just-changed' : '') + (isSel ? ' sheet-row-sel' : '')}
            >
              <div className="bd-place">{started ? r.place : '·'}</div>
              <div className="va-id">
                <div className="va-name">
                  <span className="va-nm">{star && star(a)}<span>{a.name}</span></span>
                  {badges.length > 0 && <Badges kinds={badges} />}
                </div>
                <div className="va-team"><strong><TeamName team={a.team} /></strong> · Seed {M.fmtMark(a.seedM, units)}{combined && a.flightName ? ' · ' + a.flightName : ''}</div>
              </div>
              <div className="va-best">
                <div className="va-best-mark">{hasMark ? M.fmtMark(r.best, units) : M.fmtMark(a.seedM, units)}</div>
                <div className="va-best-label">{hasMark ? 'Best Mark Today' : 'Seed'}</div>
              </div>
              <div className="va-atts">
                {Array.from({ length: flight.rounds }).map((_, i) => {
                  const entry = (flight.marks[a.id] || [])[i];
                  const isNow = !combined && status === 'live' && queue.length && queue[0].athleteId === a.id && queue[0].round === i;
                  const x = attInfo(entry, i, bi, units, isNow);
                  if (flight.finals && i < 3) x.cls += ' va-att-prelim';
                  const cellChanged = rowChanged && lastChange.round === i;
                  const selCell = isSel && selected.round === i;
                  if (interactive) {
                    return (
                      <button
                        key={i + (cellChanged ? '-' + lastChange.rev : '')}
                        type="button"
                        aria-label={a.name + ', attempt ' + (i + 1) + ': ' + (x.sr || x.text) + (x.wind ? ', wind ' + x.wind : '')}
                        className={x.cls + ' tappable' + (cellChanged ? ' just-changed' : '') + (selCell ? ' sel' : '')}
                        onClick={() => onSelect(a.id, i)}
                      ><span aria-hidden="true">{x.text}</span>{x.wind && <small aria-hidden="true">{x.wind}</small>}</button>
                    );
                  }
                  return <span key={i + (cellChanged ? '-' + lastChange.rev : '')} className={x.cls + (cellChanged ? ' just-changed' : '')}><AttText x={x} /></span>;
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="bd-foot">
        <span><b>X</b> Foul</span><span><b>P</b> Pass</span><span><b>–</b> Pending</span>
        <span>Marks {M.unitSuffix(units)}</span>
        <span>Ties: 2nd-best mark</span>
      </div>
    </div>
  );
}

// ── Vertical board (bar grid) ───────────────────────────────────
// ── 5-alive high jump / pole vault ──────────────────────────────
// Who is in the group of five now, and who is waiting to join. Null unless a 5-alive flight is live.
function fiveAliveInfo(flight, status) {
  if (!flight || !flight.fiveAlive || status !== 'live') return null;
  const q = M.vertQueue(flight);
  const alive = q.filter(x => x.alive), waiting = q.filter(x => !x.alive);
  return { alive, waiting, ids: new Set(alive.map(x => x.athleteId)), waitIds: new Set(waiting.map(x => x.athleteId)) };
}
function AliveTag({ fa, id }) {
  if (!fa) return null;
  if (fa.ids.has(id)) return <span className="alive-tag" title="In the 5-alive group">Alive</span>;
  if (fa.waitIds.has(id)) return <span className="alive-wait" title="Waiting to join the 5-alive group">Waiting</span>;
  return null;
}
function FiveAliveStrip({ flight, fa, units }) {
  if (!fa) return null;
  const nameOf = id => (athleteById(flight, id) || {}).name || '';
  return (
    <section className="fa-strip" aria-label="5-alive group">
      <div className="fa-head">
        <span className="fa-k">5-alive group</span>
        <span className="fa-sub">5 jump at a time at {M.fmtHeight(flight.heights[flight.curHeightIdx], units)}; when one clears, passes or goes out, the next in order joins.</span>
      </div>
      <ol className="fa-list">
        {fa.alive.map((x, i) => (
          <li key={x.athleteId} className={'fa-item' + (i === 0 ? ' is-up' : '')}>
            <span className="fa-n" aria-hidden="true">{i + 1}</span>
            <span className="fa-name">{nameOf(x.athleteId)}</span>
            <span className="fa-att">{i === 0 ? 'Up now · ' : ''}Attempt {x.attempt} of 3</span>
          </li>
        ))}
      </ol>
      {fa.waiting.length > 0 && (
        <div className="fa-wait"><span className="fa-wait-k">Waiting to join:</span> {fa.waiting.map(x => nameOf(x.athleteId)).join(', ')}</div>
      )}
    </section>
  );
}

function VertBoard({ star, event, flight, units, lastChange, showHero, interactive, selected, onSelect, view: viewProp, onView }) {
  const ranked = M.rankVertical(flight.athletes, flight.heights, flight.attempts);
  const [view, setView] = useBoardView(viewProp, onView);
  const rosterIdx = id => flight.athletes.findIndex(a => a.id === id);
  const rows = applyView(ranked, view, { order: rosterIdx });
  const teams = teamsOf(flight.athletes);
  // More than 6 heights: the grid scrolls sideways, athlete column stays pinned,
  // and the current bar height is scrolled into view.
  const scrolls = flight.heights.length > 6;
  const scroller = React.useRef(null);
  const [edge, setEdge] = React.useState({ start: true, end: true });
  const measureEdges = () => {
    const el = scroller.current; if (!el) return;
    setEdge({ start: el.scrollLeft <= 1, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 });
  };
  React.useEffect(() => {
    const el = scroller.current;
    if (!el || !scrolls) { setEdge({ start: true, end: true }); return; }
    const curHead = el.querySelector('.hj-colhead.cur');
    const pinned = el.querySelector('.hj-colhead.first');
    if (curHead && pinned) {
      const left = curHead.offsetLeft - pinned.offsetWidth - 8;
      const right = curHead.offsetLeft + curHead.offsetWidth - el.clientWidth + 8;
      if (el.scrollLeft > left) el.scrollLeft = Math.max(0, left);
      else if (el.scrollLeft < right) el.scrollLeft = right;
    }
    measureEdges();
    window.addEventListener('resize', measureEdges);
    return () => window.removeEventListener('resize', measureEdges);
  }, [scrolls, flight.curHeightIdx, flight.heights.length]);
  const status = flightStatus(flight);
  const nextUp = status === 'live' ? M.vertNextUp(flight) : null;
  const vHold = useJustIn(flight, lastChange);
  const nowAth = nextUp ? athleteById(flight, nextUp.athleteId) : null;
  const cur = flight.curHeightIdx;
  const fresh = lastChange && lastChange.fid === flight.id && (Date.now() - lastChange.ts) < 4000;
  const started = status !== 'upcoming';
  const fa = fiveAliveInfo(flight, status);

  return (
    <div className={'board' + placesClass(rows)} style={{ '--hj-cols': flight.heights.length }}>
      <BoardHead
        status={status}
        eyebrow={status === 'live' ? 'Live · ' + (flight.fiveAlive ? '5-alive · ' : '') + 'Bar at ' + M.fmtHeight(flight.heights[cur], units) : 'Upcoming'}
        title={event.name}
        meta={<React.Fragment><strong>{M.vertAlive(flight).length} of {flight.athletes.length} Athletes</strong> still in{flight.fiveAlive ? ' · 5-alive format' : ''}{event.recordM ? ' · Meet Record ' + M.fmtHeight(event.recordM, units) : ''}</React.Fragment>}
      />

      {showHero && (nowAth || vHold) && (() => {
        const q = M.vertQueue(flight);
        const heroAth = vHold ? athleteById(flight, vHold.athleteId) : nowAth;
        if (!heroAth) return null;
        const hIdx = vHold ? vHold.heightIdx : cur;
        const tries = ((flight.attempts[heroAth.id] || {})[hIdx] || '').split('').filter(c => c !== 'P');
        const rest = vHold ? q.filter(x => x.athleteId !== heroAth.id) : q.slice(1);
        const deckQ = rest[0], holdQ = rest[1];
        const deck = deckQ ? athleteById(flight, deckQ.athleteId) : null;
        const holdA = holdQ ? athleteById(flight, holdQ.athleteId) : null;
        const heroRow = ranked.find(r => r.athlete.id === heroAth.id);
        const nowQ = q[0];
        const barTxt = M.fmtHeight(flight.heights[hIdx], units);
        return (
          <div className={'vc-hero-wrap' + (vHold ? ' is-justin' : '')} key={vHold ? vHold.ts : 'now'}>
            <div className="vc-hero">
              <div className="vc-hero-top">
                {vHold
                  ? <JustInLabel hold={vHold}>Attempt {tries.length || 1} of 3 at {barTxt}</JustInLabel>
                  : <span>Up Now · Attempt {nowQ ? nowQ.attempt : tries.length + 1} of 3</span>}
                <span>{heroRow && heroRow.best != null ? 'Cleared ' + M.fmtHeight(heroRow.best, units) + (vHold ? ' · ' + ordinal(heroRow.place) : '') : 'No height cleared yet'}</span>
              </div>
              <div className="vc-hero-row">
                <div className="vc-hero-id">
                  <div className="vc-hero-name">{heroAth.name}</div>
                  <div className="vc-hero-team"><strong>{heroAth.team}</strong> · Seed {M.fmtHeight(heroAth.seedM, units)}</div>
                </div>
                <div className="vc-hero-bar">
                  {vHold
                    ? <div className={'vc-hero-name justin-mark is-' + (vHold.result === 'O' ? 'mark' : vHold.result === 'X' ? 'foul' : 'pass')} aria-live="polite">{justInWhat(vHold, units)}</div>
                    : <div className="vc-hero-name">{barTxt}</div>}
                  <div className="vc-hero-team">{vHold ? 'at ' + barTxt : 'Bar height'}</div>
                </div>
              </div>
              <div className="vc-hero-atts va-atts hj-tries" aria-label={'Attempts at ' + barTxt}>
                <TryCells tries={tries} live={!vHold} justIdx={vHold ? tries.length - 1 : null} />
              </div>
              {vHold && <JustInBar hold={vHold} />}
            </div>
            <div className="hero-next">
              <NextCell label="On Deck" athlete={deck} note={deckQ ? 'Attempt ' + deckQ.attempt + ' of 3' + (fa && !deckQ.alive ? ' · joins 5-alive' : '') : null} />
              <NextCell label="On Hold" athlete={holdA} note={holdQ ? 'Attempt ' + holdQ.attempt + ' of 3' + (fa && !holdQ.alive ? ' · joins 5-alive' : '') : null} />
            </div>
          </div>
        );
      })()}

      <FiveAliveStrip flight={flight} fa={fa} units={units} />
      <BoardControls view={view} onView={setView} teams={teams} idBase={'b-' + flight.id} />
      <FilteredNote total={ranked.length} shown={rows.length} onReset={() => setView(Object.assign({}, view, { hidden: [] }))} />

      {scrolls && <div className="hj-scroll-hint" aria-hidden="true">Scroll sideways for all {flight.heights.length} heights →</div>}
      <div
        className={'hj-scroll' + (scrolls ? ' is-scroll' : '') + (edge.start ? '' : ' not-start') + (edge.end ? '' : ' not-end')}
        ref={scroller} onScroll={scrolls ? measureEdges : undefined}
        tabIndex={scrolls ? 0 : undefined} role={scrolls ? 'region' : undefined}
        aria-label={scrolls ? event.name + ' results, ' + flight.heights.length + ' heights. Scroll sideways to see all heights' : undefined}
      >
      <div className="hj-grid">
        <div className="hj-colhead first">Athlete</div>
        {flight.heights.map((h, i) => (
          <div key={i} className={'hj-colhead' + (i === cur && status === 'live' ? ' cur' : '')}>{M.fmtHeight(h, units)}</div>
        ))}
        {rows.map(r => {
          const a = r.athlete;
          const rec = flight.attempts[a.id] || {};
          const badges = started ? M.rowBadges(r, event.recordM) : [];
          return (
            <React.Fragment key={a.id}>
              <div className={'hj-ath' + (r.out ? ' hj-row-out' : '') + (r.best != null ? ' podium-' + Math.min(r.place, 4) : '') + (fa && fa.ids.has(a.id) ? ' is-alive' : '')}>
                <div className="bd-place">{started ? r.place : '·'}</div>
                <div>
                  <div className="hj-ath-name">{star && star(a)}{a.name} <AliveTag fa={fa} id={a.id} /></div>
                  <div className="hj-ath-sub">
                    <TeamName team={a.team} />{r.best != null ? ' · ' + M.fmtHeight(r.best, units) : ''} {r.out ? <span className="out">out</span> : started ? <span className="in">in</span> : null}
                    {badges.length > 0 && <Badges kinds={badges} />}
                  </div>
                </div>
              </div>
              {flight.heights.map((h, i) => {
                const s = rec[i] || '';
                let cls = 'hj-cell';
                if (i === cur && status === 'live') cls += ' cur';
                if (s === 'XXX') cls += ' is-out';
                else if (s === 'P') cls += ' is-pass';
                else if (s.indexOf('O') >= 0) cls += ' is-clear';
                if (nextUp && nextUp.athleteId === a.id && i === cur) cls += ' is-active';
                if (r.out) cls += ' hj-row-out';
                const changed = fresh && lastChange.athleteId === a.id && lastChange.heightIdx === i;
                if (interactive && (i <= cur || s)) {
                  const sel = selected && selected.athleteId === a.id && selected.heightIdx === i;
                  return (
                    <button
                      key={i + (changed ? '-' + lastChange.rev : '')} type="button" className={cls + ' tappable' + (changed ? ' just-changed' : '') + (sel ? ' sel' : '')}
                      aria-label={a.name + ', ' + M.fmtHeight(h, units) + ': ' + triesText(s)} onClick={() => onSelect(a.id, i)}
                    >{s === 'P' ? '—' : s}</button>
                  );
                }
                return (
                  <div key={i + (changed ? '-' + lastChange.rev : '')} className={cls + (changed ? ' just-changed' : '')}>
                    {s === 'P' ? '—' : s}
                    {cls.indexOf('is-active') >= 0 && <span className="sr-only"> attempt in progress</span>}
                  </div>
                );
              })}
            </React.Fragment>
          );
        })}
      </div>
      </div>
      <div className="bd-foot">
        <span><b>O</b> Clear</span><span><b>X</b> Miss</span><span><b>—</b> Pass</span><span>3 straight misses = out</span>
        {flight.fiveAlive && <span><b>Alive</b> in the 5-alive group</span>}
        <span>Ties: countback</span>
      </div>
    </div>
  );
}

export {
  useMeetState, useUnits, flightStatus, eventStatus, horizQueue, athleteById,
  SiteFooter, ConfirmButton, PLACE_LABELS, useDirector, DirectorLink, Face, OfficialsDialog, AutoNote, fiveAliveInfo, AliveTag,
  AppTop, PageTop, ThemeToggle, SegUnits, Chips, Badges, HorizBoard, VertBoard,
  useJustIn, JustInBar, JustInLabel, justInWhat, horizNow, triesText, AttemptCells, TryCells, finalsFlight, eventFlights, teamColor, TeamName, TeamFlag, readableOn, TEAM_BG, upcomingAthletes, combineFlights, canCombine, ordinal,
};
