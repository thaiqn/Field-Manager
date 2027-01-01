// home.js: fills each [data-director-slot] with the signed-in director's link (or a sign-in link).
import { auth, shownName, pictureOf } from './auth.js';

function draw() {
  const user = auth.currentUser();
  document.querySelectorAll('[data-director-slot]').forEach(slot => {
    slot.textContent = '';
    const a = document.createElement('a');
    a.href = 'director.html';
    if (user) {
      a.className = 'btn-director';
      const face = document.createElement(user.picture ? 'img' : 'span'), name = document.createElement('span');
      face.className = 'face'; name.className = 'who'; name.textContent = shownName(user);
      if (user.picture) { face.src = pictureOf(user); face.alt = ''; } else { face.textContent = shownName(user)[0].toUpperCase(); face.setAttribute('aria-hidden', 'true'); }
      a.append(face, name);
      a.setAttribute('aria-label', 'Director panel, signed in as ' + shownName(user));
    } else if (slot.dataset.directorSlot === 'signin') { a.className = 'hero-director'; a.textContent = 'Director login'; } else return;
    slot.appendChild(a);
  });
}
draw();
auth.subscribe(draw);
const load = () => auth.load().catch(() => setTimeout(load, 3000)); // keeps trying while there is no connection
load();
