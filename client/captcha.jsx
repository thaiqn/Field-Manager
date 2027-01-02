// captcha.jsx: "I'm not a robot". Ticking it makes this browser look for the number server/captcha.js picked.
import React from 'react';
import { api } from './api.js';

const text = new TextEncoder();
const same = (buf, want) => { const b = new Uint8Array(buf); return want.every((x, i) => b[i] === x); };
async function solve({ salt, goal, sig, most }) {
  const want = goal.match(/../g).map(h => parseInt(h, 16)), SIZE = 250;
  for (let from = 0; from < most; from += SIZE) {
    const got = await Promise.all(Array.from({ length: SIZE }, (_, i) => crypto.subtle.digest('SHA-256', text.encode(salt + '.' + (from + i)))));
    const i = got.findIndex(b => same(b, want));
    if (i >= 0) return { salt, goal, sig, n: from + i };
  }
  throw new Error('That didn’t work. Try again.');
}

export function Captcha({ solved, onSolve }) {
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  const start = async () => {
    if (solved || busy) return;
    setBusy(true); setErr('');
    try { onSolve(await solve(await api('/captcha'))); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <div className="cap">
      <label><input type="checkbox" checked={solved} aria-busy={busy} onChange={start} /><span>I’m not a robot</span></label>
      <span className="cap-say" role="status">{busy ? 'Checking…' : solved ? 'Done' : err}</span>
    </div>
  );
}
