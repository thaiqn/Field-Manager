// official-app.jsx — touch-first scoring UI for field-event officials.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { marks as M } from '../shared/marks.js';
import { auth } from './auth.js';
import { PLACE_FIELDS } from '../shared/ops.js';
import { SuggestField, StateField } from './place-fields.jsx';
import { store as S, boot } from './store.js';
import { hytek } from './hytek-export.js';
import {
  SiteFooter, PLACE_LABELS, useDirector, useMeetState, useUnits, AppTop, ThemeToggle, SegUnits, Chips, readableOn, TEAM_BG, teamColor, TeamFlag, contrast, hexToRgb, eventFlights, finalsFlight,
  HorizBoard, VertBoard, flightStatus, eventStatus, horizQueue, athleteById,
} from './shared-ui.jsx';

// ── Horizontal entry pad ────────────────────────────────────────
// Typical mark = 2 taps: inches, then Save (feet is pre-picked from the athlete's best/seed).
const FRACS = [[0, '0'], [0.25, '¼'], [0.5, '½'], [0.75, '¾']];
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

function EntryPadHoriz({ units, event, flight, target, nextAthlete, onSaved }) {
  const athlete = athleteById(flight, target.athleteId);
  const existing = (flight.marks[target.athleteId] || [])[target.round];

  const baseFeet = () => {
    const best = M.sortedMarks(flight.marks[target.athleteId])[0];
    const base = best != null ? best : (athlete && athlete.seedM);
    return base ? Math.floor(M.toInches(base) / 12) : 15;
  };
  const [feet, setFeet] = React.useState(baseFeet);
  const [win, setWin] = React.useState(() => baseFeet() - 2); // first feet chip shown
  const [inches, setInches] = React.useState(null);
  const [frac, setFrac] = React.useState(0);
  const [mstr, setMstr] = React.useState('');
  React.useEffect(() => { const f = baseFeet(); setFeet(f); setWin(f - 2); setInches(null); setFrac(0); setMstr(''); }, [target.athleteId, target.round]);

  const valM = units === 'imperial'
    ? (inches != null ? M.fi(feet, inches + frac) : null)
    : (parseFloat(mstr) > 0 ? +parseFloat(mstr).toFixed(2) : null);

  const commit = entry => {
    S.recordMark(event.id, flight.id, target.athleteId, target.round, entry);
    onSaved({ athleteId: target.athleteId, round: target.round, prev: existing || null, entry, name: athlete.name });
  };

  if (!athlete) return null;
  const feetChips = Array.from({ length: 5 }, (_, i) => Math.max(0, win) + i);
  return (
    <div className="pad pad-simple" data-screen-label="Entry pad">
      <div className="pad-now">
        <div className="pad-now-row">
          <div className="pad-now-eyebrow">{existing ? 'Correcting' : 'Now up'} · Attempt {target.round + 1} of {flight.rounds}</div>
          {!existing && nextAthlete && <div className="pad-now-next">Next: <strong>{nextAthlete.name}</strong></div>}
        </div>
        <div className="pad-now-name">{athlete.name}</div>
        <div className="pad-now-sub"><strong>{athlete.team}</strong> {athlete.bib !== '—' && ' · #' + athlete.bib} · Seed {M.fmtMark(athlete.seedM, units)}</div>
      </div>
      <div className="pad-body">
        <div className="pad-readout" aria-live="polite">
          <span className="pad-readout-mark">{valM != null ? M.fmtMark(valM, units) : units === 'imperial' ? feet + '-__' : '—'}</span>
          <span className="pad-readout-unit">{M.unitSuffix(units)}</span>
        </div>

        {units === 'imperial' ? (
          <React.Fragment>
            <div className="pad-line pad-line-ft" role="group" aria-label="Feet">
              <span className="pad-line-k">ft</span>
              <button type="button" className="pad-key pad-key-arrow" aria-label="Lower feet" disabled={win <= 0} onClick={() => setWin(w => Math.max(0, w - 1))}>‹</button>
              {feetChips.map(f => (
                <button key={f} type="button" aria-pressed={feet === f} className={'pad-key' + (feet === f ? ' on' : '')} onClick={() => setFeet(f)}>{f}</button>
              ))}
              <button type="button" className="pad-key pad-key-arrow" aria-label="Higher feet" onClick={() => setWin(w => w + 1)}>›</button>
            </div>
            <div className="pad-line pad-line-in" role="group" aria-label="Inches">
              <span className="pad-line-k">in</span>
              <div className="pad-keys">
                {Array.from({ length: 12 }).map((_, i) => (
                  <button key={i} type="button" aria-pressed={inches === i} className={'pad-key' + (inches === i ? ' on' : '')} onClick={() => setInches(i)}>{i}</button>
                ))}
              </div>
            </div>
            <div className="pad-line" role="group" aria-label="Fraction of an inch">
              <span className="pad-line-k" aria-hidden="true"></span>
              <div className="pad-frac">
                {FRACS.map(([q, l]) => (
                  <button key={q} type="button" aria-pressed={frac === q} aria-label={q ? l + ' inch' : 'no fraction'} className={frac === q ? 'on' : ''} onClick={() => setFrac(q)}>{l}</button>
                ))}
              </div>
            </div>
          </React.Fragment>
        ) : (
          <div className="pad-keys cols-3">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map(k => (
              <button
                key={k} type="button" className={'pad-key' + (k === '⌫' ? ' pad-key-mute' : '')} aria-label={k === '⌫' ? 'Delete' : undefined}
                onClick={() => setMstr(v => {
                  if (k === '⌫') return v.slice(0, -1);
                  if (k === '.' && v.indexOf('.') >= 0) return v;
                  if (v.length >= 5) return v;
                  return v + k;
                })}
              >{k}</button>
            ))}
          </div>
        )}

        <div className="pad-actions">
          <button type="button" className="pad-btn pad-btn-foul" onClick={() => commit({ t: 'foul' })}>Foul</button>
          <button type="button" className="pad-btn pad-btn-pass" onClick={() => commit({ t: 'pass' })}>Pass</button>
          <button type="button" className="pad-btn pad-btn-save" disabled={valM == null} onClick={() => commit({ t: 'mark', v: valM })}>
            {valM != null ? 'Save ' + M.fmtMark(valM, units) : 'Save mark'}
          </button>
        </div>
        {existing && (
          <button type="button" className="pad-btn pad-btn-clear" onClick={() => commit(null)}>
            Clear this attempt ({existing.t === 'mark' ? M.fmtMark(existing.v, units) : existing.t})
          </button>
        )}
      </div>
    </div>
  );
}

// Undo toast shown after each save.
function UndoToast({ saved, units, onUndo, onDone }) {
  React.useEffect(() => { const t = setTimeout(onDone, 8000); return () => clearTimeout(t); }, [saved]);
  const e = saved.entry;
  const what = !e ? 'Cleared' : e.t === 'foul' ? 'Foul' : e.t === 'pass' ? 'Pass' : M.fmtMark(e.v, units);
  return (
    <div className="undo-toast" role="status">
      <span>Saved <strong>{what}</strong> · {saved.name}, att. {saved.round + 1}</span>
      <button type="button" onClick={onUndo}>Undo</button>
    </div>
  );
}

// ── Vertical (bar) entry ────────────────────────────────────────
function EntryPadVert({ units, event, flight }) {
  const nextUp = M.vertNextUp(flight);
  const [selId, setSelId] = React.useState(null);
  const targetId = selId || (nextUp && nextUp.athleteId) || null;
  const athlete = targetId ? athleteById(flight, targetId) : null;
  const cur = flight.curHeightIdx;
  const curStr = athlete ? ((flight.attempts[athlete.id] || {})[cur] || '') : '';

  const stepIn = units === 'imperial' ? M.fi(0, 2) : 0.05; // 2in / 5cm standard raise
  const quickAdd = () => S.addHeight(event.id, flight.id, +(flight.heights[flight.heights.length - 1] + stepIn).toFixed(4));

  const record = r => {
    if (!athlete) return;
    S.vertRecord(event.id, flight.id, athlete.id, r);
    setSelId(null);
  };

  const openAthletes = flight.athletes.filter(a => {
    const rec = flight.attempts[a.id] || {};
    if (M.isEliminated(flight.heights, rec)) return false;
    const s = rec[cur] || '';
    return !(s.indexOf('O') >= 0 || s === 'P' || (s.match(/X/g) || []).length >= 3);
  });

  return (
    <div className="pad" data-screen-label="Bar entry pad">
      <div className="pad-now">
        <div className="pad-now-eyebrow">{athlete ? 'Now attempting · try ' + (curStr.length + 1) + ' of 3' : 'Height complete'}</div>
        <div className="pad-now-name">{athlete ? athlete.name : 'Raise the bar'}</div>
        <div className="pad-now-sub">{athlete ? athlete.team + (athlete.bib !== '—' ? ' · #' + athlete.bib : '') + (curStr ? ' · so far: ' + curStr : '') : M.vertAlive(flight).length + ' athletes still in'}</div>
      </div>
      <div className="pad-body">
        <div className="ve-bar">
          <div>
            <div className="ve-bar-label">Bar height</div>
            <div className="ve-bar-h">{M.fmtHeight(flight.heights[cur], units)}</div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="pad-key" style={{ minWidth: 46 }} disabled={cur === 0} onClick={() => S.setBar(event.id, flight.id, cur - 1)}>−</button>
            <button
              type="button" className="pad-key" style={{ minWidth: 46 }}
              onClick={() => { if (cur >= flight.heights.length - 1) quickAdd(); S.setBar(event.id, flight.id, cur + 1); }}
            >+</button>
          </div>
        </div>

        {openAthletes.length > 0 && (() => {
          const chip = a => (
            <button key={a.id} type="button" className={'chip' + (athlete && athlete.id === a.id ? ' on' : '')} onClick={() => setSelId(a.id)}>
              {a.name}{((flight.attempts[a.id] || {})[cur] || '') && ' · ' + (flight.attempts[a.id] || {})[cur]}
            </button>
          );
          if (!flight.fiveAlive || openAthletes.length <= M.FIVE_ALIVE) {
            return (
              <div>
                <div className="pad-group-label">{flight.fiveAlive ? '5-alive group (everyone left) — tap to select' : 'Order at this height — tap to select'}</div>
                <div className="chips" style={{ paddingTop: 0 }}>{openAthletes.map(chip)}</div>
              </div>
            );
          }
          const queue = M.vertQueue(flight);
          const byId = x => chip(athleteById(flight, x.athleteId));
          return (
            <div>
              <div className="pad-group-label">5-alive group, in jump order — tap to select</div>
              <div className="chips" style={{ paddingTop: 0 }}>{queue.filter(x => x.alive).map(byId)}</div>
              <div className="pad-group-label" style={{ marginTop: 8 }}>Waiting to join</div>
              <div className="chips chips-wait" style={{ paddingTop: 0 }}>{queue.filter(x => !x.alive).map(byId)}</div>
            </div>
          );
        })()}

        <div className="ve-actions">
          <button type="button" className="pad-btn ve-btn-o" disabled={!athlete} onClick={() => record('O')}>Clear O</button>
          <button type="button" className="pad-btn ve-btn-x" disabled={!athlete} onClick={() => record('X')}>Miss X</button>
          <button type="button" className="pad-btn ve-btn-p" disabled={!athlete || !!curStr} onClick={() => record('P')}>Pass —</button>
        </div>
        {athlete && curStr && (
          <button type="button" className="pad-btn pad-btn-clear" onClick={() => S.vertUndo(event.id, flight.id, athlete.id)}>
            Undo last ({curStr})
          </button>
        )}
        <div className="pad-note">Three consecutive misses eliminates automatically</div>
      </div>
    </div>
  );
}

// ── School autosearch ───────────────────────────────────────────
// Suggests schools already entered in any meet, most-used first.
function knownSchools() {
  const count = {};
  S.listMeets().forEach(ms => ms.teams.forEach(([name, n]) => { count[name] = (count[name] || 0) + n; }));
  S.get().events.forEach(ev => ev.flights.forEach(f => f.athletes.forEach(a => { if (a.team !== '—' && !count[a.team]) count[a.team] = 1; })));
  return Object.keys(count).map(name => ({ name, n: count[name] }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
function rankSchools(list, q) {
  const s = q.trim().toLowerCase();
  if (!s) return list.slice(0, 8);
  const scored = [];
  list.forEach(x => {
    const name = x.name.toLowerCase();
    let score = -1;
    if (name === s) score = 0;
    else if (name.startsWith(s)) score = 1;
    else if (name.split(/[\s\-–.]+/).some(w => w.startsWith(s))) score = 2;
    else if (name.indexOf(s) >= 0) score = 3;
    if (score >= 0) scored.push(Object.assign({ score }, x));
  });
  return scored.sort((a, b) => a.score - b.score || b.n - a.n || a.name.localeCompare(b.name)).slice(0, 8);
}
function Highlight({ text, q }) {
  const s = q.trim();
  const i = s ? text.toLowerCase().indexOf(s.toLowerCase()) : -1;
  if (i < 0) return text;
  return <React.Fragment>{text.slice(0, i)}<mark>{text.slice(i, i + s.length)}</mark>{text.slice(i + s.length)}</React.Fragment>;
}
function SchoolInput({ id, value, onChange }) {
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(-1);
  const wrap = React.useRef(null);
  const all = React.useMemo(knownSchools, [open]);
  const opts = rankSchools(all, value);
  const exact = all.find(x => x.name.toLowerCase() === value.trim().toLowerCase());
  const listId = id + '-list';
  const show = open && (opts.length > 0 || (value.trim() && !exact)) && !(opts.length === 1 && exact && exact.name === value);

  React.useEffect(() => {
    if (!open) return;
    const close = e => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  React.useEffect(() => { setActive(-1); }, [value]);

  const pick = name => { onChange(name); setOpen(false); setActive(-1); };
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(i => Math.min(opts.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(-1, i - 1)); }
    else if (e.key === 'Enter' && show && active >= 0) { e.preventDefault(); pick(opts[active].name); }
    else if (e.key === 'Escape') { if (show) { e.preventDefault(); setOpen(false); } }
    else if (e.key === 'Tab') setOpen(false);
  };
  // Same school typed in different case → use the saved spelling, so results group correctly.
  const onBlur = () => { if (exact && exact.name !== value) onChange(exact.name); };

  return (
    <div className="ac" ref={wrap}>
      <input
        id={id} value={value} placeholder="Start typing a school" autoComplete="off"
        role="combobox" aria-autocomplete="list" aria-expanded={show} aria-controls={listId}
        aria-activedescendant={show && active >= 0 ? listId + '-' + active : undefined}
        onChange={e => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)} onKeyDown={onKey} onBlur={onBlur}
      />
      {show && (
        <ul className="ac-list" id={listId} role="listbox" aria-label="Schools">
          {opts.map((o, i) => (
            <li
              key={o.name} id={listId + '-' + i} role="option" aria-selected={i === active}
              className={'ac-opt' + (i === active ? ' on' : '')}
              onMouseDown={e => { e.preventDefault(); pick(o.name); }}
              onMouseEnter={() => setActive(i)}
            >
              <span className="ac-name"><Highlight text={o.name} q={value} /></span>
              <span className="ac-n">{o.n} {o.n === 1 ? 'athlete' : 'athletes'}</span>
            </li>
          ))}
          {value.trim() && !exact && opts.length === 0 && (
            <li className="ac-new" role="presentation">New school: “{value.trim()}” will be added as typed</li>
          )}
        </ul>
      )}
    </div>
  );
}

// ── Schools: name colour on results ─────────────────────────────
const SCHOOL_PRESETS = [
  ['Navy', '#1F3A93'], ['Royal', '#0033A0'], ['Red', '#C8102E'], ['Maroon', '#7A1F3D'],
  ['Orange', '#E35205'], ['Gold', '#C99700'], ['Green', '#00703C'], ['Teal', '#007C80'],
  ['Purple', '#5B2C83'], ['Black', '#222222'],
];
function SchoolsCard({ state }) {
  const counts = {};
  state.events.forEach(ev => ev.flights.forEach(f => f.athletes.forEach(a => {
    const t = (a.team || '').trim(); if (t && t !== '—') counts[t] = (counts[t] || 0) + 1;
  })));
  const schools = Object.keys(counts).sort((a, b) => a.localeCompare(b));
  const first = state.meet.teamColors || {}, second = state.meet.teamColors2 || {};
  return (
    <div className="setup-card" data-screen-label="Schools">
      <h3 className="setup-title">Schools</h3>
      <p className="lock-dek" style={{ margin: 0 }}>
        Pick up to 2 colors per school. Color 1 is used for the school’s name on results and the Display, and is lightened or darkened where needed to stay readable. With 2 colors, both also show as a small flag beside the name.
      </p>
      {!schools.length && <div className="empty-note">No schools yet. They appear here as you add athletes.</div>}
      <ul className="school-list">
        {schools.map(t => {
          const picked = [first[t], second[t]].filter(Boolean), c = picked[0] || null;
          const id = 'sc-' + t.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
          const at = hex => picked.findIndex(x => x.toUpperCase() === hex.toUpperCase());
          const put = (i, hex) => S.setTeamColors(t, Object.assign([...picked], { [i]: hex }));
          const drop = i => S.setTeamColors(t, picked.filter((_, n) => n !== i));
          return (
            <li key={t} className="school-row">
              <div className="school-id">
                <span className="school-name">{t}</span>
                <span className="school-n">{counts[t]} {counts[t] === 1 ? 'athlete' : 'athletes'}{c ? '' : ' · default color'}</span>
              </div>
              <div className="school-preview" aria-hidden="true">
                <span className="sp-light" style={{ color: c ? readableOn(c, TEAM_BG.light) : '#181818' }}><TeamFlag team={t} />{t}</span>
                <span className="sp-dark" style={{ color: c ? readableOn(c, TEAM_BG.dark) : '#F2F2F2' }}><TeamFlag team={t} />{t}</span>
                <span className="sp-strip" style={{ color: teamColor(t) }}><TeamFlag team={t} />{t}</span>
              </div>
              <div className="school-pick">
                {[0, 1].map(i => (
                  <span className={'school-slot' + (i > picked.length ? ' is-off' : '')} key={i}>
                    <label className="school-color" htmlFor={id + '-' + i}>
                      <input id={id + '-' + i} type="color" className={picked[i] ? '' : 'is-empty'} disabled={i > picked.length} value={picked[i] || '#888888'} onChange={e => put(i, e.target.value)} />
                      <span>Color {i + 1}<span className="sr-only"> for {t}{picked[i] ? '' : ', not set'}</span></span>
                    </label>
                    {i === 1 && picked[1] && <button type="button" className="school-drop" aria-label={'Remove color 2 for ' + t} onClick={() => drop(1)}>✕</button>}
                  </span>
                ))}
                <div className="school-presets" role="group" aria-label={'Preset colors for ' + t + ', up to 2'}>
                  {SCHOOL_PRESETS.map(([n, hex]) => {
                    const i = at(hex);
                    return (
                      <button
                        key={hex} type="button" className={'school-swatch' + (i >= 0 ? ' on' : '')}
                        style={{ background: hex, color: contrast(hexToRgb(hex), [255, 255, 255]) >= 4.5 ? '#fff' : '#181818' }}
                        aria-label={n + (i >= 0 ? ', color ' + (i + 1) : '')} aria-pressed={i >= 0} title={n}
                        onClick={() => (i >= 0 ? drop(i) : put(Math.min(picked.length, 1), hex))}
                      >{i >= 0 ? i + 1 : ''}</button>
                    );
                  })}
                </div>
                <button type="button" className="link-btn school-reset" disabled={!c} onClick={() => S.setTeamColors(t, [])}>Reset</button>
              </div>
            </li>
          );
        })}
      </ul>
      {schools.length > 0 && <p className="school-legend" aria-hidden="true"><span>Preview:</span> light mode · dark mode · on-deck strip</p>}
    </div>
  );
}

// ── Attempt format + finals (per event) ─────────────────────────
function FinalsCard({ event }) {
  const fmt = event.format || 'final3';
  const n = event.finalsSize || 9;
  const locked = S.hasFinalsMarks(event.id);
  const fin = event.finals && event.finals.athleteIds;
  const total = event.flights.reduce((t, f) => t + f.athletes.length, 0);
  const pending = event.flights.filter(f => f.athletes.some(a => { const m = f.marks[a.id] || []; return !(m[0] && m[1] && m[2]); }));
  let status;
  if (fmt !== 'final3') status = 'Everyone takes 4 attempts. No finals.';
  else if (fin) status = fin.length + ' athletes are in the Finals' + (locked ? '. Finals have started, so the number is locked.' : '. Changing the number re-picks them from the prelim standings.');
  else if (!total) status = 'Add athletes to start.';
  else status = 'Finals start automatically when ' + (pending.length === event.flights.length && event.flights.length > 1 ? 'every flight finishes' : pending.map(f => f.name).join(' and ') + (pending.length === 1 ? ' finishes' : ' finish')) + ' 3 attempts.';
  return (
    <div className="setup-card" data-screen-label="Attempt format">
      <h3 className="setup-title">Attempt format — {event.name}</h3>
      <div className="fmt-seg">
        <button type="button" className={fmt === 'final3' ? 'on' : ''} aria-pressed={fmt === 'final3'} disabled={locked}
          onClick={() => { if (fmt !== 'final3') S.setEventFormat(event.id, 'final3'); }}>
          3 + 3 finals<small>3 attempts per flight · top {n} get 3 more</small>
        </button>
        {fmt === 'open4' ? (
          <button type="button" className="on" aria-pressed="true" disabled={locked}>4 attempts<small>everyone · no finals</small></button>
        ) : (
          <ConfirmButton
            className="" aria-pressed="false" disabled={locked} onConfirm={() => S.setEventFormat(event.id, 'open4')}
            armedLabel={<React.Fragment>Tap again to switch<small>finals are removed</small></React.Fragment>}
          >4 attempts<small>everyone · no finals</small></ConfirmButton>
        )}
      </div>
      {fmt === 'final3' && (
        <div className="finals-size">
          <label htmlFor={'fs-' + event.id}>Athletes advancing to finals</label>
          <div className="bd-select">
            <select id={'fs-' + event.id} value={n} disabled={locked} onChange={e => S.setFinalsSize(event.id, +e.target.value)}>
              {[3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16].map(k => <option key={k} value={k}>Top {k}</option>)}
            </select>
          </div>
        </div>
      )}
      <p className="lock-dek" style={{ margin: 0 }}>{status} Ties at the cut all advance.</p>
    </div>
  );
}

// ── Jump order (per bar event) ───────────────────────────────────
function JumpOrderCard({ event }) {
  const five = event.vertFormat === 'five-alive';
  return (
    <div className="setup-card" data-screen-label="Jump order">
      <h3 className="setup-title">Jump order — {event.name}</h3>
      <div className="fmt-seg">
        <button type="button" className={five ? '' : 'on'} aria-pressed={!five} onClick={() => S.setVertFormat(event.id, 'standard')}>
          Standard<small>whole flight rotates at each height</small>
        </button>
        <button type="button" className={five ? 'on' : ''} aria-pressed={five} onClick={() => S.setVertFormat(event.id, 'five-alive')}>
          5-alive<small>5 jump at a time · next joins when one finishes</small>
        </button>
      </div>
      <p className="lock-dek" style={{ margin: 0 }}>
        {five
          ? 'At each height, the first 5 in flight order who still need to jump form the group. When one clears, passes or goes out, the next athlete joins. Scoreboards and results mark who is in the group.'
          : 'Every athlete still in takes their attempt in flight order before anyone goes again.'} You can switch at any time.
      </p>
    </div>
  );
}

// ── Where the meet belongs: what people filter by on Meet results ──
function PlaceCard({ meet, setMeet }) {
  const user = useDirector();
  const save = patch => { const next = { ...meet, ...patch }; setMeet(next); S.updateMeet(next); };
  const fill = user && S.isOwner(meet.id) ? Object.fromEntries(PLACE_FIELDS.filter(k => !meet[k] && user[k]).map(k => [k, user[k]])) : {};
  return (
    <div className="setup-card">
      <h3 className="setup-title">Location and league</h3>
      <p className="lock-dek" style={{ margin: 0 }}>Helps people find this meet with the filters on Meet results. Leave out anything that doesn’t apply.</p>
      <div className="setup-grid">
        <StateField id="pl-state" value={meet.state || ''} onChange={state => save({ state })} />
        {['city', 'section', 'league', 'division'].map(k => (
          <SuggestField
            key={k} id={'pl-' + k} label={PLACE_LABELS[k]} field={k} where={meet} value={meet[k] || ''}
            onChange={v => setMeet({ ...meet, [k]: v })} onPick={v => save({ [k]: v })} onBlur={v => S.updateMeet({ ...meet, [k]: v })}
          />
        ))}
      </div>
      {Object.keys(fill).length > 0 && <div><button type="button" className="btn btn-outline btn-sm" onClick={() => save(fill)}>Fill blanks from my profile</button></div>}
    </div>
  );
}

// ── Athlete names: full, or first initial and last name ─────────
function NamesCard({ meet }) {
  return (
    <div className="setup-card">
      <h3 className="setup-title">Athlete names</h3>
      <p className="lock-dek" style={{ margin: 0 }}>
        {meet.initials ? 'This meet shows first initials and last names, like “A. Lee”. Full names were not kept, and athletes you add are shortened too.'
          : 'Results are public and show full names. You can switch this meet to first initials, like “A. Lee”. Full names are erased, so it can’t be undone.'}
        {' '}<a href="privacy.html">Privacy policy</a>
      </p>
      {!meet.initials && (S.isOwner(meet.id)
        ? <div><ConfirmButton className="btn btn-outline btn-sm" armedLabel="Tap again — full names are erased" onConfirm={S.useInitials}>Show initials only</ConfirmButton></div>
        : <p className="lock-dek" style={{ margin: 0 }}>Only this meet’s director can switch it, after signing in.</p>)}
    </div>
  );
}

// ── Setup tab ───────────────────────────────────────────────────
function SetupTab({ state, units, event, flight, eventId, flightId, onDeleteMeet }) {
  const [copied, setCopied] = React.useState(false); // true | 'fail'
  const resetDemo = S.demoReset();
  const [meet, setMeet] = React.useState(state.meet);
  const [ath, setAth] = React.useState({ name: '', team: '', bib: '', ft: '', inch: '', m: '' });
  const [newEvent, setNewEvent] = React.useState({ name: '', kind: 'horizontal', format: 'final3' });
  const [exported, setExported] = React.useState(false);

  const seedM = () => {
    if (units === 'metric') return parseFloat(ath.m) > 0 ? +parseFloat(ath.m).toFixed(2) : null;
    const ft = parseInt(ath.ft, 10), inch = parseFloat(ath.inch) || 0;
    return ft >= 0 ? M.fi(ft || 0, inch) : null;
  };
  const addAthlete = e => {
    e.preventDefault();
    if (!ath.name.trim()) return;
    S.addAthlete(eventId, flightId, { name: ath.name.trim(), team: ath.team.trim() || '—', bib: ath.bib || '—', seedM: seedM() || 0 });
    setAth({ name: '', team: '', bib: '', ft: '', inch: '', m: '' });
  };

  return (
    <div data-screen-label="Setup">
      <div className="setup-card">
        <h3 className="setup-title">Meet access code</h3>
        <p className="lock-dek" style={{ margin: 0 }}>Share this code with field officials so they can enter results. Spectators never need it — the live page stays read-only.</p>
        <div className="code-display">
          <span className="code-chip">{S.codeFor(state.meet.id)}</span>
          <ConfirmButton className="btn btn-outline btn-sm" armedLabel="Tap again — old code stops working" onConfirm={S.regenerateCode}>New code</ConfirmButton>
        </div>
      </div>

      <div className="setup-card">
        <h3 className="setup-title">Meet</h3>
        <div className="setup-grid">
          <div className="form-field full"><label>Meet name</label>
            <input value={meet.name} onChange={e => setMeet({ ...meet, name: e.target.value })} onBlur={() => S.updateMeet(meet)} /></div>
          <div className="form-field"><label>Venue</label>
            <input value={meet.venue} onChange={e => setMeet({ ...meet, venue: e.target.value })} onBlur={() => S.updateMeet(meet)} /></div>
          <div className="form-field"><label>Date</label>
            <input value={meet.date} onChange={e => setMeet({ ...meet, date: e.target.value })} onBlur={() => S.updateMeet(meet)} /></div>
        </div>
      </div>

      <PlaceCard meet={meet} setMeet={setMeet} />
      <NamesCard meet={state.meet} />

      <div className="setup-card">
        <h3 className="setup-title">Events & flights</h3>
        <div className="setup-row">
          <div className="form-field" style={{ flex: 2 }}><label>New event name</label>
            <input value={newEvent.name} onChange={e => setNewEvent({ ...newEvent, name: e.target.value })} placeholder="Boys Discus" /></div>
          <div className="form-field"><label>Format</label>
            <select value={newEvent.kind} onChange={e => setNewEvent({ ...newEvent, kind: e.target.value })}>
              <option value="horizontal">Distance (jumps / throws)</option>
              <option value="vertical">Bar height (HJ / PV)</option>
            </select></div>
          {newEvent.kind === 'horizontal' && (
            <div className="form-field"><label>Attempts</label>
              <select value={newEvent.format} onChange={e => setNewEvent({ ...newEvent, format: e.target.value })}>
                <option value="final3">3 + 3 finals</option>
                <option value="open4">4 total</option>
              </select></div>
          )}
          <button
            type="button" className="btn btn-outline btn-sm"
            onClick={() => { if (newEvent.name.trim()) { S.addEvent(newEvent.name.trim(), newEvent.kind, newEvent.format); setNewEvent({ name: '', kind: 'horizontal', format: 'final3' }); } }}
          >Add event</button>
        </div>
        <div className="setup-row">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => S.addFlight(eventId, 'Flight ' + (event.flights.length + 1))}>
            + Add flight to {event.name}
          </button>
          {resetDemo && (
            <ConfirmButton className="btn btn-ghost btn-sm" armedLabel="Tap again to replace this meet with the demo" onConfirm={resetDemo}>Reset demo data</ConfirmButton>
          )}
        </div>
      </div>

      {event.kind !== 'vertical' ? <FinalsCard event={event} /> : <JumpOrderCard event={event} />}

      <div className="setup-card">
        <h3 className="setup-title">Roster — {event.name} · {flight.name}</h3>
        {flight.finals && (
          <p className="lock-dek" style={{ margin: 0 }}>
            The Finals roster is filled automatically from the prelim standings. To change who is in a flight, pick that flight above.
          </p>
        )}
        <div>
          {flight.athletes.map(a => (
            <div key={a.id} className="roster-line">
              <strong>{a.name}</strong>
              <span className="mono">{a.team}{a.bib !== '—' && ' · #' + a.bib} · seed {(flight.type === 'vertical' ? M.fmtHeight : M.fmtMark)(a.seedM, units)}</span>
              {!flight.finals && !a.hidden && S.isOwner(state.meet.id) && (
                <ConfirmButton className="roster-hide" title="Erase this name and keep the marks" armedLabel="Tap again — name is erased" onConfirm={() => S.hideAthlete(eventId, flightId, a.id)}>Hide name</ConfirmButton>
              )}
              {!flight.finals && <button type="button" className="roster-x" title="Remove athlete" onClick={() => S.removeAthlete(eventId, flightId, a.id)}>✕</button>}
              {flight.finals && a.flightName && <span className="mono">from {a.flightName}</span>}
            </div>
          ))}
          {!flight.athletes.length && <div className="empty-note">No athletes yet — add the first below.</div>}
        </div>
        {!flight.finals && <form onSubmit={addAthlete} className="setup-grid">
          <div className="form-field"><label>Name</label>
            <input value={ath.name} onChange={e => setAth({ ...ath, name: e.target.value })} placeholder="Athlete name" /></div>
          <div className="form-field"><label htmlFor="ath-team">Team / school</label>
            <SchoolInput id="ath-team" value={ath.team} onChange={v => setAth(cur => ({ ...cur, team: v }))} /></div>
          <div className="form-field"><label htmlFor="ath-bib">Bib # / league ID #</label>
            <input id="ath-bib" maxLength={20} value={ath.bib} onChange={e => setAth({ ...ath, bib: e.target.value })} placeholder="000" /></div>
          {units === 'imperial' ? (
            <div className="form-field"><label>Seed (ft + in)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input value={ath.ft} onChange={e => setAth({ ...ath, ft: e.target.value })} placeholder="ft" inputMode="numeric" style={{ width: '50%' }} />
                <input value={ath.inch} onChange={e => setAth({ ...ath, inch: e.target.value })} placeholder="in" inputMode="decimal" style={{ width: '50%' }} />
              </div>
            </div>
          ) : (
            <div className="form-field"><label>Seed (m)</label>
              <input value={ath.m} onChange={e => setAth({ ...ath, m: e.target.value })} placeholder="5.40" inputMode="decimal" /></div>
          )}
          <div className="full"><button type="submit" className="btn btn-primary btn-sm">Add athlete</button></div>
        </form>}
      </div>

      <SchoolsCard state={state} />

      <div className="setup-card">
        <h3 className="setup-title">Export — Hy-Tek Meet Manager</h3>
        <p className="lock-dek" style={{ margin: 0 }}>Semi-colon delimited results file (.txt). In Meet Manager 6.0: <strong>File → Import → Semi-Colon Delimited Rosters/Entries File → Export Results</strong>. Field marks export in {units === 'metric' ? 'metric' : 'English (ft-in)'} per your unit toggle.</p>
        <div className="setup-row">
          <button
            type="button" className="btn btn-primary btn-sm"
            onClick={() => { hytek.download(state, units); setExported(true); setTimeout(() => setExported(false), 2500); }}
          >{exported ? 'Downloaded ✓' : 'Export results →'}</button>
          <button
            type="button" className="btn btn-outline btn-sm"
            onClick={() => {
              const fail = () => setCopied('fail');
              try {
                navigator.clipboard.writeText(hytek.buildResults(state, units)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); }, fail);
              } catch (e) { fail(); }
            }}
          >{copied === true ? 'Copied ✓' : copied === 'fail' ? 'Copy blocked here' : 'Copy results'}</button>
          <span className="mono" style={{ fontSize: 11, color: 'var(--ink-500)' }}>{state.events.length} events · finals marks only · if the download is blocked, copy and paste into a .txt file</span>
        </div>
      </div>

      <div className="setup-card setup-danger">
        <h3 className="setup-title">Delete this meet</h3>
        <p className="lock-dek" style={{ margin: 0 }}>
          {S.isOwner(state.meet.id)
            ? <>Removes <strong>{state.meet.name}</strong> and all of its events, athletes and results for everyone.</>
            : 'Only this meet’s director can delete it, after signing in.'}
        </p>
        <div className="setup-row">
          <ConfirmButton className="btn btn-danger btn-sm" disabled={!S.isOwner(state.meet.id)} armedLabel="Tap again to delete for good" onConfirm={onDeleteMeet}>Delete meet</ConfirmButton>
        </div>
      </div>
    </div>
  );
}

// ── Access-code gate ────────────────────────────────────────────
// A device can score a meet after entering its code, or when its director is signed in.
function hashParams() { try { return new URLSearchParams(location.hash.slice(1)); } catch (e) { return new URLSearchParams(); } }
function syncMeetHash(id) {
  const h = hashParams();
  if (h.get('meet') === id && !h.has('access')) return;
  h.set('meet', id);
  h.delete('access');
  try { history.replaceState(null, '', '#' + h.toString()); } catch (e) {}
}

function LockScreen({ onUnlock, unlockedMeets, onResume, user }) {
  const { notice } = S.status();
  const LEN = 6;
  const [vals, setVals] = React.useState(Array(LEN).fill(''));
  const [err, setErr] = React.useState('');
  const refs = React.useRef([]);

  const setChar = (i, ch) => {
    const c = ch.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-1);
    const next = vals.slice(); next[i] = c; setVals(next); setErr('');
    if (c && i < LEN - 1) refs.current[i + 1] && refs.current[i + 1].focus();
    if (next.every(x => x) && next.join('').length === LEN) submit(next.join(''));
  };
  const onKey = (i, e) => {
    if (e.key === 'Backspace' && !vals[i] && i > 0) refs.current[i - 1] && refs.current[i - 1].focus();
  };
  const onPaste = e => {
    const t = (e.clipboardData.getData('text') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LEN);
    if (!t) return; e.preventDefault();
    const next = Array(LEN).fill(''); t.split('').forEach((c, i) => next[i] = c);
    setVals(next);
    if (t.length === LEN) submit(t); else refs.current[t.length] && refs.current[t.length].focus();
  };
  const submit = async entered => {
    const problem = entered.length === LEN ? await onUnlock(entered) : 'Enter all 6 characters';
    if (problem) { setErr(problem); setVals(Array(LEN).fill('')); setTimeout(() => refs.current[0] && refs.current[0].focus(), 0); }
  };

  return (
    <div className="lock-screen">
      <div className="lock-card">
        <div className="lock-body">
          <div className="lock-kicker">Officials access</div>
          <h1 className="lock-title">Enter the meet code</h1>
          <p className="lock-dek">Enter the 6-character code from your meet director. The code opens scoring for that meet.</p>
          <div className="code-inputs" onPaste={onPaste}>
            {vals.map((v, i) => (
              <input
                key={i} ref={el => refs.current[i] = el}
                className={'code-box' + (v ? ' filled' : '')}
                value={v} maxLength={1} inputMode="text" autoCapitalize="characters"
                aria-label={'Code character ' + (i + 1)}
                autoFocus={i === 0}
                onChange={e => setChar(i, e.target.value)}
                onKeyDown={e => onKey(i, e)}
              />
            ))}
          </div>
          <div className="lock-err" role="alert">{err || notice}</div>
          <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={() => submit(vals.join(''))}>Unlock scoring →</button>
          <div className="lock-hint">Spectators don’t need a code — the live results page is always open &amp; read-only.</div>
          {unlockedMeets && unlockedMeets.length > 0 && (
            <div className="lock-resume">
              <div className="lock-resume-k">{user ? 'Your meets and unlocked meets' : 'Already unlocked on this device'}</div>
              <ul>
                {unlockedMeets.map(m => (
                  <li key={m.meet.id}>
                    <button type="button" className="lock-resume-btn" onClick={() => onResume(m.meet.id)}>
                      <span>{m.meet.name}<small>{m.meet.date}</small></span>
                      <span aria-hidden="true">→</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="lock-create">
            <span>Don’t have a code?</span>
            <a className="btn btn-outline" href="create-meet.html">Create a meet</a>
          </div>
          <p className="lock-director">
            {user
              ? <>Signed in as <strong>{user.name}</strong>. Your meets are listed above. <a href="director.html">Director home</a></>
              : <>Meet director? <a href="director.html">Sign in</a> to score your meets without a code.</>}
          </p>
        </div>
        <div className="lock-foot">
          <a href="index.html">← Home</a>
          <ThemeToggle />
          <a href="results.html">Live results</a>
          <a href="privacy.html">Privacy</a>
        </div>
      </div>
    </div>
  );
}

// Tells the official when something has not reached the server yet, or was refused.
function SyncNote() {
  const { online, waiting, notice } = S.status();
  const changes = waiting + (waiting === 1 ? ' change' : ' changes');
  const text = notice || (!online ? 'No connection. ' + (waiting ? changes + ' saved on this device and will be sent when it returns.' : 'Keep scoring: changes are saved on this device and sent when it returns.') : '');
  if (!text) return null;
  return (
    <div className="sync-note" role="status">
      <span>{text}</span>
      {notice && <button type="button" className="link-btn" onClick={S.clearNotice}>Dismiss</button>}
    </div>
  );
}

// ── App shell ───────────────────────────────────────────────────
function OfficialApp() {
  const state = useMeetState();
  const user = useDirector();
  const meetId = state.meet.id;
  const unlocked = S.canScore(meetId), owner = S.isOwner(meetId), code = S.codeFor(meetId);
  const lock = () => S.lock(meetId);
  const askedMeet = React.useRef(hashParams().get('meet')); // meet named in the address on arrival
  React.useEffect(() => { setOverride(null); }, [meetId]);
  const myMeets = S.listMeets().filter(m => S.canScore(m.meet.id));
  // Lock screen first when: a meet was just deleted, or the user came from the homepage's Scoring
  // button (#access, or the hand-off it leaves in case the viewer drops the #).
  const [gate, setGate] = React.useState(() => {
    let asked = hashParams().has('access');
    try {
      const t = +localStorage.getItem('fel-open-access') || 0;
      localStorage.removeItem('fel-open-access');
      if (Date.now() - t < 120000) asked = true;
    } catch (e) {}
    return asked;
  });
  // No meet asked for in the address: open one this device has already unlocked.
  React.useEffect(() => {
    if (gate || unlocked || askedMeet.current) return; // (gate = access page was asked for)
    if (myMeets.length) S.setActive(myMeets[0].meet.id);
  }, [gate, unlocked]);
  React.useEffect(() => { if (unlocked && !gate) syncMeetHash(meetId); }, [meetId, unlocked, gate]);
  const [units, setUnits] = useUnits('imperial');
  const [eventId, setEventId] = React.useState(() => hashParams().get('event')); // event picked on Live results, if any
  const [tab, setTab] = React.useState(() => (location.hash === '#setup' || hashParams().get('tab') === 'setup' ? 'setup' : 'score'));
  const event = state.events.find(e => e.id === eventId) || state.events[0];
  const [flightId, setFlightId] = React.useState(() => hashParams().get('flight')); // null = follow the live flight
  const flights = event ? eventFlights(event) : [];
  const flight = event && (flights.find(f => f.id === flightId) || flights.find(f => flightStatus(f) === 'live') || event.flights[0]);
  const [override, setOverride] = React.useState(null); // {athleteId, round} cell correction
  const [saved, setSaved] = React.useState(null); // last save, for Undo

  React.useEffect(() => { // keep flight selection valid when switching events
    if (event && !eventFlights(event).some(f => f.id === flightId)) setFlightId(null);
    setOverride(null);
  }, [eventId]);

  const deleteMeet = async () => {
    if (await S.deleteMeet(meetId)) {
      setGate(true); setTab('score');
      try { history.replaceState(null, '', location.pathname); } catch (e) {}
    }
  };
  // Returns what went wrong, or nothing when the meet is open.
  const tryUnlock = async c => {
    const r = await S.unlock(c);
    if (!r.id) return r.error;
    if (!(await S.setActive(r.id))) return 'No connection. Try again.';
    setGate(false);
  };

  const resume = async id => { if (!(await S.setActive(id))) return; setGate(false); try { history.replaceState(null, '', '#meet=' + id); } catch (e) {} };
  if (gate || !unlocked) return <LockScreen onUnlock={tryUnlock} unlockedMeets={myMeets} onResume={resume} user={user} />;
  if (!event || !flight) return <div className="empty-note">No events yet.</div>;

  const queue = flight.type === 'horizontal' ? horizQueue(flight) : [];
  const target = flight.type === 'horizontal' ? (override || queue[0] || null) : null;

  return (
    <div data-screen-label="Officials view">
      <AppTop kicker="Officials · Scoring" live meet={state.meet} after={<React.Fragment>
        <a
          className="btn-display" target="_blank" rel="noopener" onClick={() => S.openMeet(state.meet.id)}
          href={'display.html#meet=' + state.meet.id + (event ? '&event=' + event.id : '') + (flight ? '&flight=' + flight.id : '')}
          title="Open the scoreboard-only Display view in a new tab (for a big screen)"
        >
          <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="4" width="19" height="13" rx="1.5"/><path d="M8 21h8M12 17v4"/></svg>
          Display<span className="sr-only"> (opens in a new tab)</span>
        </a>
        <a className="btn-display" onClick={() => S.openMeet(state.meet.id)} href={'live.html#meet=' + state.meet.id + (event ? '&event=' + event.id : '') + (flight ? '&flight=' + flight.id : '')}>Live view</a>
      </React.Fragment>}>
        <SegUnits units={units} onChange={setUnits} />
      </AppTop>
      <div className="app-shell">
        <div className="lock-banner">
          <span>{owner ? <>Director · <strong>{user && user.name}</strong> · code </> : 'Scoring unlocked · code '}<span className="lb-code">{code}</span></span>
          {myMeets.length > 1 && (
            <label className="meet-switch">
              <span className="sr-only">Meet</span>
              <select value={meetId} onChange={e => S.setActive(e.target.value)}>
                {myMeets.map(m => <option key={m.meet.id} value={m.meet.id}>{m.meet.name}</option>)}
              </select>
            </label>
          )}
          {owner
            ? <button type="button" onClick={() => { auth.signOut(); setGate(true); }} title="Sign out of your director account">Sign out</button>
            : <button type="button" onClick={lock} title="Lock this meet on this device">Lock ✕</button>}
        </div>
        <SyncNote />
        <Chips
          items={state.events.map(e => ({ id: e.id, label: e.name, status: eventStatus(e) }))}
          value={event.id} onChange={setEventId}
        />
        {flights.length > 1 && (
          <Chips
            items={flights.map(f => ({ id: f.id, label: f.name, status: flightStatus(f) }))}
            value={flight.id} onChange={setFlightId}
          />
        )}
        <div className="otabs">
          <button type="button" className={tab === 'score' ? 'on' : ''} onClick={() => setTab('score')}>Score entry</button>
          <button type="button" className={tab === 'setup' ? 'on' : ''} onClick={() => setTab('setup')}>Setup</button>
        </div>

        {tab === 'score' && flight.type === 'horizontal' && (
          <React.Fragment>
            {target ? (
              <EntryPadHoriz
                units={units} event={event} flight={flight} target={target}
                nextAthlete={(() => { const q = queue.find(x => x.athleteId !== target.athleteId); return q ? athleteById(flight, q.athleteId) : null; })()}
                onSaved={info => { setOverride(null); setSaved(Object.assign({ eid: event.id, fid: flight.id, key: Date.now() }, info)); }}
              />
            ) : (
              flight.athletes.length ? (
                <div className="pad"><div className="empty-note">
                  <span className="mono">{flight.finals ? 'Finals complete' : 'Flight complete'}</span>
                  {flight.finals
                    ? 'All 6 attempts are in. Tap any cell below to make corrections.'
                    : event.format === 'final3'
                      ? (finalsFlight(event)
                          ? <React.Fragment>Prelims are done and the top {event.finals.athleteIds.length} are in the Finals. <button type="button" className="link-btn" onClick={() => setFlightId(event.id + '-finals')}>Go to Finals →</button></React.Fragment>
                          : 'All 3 prelim attempts are in. Finals start automatically when every flight has finished.')
                      : 'All ' + flight.rounds + ' attempts are in. Tap any cell below to make corrections.'}
                </div></div>
              ) : (
                <div className="pad"><div className="empty-note"><span className="mono">No athletes yet</span>Add this flight’s roster in <button type="button" className="link-btn" onClick={() => setTab('setup')}>Setup</button> to start scoring.</div></div>
              )
            )}
            <div className="sheet">
              <HorizBoard
                event={event} flight={flight} units={units} showHero={false}
                lastChange={state.lastChange} interactive selected={target}
                onSelect={(athleteId, round) => setOverride({ athleteId, round })}
              />
            </div>
          </React.Fragment>
        )}

        {tab === 'score' && flight.type === 'vertical' && (
          <React.Fragment>
            <EntryPadVert units={units} event={event} flight={flight} />
            <div className="sheet">
              <VertBoard event={event} flight={flight} units={units} lastChange={state.lastChange} showHero={false} />
            </div>
          </React.Fragment>
        )}

        {saved && (
          <UndoToast
            key={saved.key} saved={saved} units={units}
            onDone={() => setSaved(null)}
            onUndo={() => {
              S.recordMark(saved.eid, saved.fid, saved.athleteId, saved.round, saved.prev);
              if (saved.eid === event.id && saved.fid === flight.id) setOverride({ athleteId: saved.athleteId, round: saved.round });
              setSaved(null);
            }}
          />
        )}

        {tab === 'setup' && (
          <SetupTab key={meetId} state={state} units={units} event={event} flight={flight} eventId={event.id} flightId={flight.id} onDeleteMeet={deleteMeet} />
        )}
        <SiteFooter />
      </div>
    </div>
  );
}

boot({ follow: true }).then(() => createRoot(document.getElementById('root')).render(<OfficialApp />));
