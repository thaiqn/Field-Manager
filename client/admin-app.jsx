// admin-app.jsx — Site admin: ban or unban meet directors, and delete any meet.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api.js';
import { boot } from './store.js';
import { useDirector, ThemeToggle, DirectorLink, SiteFooter, ConfirmButton } from './shared-ui.jsx';

const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
const has = (q, ...parts) => q.toLowerCase().split(/\s+/).every(w => parts.join(' ').toLowerCase().includes(w));

function Panel() {
  const [data, setData] = React.useState(null); // { users, meets }
  const [q, setQ] = React.useState('');
  const [err, setErr] = React.useState('');
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { api('/admin').then(setData, x => setErr(x.message)); }, []);
  const run = async (path, body, said) => {
    setBusy(true); setErr(''); setMsg('');
    try { setData(await api('/admin' + path, body)); setMsg(said); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  if (!data) return <div className="empty-note" role="status">{err || 'Loading…'}</div>;
  const owner = Object.fromEntries(data.users.map(u => [u.id, u]));
  const users = data.users.filter(u => has(q, u.name, u.email, u.school, u.city, u.state, u.banned ? 'banned' : ''));
  const meets = data.meets.filter(m => { const u = owner[m.ownerId]; return has(q, m.name, m.venue, m.date, u ? u.name + ' ' + u.email + ' ' + u.school : ''); });
  return (
    <React.Fragment>
      <div className="form-field ad-search">
        <label htmlFor="ad-q">Search directors and meets</label>
        <input id="ad-q" type="search" value={q} autoComplete="off" placeholder="Name, email, school or meet" onChange={e => setQ(e.target.value)} />
      </div>
      <p className="ad-msg" role="status">{msg}</p>
      <p className="dlg-err" role="alert">{err}</p>

      <section className="dir-card" aria-labelledby="ad-users">
        <h2 className="dir-h" id="ad-users">Directors ({users.length})</h2>
        <p className="dir-text">A banned director is signed out and can’t sign in. Their meets stay public, but the meet codes change so nobody can score them. Unbanning brings everything back with the new codes.</p>
        <ul className="dir-meets">
          {users.map(u => (
            <li key={u.id} className="dir-meet">
              <div className="dir-meet-id">
                <div className="dir-meet-name">{u.name}{u.admin && <span className="dir-final">Admin</span>}{u.banned && <span className="ad-banned">Banned {day(u.banned)}</span>}</div>
                <div className="dir-meet-meta">{u.email}</div>
                <div className="dir-meet-meta">{[u.school, [u.city, u.state].filter(Boolean).join(', '), plural(u.meets, 'meet'), 'joined ' + day(u.createdAt)].filter(Boolean).join(' · ')}</div>
              </div>
              <div className="dir-meet-actions">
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
            <li key={m.id} className="dir-meet">
              <div className="dir-meet-id">
                <div className="dir-meet-name">{m.name}</div>
                <div className="dir-meet-meta">{[m.venue !== '—' && m.venue, m.date, plural(m.events, 'event'), plural(m.athletes, 'entry').replace('entrys', 'entries')].filter(Boolean).join(' · ')}</div>
                <div className="dir-meet-meta">{owner[m.ownerId] ? 'By ' + owner[m.ownerId].name + ' (' + owner[m.ownerId].email + ')' : 'No director'} · created {day(m.createdAt)}</div>
              </div>
              <div className="dir-meet-actions">
                <a className="btn btn-outline btn-sm" href={'live.html#meet=' + m.id}>View<span className="sr-only"> {m.name}</span></a>
                <ConfirmButton className="btn btn-outline btn-sm" disabled={busy} armedLabel={'Tap again to delete ' + m.name + ' for good'} onConfirm={() => run('/delete-meet', { meet: m.id }, m.name + ' was deleted.')}>Delete<span className="sr-only"> {m.name}</span></ConfirmButton>
              </div>
            </li>
          ))}
        </ul>
        {!meets.length && <p className="dir-empty">No meets match.</p>}
      </section>
    </React.Fragment>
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
