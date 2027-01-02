// team-picker.jsx: in Setup, adds a signed-in director's own athletes to this meet, sorted into the right events.
import React from 'react';
import { teamFor, teamEntries, teamName } from '../shared/team.js';
import { store as S } from './store.js';
import { SchoolInput } from './school-input.jsx';
import { plural } from './roster.jsx';
import { useRoster, LoadError } from './team-roster.jsx';
import { useDirector } from './shared-ui.jsx';

export function TeamPicker({ state }) {
  const user = useDirector(), on = !!user && !user.unverified;
  const { list, err, load } = useRoster(on);
  const [open, setOpen] = React.useState(false);
  const [team, setTeam] = React.useState('');
  const [picks, setPicks] = React.useState({}); // 'event|athlete' -> true or false, where it differs from the first choice
  const [msg, setMsg] = React.useState('');
  const [fail, setFail] = React.useState('');
  const title = React.useRef(null);
  React.useEffect(() => { if (open) title.current.focus(); }, [open]);
  if (!on) return null;
  const start = () => { setTeam(teamName(state, user.school || '')); setPicks({}); setMsg(''); setFail(''); load(); setOpen(true); };
  const groups = open && list ? teamFor(state, list, team.trim()) : [];
  const key = (g, x) => g.event.id + '|' + x.athlete.id, ticked = (g, x) => !x.already && (picks[key(g, x)] === undefined ? g.sure : picks[key(g, x)]);
  const some = groups.filter(g => g.list.length), empty = groups.filter(g => !g.list.length);
  const chosen = some.flatMap(g => g.list.filter(x => ticked(g, x)).map(x => ({ event: g.event, athlete: x.athlete })));
  const setAll = (g, v) => setPicks({ ...picks, ...Object.fromEntries(g.list.map(x => [key(g, x), v])) });
  const add = () => {
    const entries = teamEntries(chosen, team.trim()), n = S.importRoster(entries, {});
    if (n === entries.length) { setOpen(false); setMsg('Added ' + plural(n, 'entry', 'entries') + ' from your roster.'); } else setFail((n ? 'Added ' + n + ' of ' + entries.length + ', then stopped. ' : 'Nothing was added. ') + S.status().notice);
  };
  return (
    <div className="setup-card">
      <h3 className="setup-title" tabIndex={-1} ref={title}>Add from your team roster</h3>
      {err ? <LoadError err={err} load={load} /> : !list ? <p className="lock-dek" style={{ margin: 0 }}>Loading…</p> : !list.length ? (
        <React.Fragment>
          <p className="lock-dek" style={{ margin: 0 }}>Save your athletes once, with their gender, varsity or JV, and events. Then add them to any meet from here.</p>
          <div className="setup-row"><a className="btn btn-outline btn-sm" href="director.html#roster">Build your roster</a></div>
        </React.Fragment>
      ) : !open ? (
        <React.Fragment>
          <p className="lock-dek" style={{ margin: 0 }}>Puts your athletes into the events they do. You choose who is competing before anything is added.</p>
          <div className="setup-row"><button type="button" className="btn btn-primary btn-sm" onClick={start}>Choose athletes</button><a className="btn btn-ghost btn-sm" href="director.html#roster">Edit your roster</a></div>
          <p className="rs-ok" role="status">{msg}</p>
        </React.Fragment>
      ) : (
        <React.Fragment>
          <p className="lock-dek" style={{ margin: 0 }}>Untick anyone who isn’t competing. {state.meet.initials ? 'This meet shows initials, so names are shortened when they are saved.' : 'Names you add become public with the meet.'}</p>
          <div className="form-field"><label htmlFor="tp-team">School name in this meet</label><SchoolInput id="tp-team" value={team} onChange={setTeam} /></div>
          {some.map(g => {
            const free = g.list.filter(x => !x.already), all = free.length > 0 && free.every(x => ticked(g, x));
            return (
              <fieldset key={g.event.id} className="tp-ev">
                <legend>{g.event.name}</legend>
                {free.length > 1 && <button type="button" className="link-btn" onClick={() => setAll(g, !all)}>{all ? 'Untick all' : 'Tick all'}<span className="sr-only"> in {g.event.name}</span></button>}
                {!g.sure && <p className="rs-note">Your roster doesn’t say who is a freshman or sophomore, so tick the ones who belong here.</p>}
                <div className="tp-list">{g.list.map(x => (
                  <label key={x.athlete.id} className="rs-check"><input type="checkbox" disabled={x.already} checked={x.already || ticked(g, x)} onChange={e => setPicks({ ...picks, [key(g, x)]: e.target.checked })} />
                    <span>{x.athlete.name} <small>{x.already ? 'already in' : x.athlete.level}</small></span></label>
                ))}</div>
              </fieldset>
            );
          })}
          {empty.length > 0 && <p className="lock-dek" style={{ margin: 0 }}>Nobody on your roster does: {empty.map(g => g.event.name).join(', ')}.</p>}
          <p className="rs-err" role="alert">{fail || (team.trim().length > 40 ? 'The school name can be up to 40 characters.' : '')}</p>
          <div className="setup-row">
            <button type="button" className="btn btn-primary btn-sm" disabled={!chosen.length || !!fail || team.trim().length > 40} onClick={add}>{chosen.length ? 'Add ' + plural(chosen.length, 'entry', 'entries') : 'Nobody to add'}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </React.Fragment>
      )}
    </div>
  );
}
