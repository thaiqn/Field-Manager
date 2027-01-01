// home.js: fills each [data-director-slot] with the signed-in director's link (or a sign-in link).
import { auth } from './auth.js';

const ICON = '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';
function draw() {
  const user = auth.currentUser();
  document.querySelectorAll('[data-director-slot]').forEach(slot => {
    slot.textContent = '';
    const a = document.createElement('a');
    a.href = 'director.html';
    if (user) {
      a.className = 'btn-director'; a.innerHTML = ICON + '<span>Director</span>';
      a.setAttribute('aria-label', 'Director panel, signed in as ' + user.name);
    } else if (slot.dataset.directorSlot === 'signin') { a.className = 'hero-director'; a.textContent = 'Meet director sign in'; } else return;
    slot.appendChild(a);
  });
}
draw();
auth.subscribe(draw);
const load = () => auth.load().catch(() => setTimeout(load, 3000)); // keeps trying while there is no connection
load();
