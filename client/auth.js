// auth.js: the signed-in meet director, if any. The sign-in itself is a cookie only the server can read.
import { api } from './api.js';

let me = { user: null, owned: [], demo: null };
const listeners = new Set();
const adopt = next => { me = next; listeners.forEach(fn => fn()); return me.user; };

export const auth = {
  load: async () => adopt(await api('/me')),
  currentUser: () => me.user,
  owned: () => me.owned, // [{ id, code }]
  setOwned(id, code) { me = { ...me, owned: me.owned.filter(m => m.id !== id).concat(code ? { id, code } : []) }; listeners.forEach(fn => fn()); },
  demoLogin: () => me.demo,
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  signUp: async p => adopt(await api('/signup', p)),
  signIn: async (email, password) => adopt(await api('/signin', { email, password })),
  signOut: async () => adopt(await api('/signout', {})),
  shareList: async on => adopt(await api('/my-list', { on })),
  deleteAccount: async (password, meets) => adopt(await api('/account/delete', { password, meets })),
  updateProfile: async p => adopt(await api('/profile', p)),
};
