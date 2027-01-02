// admin-app.jsx — Site admin: review, ban and help meet directors, protect names, hand over or delete meets, and see what was done.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api.js';
import { boot } from './store.js';
import { useDirector, ThemeToggle, DirectorLink, SiteFooter, ConfirmButton } from './shared-ui.jsx';

const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
const has = (q, ...parts) => q.toLowerCase().split(/\s+/).every(w => parts.join(' ').toLowerCase().includes(w));

const waits = u => (u.unverified && !u.banned ? 1 : 0);

function Panel() {
  const [data, setData] = React.useState(null); // { users, meets }
  const [q, setQ] = React.useState('');
  const [err, setErr] = React.useState('');
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [temp, setTemp] = React.useState(null); // { name, email, password }: shown once after a reset
  const [allLog, setAllLog] = React.useState(false);
  const [open, setOpen] = React.useState(''); // 'names:<meet>' or 'give:<meet>'
  React.useEffect(() => { api('/admin').then(setData, x => setErr(x.message)); }, []);
  const tempCard = React.useRef(null);
  React.useEffect(() => { if (temp && tempCard.current) tempCard.current.scrollIntoView({ block: 'center' }); }, [temp]);
  React.useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 8000); return () => clearTimeout(t); }, [msg]);
  const run = async (path, body, said) => {
    setBusy(true); setErr(''); setMsg(''); setTemp(null);
    let next = null;
    try { next = await api('/admin' + path, body); setData(next); setMsg(said); setOpen(''); } catch (x) { setErr(x.message); }
    setBusy(false);
    return next;
  };
  const reset = async u => { const r = await run('/reset-password', { user: u.id }, ''); if (r) setTemp({ name: u.name, email: u.email, password: r.password }); };
  const backup = async () => {
    setBusy(true); setErr(''); setMsg('');
    try {
      const file = await api('/admin/backup', {});
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
      a.download = 'field-events-backup-' + file.savedAt.slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
      setMsg('Downloaded ' + plural(file.meets.length, 'meet') + '.');
      setData(await api('/admin'));
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const reload = () => api('/admin').then(setData, x => setErr(x.message));
  if (!data) return <div className="empty-note" role="status">{err || 'Loading…'}</div>;
  const owner = Object.fromEntries(data.users.map(u => [u.id, u]));
  const users = data.users.filter(u => has(q, u.name, u.email, u.school, u.city, u.state, u.banned ? (u.why ? 'banned automatically' : 'banned') : u.unverified ? 'not confirmed' : '')).sort((a, b) => waits(b) - waits(a));
  const meets = data.meets.filter(m => { const u = owner[m.ownerId]; return has(q, m.name, m.venue, m.date, u ? u.name + ' ' + u.email + ' ' + u.school : ''); });
  return (
    <React.Fragment>
      <div className="form-field ad-search">
        <label htmlFor="ad-q">Search directors and meets</label>
        <input id="ad-q" type="search" value={q} autoComplete="off" placeholder="Name, email, school or meet" onChange={e => setQ(e.target.value)} />
      </div>
      <div className="ad-say"><p className="ad-msg" role="status">{msg}</p><p className="dlg-err" role="alert">{err}</p></div>
      {temp && (
        <section className="dir-card ad-temp" role="status" ref={tempCard}>
          <h2 className="dir-h">New password for {temp.name}</h2>
          <code>{temp.password}</code>
          <p className="dir-text">Send it to {temp.email} yourself. It’s shown only once. They were signed out everywhere, and can choose their own password on the Director page after signing in.</p>
          <div><button type="button" className="btn btn-outline btn-sm" onClick={() => setTemp(null)}>Done</button></div>
        </section>
      )}

      <Review {...{ data, owner, busy, run }} onShowBanned={() => { setQ('banned automatically'); document.getElementById('ad-users').scrollIntoView(); }} />

      <section className="dir-card" aria-labelledby="ad-users">
        <h2 className="dir-h" id="ad-users">Directors ({users.length})</h2>
        <p className="dir-text">A banned director is signed out and can’t sign in. Their meets stay public, but the meet codes change so nobody can score them. In an automatic ban, meets without marks also leave the public list, and meets with marks keep their code so officials can finish. Unbanning brings everything back with the new codes. New directors can create meets as soon as they confirm their email. If someone’s email never arrives, you can let them in here.</p>
        <ul className="dir-meets">
          {users.map(u => (
            <li key={u.id} className="dir-meet">
              <div className="dir-meet-id">
                <div className="dir-meet-name">{u.name}{u.admin && <span className="dir-final">Admin</span>}{u.banned ? <span className="ad-banned">{u.why ? 'Banned automatically' : 'Banned'} {day(u.banned)}</span> : waits(u) > 0 && <span className="ad-wait">Email not confirmed</span>}</div>
                <div className="dir-meet-meta">{u.email}</div>
                <div className="dir-meet-meta">{[u.school, [u.city, u.state].filter(Boolean).join(', '), plural(u.meets, 'meet'), 'joined ' + day(u.createdAt), u.schoolEmail && 'school email'].filter(Boolean).join(' · ')}</div>
                {u.banned && u.why && <Why list={u.why} />}
              </div>
              <div className="dir-meet-actions">
                {waits(u) > 0 && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => run('/approve', { user: u.id }, u.name + ' can now create meets.')}>Let in anyway<span className="sr-only"> {u.name}</span></button>}
                {!u.admin && !u.banned && <ConfirmButton className="btn btn-outline btn-sm" disabled={busy} armedLabel={'Tap again to replace the password of ' + u.name} onConfirm={() => reset(u)}>Reset password<span className="sr-only"> of {u.name}</span></ConfirmButton>}
                {u.admin ? null : u.banned
                  ? <button type="button" className="btn btn-outline btn-sm" disabled={busy} aria-label={'Unban ' + u.name} onClick={() => run('/ban', { user: u.id, on: false }, u.name + ' can sign in again.')}>Unban</button>
                  : <ConfirmButton className="btn btn-outline btn-sm" disabled={busy} armedLabel={'Tap again to ban ' + u.name} onConfirm={() => run('/ban', { user: u.id, on: true }, u.name + ' is banned.')}>Ban<span className="sr-only"> {u.name}</span></ConfirmButton>}
              </div>
            </li>
          ))}
        </ul>
        {!users.length && <p className="dir-empty">No directors match.</p>}
      </section>

      <section className="dir-card" aria-labelledby="ad-meets">
        <h2 className="dir-h" id="ad-meets">Meets ({meets.length})</h2>
        <p className="dir-text">Deleting a meet erases its events, athletes and results for everyone. It can’t be undone.</p>
        <ul className="dir-meets">
          {meets.map(m => (
            <li key={m.id} className="dir-meet ad-meet">
              <div className="dir-meet-id">
                <div className="dir-meet-name">{m.name}</div>
                <div className="dir-meet-meta">{[m.venue !== '—' && m.venue, m.date, plural(m.events, 'event'), plural(m.athletes, 'entry').replace('entrys', 'entries')].filter(Boolean).join(' · ')}</div>
                <div className="dir-meet-meta">{owner[m.ownerId] ? 'By ' + owner[m.ownerId].name + ' (' + owner[m.ownerId].email + ')' : 'No director'} · created {day(m.createdAt)}</div>
              </div>
              <div className="dir-meet-actions">
                <a className="btn btn-outline btn-sm" href={'live.html#meet=' + m.id}>View<span className="sr-only"> {m.name}</span></a>
                {[['names', 'Names'], ['give', 'Give to…']].map(([k, label]) => <button key={k} type="button" className="btn btn-outline btn-sm" aria-expanded={open === k + ':' + m.id} onClick={() => setOpen(o => (o === k + ':' + m.id ? '' : k + ':' + m.id))}>{label}<span className="sr-only"> {m.name}</span></button>)}
                <ConfirmButton className="btn btn-outline btn-sm" disabled={busy} armedLabel={'Tap again to delete ' + m.name + ' for good'} onConfirm={() => run('/delete-meet', { meet: m.id }, m.name + ' was deleted.')}>Delete<span className="sr-only"> {m.name}</span></ConfirmButton>
              </div>
              {open === 'names:' + m.id && <Names meet={m} onChange={reload} />}
              {open === 'give:' + m.id && <Give meet={m} users={data.users.filter(u => !u.banned && !waits(u) && u.id !== m.ownerId)} busy={busy} onGive={u => run('/give-meet', { meet: m.id, user: u.id }, m.name + ' now belongs to ' + u.name + '. The officials code is the same. They can press New code in Setup to change it.')} />}
            </li>
          ))}
        </ul>
        {!meets.length && <p className="dir-empty">No meets match.</p>}
      </section>

      <Trusted {...{ data, busy, run }} />

      <section className="dir-card" aria-labelledby="ad-backup">
        <h2 className="dir-h" id="ad-backup">Backup</h2>
        <p className="dir-text">Downloads every meet with its results and officials code. Accounts and passwords aren’t in it. Keep the file private and delete it within 14 days, because names that are hidden later would still be in it.</p>
        <div><button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={backup}>Download backup</button></div>
      </section>

      <section className="dir-card" aria-labelledby="ad-log">
        <h2 className="dir-h" id="ad-log">Admin log</h2>
        <p className="dir-text">What site admins did, newest first.</p>
        {!data.log.length && <p className="dir-empty">Nothing yet.</p>}
        <ol className="ad-log">{data.log.slice(0, allLog ? 200 : 10).map((e, i) => <li key={i}><time dateTime={new Date(e.ts).toISOString()}>{when(e.ts)}</time><span>{e.by} {DID[e.what] ? DID[e.what](e) : e.what}</span></li>)}</ol>
        {data.log.length > 10 && !allLog && <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAllLog(true)}>Show more</button></div>}
      </section>
    </React.Fragment>
  );
}

const when = t => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const DID = {
  ban: e => 'banned ' + e.user, unban: e => 'unbanned ' + e.user, approve: e => 'let in ' + e.user, reviewed: e => 'checked ' + e.user + ' and found it fine',
  'auto-ban': e => 'banned ' + e.user, 'decline-appeal': e => 'turned down the appeal of ' + e.user, trust: () => 'added a trusted email domain', untrust: () => 'removed a trusted email domain', 'reset-password': e => 'reset the password of ' + e.user,
  'give-meet': e => 'gave ' + e.meet + ' to ' + e.user, 'delete-meet': e => 'deleted the meet ' + e.meet,
  'hide-name': e => 'hid an athlete’s name in ' + e.meet, initials: e => 'switched ' + e.meet + ' to initials', backup: () => 'downloaded a backup',
};

function Why({ list }) {
  return <ul className="ad-why">{list.slice(0, 5).map(t => <li key={t}>{t}</li>)}{list.length > 5 && <li>And {list.length - 5} more.</li>}</ul>;
}

// What needs a person: appeals first, then accounts the spam check noticed but didn't ban.
function Review({ data, owner, busy, run, onShowBanned }) {
  const appeals = data.users.filter(u => u.banned && u.appeal && !u.appeal.declined), auto = data.users.filter(u => u.banned && u.why).length;
  const card = (u, why, note, actions) => {
    const theirs = data.meets.filter(m => m.ownerId === u.id);
    return (
      <li key={u.id} className="dir-meet">
        <div className="dir-meet-id">
          <div className="dir-meet-name">{u.name}{u.banned && <span className="ad-banned">Appeal</span>}</div>
          <div className="dir-meet-meta">{u.email}{u.unverified && ' (not confirmed)'}</div>
          <div className="dir-meet-meta">{[u.school, [u.city, u.state].filter(Boolean).join(', '), 'joined ' + day(u.createdAt)].filter(Boolean).join(' · ')}</div>
          {note}
          {why.length > 0 && <Why list={why} />}
          {theirs.length > 0 && <div className="dir-meet-meta">{plural(theirs.length, 'meet')}: {theirs.slice(0, 5).map((m, i) => <React.Fragment key={m.id}>{i > 0 && ', '}<a href={'live.html#meet=' + m.id}>{m.name}</a></React.Fragment>)}{theirs.length > 5 && ' and more'}</div>}
        </div>
        <div className="dir-meet-actions">{actions}</div>
      </li>
    );
  };
  return (
    <section className="dir-card" aria-labelledby="ad-review">
      <h2 className="dir-h" id="ad-review">Review ({appeals.length + data.review.length})</h2>
      <p className="dir-text">{appeals.length + data.review.length ? 'Appeals from banned accounts, and accounts with something odd that weren’t banned, such as ones with a school email. Those can use the site until you ban them.' : 'Nothing to review. Appeals and odd accounts show up here.'}</p>
      {auto > 0 && <p className="dir-text">{plural(auto, 'account')} banned automatically. <button type="button" className="link-btn" onClick={onShowBanned}>Show {auto === 1 ? 'it' : 'them'}</button></p>}
      <ul className="dir-meets">
        {appeals.map(u => card(u, u.why || [], <p className="ad-appeal">{u.appeal.text}</p>, <>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => run('/ban', { user: u.id, on: false }, u.name + ' can sign in again.')}>Unban<span className="sr-only"> {u.name}</span></button>
          <ConfirmButton className="btn btn-outline btn-sm" disabled={busy} armedLabel={'Tap again to turn down ' + u.name} onConfirm={() => run('/decline-appeal', { user: u.id }, u.name + ' stays banned.')}>Keep banned<span className="sr-only">: {u.name}</span></ConfirmButton>
        </>))}
        {data.review.map(({ id, why }) => card(owner[id], why.map(f => f.text), null, <>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => run('/reviewed', { user: id, keys: why.map(f => f.key) }, owner[id].name + ' won’t come up again unless something new looks wrong.')}>Looks fine<span className="sr-only">: {owner[id].name}</span></button>
          <ConfirmButton className="btn btn-outline btn-sm" disabled={busy} armedLabel={'Tap again to ban ' + owner[id].name} onConfirm={() => run('/ban', { user: id, on: true }, owner[id].name + ' is banned.')}>Ban<span className="sr-only"> {owner[id].name}</span></ConfirmButton>
        </>))}
      </ul>
    </section>
  );
}

function Trusted({ data, busy, run }) {
  const [domain, setDomain] = React.useState('');
  const add = async e => { e.preventDefault(); if (await run('/trusted', { domain, on: true }, 'Added.')) setDomain(''); };
  return (
    <section className="dir-card" aria-labelledby="ad-trusted">
      <h2 className="dir-h" id="ad-trusted">Trusted email domains</h2>
      <p className="dir-text">Directors with a school or district email are never banned automatically, only flagged. Addresses like .edu, k12.ca.us and fuhsd.org are recognized already. Add others here, such as a private school’s.</p>
      <form className="ad-trust" onSubmit={add}>
        <div className="form-field"><label htmlFor="ad-domain">Domain</label><input id="ad-domain" value={domain} placeholder="myschool.com" autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={e => setDomain(e.target.value)} /></div>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !domain.trim()}>Add</button>
      </form>
      <ul className="ad-domains">{data.trusted.map(d => <li key={d}>{d}<button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run('/trusted', { domain: d, on: false }, d + ' was removed.')}>Remove<span className="sr-only"> {d}</span></button></li>)}</ul>
    </section>
  );
}

// Hide one athlete's name, or shorten them all, on any meet.
function Names({ meet, onChange }) {
  const [state, setState] = React.useState(null);
  const [q, setQ] = React.useState('');
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { api('/meets/' + meet.id).then(setState, x => setErr(x.message)); }, [meet.id]);
  const op = async (name, args) => {
    setBusy(true); setErr('');
    try { setState(await api('/meets/' + meet.id + '/op', { id: 'admin-' + crypto.randomUUID(), op: { name, args } })); onChange(); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  if (!state) return <p className="ad-more" role="status">{err || 'Loading…'}</p>;
  const all = state.events.flatMap(e => e.flights.flatMap(f => f.athletes.map(a => ({ a, e, f })))), list = all.filter(x => !x.a.hidden && has(q, x.a.name, x.a.team, x.e.name));
  return (
    <div className="ad-more">
      <p className="dir-text">{state.meet.initials ? 'This meet shows initials only.' : 'Shortening names or hiding one erases the full name. It can’t be undone. Marks and places stay.'}</p>
      {!state.meet.initials && <div><ConfirmButton className="btn btn-outline btn-sm" disabled={busy} armedLabel="Tap again — full names are erased" onConfirm={() => op('useInitials', {})}>Show initials only</ConfirmButton></div>}
      <div className="form-field"><label htmlFor="ad-find">Find an athlete</label>
        <input id="ad-find" type="search" autoComplete="off" value={q} onChange={e => setQ(e.target.value)} placeholder="Name, school or event" /></div>
      <p className="dlg-err" role="alert">{err}</p>
      <ul className="ad-names">
        {list.slice(0, 50).map(({ a, e, f }) => (
          <li key={a.id}><span><strong>{a.name}</strong> {a.team} · {e.name}</span>
            <ConfirmButton className="roster-hide" disabled={busy} armedLabel="Tap again — name is erased" onConfirm={() => op('hideAthlete', { eid: e.id, fid: f.id, athleteId: a.id })}>Hide name<span className="sr-only"> {a.name}</span></ConfirmButton></li>
        ))}
      </ul>
      {list.length > 50 && <p className="dir-text">Showing 50 of {list.length}. Search to find the rest.</p>}
      {!list.length && <p className="dir-empty">{all.length ? 'No athletes match.' : 'No athletes yet.'}</p>}
    </div>
  );
}

function Give({ meet, users, busy, onGive }) {
  const [id, setId] = React.useState('');
  const to = users.find(u => u.id === id);
  return (
    <form className="ad-more" onSubmit={e => { e.preventDefault(); if (to) onGive(to); }}>
      <div className="form-field"><label htmlFor="ad-give">Give {meet.name} to</label>
        <select id="ad-give" value={id} onChange={e => setId(e.target.value)}>
          <option value="">Choose a director…</option>
          {users.slice().sort((a, b) => a.name.localeCompare(b.name)).map(u => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
        </select></div>
      <p className="dir-text">The current director loses access unless they use the code. You can give it back the same way.</p>
      <div><button type="submit" className="btn btn-primary btn-sm" disabled={!to || busy}>Give meet</button></div>
    </form>
  );
}

function AdminApp() {
  const user = useDirector();
  return (
    <div data-screen-label="Site admin">
      <header className="app-top">
        <div className="app-top-inner">
          <div className="app-top-bar">
            <a className="app-top-kicker ml-home" href="index.html">← Home</a>
            <div className="app-top-actions"><DirectorLink /><ThemeToggle /></div>
          </div>
          <h1 className="app-top-title">Site admin</h1>
        </div>
      </header>
      <main className="app-shell">
        {user && user.admin ? <Panel key={user.id} /> : <div className="empty-note">This page is only for site admins. {!user && <a href="director.html">Sign in</a>}</div>}
        <SiteFooter />
      </main>
    </div>
  );
}

boot().then(() => createRoot(document.getElementById('root')).render(<AdminApp />));
