// suggest.js: a list of suggestions under a text field, filtered as people type. Works with plain and React inputs.
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.'’]/g, '');
const MAX = 8, SHORT = 20; // an empty field lists its options only when there are few

export function rank(options, typed) {
  const q = plain(typed.trim());
  if (!q) return options.length <= SHORT ? options : [];
  const score = o => {
    const v = plain(o.value), all = v + ' ' + plain(o.note || '');
    return v.startsWith(q) ? 0 : all.includes(' ' + q) ? 1 : all.includes(q) ? 2 : 9;
  };
  return options.map(o => [score(o), o]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, MAX).map(x => x[1]);
}

// getOptions() returns or resolves to [{ value, note }]. onPick(value) runs after someone chooses one.
export function attachSuggest(input, getOptions, onPick) {
  const list = document.createElement('ul');
  list.className = 'ac-list'; list.id = input.id + '-options'; list.hidden = true;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Suggestions');
  for (const [k, v] of Object.entries({ role: 'combobox', autocomplete: 'off', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': list.id })) input.setAttribute(k, v);
  input.parentElement.classList.add('ac');
  input.parentElement.append(list);
  let shown = [], active = -1, turn = 0;

  const close = () => { turn++; list.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const mark = i => {
    active = i;
    [...list.children].forEach((li, n) => { li.classList.toggle('on', n === i); li.setAttribute('aria-selected', n === i); });
    if (i < 0) { input.removeAttribute('aria-activedescendant'); return; }
    input.setAttribute('aria-activedescendant', list.children[i].id);
    list.children[i].scrollIntoView({ block: 'nearest' });
  };
  const pick = value => {
    // React only notices a change made through the browser's own setter.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    close();
    if (onPick) onPick(value);
  };
  const open = async everything => {
    const mine = ++turn, options = await getOptions();
    if (mine !== turn || document.activeElement !== input) return;
    shown = rank(options, everything ? '' : input.value);
    if (!shown.length || (!everything && shown.length === 1 && shown[0].value === input.value)) { close(); return; }
    list.replaceChildren(...shown.map((o, i) => {
      const li = document.createElement('li'), name = document.createElement('span');
      li.id = list.id + '-' + i; li.className = 'ac-opt'; li.setAttribute('role', 'option');
      name.className = 'ac-name'; name.textContent = o.value; li.append(name);
      if (o.note) { const n = document.createElement('span'); n.className = 'ac-n'; n.textContent = o.note; li.append(' ', n); }
      li.addEventListener('mousedown', e => { e.preventDefault(); pick(o.value); });
      li.addEventListener('mousemove', () => { if (active !== i) mark(i); });
      return li;
    }));
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
    mark(-1);
  };
  const on = {
    input: () => open(),
    focus: () => { if (!input.value) open(); },
    blur: close,
    keydown: async e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (list.hidden) { await open(); if (list.hidden) await open(true); if (!list.hidden) mark(0); return; }
        const n = shown.length + 1, step = e.key === 'ArrowDown' ? 1 : -1;
        mark(((active + 1 + step + n) % n) - 1);
      } else if (e.key === 'Enter' && !list.hidden && active >= 0) { e.preventDefault(); pick(shown[active].value); }
      else if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); e.stopPropagation(); close(); }
    },
  };
  // `input` events made by pick() would reopen the list, so only real typing counts.
  const typed = e => { if (e.isTrusted) on.input(); };
  input.addEventListener('input', typed);
  ['focus', 'blur', 'keydown'].forEach(k => input.addEventListener(k, on[k]));
  return () => { input.removeEventListener('input', typed); ['focus', 'blur', 'keydown'].forEach(k => input.removeEventListener(k, on[k])); list.remove(); };
}
