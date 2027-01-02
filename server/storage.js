// storage.js: keeps each meet, the accounts and the signing key in files that are always complete on disk.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Fly's root disk is wiped on restart. Stop rather than quietly lose a meet's results.
function assertDurable(dir) {
  if (!process.env.FLY_APP_NAME) return;
  fs.mkdirSync(dir, { recursive: true });
  if (fs.statSync(dir).dev === fs.statSync('/').dev) {
    throw new Error(`${dir} is not on a Fly volume, so results would be lost. Check [mounts] in fly.toml.`);
  }
}

export function writeDurable(file, data) {
  const tmp = file + '.tmp';
  const fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
  const d = fs.openSync(path.dirname(file), 'r');
  try { fs.fsyncSync(d); } finally { fs.closeSync(d); }
}

export class Storage {
  constructor(dir, { temporary = false } = {}) { // temporary: the demo, where losing everything is the point
    if (!temporary) assertDurable(dir);
    this.meets = path.join(dir, 'meets');
    this.usersFile = path.join(dir, 'users.json');
    this.logFile = path.join(dir, 'admin-log.json');
    this.trustedFile = path.join(dir, 'trusted-domains.json');
    this.pictures = path.join(dir, 'pictures');
    this.rosters = path.join(dir, 'rosters');
    fs.mkdirSync(this.meets, { recursive: true });
    fs.mkdirSync(this.pictures, { recursive: true });
    fs.mkdirSync(this.rosters, { recursive: true });
    // Earlier versions kept a copy of deleted meets. Deleted now means erased, as the privacy policy says.
    fs.rmSync(path.join(dir, 'deleted'), { recursive: true, force: true });
    const keyFile = path.join(dir, 'secret');
    if (!fs.existsSync(keyFile)) writeDurable(keyFile, crypto.randomBytes(32).toString('hex'));
    this.secret = fs.readFileSync(keyFile, 'utf8').trim();
    if (!/^[0-9a-f]{64}$/.test(this.secret)) throw new Error('The signing key file is damaged: ' + keyFile);
  }
  // Each record: { code, ownerId, createdAt, state, done: [recent change ids] }
  // A damaged file throws here on purpose: starting without it would hide a meet.
  loadMeets() {
    const all = new Map();
    for (const f of fs.readdirSync(this.meets).filter(x => x.endsWith('.json'))) {
      const rec = JSON.parse(fs.readFileSync(path.join(this.meets, f), 'utf8'));
      all.set(rec.state.meet.id, rec);
    }
    return all;
  }
  saveMeet(rec) { writeDurable(path.join(this.meets, rec.state.meet.id + '.json'), JSON.stringify(rec)); }
  deleteMeet(id) { fs.unlinkSync(path.join(this.meets, id + '.json')); }

  // Read when needed, so reset-password.js takes effect without a restart.
  users() {
    if (!fs.existsSync(this.usersFile)) return [];
    const { mtimeMs, ino } = fs.statSync(this.usersFile), version = ino + ':' + mtimeMs; // two saves can share a time
    if (version !== this.usersVersion) { this.usersCache = JSON.parse(fs.readFileSync(this.usersFile, 'utf8')); this.usersVersion = version; }
    return this.usersCache;
  }
  saveUsers(list) { writeDurable(this.usersFile, JSON.stringify(list)); this.usersVersion = null; }

  // One small JPEG per director who added a picture.
  pictureFile(userId) { return path.join(this.pictures, userId + '.jpg'); }
  savePicture(userId, data) { writeDurable(this.pictureFile(userId), data); }
  deletePicture(userId) { fs.rmSync(this.pictureFile(userId), { force: true }); }

  // One file per director who built a team roster: [{ id, name, gender, level, events, bib }]
  rosterFile(userId) { return path.join(this.rosters, userId + '.json'); }
  roster(userId) { const f = this.rosterFile(userId); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []; }
  saveRoster(userId, list) { if (list.length) writeDurable(this.rosterFile(userId), JSON.stringify(list)); else this.deleteRoster(userId); }
  deleteRoster(userId) { fs.rmSync(this.rosterFile(userId), { force: true }); }

  // Email domains site admins trust, besides the ones spam-check.js knows.
  trusted() { return fs.existsSync(this.trustedFile) ? JSON.parse(fs.readFileSync(this.trustedFile, 'utf8')) : []; }
  saveTrusted(list) { writeDurable(this.trustedFile, JSON.stringify(list)); }

  // What site admins did, newest first: { ts, by, what, user?, meet?: { id, name } }. People are kept as ids only.
  log() { return fs.existsSync(this.logFile) ? JSON.parse(fs.readFileSync(this.logFile, 'utf8')) : []; }
  addLog(entry) { writeDurable(this.logFile, JSON.stringify([{ ts: Date.now(), ...entry }, ...this.log()].slice(0, 500))); }
}
