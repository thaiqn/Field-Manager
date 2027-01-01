// color-picker.jsx: a color button that opens a box with presets, a color area and a hex code field.
import React from 'react';

const clamp = (v, max = 1) => Math.max(0, Math.min(max, v));
function toHsv(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: max ? d / max : 0, v: max };
}
function toHex({ h, s, v }) {
  const f = n => { const k = (n + h / 60) % 6; return v - v * s * clamp(Math.min(k, 4 - k)); };
  return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
// "0af", "#00AAFF" and "00aaff" all work. Anything else is null.
export function parseHex(text) {
  const t = text.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(t)) return '#' + [...t].map(c => c + c).join('').toUpperCase();
  return /^[0-9a-f]{6}$/i.test(t) ? '#' + t.toUpperCase() : null;
}

// `taken` is the school's other color, which can't be picked twice.
function PickerBox({ id, label, value, taken, presets, onChange, onRemove, onClose }) {
  const [hsv, setHsv] = React.useState(() => toHsv(value || '#1F3A93'));
  const [text, setText] = React.useState(value || '');
  const [err, setErr] = React.useState('');
  const box = React.useRef(null), wait = React.useRef(null), pending = React.useRef(null), change = React.useRef(onChange);
  change.current = onChange;
  const flush = () => { clearTimeout(wait.current); if (pending.current) { change.current(pending.current); pending.current = null; } };
  React.useEffect(() => { box.current.focus({ preventScroll: true }); box.current.scrollIntoView({ block: 'nearest' }); return flush; }, []);

  const isTaken = hex => !!taken && hex === taken.toUpperCase();
  // Saves shortly after the last move, so dragging doesn't send a change for every pixel.
  const use = (hex, next) => {
    setHsv(next || toHsv(hex));
    if (isTaken(hex)) { clearTimeout(wait.current); pending.current = null; setErr('That is already the other color.'); return; }
    setErr(''); pending.current = hex;
    clearTimeout(wait.current); wait.current = setTimeout(flush, 200);
  };
  const move = patch => { const next = { ...hsv, ...patch }, hex = toHex(next); setText(hex); use(hex, next); };
  const typed = e => { setText(e.target.value); setErr(''); if (e.target.value.trim().replace(/^#/, '').length === 6) { const hex = parseHex(e.target.value); if (hex) use(hex); } };
  // Returns false when what was typed isn't a color.
  const check = () => {
    if (!text.trim()) return true;
    const hex = parseHex(text);
    if (!hex) { setErr('Enter a code like #1F3A93.'); return false; }
    setText(hex);
    if (hex !== (pending.current || (value || '').toUpperCase())) use(hex);
    return !isTaken(hex);
  };
  const done = () => { if (check()) { flush(); onClose(); } };
  const point = e => { const r = e.currentTarget.getBoundingClientRect(); move({ s: clamp((e.clientX - r.left) / r.width), v: 1 - clamp((e.clientY - r.top) / r.height) }); };
  const keys = e => {
    const by = { ArrowLeft: ['s', -1], ArrowRight: ['s', 1], ArrowDown: ['v', -1], ArrowUp: ['v', 1] }[e.key];
    if (by) { e.preventDefault(); move({ [by[0]]: clamp(hsv[by[0]] + by[1] * (e.shiftKey ? .1 : .02)) }); }
  };
  const now = toHex(hsv);
  return (
    <div className="cp" id={id} ref={box} tabIndex={-1} role="dialog" aria-label={label} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="cp-presets" role="group" aria-label="Preset colors">
        {presets.map(([name, hex]) => (
          <button key={hex} type="button" className={'cp-preset' + (text.toUpperCase() === hex ? ' on' : '')} style={{ background: hex }} title={name} aria-label={name} aria-pressed={text.toUpperCase() === hex} onClick={() => { if (isTaken(hex)) { setErr(`${name} is already the other color.`); return; } setText(hex); use(hex); }} />
        ))}
      </div>
      <div
        className="cp-area" role="slider" tabIndex={0} aria-label="Strength and brightness, use the arrow keys" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(hsv.s * 100)}
        aria-valuetext={`Strength ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`} style={{ backgroundColor: toHex({ h: hsv.h, s: 1, v: 1 }) }}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); point(e); }} onPointerMove={e => { if (e.buttons) point(e); }} onKeyDown={keys}
      ><i style={{ left: hsv.s * 100 + '%', top: (1 - hsv.v) * 100 + '%', background: now }} /></div>
      <input className="cp-hue" type="range" min="0" max="359" value={Math.round(hsv.h)} aria-label="Hue" onChange={e => move({ h: +e.target.value })} />
      <div className="cp-row">
        <label htmlFor={id + '-hex'}>Hex code</label>
        <input id={id + '-hex'} className="cp-hex" value={text} maxLength={7} placeholder="#1F3A93" autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-invalid={!!err} aria-describedby={id + '-err'} onChange={typed} onBlur={check} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); done(); } }} />
      </div>
      <p className="cp-err" id={id + '-err'} role="alert">{err}</p>
      <div className="cp-actions">
        {value ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => { clearTimeout(wait.current); pending.current = null; onRemove(); onClose(); }}>Remove color</button> : <span />}
        <button type="button" className="btn btn-primary btn-sm" onClick={done}>Done</button>
      </div>
    </div>
  );
}

// The Color 1 and Color 2 buttons for one school. `colors` holds zero, one or two hex colors.
export function ColorButtons({ id, name, colors, presets, onChange }) {
  const [open, setOpen] = React.useState(-1);
  const wrap = React.useRef(null), buttons = React.useRef([]), latest = React.useRef(colors);
  latest.current = colors;
  React.useEffect(() => {
    if (open < 0) return;
    const outside = e => { if (!wrap.current.contains(e.target)) setOpen(-1); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const close = () => { const b = buttons.current[open]; setOpen(-1); if (b) b.focus(); };
  return (
    <div className="cp-wrap" ref={wrap}>
      {[0, 1].map(i => (
        <button
          key={i} ref={el => { buttons.current[i] = el; }} type="button" className="cp-btn" disabled={i > colors.length}
          aria-haspopup="dialog" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}
        >
          <span className={'cp-dot' + (colors[i] ? '' : ' is-empty')} style={colors[i] ? { background: colors[i] } : undefined} aria-hidden="true" />
          Color {i + 1}<span className="sr-only"> for {name}, {colors[i] || 'not set'}</span>
        </button>
      ))}
      {open >= 0 && (
        <PickerBox
          key={open} id={id + '-box'} label={`Color ${open + 1} for ${name}`} value={colors[open]} taken={colors[1 - open]} presets={presets} onClose={close}
          onChange={hex => onChange(Object.assign([...latest.current], { [open]: hex }))} onRemove={() => onChange(latest.current.filter((_, n) => n !== open))}
        />
      )}
    </div>
  );
}
