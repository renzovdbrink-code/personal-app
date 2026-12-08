// UI helpers shared by the recipes and shopping list modules.
import { h, icons } from '../ui.js';

Object.assign(icons, {
  recipe: '<svg viewBox="0 0 24 24"><path d="M6 3v8a3 3 0 0 0 6 0V3M9 3v18M17 21V3c-2 1.5-3 4-3 7v3h3"/></svg>',
  cart: '<svg viewBox="0 0 24 24"><path d="M3 4h2l2.4 11h10.2L20 7H6.2"/><circle cx="9" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  grip: '<svg viewBox="0 0 24 24"><path d="M5 9h14M5 15h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
});

// Bottom sheet with a title bar and arbitrary content. Returns { close }.
export function panel(title, content, { onClose, action } = {}) {
  const close = () => { sheet.remove(); onClose && onClose(); };
  const sheet = h('div', { class: 'sheet-backdrop', onclick: e => { if (e.target === sheet) close(); } },
    h('div', { class: 'panel' },
      h('div', { class: 'panel-head' },
        h('button', { class: 'nav-btn', onclick: close }, 'Annuleer'),
        h('strong', {}, title),
        action ? h('button', { class: 'nav-btn bold', onclick: () => { if (action.run() !== false) close(); } }, action.label) : h('span')),
      h('div', { class: 'panel-body' }, content)));
  document.body.append(sheet);
  return { close };
}

// Small −  N  + control. onChange gets the new value.
export function stepper(value, onChange, { min = 1, max = 99, label = '' } = {}) {
  const out = h('span', { class: 'stepper-value' });
  const set = v => { value = Math.max(min, Math.min(max, v)); out.textContent = label ? `${value} ${label}` : value; };
  set(value);
  const btn = (name, d) => h('button', { class: 'stepper-btn', type: 'button', 'aria-label': name,
    onclick: () => { set(value + d); onChange(value); } }, h('span', { class: 'icon', html: icons[name] }));
  return h('div', { class: 'stepper' }, btn('minus', -1), out, btn('plus', 1));
}

export function toast(text, link) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast' }, text, link ? h('a', { href: link.href, onclick: () => el.remove() }, link.label) : null);
  document.body.append(el);
  setTimeout(() => el.remove(), 3500);
}
