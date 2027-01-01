// team-points.jsx: the Team points table on Live results, and the Setup card that chooses the scoring.
import React from 'react';
import { store as S } from './store.js';
import { teamPoints, fmtPoints, SCORING } from '../shared/results.js';
import { TeamName } from './shared-ui.jsx';

export function TeamPoints({ state }) {
  const tables = teamPoints(state);
  return (
    <section className="tp" aria-labelledby="tp-title">
      <h2 className="tp-title" id="tp-title">Team points</h2>
      <p className="tp-note">Field events only. Scoring {state.meet.scoring.map(fmtPoints).join('-')}. Athletes who tie share the points.</p>
      {tables.map(t => (
        <div key={t.name} className="tp-table">
          <h3>{t.name}<span>{t.done === t.total ? 'Final' : (t.going ? 'So far: ' : '') + t.done + ' of ' + t.total + ' events finished'}</span></h3>
          {!t.teams.length ? <p className="tp-note">No marks yet.</p> : (
            <ol>{t.teams.map(x => (
              <li key={x.team}>
                <span className="tp-place">{x.place}</span>
                <span className="tp-team"><strong><TeamName team={x.team} /></strong><small>{x.by.map(b => b.event + ' ' + fmtPoints(b.points)).join(' · ')}</small></span>
                <span className="tp-pts">{fmtPoints(x.points)}</span>
              </li>
            ))}</ol>
          )}
        </div>
      ))}
    </section>
  );
}

export function ScoringCard({ meet }) {
  const now = meet.scoring || [], same = p => p.places.join() === now.join();
  const [custom, setCustom] = React.useState(now.length > 0 && !SCORING.some(same));
  const [text, setText] = React.useState(now.join(', '));
  const [err, setErr] = React.useState('');
  const preset = SCORING.find(same);
  const pick = v => {
    setErr(''); setCustom(v === 'custom');
    if (v === 'custom') { setText(now.join(', ')); return; }
    S.setScoring(v === 'off' ? [] : SCORING.find(p => p.id === v).places);
  };
  const save = () => {
    const places = text.split(/[\s,;-]+/).filter(Boolean).map(Number);
    if (!places.length || places.some(p => !(p >= 0 && p <= 100)) || !places[0]) return setErr('Type the points for 1st, 2nd and so on, like 7, 5, 3, 1.');
    if (places.length > 16) return setErr('Use up to 16 places.');
    if (places.some((p, i) => i && p > places[i - 1])) return setErr('A lower place can’t earn more points.');
    setErr(''); S.setScoring(places);
  };
  return (
    <div className="setup-card">
      <h3 className="setup-title">Team points</h3>
      <p className="lock-dek" style={{ margin: 0 }}>Adds up field event points by school and shows them on Live results and the printed results. Running events aren’t included, so this isn’t the full meet score. Check your league’s rules for the right points.</p>
      <div className="setup-grid">
        <div className="form-field full"><label htmlFor="sc-kind">Scoring</label>
          <select id="sc-kind" value={custom ? 'custom' : preset ? preset.id : 'off'} onChange={e => pick(e.target.value)}>
            <option value="off">Off</option>
            {SCORING.map(p => <option key={p.id} value={p.id}>{p.label}: {p.places.join('-')}</option>)}
            <option value="custom">My own points</option>
          </select></div>
        {custom && (
          <div className="form-field full"><label htmlFor="sc-own">Points for 1st, 2nd, 3rd…</label>
            <input id="sc-own" value={text} placeholder="7, 5, 3, 1" aria-describedby="sc-err" onChange={e => { setText(e.target.value); setErr(''); }} onKeyDown={e => e.key === 'Enter' && save()} /></div>
        )}
      </div>
      <p className="rs-err" id="sc-err" role="alert">{err}</p>
      {custom && <div className="setup-row"><button type="button" className="btn btn-outline btn-sm" onClick={save}>Save points</button>{now.length > 0 && <span className="rs-note">Using {now.map(fmtPoints).join('-')}</span>}</div>}
    </div>
  );
}
