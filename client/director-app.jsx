// director-app.jsx — Meet directors: sign in or create an account, see your meets, edit your profile.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { auth, shownName, limitText } from './auth.js';
import { ls } from './api.js';
import { store as S, boot } from './store.js';
import { eventStatus } from '../shared/flights.js';
import { SuggestField, StateField } from './place-fields.jsx';
import { Captcha } from './captcha.jsx';
import { RosterCard, RosterPage } from './team-roster.jsx';
import { Guide, GuideAgain } from './guide.jsx';
import { useMeetState, useDirector, ThemeToggle, SiteFooter, Face } from './shared-ui.jsx';

// Create a meet sends people here to sign in first; this says where to return.
const AFTER_LOGIN = 'fel-after-login';
function takeAfterLogin() {
  const t = ls.json(AFTER_LOGIN, null);
  ls.del(AFTER_LOGIN);
  return t && t.page === 'create-meet' && Date.now() - t.ts < 10 * 60e3 ? 'create-meet.html' : null;
}
const EMPTY = { name: '', displayName: '', school: '', state: '', city: '', section: '', league: '', division: '' };
const profileOf = user => Object.fromEntries(Object.keys(EMPTY).map(k => [k, user[k] || '']));

// School and place. New meets start with these.
function ProfileFields({ idBase, form, set }) {
  const field = (k, label, placeholder) => <SuggestField id={idBase + '-' + k} label={label} field={k} where={form} value={form[k]} onChange={v => set({ [k]: v })} placeholder={placeholder} />;
  return (
    <React.Fragment>
      <Field id={idBase + '-name'} label="Your name" value={form.name} onChange={v => set({ name: v })} autoComplete="name" />
      {idBase === 'pf' && <Field id="pf-display" label="Display name (optional)" value={form.displayName} onChange={v => set({ displayName: v })} autoComplete="nickname" maxLength={40} hint="What the site calls you when you’re signed in, like Coach T. Leave it blank to use your name." />}
      {field('school', 'School', 'e.g. Milpitas High School')}
      <div className="dir-row">
        <StateField id={idBase + '-state'} value={form.state} onChange={v => set({ state: v })} />
        {field('city', 'City')}
        {field('section', 'Section (optional)')}
        {field('league', 'League (optional)')}
        {field('division', 'Division (optional)')}
      </div>
      <span className="form-hint">New meets start with these details. You can change them for each meet.</span>
    </React.Fragment>
  );
}
function Field({ id, label, type = 'text', value, onChange, autoComplete, maxLength, hint, children }) {
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className="dir-input">
        <input id={id} type={type} value={value} autoComplete={autoComplete} maxLength={maxLength} onChange={e => onChange(e.target.value)} aria-describedby={hint ? id + '-hint' : undefined} />
        {children}
      </div>
      {hint && <span className="form-hint" id={id + '-hint'}>{hint}</span>}
    </div>
  );
}

function SignIn({ onForgot }) {
  const [mode, setMode] = React.useState('signin');
  const [form, setForm] = React.useState(EMPTY);
  const [email, setEmail] = React.useState('');
  const [pw, setPw] = React.useState('');
  const [show, setShow] = React.useState(false);
  const [trap, setTrap] = React.useState('');
  const [proof, setProof] = React.useState(null); // the solved captcha
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  const demo = auth.demoLogin();
  const enter = async how => {
    setErr(''); setBusy(true);
    try {
      await how();
      const next = takeAfterLogin(), u = auth.currentUser();
      if (next && u && !u.unverified) location.href = next;
      else window.scrollTo(0, 0);
    } catch (x) { if (x.status === 428) setProof(null); setErr(x.message || 'Something went wrong. Try again.'); setBusy(false); }
  };
  const submit = e => {
    e.preventDefault();
    if (mode === 'signup' && !proof) { setErr('Tick “I’m not a robot” first.'); return; }
    enter(() => (mode === 'signin' ? auth.signIn(email, pw) : auth.signUp({ ...form, email, password: pw, website: trap, captcha: proof })));
  };
  const tab = (id, label) => (
    <button type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'on' : ''} onClick={() => { setMode(id); setErr(''); }}>{label}</button>
  );
  return (
    <section className="dir-card" aria-labelledby="dir-auth-title">
      <div className="otabs" role="tablist" aria-label="Account">{tab('signin', 'Sign in')}{!demo && tab('signup', 'Create account')}</div>
      <h2 className="sr-only" id="dir-auth-title">{mode === 'signin' ? 'Sign in' : 'Create a meet director account'}</h2>
      <form className="dir-form" onSubmit={submit} noValidate>
        {/* People never see this. Programs that fill in every field do, and the site admin is told. */}
        {mode === 'signup' && <div className="dir-trap" aria-hidden="true"><label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} /></label></div>}
        {mode === 'signup' && <ProfileFields idBase="dir" form={form} set={patch => setForm(f => ({ ...f, ...patch }))} />}
        <Field id="dir-email" label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
        <Field
          id="dir-pw" label="Password" type={show ? 'text' : 'password'} value={pw} onChange={setPw}
          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} hint={mode === 'signup' ? 'At least 8 characters.' : undefined}
        >
          <button type="button" className="dir-show" aria-pressed={show} onClick={() => setShow(x => !x)}>{show ? 'Hide' : 'Show'}<span className="sr-only"> password</span></button>
        </Field>
        {mode === 'signup' && <Captcha solved={!!proof} onSolve={p => { setProof(p); setErr(''); }} />}
        <p className="dlg-err" role="alert">{err}</p>
        <button type="submit" className="btn btn-primary dir-submit" disabled={busy}>
          {busy ? 'One moment…' : mode === 'signin' ? 'Sign in →' : 'Create account →'}
        </button>
        {mode === 'signin' && auth.hasMail() && <div><button type="button" className="link-btn" onClick={() => onForgot(email)}>Forgot password?</button></div>}
      </form>
      {demo && (
        <div className="dir-demo">
          <span>Trying it out? The demo director runs both demo meets.</span>
          <button type="button" className="link-btn" disabled={busy} onClick={() => { setMode('signin'); setEmail(demo.email); setPw(demo.password); enter(() => auth.signIn(demo.email, demo.password)); }}>Use the demo account</button>
        </div>
      )}
      <p className="dir-note">Your account works on any device.{!auth.hasMail() && ' Forgot your password? Ask the person who runs this site to reset it.'}</p>
    </section>
  );
}

// A link from one of our emails: #confirm=… or #reset=…. It is taken out of the address right away.
const link = (() => {
  const h = new URLSearchParams(location.hash.slice(1));
  for (const kind of ['confirm', 'reset']) if (h.get(kind)) { history.replaceState(null, '', location.pathname); return { kind, token: h.get(kind) }; }
  return null;
})();

function Forgot({ start, onBack }) {
  const [email, setEmail] = React.useState(start);
  const [sent, setSent] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await auth.forgot(email); setSent(true); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <section className="dir-card" aria-labelledby="dir-forgot">
      <h2 className="dir-h" id="dir-forgot">{sent ? 'Check your email' : 'Reset your password'}</h2>
      {sent ? <p className="dir-text" role="status">If an account uses {email}, we sent it a link to choose a new password. It works for 1 hour. If nothing arrives in a few minutes, check your spam folder, or ask the person who runs this site to reset it.</p> : (
        <form className="dir-form" onSubmit={submit} noValidate>
          <Field id="fp-email" label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" hint="We’ll send a link to choose a new password." />
          <p className="dlg-err" role="alert">{err}</p>
          <button type="submit" className="btn btn-primary dir-submit" disabled={busy}>{busy ? 'One moment…' : 'Send link →'}</button>
        </form>
      )}
      <div><button type="button" className="link-btn" onClick={onBack}>Back to sign in</button></div>
    </section>
  );
}

function NewPassword({ token, onDone, onForgot }) {
  const [pw, setPw] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState(null);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await auth.resetPassword(token, pw); onDone(); } catch (x) { setErr(x); setBusy(false); }
  };
  return (
    <section className="dir-card" aria-labelledby="dir-newpw">
      <h2 className="dir-h" id="dir-newpw">Choose a new password</h2>
      <form className="dir-form" onSubmit={submit} noValidate>
        <Field id="np-pw" label="New password" type="password" value={pw} onChange={setPw} autoComplete="new-password" hint="At least 8 characters. You’ll be signed out everywhere else." />
        <p className="dlg-err" role="alert">{err && err.message}</p>
        {err && err.status === 410 ? <button type="button" className="btn btn-primary dir-submit" onClick={onForgot}>Send a new link</button>
          : <button type="submit" className="btn btn-primary dir-submit" disabled={busy}>{busy ? 'One moment…' : 'Save and sign in →'}</button>}
      </form>
    </section>
  );
}

function ConfirmEmail({ user }) {
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const again = async () => {
    setBusy(true); setMsg('');
    try { await auth.sendConfirm(); setMsg('Sent. Check your inbox and spam folder.'); } catch (x) { setMsg(x.message); }
    setBusy(false);
  };
  return (
    <React.Fragment>
      <p className="dir-text"><strong>Confirm your email to create meets.</strong> We sent a link to {user.email}. If that address is wrong, delete this account below and sign up again.</p>
      <div><button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={again}>Send it again</button></div>
      <p className="dir-status" role="status">{msg}</p>
    </React.Fragment>
  );
}

// What someone sees instead of their page when the account is banned.
function Banned({ info }) {
  const [text, setText] = React.useState('');
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const send = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await auth.appeal(text); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <section className="dir-card" aria-labelledby="dir-banned">
      <h2 className="dir-h" id="dir-banned">This account has been turned off</h2>
      <p className="dir-text">{info.auto
        ? 'Our automatic spam check turned it off. It looks for things like links in names, throwaway email addresses, many accounts made in one day, or reaching the daily meet limit several days in a row. It can be wrong.'
        : 'The person who runs this site turned it off.'} You can’t create or manage meets while it’s off.</p>
      {info.appeal === 'sent' && <p className="dir-text" role="status"><strong>Your appeal was sent.</strong> A person will read it. Sign in here again later to see the answer. If it’s approved, your page opens as usual.</p>}
      {info.appeal === 'declined' && <p className="dir-text"><strong>Your appeal was reviewed, and the account stays off.</strong></p>}
      {info.appeal === 'open' && (
        <form className="dir-form" onSubmit={send} noValidate>
          <div className="form-field"><label htmlFor="ap-text">Think this is a mistake? Tell us who you are, your school, and what you use the site for.</label>
            <textarea id="ap-text" rows={5} maxLength={1000} value={text} onChange={e => setText(e.target.value)} aria-describedby="ap-hint" />
            <span className="form-hint" id="ap-hint">You can send one appeal, so include everything that helps.</span></div>
          <p className="dlg-err" role="alert">{err}</p>
          <button type="submit" className="btn btn-primary dir-submit" disabled={busy}>{busy ? 'One moment…' : 'Send appeal'}</button>
        </form>
      )}
      <div><button type="button" className="link-btn" onClick={() => auth.signOut()}>Use a different account</button></div>
    </section>
  );
}

function meetStatus(ms) {
  const all = ms.events.map(eventStatus);
  return all.some(x => x === 'live') ? 'Live' : all.length && all.every(x => x === 'final') ? 'Final' : 'Upcoming';
}
function Meets({ user }) {
  useMeetState(); // re-render when the list changes
  const mine = S.listMeets().filter(ms => S.isOwner(ms.meet.id)).reverse();
  const limit = auth.meetLimit(), full = !!limit && !limit.left;
  const go = (id, page) => { S.openMeet(id); location.href = page + '.html#meet=' + id; };
  return (
    <section className="dir-card" aria-labelledby="dir-meets-title">
      <div className="dir-card-head">
        <h2 className="dir-h" id="dir-meets-title">Your meets</h2>
        {!user.unverified && !full && <a className="btn btn-primary btn-sm" href="create-meet.html">+ Create a meet</a>}
      </div>
      {user.unverified && <ConfirmEmail user={user} />}
      {full && <p className="dir-text"><strong>You’ve reached today’s limit.</strong> {limitText(limit)}</p>}
      {!mine.length && !user.unverified && <p className="dir-empty">No meets yet. Create one to get started.</p>}
      <ul className="dir-meets">
        {mine.map(ms => {
          const m = ms.meet, st = meetStatus(ms);
          return (
            <li key={m.id} className="dir-meet">
              <div className="dir-meet-id">
                <div className="dir-meet-name">{m.name}{st === 'Live' && <span className="ml-live">Live</span>}{st === 'Final' && <span className="dir-final">Final</span>}</div>
                <div className="dir-meet-meta">{[m.venue && m.venue !== '—' ? m.venue : null, m.date, ms.events.length + (ms.events.length === 1 ? ' event' : ' events')].filter(Boolean).join(' · ')}</div>
                <div className="dir-meet-code">Officials code <span className="lb-code">{S.codeFor(m.id)}</span></div>
              </div>
              <div className="dir-meet-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => go(m.id, 'scoring')}>Scoring</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => go(m.id, 'live')}>Live results</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => go(m.id, 'display')}>Display</button>
                {!user.unverified && <a className="btn btn-outline btn-sm" href={'create-meet.html#copy=' + m.id}>Copy<span className="sr-only"> {m.name}</span></a>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// A link that shows this director's meets and nobody else's.
function ShareList({ user }) {
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const link = user.listId && location.origin + '/results.html#list=' + user.listId;
  const set = async on => {
    setBusy(true); setMsg('');
    try { await auth.shareList(on); } catch (x) { setMsg(x.message); }
    setBusy(false);
  };
  const copy = () => {
    const fail = () => setMsg('Copying is blocked here. Select the link and copy it.');
    try { navigator.clipboard.writeText(link).then(() => setMsg('Link copied.'), fail); } catch { fail(); }
  };
  return (
    <section className="dir-card" aria-labelledby="dir-share-title">
      <h2 className="dir-h" id="dir-share-title">Share your meets</h2>
      <p className="dir-text">
        {link ? 'Anyone with this link sees all of your meets, including ones you add later. It shows your school, not your name.'
          : 'Make a link that lists only your meets, for your team page or families. It shows your school, not your name.'}
      </p>
      {link && <input className="dir-link" readOnly value={link} aria-label="Link to your meets" onFocus={e => e.target.select()} />}
      <div className="dlg-actions">
        {link ? (
          <React.Fragment>
            <button type="button" className="btn btn-primary btn-sm" onClick={copy}>Copy link</button>
            <a className="btn btn-outline btn-sm" href={link}>Open</a>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => set(false)}>Stop sharing</button>
          </React.Fragment>
        ) : <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => set(true)}>Create link</button>}
      </div>
      <p className="dir-status" role="status">{msg}</p>
    </section>
  );
}

function ChangePassword() {
  const [open, setOpen] = React.useState(false);
  const [old, setOld] = React.useState('');
  const [next, setNext] = React.useState('');
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const close = () => { setOpen(false); setOld(''); setNext(''); setErr(''); };
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await auth.changePassword(old, next); close(); setSaved(true); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <section className="dir-card" aria-labelledby="dir-pw-title">
      <h2 className="dir-h" id="dir-pw-title">Password</h2>
      {!open ? <div><button type="button" className="btn btn-outline btn-sm" onClick={() => { setOpen(true); setSaved(false); }}>Change password</button></div> : (
        <form className="dir-form" onSubmit={submit} noValidate>
          <Field id="pw-old" label="Current password" type="password" value={old} onChange={setOld} autoComplete="current-password" />
          <Field id="pw-new" label="New password" type="password" value={next} onChange={setNext} autoComplete="new-password" hint="At least 8 characters. Your other devices are signed out." />
          <p className="dlg-err" role="alert">{err}</p>
          <div className="dlg-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'One moment…' : 'Save password'}</button>
            <button type="button" className="btn btn-ghost" onClick={close}>Cancel</button>
          </div>
        </form>
      )}
      {saved && <p className="dir-ok" role="status">Password changed.</p>}
    </section>
  );
}

function DeleteAccount() {
  useMeetState();
  const count = S.listMeets().filter(ms => S.isOwner(ms.meet.id)).length;
  const [open, setOpen] = React.useState(false);
  const [meets, setMeets] = React.useState('');
  const [pw, setPw] = React.useState('');
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const submit = async e => {
    e.preventDefault();
    const choice = count ? meets : 'keep';
    if (!choice) { setErr('Choose what happens to your meets.'); return; }
    if (!pw) { setErr('Enter your password.'); return; }
    setBusy(true); setErr('');
    try { await auth.deleteAccount(pw, choice); location.href = 'index.html'; } catch (x) { setErr(x.message); setBusy(false); }
  };
  const close = () => { setOpen(false); setPw(''); setMeets(''); setErr(''); };
  return (
    <section className="dir-card" aria-labelledby="dir-del-title">
      <h2 className="dir-h" id="dir-del-title">Delete account</h2>
      <p className="dir-text">Erases your name, picture, email, password, profile and team roster. This can’t be undone.</p>
      {!open ? <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(true)}>Delete my account…</button> : (
        <form className="dir-form" onSubmit={submit} noValidate>
          {count > 0 && (
            <fieldset className="dir-choice">
              <legend>What should happen to your {count === 1 ? 'meet' : count + ' meets'}?</legend>
              <label><input type="radio" name="del-meets" checked={meets === 'keep'} onChange={() => setMeets('keep')} /><span><strong>Keep the results public</strong>Officials can still score with the code. Nobody will be able to delete the meets, hide names or switch to initials.</span></label>
              <label><input type="radio" name="del-meets" checked={meets === 'delete'} onChange={() => setMeets('delete')} /><span><strong>Delete them too</strong>All events, athletes and results are erased for everyone.</span></label>
            </fieldset>
          )}
          <Field id="del-pw" label="Your password" type="password" value={pw} onChange={setPw} autoComplete="current-password" />
          <p className="dlg-err" role="alert">{err}</p>
          <div className="dlg-actions">
            <button type="submit" className="btn btn-danger" disabled={busy}>{busy ? 'One moment…' : 'Delete account for good'}</button>
            <button type="button" className="btn btn-ghost" onClick={close}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}

// Crops the middle square and shrinks it here, so only a tiny copy is ever sent. Also drops hidden details such as location.
const PICTURE_SIZE = 192;
async function smallJpeg(file) {
  const img = await createImageBitmap(file), side = Math.min(img.width, img.height);
  const c = document.createElement('canvas'); c.width = c.height = PICTURE_SIZE;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, PICTURE_SIZE, PICTURE_SIZE); // see-through pictures get a white background
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, PICTURE_SIZE, PICTURE_SIZE);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
function Picture({ user }) {
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  const save = async image => {
    setBusy(true); setErr('');
    try { await auth.setPicture(await image()); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const pick = e => {
    const file = e.target.files[0]; e.target.value = '';
    if (file) save(() => smallJpeg(file).catch(() => { throw new Error('That file can’t be opened as a picture. Try a JPG or PNG.'); }));
  };
  return (
    <div className="pic">
      <Face user={user} />
      <div>
        <div className="pic-acts">
          <label className={'btn btn-outline btn-sm pic-file' + (busy ? ' is-busy' : '')}>{busy ? 'Saving…' : user.picture ? 'Change picture' : 'Add a picture'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={pick} /></label>
          {user.picture && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => save(() => null)}>Remove<span className="sr-only"> picture</span></button>}
        </div>
        <p className="form-hint">Only you see your picture. It isn’t shown on results.</p>
        <p className="dlg-err" role="alert">{err}</p>
      </div>
    </div>
  );
}

function Profile({ user }) {
  const [editing, setEditing] = React.useState(false);
  const [form, setForm] = React.useState(() => profileOf(user));
  const [err, setErr] = React.useState('');
  const [saved, setSaved] = React.useState(false);
  const save = async e => {
    e.preventDefault(); setErr('');
    try {
      await auth.updateProfile(form);
      setEditing(false); setSaved(true); setTimeout(() => setSaved(false), 2500);
    } catch (x) { setErr(x.message); }
  };
  const cancel = () => { setEditing(false); setErr(''); setForm(profileOf(user)); };
  const place = [user.city, user.state].filter(Boolean).join(', ');
  const missing = t => <span className="dir-missing">{t}</span>;
  return (
    <section className="dir-card" aria-labelledby="dir-profile-title">
      <div className="dir-card-head">
        <h2 className="dir-h" id="dir-profile-title">Your profile</h2>
        {!editing && <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>Edit</button>}
      </div>
      <Picture user={user} />
      {editing ? (
        <form className="dir-form" onSubmit={save} noValidate>
          <ProfileFields idBase="pf" form={form} set={patch => setForm(f => ({ ...f, ...patch }))} />
          <p className="dlg-err" role="alert">{err}</p>
          <div className="dlg-actions">
            <button type="submit" className="btn btn-primary">Save profile</button>
            <button type="button" className="btn btn-ghost" onClick={cancel}>Cancel</button>
          </div>
        </form>
      ) : (
        <dl className="dir-profile">
          <div><dt>Name</dt><dd>{user.name}</dd></div>
          <div><dt>Display name</dt><dd>{user.displayName || missing('Same as your name')}</dd></div>
          <div><dt>School</dt><dd>{user.school || missing('Add your school')}</dd></div>
          <div><dt>City, state</dt><dd>{place || missing('Add your city and state')}</dd></div>
          <div><dt>Section</dt><dd>{user.section || missing('Add your section')}</dd></div>
          <div><dt>League</dt><dd>{user.league || missing('Add your league')}</dd></div>
          <div><dt>Division</dt><dd>{user.division || missing('None')}</dd></div>
          <div><dt>Email</dt><dd>{user.email}</dd></div>
        </dl>
      )}
      {saved && <p className="dir-ok" role="status">Profile saved.</p>}
    </section>
  );
}

function DirectorApp() {
  const user = useDirector();
  const [, redraw] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => auth.subscribe(redraw), []); // being banned or appealing changes the page, but not the user
  const [view, setView] = React.useState(link && link.kind === 'reset' ? 'reset' : ''); // '', 'forgot' or 'reset'
  const [email, setEmail] = React.useState('');
  const [note, setNote] = React.useState('');
  React.useEffect(() => {
    if (!link || link.kind !== 'confirm') return;
    auth.confirm(link.token).then(u => setNote('Your email is confirmed.' + (u ? '' : ' Sign in to continue.')), x => setNote(x.message));
  }, []);
  const [onRoster, setOnRoster] = React.useState(location.hash === '#roster');
  React.useEffect(() => {
    const go = () => { setOnRoster(location.hash === '#roster'); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, []);
  const forgot = e => { setEmail(e || ''); setView('forgot'); };
  return (
    <div data-screen-label="Meet directors">
      <header className="app-top">
        <div className="app-top-inner">
          <div className="app-top-bar">
            <a className="app-top-kicker ml-home" href="index.html">← Home</a>
            <div className="app-top-actions">
              {user && <button type="button" className="btn-officials" onClick={() => auth.signOut()}>Sign out</button>}
              <ThemeToggle />
            </div>
          </div>
          <h1 className="app-top-title">{user ? 'Hi, ' + (user.displayName || user.name.split(' ')[0]) : 'Meet directors'}</h1>
          <div className="app-top-meta">
            <span>{user
              ? [user.school, [user.city, user.state].filter(Boolean).join(', ')].filter(Boolean).join('  |  ') || user.email
              : 'Sign in to create meets and score them without a code.'}</span>
          </div>
        </div>
      </header>
      <main className="app-shell">{note && <p className="dir-card dir-note-top" role="status">{note}</p>}{view === 'reset' ? <NewPassword token={link.token} onDone={() => { setView(''); setNote('Your password was changed.'); }} onForgot={() => forgot('')} /> : view === 'forgot' ? <Forgot start={email} onBack={() => setView('')} /> : user && onRoster && !user.unverified ? <RosterPage key={user.id} user={user} /> : user ? <React.Fragment>{user.admin && (
        <section className="dir-card" aria-labelledby="dir-admin-title">
          <div className="dir-card-head">
            <h2 className="dir-h" id="dir-admin-title">Site admin</h2>
            <a className="btn btn-outline btn-sm" href="admin.html">Manage directors and meets</a>
          </div>
          {auth.toReview() > 0 && <p className="dir-text"><strong>{auth.toReview() === 1 ? '1 account needs' : auth.toReview() + ' accounts need'} your review.</strong> Open the admin page to see flags and appeals.</p>}
        </section>
      )}<Guide user={user} /><Meets user={user} /><GuideAgain user={user} />{!user.unverified && <RosterCard key={'r' + user.id} />}{!user.unverified && <ShareList user={user} />}<Profile key={user.id} user={user} /><ChangePassword /><DeleteAccount /></React.Fragment> : auth.banned() ? <Banned info={auth.banned()} /> : <SignIn onForgot={forgot} />}<SiteFooter /></main>
    </div>
  );
}

boot().then(() => createRoot(document.getElementById('root')).render(<DirectorApp />));
