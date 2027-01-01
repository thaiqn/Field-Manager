// school-input.jsx: a school field that suggests schools already used in any meet.
import React from 'react';
import { store as S } from './store.js';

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
export function SchoolInput({ id, value, onChange }) {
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
