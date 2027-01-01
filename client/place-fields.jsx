// place-fields.jsx: text fields with suggestions, for a director's profile and a meet's Setup.
import React from 'react';
import { attachSuggest } from './suggest.js';
import { suggestions } from './places.js';
import { US_STATES } from '../shared/us-states.js';

export function SuggestField({ id, label, field, where, value, onChange, onPick, onBlur, placeholder }) {
  const ref = React.useRef(null), now = React.useRef({});
  now.current = { where, onPick };
  React.useEffect(() => attachSuggest(ref.current, () => suggestions(field, now.current.where), v => { if (now.current.onPick) now.current.onPick(v); }), [field]);
  return (
    <div className="form-field ac">
      <label htmlFor={id}>{label}</label>
      <input ref={ref} id={id} value={value} maxLength={field === 'school' ? 80 : 60} placeholder={placeholder} onChange={e => onChange(e.target.value)} onBlur={onBlur && (e => onBlur(e.target.value))} />
    </div>
  );
}
export function StateField({ id, value, onChange }) {
  return (
    <div className="form-field">
      <label htmlFor={id}>State</label>
      <select id={id} value={value} onChange={e => onChange(e.target.value)} autoComplete="address-level1">
        <option value="">Choose…</option>
        {US_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
    </div>
  );
}
