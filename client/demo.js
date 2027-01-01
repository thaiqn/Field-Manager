// demo.js: the demo's start page.
import './home.js';
import { auth } from './auth.js';

const button = document.getElementById('demo-director'), err = document.getElementById('demo-err');
button.addEventListener('click', async () => {
  button.disabled = true; err.textContent = '';
  try {
    if (!auth.demoLogin()) await auth.load();
    const { email, password } = auth.demoLogin();
    await auth.signIn(email, password);
    location.href = 'director.html';
  } catch (e) { err.textContent = e.message; }
  button.disabled = false;
});
window.addEventListener('pageshow', () => { button.disabled = false; });
