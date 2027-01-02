// captcha.js: the "I'm not a robot" check on sign-up. The visitor's browser has to find a secret number by trying
// many, which takes a person's device a moment and makes mass sign-ups slow. It runs on this site alone: no outside
// service, no tracking, no puzzles to see or hear.
import crypto from 'node:crypto';
import { OpError } from '../shared/ops.js';

export const MOST = 100000; // the number is somewhere below this
const MINUTES = 30;
const sha = t => crypto.createHash('sha256').update(t).digest('hex');

export class Captcha {
  constructor(sign) { this.sign = sign; this.used = new Map(); }
  challenge() {
    const salt = crypto.randomBytes(12).toString('hex') + '.' + (Date.now() + MINUTES * 60e3);
    const goal = sha(salt + '.' + crypto.randomInt(MOST));
    return { salt, goal, sig: this.sign('captcha:' + salt + ':' + goal), most: MOST };
  }
  // Takes each answer once. Returns a function that gives it back, for when the sign-up itself had a typo.
  take(answer) {
    const { salt, goal, sig, n } = answer || {}, again = new OpError('Tick “I’m not a robot” again.', 428);
    if (![salt, goal, sig].every(x => typeof x === 'string' && x.length < 200) || !Number.isInteger(n)) throw new OpError('Tick “I’m not a robot” first.', 428);
    const now = Date.now(), ends = Number(salt.split('.')[1]), real = Buffer.from(this.sign('captcha:' + salt + ':' + goal)), got = Buffer.from(sig);
    if (real.length !== got.length || !crypto.timingSafeEqual(real, got) || !(ends > now) || sha(salt + '.' + n) !== goal || this.used.has(salt)) throw again;
    for (const [k, t] of this.used) if (t < now) this.used.delete(k);
    this.used.set(salt, ends);
    return () => this.used.delete(salt);
  }
}
