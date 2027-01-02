// roster.jsx: the roster on the Setup tab. Each athlete can be edited, and a whole list can be pasted or uploaded.
import React from 'react';
import { marks as M } from '../shared/marks.js';
import { sameAthlete } from '../shared/ops.js';
import { COLUMNS, parseTable, guessColumns, listEvents, readRoster } from '../shared/roster.js';
import { store as S } from './store.js';
import { SchoolInput } from './school-input.jsx';
import { ConfirmButton } from './shared-ui.jsx';

// ── Seed mark ─────────────────────────────────────────────────
// Kept as typed text: { ft, inch, m }.
export function seedText(m) {
  if (!m) return { ft: '', inch: '', m: '' };
  const [ft, inch] = M.fmtMark(m, 'imperial').split('-');
  return { ft, inch: String(+inch), m: M.fmtMark(m, 'metric') };
}
export function readSeed(t, units) {
  if (units === 'metric') return parseFloat(t.m) > 0 ? +parseFloat(t.m).toFixed(2) : 0;
  return M.fi(parseInt(t.ft, 10) || 0, parseFloat(t.inch) || 0);
}
export function SeedFields({ id, units, value, onChange }) {
  const box = (k, label, placeholder, mode) => (
    <input id={k === 'inch' ? undefined : id} value={value[k]} onChange={e => onChange({ ...value, [k]: e.target.value })} aria-label={label} placeholder={placeholder} inputMode={mode} />
  );
  return (
    <div className="form-field"><label htmlFor={id}>{units === 'metric' ? 'Seed (m)' : 'Seed (ft + in)'}</label>
      {units === 'metric' ? box('m', 'Seed in meters', '5.40', 'decimal')
        : <div className="rs-seed">{box('ft', 'Seed, feet', 'ft', 'numeric')}{box('inch', 'Seed, inches', 'in', 'decimal')}</div>}
    </div>
  );
}

// ── One athlete ───────────────────────────────────────────────
export function RosterLine({ a, flight, units, eventId, flightId, owner, initials }) {
  const [editing, setEditing] = React.useState(false);
  const fixed = flight.finals; // the finals roster comes from the prelims
  if (editing && !fixed) return <EditAthlete {...{ a, units, eventId, flightId, initials }} onDone={() => setEditing(false)} />;
  return (
    <div className="roster-line">
      <strong>{a.name}</strong>
      <span className="mono">{a.team}{a.bib !== '—' && ' · #' + a.bib} · {a.seedM ? 'seed ' + (flight.type === 'vertical' ? M.fmtHeight : M.fmtMark)(a.seedM, units) : 'no seed'}</span>
      {fixed ? a.flightName && <span className="mono">from {a.flightName}</span> : (
        <span className="roster-acts">
          <button type="button" className="roster-hide" onClick={() => setEditing(true)}>Edit<span className="sr-only"> {a.name}</span></button>
          {!a.hidden && owner && (
            <ConfirmButton className="roster-hide" title="Erase this name and keep the marks" armedLabel="Tap again — name is erased" onConfirm={() => S.hideAthlete(eventId, flightId, a.id)}>Hide name</ConfirmButton>
          )}
          <button type="button" className="roster-x" title="Remove athlete" aria-label={'Remove ' + a.name} onClick={() => S.removeAthlete(eventId, flightId, a.id)}>✕</button>
        </span>
      )}
    </div>
  );
}

function EditAthlete({ a, units, eventId, flightId, initials, onDone }) {
  const start = { name: a.name, team: a.team === '—' ? '' : a.team, bib: a.bib === '—' ? '' : a.bib, seed: seedText(a.seedM) };
  const [form, setForm] = React.useState(start);
  const [err, setErr] = React.useState('');
  const others = a.hidden ? [] : sameAthlete(S.get(), a).filter(x => x.athlete.id !== a.id);
  const [everywhere, setEverywhere] = React.useState(!initials); // two people can share the same short name
  const first = React.useRef(null);
  React.useEffect(() => { if (first.current) first.current.focus(); }, []);
  const set = patch => { setForm(f => ({ ...f, ...patch })); setErr(''); };
  const save = e => {
    e.preventDefault();
    const change = {};
    if (!a.hidden && !form.name.trim()) { setErr('Enter a name.'); return; }
    for (const k of a.hidden ? ['team'] : ['name', 'team', 'bib']) if (form[k].trim() !== start[k]) change[k] = form[k].trim();
    if (JSON.stringify(form.seed) !== JSON.stringify(start.seed)) change.seedM = readSeed(form.seed, units);
    if (Object.keys(change).length) {
      if (others.length && everywhere) change.everywhere = true;
      if (!S.editAthlete(eventId, flightId, a.id, change)) { setErr(S.status().notice); return; }
    }
    onDone();
  };
  const id = 'ed-' + a.id;
  return (
    <form className="roster-edit" onSubmit={save} onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented) onDone(); }} aria-label={'Edit ' + a.name}>
      <div className="setup-grid">
        {a.hidden ? <p className="lock-dek full" style={{ margin: 0 }}>This athlete’s name was hidden, so a name or bib can’t be added back.</p> : (
          <div className="form-field"><label htmlFor={id + '-n'}>Name</label>
            <input id={id + '-n'} ref={first} maxLength={60} value={form.name} onChange={e => set({ name: e.target.value })} autoComplete="off" /></div>
        )}
        <div className="form-field"><label htmlFor={id + '-t'}>Team / school</label>
          <SchoolInput id={id + '-t'} value={form.team} onChange={team => set({ team })} /></div>
        {!a.hidden && <div className="form-field"><label htmlFor={id + '-b'}>Bib # / league ID #</label>
          <input id={id + '-b'} maxLength={20} value={form.bib} onChange={e => set({ bib: e.target.value })} autoComplete="off" /></div>}
        <SeedFields id={id + '-s'} units={units} value={form.seed} onChange={seed => set({ seed })} />
      </div>
      {others.length > 0 && (
        <label className="rs-check"><input type="checkbox" checked={everywhere} onChange={e => setEverywhere(e.target.checked)} />
          <span>Also fix the name, school and bib in {[...new Set(others.map(x => x.event.name))].join(', ')}</span></label>
      )}
      <p className="rs-err" role="alert">{err}</p>
      <div className="setup-row">
        <button type="submit" className="btn btn-primary btn-sm">Save</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>Cancel</button>
        <span className="rs-note">Marks are kept.</span>
      </div>
    </form>
  );
}

// ── Import a list ─────────────────────────────────────────────
export const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
const readFile = f => new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result); r.onerror = no; r.readAsArrayBuffer(f); });
// Older Excel files are often saved as Windows text, where accented letters would otherwise be lost.
const decode = buf => { const b = new Uint8Array(buf); if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf); try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); } };

// Paste a list or upload a file; onRows gets its rows. Used here and for the director's own roster.
export function ListSource({ id, label, intro, placeholder, source, setSource, msg, onRows }) {
  const [err, setErr] = React.useState('');
  const open = text => {
    const rows = parseTable(text);
    if (!rows.length) { setErr('There is nothing to import yet. Paste your list first.'); return; }
    setErr(''); onRows(rows);
  };
  const upload = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (/\.(xlsx?|xlsm|numbers|ods|pdf|docx?)$/i.test(f.name)) { setErr('That kind of file can’t be read here. Open it, select the rows, and copy and paste them into the box. Or save it as CSV and upload that.'); return; }
    if (f.size > 2e6) { setErr('That file is too big. Upload a CSV file under 2 MB.'); return; }
    try { const text = decode(await readFile(f)); setSource(text); open(text); } catch { setErr('That file couldn’t be read.'); }
  };
  return (
    <React.Fragment>
      <p className="lock-dek" style={{ margin: 0 }}>{intro}</p>
      <div className="form-field"><label htmlFor={id}>{label}</label>
        <textarea id={id} rows={5} value={source} spellCheck={false} onChange={e => { setSource(e.target.value); setErr(''); }} placeholder={placeholder} /></div>
      <p className="rs-err" role="alert">{err}</p>
      <div className="setup-row">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => open(source)}>Review</button>
        <label className="btn btn-outline btn-sm rs-file">Upload a file<input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,text/csv,text/plain" onChange={upload} /></label>
      </div>
      <p className="rs-ok" role="status">{err ? '' : msg}</p>
    </React.Fragment>
  );
}
// Which column holds what.
export function ListColumns({ id, table, cols, setCols, fields }) {
  const width = Math.max(...table.slice(0, 50).map(r => r.length)), sample = table[cols.header ? 1 : 0] || [];
  const columnName = i => (cols.header && table[0][i]) || 'Column ' + (i + 1) + (sample[i] ? ' (' + sample[i].slice(0, 24) + ')' : '');
  const setColumn = (k, v) => { const columns = { ...cols.columns }; if (v === '') delete columns[k]; else columns[k] = +v; setCols({ ...cols, columns }); };
  const shown = fields.filter(([k]) => k !== 'first' && k !== 'last' ? true : cols.columns.name === undefined || cols.columns[k] !== undefined);
  return (
    <details className="ri-cols" open={!cols.header || undefined}>
      <summary>Columns{cols.header ? '' : ': no heading row was found, so check these'}</summary>
      <div className="setup-grid">
        {shown.map(([k, label]) => (
          <div key={k} className="form-field"><label htmlFor={id + '-' + k}>{label}</label>
            <select id={id + '-' + k} value={cols.columns[k] === undefined ? '' : cols.columns[k]} onChange={e => setColumn(k, e.target.value)}>
              <option value="">Not in the list</option>
              {Array.from({ length: width }, (_, i) => <option key={i} value={i}>{columnName(i)}</option>)}
            </select></div>
        ))}
        <label className="rs-check full"><input type="checkbox" checked={cols.header} onChange={e => setCols({ ...cols, header: e.target.checked })} /><span>The first row is headings</span></label>
      </div>
    </details>
  );
}
export function Problems({ list }) {
  return list.length > 0 && (
    <div className="ri-problems" role="status">
      <h4 className="ri-h">Check {plural(list.length, 'row')}</h4>
      <ul>{list.slice(0, 100).map((p, i) => <li key={i}><span>Row {p.row}</span> {p.text}.</li>)}</ul>
    </div>
  );
}

// What is about to be added. children(item) draws one row.
export function ReadyList({ heads, list, children }) {
  return (
    <div className="ri-list" tabIndex={0} role="region" aria-label="Athletes ready to add">
      <table>
        <thead><tr>{heads.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{list.slice(0, 300).map(children)}</tbody>
      </table>
      {list.length > 300 && <p>And {list.length - 300} more.</p>}
    </div>
  );
}

export function RosterImport({ state, event, units }) {
  const [source, setSource] = React.useState('');
  const [table, setTable] = React.useState(null); // rows being reviewed
  const [msg, setMsg] = React.useState('');
  const title = React.useRef(null);
  React.useEffect(() => { if (title.current) title.current.focus(); }, [table]);
  const done = text => { setTable(null); setSource(''); setMsg(text); };
  return (
    <div className="setup-card">
      <h3 className="setup-title" tabIndex={-1} ref={table ? title : null}>{table ? 'Review the roster' : 'Import a roster'}</h3>
      {table ? <Review key={table.length} {...{ table, state, event, units }} onCancel={() => setTable(null)} onDone={done} /> : (
        <ListSource
          id="ri-text" label="Roster" source={source} setSource={t => { setSource(t); setMsg(''); }} msg={msg} onRows={rows => { setMsg(''); setTable(rows); }}
          intro="Copy the rows from a spreadsheet and paste them here, or upload a CSV file. Include a heading row with any of: name, school, event, flight, seed, bib. You check everything before it is saved."
          placeholder={'Name\tSchool\tEvent\tSeed\tBib\nAnna Lee\tMilpitas\tGirls Long Jump\t16-04.75\t101'}
        />
      )}
    </div>
  );
}

function Review({ table, state, event, units, onCancel, onDone }) {
  const [cols, setCols] = React.useState(() => guessColumns(table));
  const [picks, setPicks] = React.useState({}); // event key -> what the person chose instead of the guess
  const [err, setErr] = React.useState('');
  const labels = React.useMemo(() => listEvents(table, cols, state.events), [table, cols]);
  const targets = Object.fromEntries(labels.map(l => [l.key, picks[l.key] === undefined ? l.to : picks[l.key]]));
  const newNames = Object.fromEntries(labels.map(l => [l.key, l.name]));
  const { entries, problems, waiting, skipped } = readRoster(table, cols, { events: state.events, targets, newNames, into: event.id, initials: !!state.meet.initials });
  const eventName = e => (e.target === 'new' ? newNames[e.event] : (state.events.find(x => x.id === e.target) || {}).name);
  const flightName = e => { if (e.flight.name) return e.flight.name; const ev = state.events.find(x => x.id === e.target); return ev && ev.flights.length > 1 ? ev.flights.find(f => f.id === e.flight.id).name : ''; };
  const add = () => {
    const n = S.importRoster(entries, Object.fromEntries(labels.map(l => [l.key, { name: l.name, kind: l.kind }])));
    if (n === entries.length) onDone('Added ' + plural(n, 'entry', 'entries') + '.');
    else setErr((n ? 'Added ' + n + ' of ' + entries.length + ', then stopped. ' : 'Nothing was added. ') + S.status().notice);
  };
  return (
    <div className="ri">
      <ListColumns id="ri-c" table={table} cols={cols} setCols={setCols} fields={COLUMNS} />

      {cols.columns.event === undefined ? <p className="lock-dek" style={{ margin: 0 }}>There is no event column, so everyone goes into <strong>{event.name}</strong>.</p> : (
        <div>
          <h4 className="ri-h">Events</h4>
          {labels.map((l, i) => (
            <div key={l.key} className="ri-ev">
              <label htmlFor={'ri-e-' + i}><strong>{l.label}</strong> <span>{plural(l.count, 'row')}</span></label>
              <select id={'ri-e-' + i} value={targets[l.key]} onChange={e => setPicks({ ...picks, [l.key]: e.target.value })} aria-invalid={targets[l.key] === '' || undefined}>
                <option value="">Choose…</option>
                {state.events.map(ev => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
                <option value="new">Add new event: {l.name}</option>
                <option value="skip">Leave out</option>
              </select>
            </div>
          ))}
        </div>
      )}

      <Problems list={problems} />

      {entries.length > 0 && (
        <div>
          <h4 className="ri-h">Ready to add</h4>
          <ReadyList heads={['Name', 'School', 'Event', 'Seed', 'Bib']} list={entries}>{e => (
            <tr key={e.row}><td>{e.name}</td><td>{e.team || '—'}</td><td>{[eventName(e), flightName(e)].filter(Boolean).join(', ')}</td><td className="ri-seed">{e.seedM ? M.fmtMark(e.seedM, units) : '—'}</td><td>{e.bib || '—'}</td></tr>
          )}</ReadyList>
        </div>
      )}
      {!!state.meet.initials && <p className="lock-dek" style={{ margin: 0 }}>This meet shows initials, so names are shortened when they are saved.</p>}
      {waiting > 0 && <p className="rs-err" role="status">Choose an event for {plural(waiting, 'row')} above.</p>}
      {skipped > 0 && <p className="lock-dek" style={{ margin: 0 }}>{plural(skipped, 'row')} left out because of the event.</p>}
      <p className="rs-err" role="alert">{err}</p>
      <div className="setup-row">
        <button type="button" className="btn btn-primary btn-sm" disabled={!entries.length || waiting > 0 || !!err} onClick={add}>{entries.length ? 'Add ' + plural(entries.length, 'entry', 'entries') : 'Nothing to add'}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Back</button>
      </div>
    </div>
  );
}
