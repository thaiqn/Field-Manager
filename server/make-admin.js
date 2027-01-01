// Makes an existing account a site admin, who can ban directors and delete any meet.
// Needs server access on purpose: nobody can become an admin through the website, or by signing up with an email.
// On Fly: fly ssh console -C "node /app/server/make-admin.js someone@example.com"
// To take it away, add "remove" after the email. Works right away, without a restart.
import { Storage } from './storage.js';

const email = String(process.argv[2] || '').trim().toLowerCase(), admin = process.argv[3] !== 'remove';
const storage = new Storage(process.env.DATA_DIR || 'data');
const user = storage.users().find(u => u.email === email);
if (!user) { console.error('No account uses that email. Create one on the site first.'); process.exit(1); }
if (user.banned && admin) { console.error('That account is banned. Unban it first.'); process.exit(1); }
storage.saveUsers(storage.users().map(u => (u.id === user.id ? { ...u, admin, pending: undefined, unverified: undefined } : u)));
console.log(`${user.name} (${email}) is ${admin ? 'now' : 'no longer'} a site admin. The account was created ${new Date(user.createdAt).toISOString().slice(0, 10)}.`);
