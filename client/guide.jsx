// guide.jsx: the getting started guide. New directors see it on their page until they close it, and a short
// pointer in Setup. Steps 1 and 2 tick themselves from the director's meets; the rest are ticked by hand.
import React from 'react';
import { auth } from './auth.js';
import { store as S } from './store.js';
import { useMeetState, useDirector } from './shared-ui.jsx';

const DEMO = 'https://demo.milpitasxctf.com';
const active = user => !!user && !!user.guide && !user.guide.hidden && !auth.demoLogin();
const count = state => state.events.reduce((n, e) => n + e.flights.reduce((k, f) => k + f.athletes.length, 0), 0);

function Copy({ text, label }) {
  const [msg, setMsg] = React.useState('');
  const copy = () => {
    const fail = () => setMsg('Copying is blocked here. Type this out instead: ' + text);
    try { navigator.clipboard.writeText(text).then(() => setMsg('Copied. Paste it into a text or email.'), fail); } catch { fail(); }
  };
  return <><button type="button" className="btn btn-primary btn-sm" onClick={copy}>{label}</button><p className="gd-msg" role="status">{msg}</p></>;
}

function stepsFor(user, meet) {
  const id = meet && meet.meet.id, code = id && S.codeFor(id);
  const first = <p>Create your meet first. Then you can do this step.</p>;
  return [
    {
      k: 'create', title: 'Create your meet', done: !!meet,
      body: user.unverified ? (
        <>
          <p>Confirm your email first, using the link we sent you. While you wait, you can look around the demo.</p>
          <div className="gd-acts"><a className="btn btn-outline btn-sm" href={DEMO} target="_blank" rel="noopener">Open the demo<span className="sr-only"> (opens in a new tab)</span></a></div>
        </>
      ) : (
        <>
          <p>Name it, set the date and pick the events. You can change the details later.</p>
          <div className="gd-acts"><a className="btn btn-primary btn-sm" href="create-meet.html">{meet ? 'Create another meet' : 'Create a meet'}</a></div>
        </>
      ),
    },
    {
      k: 'athletes', title: 'Add your athletes', done: !!meet && meet.athletes > 0,
      body: !meet ? first : (
        <>
          <p>This happens in Setup. Pick an event at the top of the page, then:</p>
          <ul>
            <li>Type athletes in one at a time, or paste a whole list from a spreadsheet.</li>
            <li>For your own team, <a href="#roster">build your roster</a> once. Then you can add it to any meet in a few taps.</li>
            <li>For a big event, add a second flight.</li>
            <li>Check the format, such as 3 attempts plus finals, or 4 attempts for everyone.</li>
          </ul>
          <div className="gd-acts"><a className="btn btn-primary btn-sm" href={'scoring.html#meet=' + id + '&tab=setup'}>Open Setup</a></div>
        </>
      ),
    },
    {
      k: 'practice', title: 'Practice scoring',
      body: (
        <>
          <p>Try it in the demo, where the athletes are made up and nothing counts.</p>
          <ul>
            <li><strong>Jumps and throws:</strong> tap the feet and inches, then Save. Or tap Foul or Pass.</li>
            <li><strong>High jump and pole vault:</strong> tap Clear, Miss or Pass. Use + to raise the bar.</li>
            <li><strong>Made a mistake?</strong> In jumps and throws, tap Undo, or tap any attempt in the table to fix it. At the bar, pick the athlete and tap Undo last.</li>
          </ul>
          <div className="gd-acts"><a className="btn btn-primary btn-sm" href={DEMO} target="_blank" rel="noopener">Open the demo<span className="sr-only"> (opens in a new tab)</span></a></div>
        </>
      ),
    },
    {
      k: 'officials', title: 'Give your officials the code',
      body: !meet ? first : (
        <>
          <p>Officials don’t need an account. They open this site on their phone, tap “Score a meet” and enter the code for {meet.meet.name}:</p>
          <p className="gd-code">{code}</p>
          <ul>
            <li>Several officials can score at once, one at each event.</li>
            <li>If a phone loses signal, they can keep scoring. Marks are sent when it returns.</li>
            <li>Anyone with the code can change results, so share it only with officials. You can make a new one in Setup.</li>
          </ul>
          <div className="gd-acts">
            <Copy label="Copy a message for officials" text={`To score ${meet.meet.name}, open ${location.origin}/scoring.html#access and enter the code ${code}.`} />
            <a className="btn btn-outline btn-sm" href={'qr.html#for=officials&meet=' + id}>Print a QR code</a>
          </div>
        </>
      ),
    },
    {
      k: 'share', title: 'Share live results',
      body: !meet ? first : (
        <>
          <p>Families and coaches can watch on any phone. They don’t need a code or an account, and they can’t change anything.</p>
          <ul>
            <li>Send the link, or print the QR code and post it by the pit.</li>
            <li>Have a TV or projector? Open the Display on it for a big scoreboard.</li>
          </ul>
          <div className="gd-acts">
            <Copy label="Copy the link" text={`${location.origin}/live.html#meet=${id}`} />
            <a className="btn btn-outline btn-sm" href={'qr.html#for=live&meet=' + id}>Print a QR code</a>
            <a className="btn btn-outline btn-sm" href={'display.html#meet=' + id}>Open the Display</a>
          </div>
        </>
      ),
    },
  ];
}

export function Guide({ user }) {
  useMeetState(); // re-render when the list of meets changes
  const [picked, setPicked] = React.useState(null); // a step the director opened themselves, or '' for none
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const heads = React.useRef({}), moveTo = React.useRef(false);
  const on = active(user);
  const meet = on ? S.listMeets().filter(ms => S.isOwner(ms.meet.id)).pop() : null; // their newest
  const ticked = on ? user.guide.done : [];
  const steps = on ? stepsFor(user, meet).map(s => ({ ...s, auto: s.done !== undefined, done: s.done === undefined ? ticked.includes(s.k) : s.done })) : [];
  const next = steps.find(s => !s.done), open = picked === null ? next && next.k : picked;
  React.useEffect(() => { // after a tick, keyboard and screen reader users land on the next step
    if (!moveTo.current) return;
    moveTo.current = false;
    const el = heads.current[next ? next.k : 'end']; if (el) el.focus();
  }, [ticked.length]);
  if (!on) return null;
  const save = async guide => {
    setBusy(true); setErr('');
    try { await auth.setGuide({ ...user.guide, ...guide }); setPicked(null); } catch (x) { moveTo.current = false; setErr(x.message); }
    setBusy(false);
  };
  const finished = steps.filter(s => s.done).length;
  return (
    <section className="dir-card gd" id="guide" aria-labelledby="gd-title">
      <div className="dir-card-head">
        <h2 className="dir-h" id="gd-title">Getting started</h2>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => save({ hidden: true })}>Close guide</button>
      </div>
      <p className="dir-text">{next ? `Five steps to your first meet. ${finished} of ${steps.length} done.` : 'All five steps are done.'}</p>
      <ol className="gd-steps">
        {steps.map((s, i) => (
          <li key={s.k} className={'gd-step' + (s.done ? ' is-done' : '')}>
            <h3><button
              type="button" ref={el => { heads.current[s.k] = el; }} aria-expanded={open === s.k} aria-controls={'gd-' + s.k}
              onClick={() => setPicked(open === s.k ? '' : s.k)}
            >
              <span className="gd-n" aria-hidden="true">{s.done ? '✓' : i + 1}</span>{s.title}{s.done && <span className="sr-only"> (done)</span>}
              <span className="gd-arrow" aria-hidden="true">{open === s.k ? '−' : '+'}</span>
            </button></h3>
            <div className="gd-body" id={'gd-' + s.k} hidden={open !== s.k}>
              {s.body}
              {!s.auto && !s.done && <div><button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => { moveTo.current = true; save({ done: [...ticked, s.k] }); }}>Mark as done</button></div>}
            </div>
          </li>
        ))}
      </ol>
      {!next && (
        <div className="gd-end">
          <h3 tabIndex={-1} ref={el => { heads.current.end = el; }}>You’re ready for meet day</h3>
          <p>Afterward, go to Setup to print the results or export them to Hy-Tek Meet Manager. For your next meet, tap Copy beside this one to reuse its events and rosters.</p>
          <div className="gd-acts"><button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => save({ hidden: true })}>Finish</button></div>
        </div>
      )}
      <p className="dlg-err" role="alert">{err}</p>
    </section>
  );
}

// Brings the guide back, with its steps as they were left. Also for directors who joined before there was one.
export function GuideAgain({ user }) {
  const [err, setErr] = React.useState('');
  if (active(user) || auth.demoLogin()) return null;
  const show = async () => {
    try { await auth.setGuide({ done: user.guide ? user.guide.done : [], hidden: false }); window.scrollTo(0, 0); } catch (x) { setErr(x.message); }
  };
  return <p className="gd-again">New here, or need a refresher? <button type="button" className="link-btn" onClick={show}>Open the getting started guide</button>{err && <span role="alert"> {err}</span>}</p>;
}

// In Setup: points at the two ways to add athletes, then back to the guide. Setup is long, so these jump there.
export function SetupGuide({ state }) {
  const user = useDirector();
  if (!active(user) || !S.isOwner(state.meet.id)) return null;
  const go = id => { const el = document.getElementById(id); if (!el) return; el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); };
  const any = count(state) > 0;
  return (
    <section className="gd-strip" aria-label="Getting started">
      <p><strong>{any ? 'Athletes added.' : 'Step 2: Add your athletes.'}</strong> {any
        ? 'Pick your other events above and do the same. When everyone is in, go on to the next step.'
        : 'Pick an event above and type athletes in, or paste a list that covers every event.'}</p>
      <div className="gd-acts">
        <button type="button" className={'btn btn-sm ' + (any ? 'btn-outline' : 'btn-primary')} onClick={() => go('ath-name')}>Type them in</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => go('ri-text')}>Paste a list</button>
        <a className={'btn btn-sm ' + (any ? 'btn-primary' : 'btn-ghost')} href="director.html">{any ? 'Next step →' : 'Back to the guide'}</a>
      </div>
    </section>
  );
}
