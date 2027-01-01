// codes.js: a meet's 6-letter officials code.
import crypto from 'node:crypto';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O: easier to read aloud

export function newMeetCode(used) {
  for (;;) {
    const c = Array.from({ length: 6 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
    if (!used.has(c)) return c;
  }
}
