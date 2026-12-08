// Notes module: iPhone Notes style notes that mix text and checklists.
//
// A note is a list of blocks:
//   { id, type: 'text', text }          free text (may span several lines)
//   { id, type: 'check', text, done }   one checklist item
// The first line of the note is its title, like in Apple Notes.

import { collection, uid } from '../store.js';
import { h, icon, actionSheet, formatDate } from '../ui.js';

const notes = collection('notes');

const textBlock = (text = '') => ({ id: uid(), type: 'text', text });
const checkBlock = (text = '', done = false) => ({ id: uid(), type: 'check', text, done });

const plain = note => note.blocks.map(b => b.text).join('\n');
const isEmpty = note => !plain(note).trim();

function titleAndPreview(note) {
  const lines = plain(note).split('\n').map(s => s.trim()).filter(Boolean);
  return { title: lines[0] || 'Nieuwe notitie', preview: lines.slice(1).join(' ') || 'Geen extra tekst' };
}

function checklistStats(note) {
  const checks = note.blocks.filter(b => b.type === 'check' && b.text.trim());
  return checks.length ? `${checks.filter(b => b.done).length}/${checks.length}` : '';
}

function newNote() {
  const note = { id: uid(), blocks: [textBlock()], pinned: false, created: Date.now(), updated: Date.now() };
  notes.put(note);
  // Navigate synchronously so iOS opens the keyboard (focus must happen inside the tap).
  history.pushState(null, '', `#/notes/${note.id}?new`);
  window.dispatchEvent(new Event('app:route'));
}

// ---------- List view ----------

function renderList(view) {
  let query = '';
  const list = h('div', { class: 'list-wrap' });

  // Clean up notes that were opened and left empty.
  notes.all().filter(isEmpty).forEach(n => notes.remove(n.id));

  const draw = () => {
    const q = query.toLowerCase();
    const all = notes.all()
      .filter(n => !q || plain(n).toLowerCase().includes(q))
      .sort((a, b) => b.updated - a.updated);
    const pinned = all.filter(n => n.pinned), rest = all.filter(n => !n.pinned);

    const section = (title, items) => items.length ? [
      title ? h('h2', { class: 'section-title' }, title) : null,
      h('div', { class: 'group' }, items.map(row)),
    ] : [];

    list.replaceChildren(
      ...section(pinned.length ? 'Vastgezet' : null, pinned),
      ...section(pinned.length && rest.length ? 'Notities' : null, rest),
      all.length ? '' : h('p', { class: 'empty' }, q ? 'Geen resultaten' : 'Nog geen notities. Tik op het potlood om er een te schrijven.'),
    );
    count.textContent = all.length === 1 ? '1 notitie' : `${all.length} notities`;
  };

  const row = note => {
    const { title, preview } = titleAndPreview(note);
    const stats = checklistStats(note);
    return h('a', { class: 'row', href: `#/notes/${note.id}` },
      h('div', { class: 'row-title' }, note.pinned ? icon('pin') : null, title),
      h('div', { class: 'row-sub' },
        h('span', { class: 'row-date' }, formatDate(note.updated)),
        stats ? h('span', { class: 'row-badge' }, stats) : null,
        h('span', { class: 'row-preview' }, preview)));
  };

  const count = h('span', { class: 'toolbar-label' });

  view.append(
    h('header', { class: 'nav' },
      h('span'),
      h('a', { class: 'nav-btn icon-only', href: '#/settings', 'aria-label': 'Instellingen' }, icon('gear'))),
    h('div', { class: 'page' },
      h('h1', { class: 'large-title' }, 'Notities'),
      h('label', { class: 'search' }, icon('search'),
        h('input', { type: 'search', placeholder: 'Zoek', oninput: e => { query = e.target.value; draw(); } })),
      list),
    h('footer', { class: 'toolbar' },
      h('span'), count,
      h('button', { class: 'nav-btn icon-only', 'aria-label': 'Nieuwe notitie', onclick: newNote }, icon('compose'))),
  );
  draw();
}

// ---------- Editor ----------

function renderEditor(view, id, isNew) {
  let note = notes.get(id);
  if (!note) { location.replace('#/notes'); return; }

  let saveTimer = null;
  const save = () => {
    clearTimeout(saveTimer); saveTimer = null;
    note.updated = Date.now();
    notes.put(note);
  };
  const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); };
  const flush = () => { if (saveTimer) save(); };
  window.addEventListener('app:flush', flush);

  const body = h('div', { class: 'editor' });
  const dateLine = h('div', { class: 'editor-date' });
  let focusedId = null;

  const autosize = ta => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };

  const focusBlock = (blockId, caret = 'end') => {
    const ta = body.querySelector(`[data-id="${blockId}"] textarea`);
    if (!ta) return;
    ta.focus();
    const pos = caret === 'end' ? ta.value.length : caret;
    ta.setSelectionRange(pos, pos);
  };

  const draw = () => {
    dateLine.textContent = new Date(note.updated).toLocaleString('nl-NL', { dateStyle: 'long', timeStyle: 'short' });
    body.replaceChildren(...note.blocks.map((b, i) => blockEl(b, i)));
    body.querySelectorAll('textarea').forEach(autosize);
  };

  const blockEl = (b, index) => {
    const ta = h('textarea', {
      rows: 1,
      class: index === 0 ? 'first' : null,
      placeholder: index === 0 && note.blocks.length === 1 ? 'Begin met typen…' : null,
    });
    ta.value = b.text;
    ta.addEventListener('input', () => { b.text = ta.value; autosize(ta); scheduleSave(); });
    ta.addEventListener('focus', () => { focusedId = b.id; });
    ta.addEventListener('keydown', e => onKey(e, b, ta));

    const box = b.type === 'check'
      ? h('button', {
          class: 'check' + (b.done ? ' done' : ''), 'aria-label': b.done ? 'Vink uit' : 'Vink aan',
          onpointerdown: e => e.preventDefault(), // keep keyboard open
          onclick: () => { b.done = !b.done; save(); draw(); },
        })
      : null;

    return h('div', { class: `block is-${b.type}` + (b.done ? ' is-done' : ''), 'data-id': b.id }, box, ta);
  };

  const onKey = (e, b, ta) => {
    const i = note.blocks.indexOf(b);
    const atStart = ta.selectionStart === 0 && ta.selectionEnd === 0;

    if (e.key === 'Enter' && i === 0 && b.type === 'text') {  // title line: continue on a new line below
      e.preventDefault();
      const rest = b.text.slice(ta.selectionEnd);
      b.text = b.text.slice(0, ta.selectionStart);
      const next = textBlock(rest);
      note.blocks.splice(1, 0, next);
      save(); draw(); focusBlock(next.id, 0);
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey && b.type === 'check') {
      e.preventDefault();
      if (!b.text.trim()) {               // Enter on an empty item ends the checklist
        b.type = 'text'; delete b.done;
        save(); draw(); focusBlock(b.id);
        return;
      }
      const after = b.text.slice(ta.selectionEnd);
      b.text = b.text.slice(0, ta.selectionStart);
      const next = checkBlock(after);
      note.blocks.splice(i + 1, 0, next);
      save(); draw(); focusBlock(next.id, 0);
      return;
    }

    if (e.key === 'Backspace' && atStart) {
      if (b.type === 'check') {            // first backspace turns the item back into text
        e.preventDefault();
        b.type = 'text'; delete b.done;
        save(); draw(); focusBlock(b.id, 0);
      } else if (i > 0) {                  // merge into the block above
        e.preventDefault();
        const prev = note.blocks[i - 1];
        const joinAt = prev.text.length;
        prev.text += b.text;
        note.blocks.splice(i, 1);
        save(); draw(); focusBlock(prev.id, joinAt);
      }
    }
  };

  // Checklist button: turn the current line into a checklist item (or back into text).
  const toggleChecklist = () => {
    let b = note.blocks.find(x => x.id === focusedId) || note.blocks[note.blocks.length - 1];
    const ta = body.querySelector(`[data-id="${b.id}"] textarea`);
    const i = note.blocks.indexOf(b);

    if (b.type === 'check') {
      b.type = 'text'; delete b.done;
      save(); draw(); focusBlock(b.id);
      return;
    }
    // Split the text block around the line the cursor is on.
    const caret = ta && document.activeElement === ta ? ta.selectionStart : b.text.length;
    const lineStart = b.text.lastIndexOf('\n', caret - 1) + 1;
    let lineEnd = b.text.indexOf('\n', caret); if (lineEnd < 0) lineEnd = b.text.length;
    const before = b.text.slice(0, Math.max(0, lineStart - 1));
    const line = b.text.slice(lineStart, lineEnd);
    const after = b.text.slice(lineEnd + 1);

    const parts = [];
    const hasBefore = lineStart > 0;
    if (hasBefore) parts.push(textBlock(before));
    const item = checkBlock(line);
    parts.push(item);
    if (lineEnd < b.text.length) parts.push(textBlock(after));
    note.blocks.splice(i, 1, ...parts);
    save(); draw(); focusBlock(item.id);
  };

  // Tap below the last line: continue typing at the end.
  const onBodyTap = e => {
    if (e.target !== body) return;
    const last = note.blocks[note.blocks.length - 1];
    if (last.type === 'check' && last.text) {
      const t = textBlock(); note.blocks.push(t); draw(); focusBlock(t.id);
    } else focusBlock(last.id);
  };
  body.addEventListener('click', onBodyTap);

  const menu = () => actionSheet([
    { label: note.pinned ? 'Maak los' : 'Zet vast', action: () => { note.pinned = !note.pinned; save(); } },
    { label: 'Alle vinkjes weghalen', action: () => { note.blocks.forEach(b => { if (b.type === 'check') b.done = false; }); save(); draw(); } },
    { label: 'Afgevinkt naar onderen', action: () => {
        const unchecked = note.blocks.filter(b => !(b.type === 'check' && b.done));
        note.blocks = [...unchecked, ...note.blocks.filter(b => b.type === 'check' && b.done)];
        save(); draw(); } },
    { label: 'Verwijder afgevinkte items', action: () => {
        note.blocks = note.blocks.filter(b => !(b.type === 'check' && b.done));
        if (!note.blocks.length) note.blocks.push(textBlock());
        save(); draw(); } },
    navigator.share && { label: 'Deel', action: () => navigator.share({ text: shareText(note) }).catch(() => {}) },
    { label: 'Verwijder notitie', danger: true, action: () => { notes.remove(note.id); note = null; location.hash = '#/notes'; } },
  ].filter(Boolean));

  view.append(
    h('header', { class: 'nav' },
      h('a', { class: 'nav-btn', href: '#/notes' }, icon('back'), 'Notities'),
      h('button', { class: 'nav-btn icon-only', 'aria-label': 'Meer', onclick: menu }, icon('more'))),
    h('div', { class: 'page editor-page' }, dateLine, body),
    h('footer', { class: 'toolbar' },
      h('button', {
        class: 'nav-btn icon-only', 'aria-label': 'Lijstje',
        onpointerdown: e => e.preventDefault(), onclick: toggleChecklist,
      }, icon('checklist')),
      h('span'),
      h('button', { class: 'nav-btn icon-only', 'aria-label': 'Nieuwe notitie', onclick: () => { flush(); newNote(); } }, icon('compose'))),
  );
  draw();
  if (isNew) focusBlock(note.blocks[0].id);

  return () => {
    window.removeEventListener('app:flush', flush);
    if (note) flush();
  };
}

function shareText(note) {
  return note.blocks.map(b => b.type === 'check' ? `${b.done ? '☑' : '☐'} ${b.text}` : b.text).join('\n');
}

export default {
  id: 'notes',
  title: 'Notities',
  icon: 'note',
  render(view, params) {
    if (params[0]) {
      const [id, flag] = params[0].split('?');
      return renderEditor(view, id, flag === 'new');
    }
    return renderList(view);
  },
};
