// Puts back meets from a file made with "Download backup" on the Site admin page.
// Only adds meets that are missing. A meet that is still on the site is never changed.
// Upload the file with "fly ssh sftp shell", then "put backup.json /app/data/backup.json", then:
//   fly ssh console -C "node /app/server/restore-backup.js /app/data/backup.json"
//   fly apps restart field-manager-nocyna
// Delete the uploaded file afterwards: it holds meet codes and athletes' names.
import fs from 'node:fs';
import { Storage } from './storage.js';
import { newMeetCode } from './codes.js';

const file = process.argv[2];
if (!file) { console.error('Name the backup file to restore.'); process.exit(1); }
const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
if (backup.app !== 'field-events-live' || backup.version !== 1 || !Array.isArray(backup.meets)) { console.error('That is not a Field Events Live backup.'); process.exit(1); }
const good = r => r && r.state && r.state.meet && /^(demo|[a-z0-9]+-[\w-]{1,60}|[a-z0-9]{1,60})$/.test(r.state.meet.id) && typeof r.state.meet.name === 'string' && Array.isArray(r.state.events);
if (!backup.meets.every(good)) { console.error('The backup file is damaged, so nothing was restored.'); process.exit(1); }

const storage = new Storage(process.env.DATA_DIR || 'data');
const here = storage.loadMeets(), codes = new Set([...here.values()].map(r => r.code)), people = new Set(storage.users().map(u => u.id));
let added = 0;
for (const r of backup.meets) {
  const { id, name } = r.state.meet;
  if (here.has(id)) { console.log('Already on the site: ' + name); continue; }
  const code = /^[A-Z]{6}$/.test(r.code) && !codes.has(r.code) ? r.code : newMeetCode(codes);
  codes.add(code); here.set(id, r);
  const ownerId = people.has(r.ownerId) ? r.ownerId : null;
  storage.saveMeet({ code, ownerId, createdAt: Number(r.createdAt) || Date.now(), state: r.state, done: [] });
  console.log('Restored: ' + name + (ownerId ? '' : ' (no director: give it to one on the Site admin page)'));
  added++;
}
console.log(`${added} restored. ${added ? 'Restart the app to finish.' : 'Nothing was missing.'}`);
