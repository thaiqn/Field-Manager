// mail.js: the two emails this app sends, through Resend. Without RESEND_API_KEY it sends nothing and the features that need email stay off.
import crypto from 'node:crypto';
import { Resend } from 'resend';

const FROM = process.env.MAIL_FROM || 'Field Events Live <noreply@updates.milpitasxctf.com>';
// Links always use this address, never the one a request claims to come from.
const SITE = (process.env.SITE_URL || 'https://live.milpitasxctf.com').replace(/\/$/, '');
const wait = ms => new Promise(r => setTimeout(r, ms));

const page = ({ intro, button, link, after }) => `<!DOCTYPE html><html lang="en"><body style="margin:0;padding:24px;background:#f5f5f5;font:16px/1.5 Arial,sans-serif;color:#181818"><div style="max-width:480px;margin:0 auto;padding:32px;background:#ffffff;border-radius:8px"><p style="margin:0 0 20px;font-weight:bold">Field Events Live</p><p style="margin:0 0 24px">${intro}</p><p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;padding:14px 22px;background:#181818;color:#ffffff;text-decoration:none;border-radius:4px;font-weight:bold">${button}</a></p><p style="margin:0 0 16px;font-size:14px">${after}</p><p style="margin:0;font-size:13px;color:#555555;word-break:break-all">If the button doesn’t work, copy this link: ${link}</p></div></body></html>`;
// No names in these: anyone can type a name and someone else's address into the sign-up form.
const EMAILS = {
  confirm: token => ({
    subject: 'Confirm your email for Field Events Live', link: `${SITE}/director.html#confirm=${token}`, button: 'Confirm email',
    intro: 'Confirm this address to finish your meet director account.', after: 'The link works for 3 days. If you didn’t create an account, ignore this email.',
  }),
  reset: token => ({
    subject: 'Reset your Field Events Live password', link: `${SITE}/director.html#reset=${token}`, button: 'Choose a new password',
    intro: 'Someone asked to reset the password for this account.', after: 'The link works once, for 1 hour. If you didn’t ask for it, ignore this email and your password stays the same.',
  }),
};

export class Mailer {
  constructor(key = process.env.RESEND_API_KEY) { this.resend = key ? new Resend(key) : null; }
  get on() { return !!this.resend; }
  // True once Resend has accepted the email. Logs never include the address or the link.
  async send(kind, user, token) {
    const m = EMAILS[kind](token), idempotencyKey = `${kind}/${user.id}/${crypto.randomUUID()}`; // the same for every retry, so one email goes out
    const email = { from: FROM, to: [user.email], subject: m.subject, html: page(m), text: `${m.intro}\n\n${m.link}\n\n${m.after}` };
    for (let i = 0; ; i++) {
      let r;
      try { r = await this.resend.emails.send(email, { idempotencyKey }); } catch { r = { error: { name: 'network', statusCode: null } }; }
      if (!r.error) { console.log(`Email sent: ${kind} ${r.data.id}`); return true; }
      const s = r.error.statusCode, again = !s || s === 429 || s >= 500 || r.error.name === 'concurrent_idempotent_requests';
      if (!again || i >= 2) { console.error(`Email not sent: ${kind} ${r.error.name} ${s || ''}`); return false; }
      const after = Number(r.headers && r.headers['retry-after']);
      await wait(after > 0 && after <= 10 ? after * 1000 : 500 * 2 ** i);
    }
  }
}
