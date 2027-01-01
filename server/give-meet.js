// Gives a meet to a director account, for example after its director deleted theirs.
// Do this while nobody is scoring, then restart so the running server reads the change:
//   fly ssh console -C "node /app/server/give-meet.js m-123 someone@example.com"
//   fly apps restart field-manager-nocyna
import { Storage } from './storage.js';

const [id, email] = [process.argv[2], String(process.argv[3] || '').trim().toLowerCase()];
const storage = new Storage(process.env.DATA_DIR || 'data');
const rec = storage.loadMeets().get(id), user = storage.users().find(u => u.email === email);
if (!rec || !user) { console.error(!rec ? 'No meet has that id. It is the part after #meet= in its address.' : 'No account uses that email.'); process.exit(1); }
storage.saveMeet({ ...rec, ownerId: user.id });
console.log(`${rec.state.meet.name} now belongs to ${email}. Restart the app to finish.`);
