// Sets a new random password for a director who forgot theirs.
// On Fly: fly ssh console -C "node /app/server/reset-password.js someone@example.com"
import crypto from 'node:crypto';
import { Storage } from './storage.js';
import { hashPassword } from './accounts.js';

const email = String(process.argv[2] || '').trim().toLowerCase();
const storage = new Storage(process.env.DATA_DIR || 'data');
if (!storage.users().some(u => u.email === email)) { console.error('No account uses that email.'); process.exit(1); }
const password = crypto.randomBytes(9).toString('base64url');
const secret = await hashPassword(password);
storage.saveUsers(storage.users().map(u => (u.email === email ? { ...u, ...secret } : u)));
console.log(`New password for ${email}: ${password}`);
