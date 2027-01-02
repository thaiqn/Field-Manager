// team-roster.jsx: a director's own team roster, on the director page. Only the director sees it.
import React from 'react';
import { auth } from './auth.js';
import { EVENT_NAMES } from '../shared/events.js';
import { GENDERS, TEAM_LEVELS, TEAM_COLUMNS, guessTeamColumns, readTeam } from '../shared/team.js';
import { ListSource, ListColumns, Problems, plural } from './roster.jsx';
import { ConfirmButton } from './shared-ui.jsx';

const GROUPS = GENDERS.flatMap(gender => TEAM_LEVELS.map(level => ({ id: gender + level, label: `${gender} ${level === 'JV' ? level : level.toLowerCase()}`, gender, level })));
const inGroup = (a, g) => a.gender === g.gender && a.level === g.level;
const byName = (a, b) => a.name.split(' ').pop().localeCompare(b.name.split(' ').pop()) || a.name.localeCompare(b.name);

// Loads the roster once. list is null until it arrives.
export function useRoster(on = true) {
  const [list, setList] = React.useState(null);
  const [err, setErr] = React.useState('');
  const load = () => { setErr(''); auth.roster().then(setList, x => setErr(x.message)); };
  React.useEffect(() => { if (on) load(); }, [on]);
  return { list, setList, err, load };
}
export function LoadError({ err, load }) {
  return <p className="rs-err" role="alert">{err} <button type="button" className="link-btn" onClick={load}>Try again</button></p>;
}

// On the director page: how many, and the way in.
export function RosterCard() {
  const { list, err, load } = useRoster();
  return (
    <section className="dir-card" aria-labelledby="tr-card-title">
      <div className="dir-card-head">
        <h2 className="dir-h" id="tr-card-title">Your team roster</h2>
        {list && <a className={'btn btn-sm ' + (list.length ? 'btn-outline' : 'btn-primary')} href="#roster">{list.length ? 'Open roster' : 'Build your roster'}</a>}
      </div>
      {err ? <LoadError err={err} load={load} /> : !list ? <p className="dir-text">Loading…</p> : !list.length
        ? <p className="dir-text">Save your athletes once, with their gender, varsity or JV, and events. Then add them to any meet from Setup.</p>
        : <dl className="tr-counts">{GROUPS.map(g => <div key={g.id}><dt>{g.label}</dt><dd>{list.filter(a => inGroup(a, g)).length}</dd></div>)}</dl>}
    </section>
  );
}

const Pick = ({ legend, name, options, value, onChange }) => (
  <fieldset className="tr-set"><legend>{legend}</legend>
    <div className="tr-chips">{options.map(o => <label key={o} className="tr-chip"><input type="radio" name={name} checked={value === o} onChange={() => onChange(o)} /><span>{o}</span></label>)}</div>
  </fieldset>
);

// Adds someone, or edits them when `athlete` is given.
function AthleteForm({ athlete, onSave, onDone }) {
  const id = athlete ? 'tr-' + athlete.id : 'tr-new';
  const [form, setForm] = React.useState(athlete || { name: '', gender: '', level: '', events: [], bib: '' });
  const [err, setErr] = React.useState('');
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const first = React.useRef(null);
  React.useEffect(() => { if (athlete) first.current.focus(); }, []);
  const set = patch => { setForm(f => ({ ...f, ...patch })); setErr(''); setMsg(''); };
  const submit = async e => {
    e.preventDefault();
    const why = !form.name.trim() ? 'Enter a name.' : !form.gender ? 'Choose girls or boys.' : !form.level ? 'Choose varsity or JV.' : '';
    if (why) { setErr(why); return; }
    setBusy(true); setErr('');
    try {
      await onSave(form);
      if (athlete) { onDone(); return; }
      setMsg(form.name.trim() + ' was added.'); setForm({ ...form, name: '', events: [], bib: '' }); // the next one is often in the same group
      first.current.focus();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <form className="tr-form" onSubmit={submit} noValidate aria-label={athlete ? 'Edit ' + athlete.name : 'Add an athlete'} onKeyDown={e => { if (athlete && e.key === 'Escape') onDone(); }}>
      <div className="tr-two">
        <div className="form-field"><label htmlFor={id + '-n'}>Name</label>
          <input id={id + '-n'} ref={first} maxLength={60} value={form.name} onChange={e => set({ name: e.target.value })} autoComplete="off" /></div>
        <div className="form-field"><label htmlFor={id + '-b'}>Bib # / league ID # (optional)</label>
          <input id={id + '-b'} maxLength={20} value={form.bib} onChange={e => set({ bib: e.target.value })} autoComplete="off" /></div>
        <Pick legend="Gender" name={id + '-g'} options={GENDERS} value={form.gender} onChange={gender => set({ gender })} />
        <Pick legend="Level" name={id + '-l'} options={TEAM_LEVELS} value={form.level} onChange={level => set({ level })} />
      </div>
      <fieldset className="tr-set"><legend>Events</legend>
        <div className="tr-chips">{EVENT_NAMES.map(ev => (
          <label key={ev} className="tr-chip"><input type="checkbox" checked={form.events.includes(ev)} onChange={e => set({ events: EVENT_NAMES.filter(x => (x === ev ? e.target.checked : form.events.includes(x))) })} /><span>{ev}</span></label>
        ))}</div>
      </fieldset>
      <p className="rs-err" role="alert">{err}</p>
      <div className="setup-row">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Saving…' : athlete ? 'Save' : 'Add athlete'}</button>
        {athlete && <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>Cancel</button>}
      </div>
      <p className="rs-ok" role="status">{msg}</p>
    </form>
  );
}

// Check a pasted list before it is saved.
function ReviewList({ table, team, onAdd, onCancel }) {
  const [cols, setCols] = React.useState(() => guessTeamColumns(table));
  const [fill, setFill] = React.useState({ gender: '', level: '' });
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const r = readTeam(table, cols, { team, fill });
  const ask = (r.noGender && !fill.gender ? 1 : 0) + (r.noLevel && !fill.level ? 1 : 0);
  const choose = (k, count, label, options) => count > 0 && (
    <div className="ri-ev"><label htmlFor={'tr-f-' + k}><strong>{label}</strong> <span>{plural(count, 'row')}</span></label>
      <select id={'tr-f-' + k} value={fill[k]} aria-invalid={!fill[k] || undefined} onChange={e => setFill({ ...fill, [k]: e.target.value })}><option value="">Choose…</option>{options.map(o => <option key={o}>{o}</option>)}</select></div>
  );
  const add = async () => {
    setBusy(true); setErr('');
    try { await onAdd(r.athletes.map(({ row, ...a }) => a)); } catch (x) { setErr(x.message); setBusy(false); } // eslint-disable-line no-unused-vars
  };
  const none = r.athletes.filter(a => !a.events.length).length;
  return (
    <div className="ri">
      <ListColumns id="tr-c" table={table} cols={cols} setCols={setCols} fields={TEAM_COLUMNS} />
      {(r.noGender > 0 || r.noLevel > 0) && <div>{choose('gender', r.noGender, 'No gender given', GENDERS)}{choose('level', r.noLevel, 'No varsity or JV given', TEAM_LEVELS)}</div>}
      <Problems list={r.problems} />
      {r.dropped.length > 0 && <p className="lock-dek" style={{ margin: 0 }}>Left out, because they aren’t field events: {r.dropped.slice(0, 12).join(', ')}{r.dropped.length > 12 ? ' and more' : ''}.</p>}
      {r.younger > 0 && <p className="lock-dek" style={{ margin: 0 }}>Frosh and frosh-soph athletes are saved as JV.</p>}
      {r.athletes.length > 0 && (
        <div>
          <h4 className="ri-h">Ready to add</h4>
          <div className="ri-list" tabIndex={0} role="region" aria-label="Athletes ready to add"><table>
            <thead><tr><th scope="col">Name</th><th scope="col">Gender</th><th scope="col">Level</th><th scope="col">Events</th><th scope="col">Bib</th></tr></thead>
            <tbody>{r.athletes.slice(0, 300).map(a => <tr key={a.row}><td>{a.name}</td><td>{a.gender || '?'}</td><td>{a.level || '?'}</td><td>{a.events.join(', ') || '—'}</td><td>{a.bib || '—'}</td></tr>)}</tbody>
          </table>{r.athletes.length > 300 && <p>And {r.athletes.length - 300} more.</p>}</div>
          {none > 0 && <p className="rs-note" style={{ margin: '8px 0 0' }}>{plural(none, 'athlete')} without a field event. You can add events later with Edit.</p>}
        </div>
      )}
      {ask > 0 && <p className="rs-err" role="status">Make the {ask === 1 ? 'choice' : 'choices'} above for the rows that don’t say.</p>}
      <p className="rs-err" role="alert">{err}</p>
      <div className="setup-row">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || ask > 0 || !r.athletes.length} onClick={add}>{busy ? 'Saving…' : r.athletes.length ? 'Add ' + plural(r.athletes.length, 'athlete') : 'Nothing to add'}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Back</button>
      </div>
    </div>
  );
}

function Row({ a, onSave, onRemove }) {
  const [editing, setEditing] = React.useState(false);
  const edit = React.useRef(null), back = React.useRef(false);
  React.useEffect(() => { if (!editing && back.current) { back.current = false; if (edit.current) edit.current.focus(); } }, [editing]);
  if (editing) return <li className="tr-editing"><AthleteForm athlete={a} onSave={onSave} onDone={() => { back.current = true; setEditing(false); }} /></li>;
  return (
    <li className="tr-row">
      <div><strong>{a.name}</strong>{a.bib && <span className="tr-bib">#{a.bib}</span>}<span className="tr-evs">{a.events.join(', ') || 'No events yet'}</span></div>
      <span className="roster-acts">
        <button type="button" ref={edit} className="roster-hide" onClick={() => setEditing(true)}>Edit<span className="sr-only"> {a.name}</span></button>
        <ConfirmButton className="roster-hide" armedLabel="Tap again to remove" onConfirm={onRemove}>Remove<span className="sr-only"> {a.name}</span></ConfirmButton>
      </span>
    </li>
  );
}

export function RosterPage() {
  const { list, setList, err, load } = useRoster();
  const [mode, setMode] = React.useState('one'); // 'one' or 'many'
  const [source, setSource] = React.useState('');
  const [table, setTable] = React.useState(null);
  const [msg, setMsg] = React.useState('');
  const [fail, setFail] = React.useState('');
  const [group, setGroup] = React.useState('');
  const [event, setEvent] = React.useState('');
  const title = React.useRef(null), review = React.useRef(null);
  React.useEffect(() => { title.current.focus({ preventScroll: true }); }, []);
  React.useEffect(() => { if (review.current) review.current.focus(); }, [table]);
  const change = async (how, body) => setList(await auth.changeRoster(how, body));
  const addMany = async athletes => {
    let n = 0;
    try { for (; n < athletes.length; n += 100) await change('add', { list: athletes.slice(n, n + 100) }); } catch (x) { throw n ? new Error(`Added the first ${n}, then stopped. ${x.message}`) : x; }
    setTable(null); setSource(''); setMsg('Added ' + plural(athletes.length, 'athlete') + '.');
  };
  const remove = body => { setFail(''); change('remove', body).catch(x => setFail(x.message)); };
  const tab = (id, label) => <button type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'on' : ''} onClick={() => { setMode(id); setMsg(''); }}>{label}</button>;
  const shown = (list || []).filter(a => !event || (event === 'none' ? !a.events.length : a.events.includes(event)));
  const groups = GROUPS.filter(g => !group || g.id === group).map(g => ({ ...g, list: shown.filter(a => inGroup(a, g)).sort(byName) })).filter(g => g.list.length);
  return (
    <React.Fragment>
      <div className="tr-head">
        <a className="tr-back" href="#">← Director page</a>
        <h2 className="tr-title" tabIndex={-1} ref={title}>Your team roster</h2>
        <p className="dir-text">Only you can see this list. An athlete’s name becomes public only when you add them to a meet.</p>
      </div>
      {err ? <LoadError err={err} load={load} /> : !list ? <p className="dir-text">Loading…</p> : (
        <React.Fragment>
          <section className="setup-card" aria-labelledby="tr-add">
            <h3 className="setup-title" id="tr-add" tabIndex={-1} ref={table ? review : null}>{table ? 'Review the list' : 'Add athletes'}</h3>
            {!table && <div className="otabs tr-tabs" role="tablist" aria-label="How to add athletes">{tab('one', 'One at a time')}{tab('many', 'Paste a list')}</div>}
            {table ? <ReviewList table={table} team={list} onAdd={addMany} onCancel={() => setTable(null)} />
              : mode === 'one' ? <AthleteForm onSave={a => change('add', { list: [a] })} />
                : (
                  <ListSource
                    id="tr-text" label="Your list" source={source} setSource={t => { setSource(t); setMsg(''); }} msg={msg} onRows={rows => { setMsg(''); setTable(rows); }}
                    intro="Copy the rows from a spreadsheet and paste them here, or upload a CSV file. Include a heading row with any of: name, gender, level, events, bib. Short names like LJ or SP work. You check everything before it is saved."
                    placeholder={'Name\tGender\tLevel\tEvents\nAnna Lee\tF\tVarsity\tLJ, TJ\nSam Ortiz\tM\tJV\tShot Put, Discus'}
                  />
                )}
          </section>
          <section className="setup-card" aria-labelledby="tr-list">
            <h3 className="setup-title" id="tr-list">{plural(list.length, 'athlete')}</h3>
            {!list.length ? <p className="lock-dek" style={{ margin: 0 }}>Nobody yet. Add your first athlete above.</p> : (
              <div className="setup-grid">
                <div className="form-field"><label htmlFor="tr-group">Show</label>
                  <select id="tr-group" value={group} onChange={e => setGroup(e.target.value)}><option value="">Everyone</option>{GROUPS.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}</select></div>
                <div className="form-field"><label htmlFor="tr-event">Event</label>
                  <select id="tr-event" value={event} onChange={e => setEvent(e.target.value)}><option value="">All events</option>{EVENT_NAMES.map(n => <option key={n}>{n}</option>)}<option value="none">No events yet</option></select></div>
              </div>
            )}
            <p className="rs-err" role="alert">{fail}</p>
            {groups.map(g => (
              <div key={g.id} className="tr-group">
                <h4>{g.label} <span>{g.list.length}</span></h4>
                <ul>{g.list.map(a => <Row key={a.id} a={a} onSave={f => change('edit', { id: a.id, athlete: f })} onRemove={() => remove({ id: a.id })} />)}</ul>
              </div>
            ))}
            {list.length > 0 && !groups.length && <p className="lock-dek" style={{ margin: 0 }}>Nobody matches. Choose a different group or event.</p>}
            {list.length > 0 && <div className="setup-row"><ConfirmButton className="btn btn-ghost btn-sm" armedLabel={'Tap again to remove all ' + list.length} onConfirm={() => remove({ all: true })}>Clear the roster</ConfirmButton><span className="rs-note">Meets you already added them to don’t change.</span></div>}
          </section>
        </React.Fragment>
      )}
    </React.Fragment>
  );
}
