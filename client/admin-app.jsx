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
  const users = data.users.filter(u => has(q, u.name, u.email, u.school, u.city, u.state, u.banned ? 'banned' : u.unverified ? 'not confirmed' : '')).sort((a, b) => waits(b) - waits(a));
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

      <section className="dir-card" aria-labelledby="ad-review">
        <h2 className="dir-h" id="ad-review">Review ({data.review.length})</h2>
        <p className="dir-text">{data.review.length ? 'These accounts look like they could be spam. The check can be wrong, and they can use the site until you ban them. Banning leaves their meets up, so delete those under Meets.' : 'Nothing to review. Accounts that look like spam show up here.'}</p>
        <ul className="dir-meets">
          {data.review.map(({ id, why }) => {
            const u = owner[id], theirs = data.meets.filter(m => m.ownerId === id);
            return (
              <li key={id} className="dir-meet">
                <div className="dir-meet-id">
                  <div className="dir-meet-name">{u.name}</div>
                  <div className="dir-meet-meta">{u.email}</div>
                  <div className="dir-meet-meta">{[u.school, [u.city, u.state].filter(Boolean).join(', '), 'joined ' + day(u.createdAt)].filter(Boolean).join(' · ')}</div>
                  <ul className="ad-why">{why.slice(0, 5).map(f => <li key={f.key}>{f.text}</li>)}{why.length > 5 && <li>And {why.length - 5} more.</li>}</ul>
                  {theirs.length > 0 && <div className="dir-meet-meta">{plural(theirs.length, 'meet')}: {theirs.slice(0, 5).map((m, i) => <React.Fragment key={m.id}>{i > 0 && ', '}<a href={'live.html#meet=' + m.id}>{m.name}</a></React.Fragment>)}{theirs.length > 5 && ' and more'}</div>}
                </div>
                <div className="dir-meet-actions">
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => run('/reviewed', { user: id, keys: why.map(f => f.key) }, u.name + ' won’t come up again unless something new looks wrong.')}>Looks fine<span className="sr-only">: {u.name}</span></button>
                  <ConfirmButton className="btn btn-outline btn-sm" disabled={busy} armedLabel={'Tap again to ban ' + u.name} onConfirm={() => run('/ban', { user: id, on: true }, u.name + ' is banned.')}>Ban<span className="sr-only"> {u.name}</span></ConfirmButton>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="dir-card" aria-labelledby="ad-users">
        <h2 className="dir-h" id="ad-users">Directors ({users.length})</h2>
        <p className="dir-text">A banned director is signed out and can’t sign in. Their meets stay public, but the meet codes change so nobody can score them. Unbanning brings everything back with the new codes. New directors can create meets as soon as they confirm their email. If someone’s email never arrives, you can let them in here.</p>
        <ul className="dir-meets">
          {users.map(u => (
            <li key={u.id} className="dir-meet">
              <div className="dir-meet-id">
                <div className="dir-meet-name">{u.name}{u.admin && <span className="dir-final">Admin</span>}{u.banned ? <span className="ad-banned">Banned {day(u.banned)}</span> : waits(u) > 0 && <span className="ad-wait">Email not confirmed</span>}</div>
                <div className="dir-meet-meta">{u.email}</div>
                <div className="dir-meet-meta">{[u.school, [u.city, u.state].filter(Boolean).join(', '), plural(u.meets, 'meet'), 'joined ' + day(u.createdAt)].filter(Boolean).join(' · ')}</div>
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
  ban: e => 'banned ' + e.user, unban: e => 'unbanned ' + e.user, approve: e => 'let in ' + e.user, reviewed: e => 'checked ' + e.user + ' and found it fine', 'reset-password': e => 'reset the password of ' + e.user,
  'give-meet': e => 'gave ' + e.meet + ' to ' + e.user, 'delete-meet': e => 'deleted the meet ' + e.meet,
  'hide-name': e => 'hid an athlete’s name in ' + e.meet, initials: e => 'switched ' + e.meet + ' to initials', backup: () => 'downloaded a backup',
};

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
