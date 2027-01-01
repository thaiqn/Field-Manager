// theme.js — light / dark mode for every page.
// Load in <head> (before the stylesheets apply) so the page never flashes the wrong theme.
// Follows the device setting until the viewer picks one; the choice is remembered per browser.
// Static pages: any <button data-theme-toggle> becomes a toggle. React pages use FEL.theme.
(function () {
  var KEY = 'fel-theme';
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function current() { return saved() || (mq && mq.matches ? 'dark' : 'light'); }

  var SUN = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>';
  var MOON = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg>';

  function paint(btn) {
    var dark = current() === 'dark';
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    btn.setAttribute('aria-label', dark ? 'Dark mode on. Switch to light mode' : 'Dark mode off. Switch to dark mode');
    btn.innerHTML = (dark ? SUN : MOON) + '<span>' + (dark ? 'Light' : 'Dark') + '</span>';
  }
  function apply() {
    var t = current();
    root.setAttribute('data-theme', t);
    root.style.colorScheme = t;
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) paint(btns[i]);
    try { window.dispatchEvent(new Event('fel-theme')); } catch (e) {}
  }
  function set(t) { try { localStorage.setItem(KEY, t); } catch (e) {} apply(); }

  apply();
  document.addEventListener('DOMContentLoaded', apply);
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-theme-toggle]');
    if (b) set(current() === 'dark' ? 'light' : 'dark');
  });
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
  if (mq) {
    var onSys = function () { if (!saved()) apply(); };
    if (mq.addEventListener) mq.addEventListener('change', onSys); else if (mq.addListener) mq.addListener(onSys);
  }

  window.FEL = window.FEL || {};
  window.FEL.theme = {
    get: current,
    set: set,
    toggle: function () { set(current() === 'dark' ? 'light' : 'dark'); },
    icons: { sun: SUN, moon: MOON },
  };
})();
