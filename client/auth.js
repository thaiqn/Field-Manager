// auth.js: the signed-in meet director, if any. The sign-in itself is a cookie only the server can read.
import { api } from './api.js';

let me = { user: null, owned: [], demo: null, approval: false, mail: false };
const listeners = new Set();
const adopt = next => { me = next; listeners.forEach(fn => fn()); if (me.demo && me.demo.id) import('./demo-bar.js'); return me.user; };

export const shownName = user => user.displayName || user.name;
export const pictureOf = user => (user.picture ? 'api/picture?v=' + user.picture : null);

export const auth = {
  load: async () => adopt(await api('/me')),
  currentUser: () => me.user,
  owned: () => me.owned, // [{ id, code }]
  setOwned(id, code) { me = { ...me, owned: me.owned.filter(m => m.id !== id).concat(code ? { id, code } : []) }; listeners.forEach(fn => fn()); },
  demoLogin: () => me.demo,
  needsApproval: () => me.approval, // new directors wait for a site admin
  hasMail: () => me.mail,
  sendConfirm: async () => adopt(await api('/account/send-confirm', {})),
  confirm: async token => adopt(await api('/account/confirm', { token })),
  forgot: email => api('/password/forgot', { email }),
  resetPassword: async (token, password) => adopt(await api('/password/reset', { token, password })),
  waiting: () => me.waiting || 0, // for admins: how many directors are waiting
  changePassword: async (old, password) => adopt(await api('/account/password', { old, password })),
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  signUp: async p => adopt(await api('/signup', p)),
  signIn: async (email, password) => adopt(await api('/signin', { email, password })),
  signOut: async () => adopt(await api('/signout', {})),
  shareList: async on => adopt(await api('/my-list', { on })),
  deleteAccount: async (password, meets) => adopt(await api('/account/delete', { password, meets })),
  setPicture: async image => adopt(await api('/picture', { image })), // base64 JPEG, or null to remove it
  setGuide: async guide => adopt(await api('/guide', guide)), // { done, hidden }
  updateProfile: async p => adopt(await api('/profile', p)),
};
