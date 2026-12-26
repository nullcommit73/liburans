// Small DOM helpers. User text always goes through text nodes, never innerHTML.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    // Set through the CSSOM: the page's CSP blocks style attributes.
    else if (key === 'style') for (const [k, v] of Object.entries(value)) el.style.setProperty(k, v);
    else if (['value', 'checked', 'disabled', 'selected', 'hidden'].includes(key)) continue;
    else el.setAttribute(key, value === true ? '' : value);
  }
  append(el, children);
  // Set after children so that <select> finds its option.
  for (const key of ['value', 'checked', 'disabled', 'selected', 'hidden']) {
    if (props && props[key] != null) el[key] = props[key];
  }
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function fill(el, ...children) {
  el.replaceChildren();
  return append(el, children);
}

export function toast(message, action) {
  const box = document.getElementById('toasts');
  const item = h('div', { class: 'toast' }, h('span', {}, message));
  const close = () => item.remove();
  if (action) item.append(h('button', { type: 'button', class: 'btn small', onclick: () => { close(); action.run(); } }, action.label));
  box.append(item);
  setTimeout(close, action ? 9000 : 4500);
}

// Resolves with the chosen value, or null when dismissed.
export function ask(title, body, choices) {
  return new Promise((resolve) => {
    let result = null;
    const dialog = h('dialog', { class: 'dialog' },
      h('h2', {}, title),
      body && h('p', {}, body),
      h('div', { class: 'row end' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => dialog.close() }, 'Batal'),
        choices.map((c) => h('button', {
          type: 'button', class: `btn ${c.kind || ''}`, onclick: () => { result = c.value; dialog.close(); }
        }, c.label))));
    closeOnBackdrop(dialog);
    dialog.addEventListener('close', () => { dialog.remove(); resolve(result); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export function closeOnBackdrop(dialog) {
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
}

export function field(label, control, { hint, error, id } = {}) {
  control.id = id || control.id || `f-${Math.random().toString(36).slice(2, 8)}`;
  return h('div', { class: 'field', 'data-field': id },
    h('label', { for: control.id }, label),
    control,
    hint && h('p', { class: 'hint' }, hint),
    h('p', { class: 'error', role: 'alert' }, error || ''));
}

export function showErrors(form, errors) {
  for (const box of form.querySelectorAll('[data-field]')) {
    box.querySelector('.error').textContent = errors[box.dataset.field] || '';
  }
  const first = Object.keys(errors).map((k) => form.querySelector(`[data-field="${k}"]`)).find(Boolean);
  if (first) {
    first.scrollIntoView({ block: 'center' });
    first.querySelector('input,select,textarea,button')?.focus({ preventScroll: true });
  }
}

export function download(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
