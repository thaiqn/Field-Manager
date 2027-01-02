// auth.js: the signed-in meet director, if any. The sign-in itself is a cookie only the server can read.
import { api } from './api.js';

let me = { user: null, owned: [], demo: null, mail: false };
const listeners = new Set();
const adopt = next => { me = next; listeners.forEach(fn => fn()); if (me.demo && me.demo.id) import('./demo-bar.js'); return me.user; };

// A banned account gets a page of its own instead of an error.
const orBanned = p => p.catch(x => { if (!x.banned) throw x; return { ...me, user: null, owned: [], banned: x.banned }; });

export const limitText = l => `You’ve created ${l.perDay} meets today, which is the most in one day. You can create more after midnight Pacific time. Your other meets work as usual. Reaching the limit ${l.days} days in a row turns the account off, unless it uses a school or district email.`;
export const shownName = user => user.displayName || user.name;
export const pictureOf = user => (user.picture ? 'api/picture?v=' + user.picture : null);

export const auth = {
  load: async () => adopt(await api('/me')),
  currentUser: () => me.user,
  owned: () => me.owned, // [{ id, code }]
  setOwned(id, code) { me = { ...me, owned: me.owned.filter(m => m.id !== id).concat(code ? { id, code } : []) }; listeners.forEach(fn => fn()); },
  meetLimit: () => me.limit || null, // { left, perDay, days }: how many new meets are left today. null on the demo
  setMeetsLeft(left) { if (me.limit && left != null) adopt({ ...me, limit: { ...me.limit, left } }); },
  banned: () => me.banned || null, // { auto, appeal: 'open' | 'sent' | 'declined' }
  appeal: async text => adopt(await api('/appeal', { text })),
  demoLogin: () => me.demo,
  hasMail: () => me.mail,
  sendConfirm: async () => adopt(await api('/account/send-confirm', {})),
  confirm: async token => adopt(await api('/account/confirm', { token })),
  forgot: email => api('/password/forgot', { email }),
  resetPassword: async (token, password) => adopt(await api('/password/reset', { token, password })),
  toReview: () => me.review || 0, // for admins: how many accounts look like spam
  changePassword: async (old, password) => adopt(await api('/account/password', { old, password })),
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  signUp: async p => adopt(await orBanned(api('/signup', p))),
  signIn: async (email, password) => adopt(await orBanned(api('/signin', { email, password }))),
  signOut: async () => adopt(await api('/signout', {})),
  shareList: async on => adopt(await api('/my-list', { on })),
  deleteAccount: async (password, meets) => adopt(await api('/account/delete', { password, meets })),
  setPicture: async image => adopt(await api('/picture', { image })), // base64 JPEG, or null to remove it
  setGuide: async guide => adopt(await api('/guide', guide)), // { done, hidden }
  // The director's team roster: [{ id, name, gender, level, events, bib }]
  roster: async () => (await api('/roster')).athletes,
  changeRoster: async (how, body) => (await api('/roster/' + how, body)).athletes, // 'add', 'edit' or 'remove'
  updateProfile: async p => adopt(await orBanned(api('/profile', p))),
};
