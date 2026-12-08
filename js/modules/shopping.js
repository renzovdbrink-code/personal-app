// Boodschappen: one shopping list, grouped by supermarket aisle in the order
// you walk through your own Jumbo. Items from recipes merge when the unit matches.

import { uid } from '../store.js';
import { h, icon, actionSheet } from '../ui.js';
import { shopping, addItem, parseLine, formatAmount, aisles, saveAisles, rememberAisle, toBase, OTHER } from './groceries.js';
import { panel, toast } from './groceries-ui.js';

// ---------- List ----------

function renderList(view) {
  const list = h('div');
  const count = h('span', { class: 'toolbar-label' });

  const input = h('input', { class: 'add-input', placeholder: 'Voeg item toe, bijv. 2 pak melk', enterkeyhint: 'done',
    autocapitalize: 'off', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); add(); } } });
  const add = () => {
    const p = parseLine(input.value);
    if (!p.name) return;
    const item = addItem(p);
    input.value = '';
    draw();
    if (item.aisle === OTHER) toast(`Tik op "${item.name}" om een gang te kiezen`);
  };

  const draw = () => {
    const items = shopping.all();
    const order = [...aisles().map(a => a.name), OTHER];
    const groups = order.map(name => [name, items
      .filter(i => (order.includes(i.aisle) ? i.aisle : OTHER) === name)
      .sort((a, b) => a.created - b.created)]).filter(([, g]) => g.length);

    list.replaceChildren(...(groups.length ? groups.map(([name, g]) => [
      h('h2', { class: 'aisle-title' }, name),
      h('div', { class: 'group' }, g.map(itemRow)),
    ]).flat() : [h('p', { class: 'empty' }, 'Je lijst is leeg. Typ hierboven een item of voeg een recept toe.')]));

    const open = items.filter(i => !i.done).length;
    count.textContent = items.length ? (open ? `${open} nog te halen` : 'Alles gehaald!') : '';
    clearBtn.hidden = !items.some(i => i.done);
  };

  const itemRow = item => h('div', { class: 'shop-row' + (item.done ? ' is-done' : '') },
    h('button', { class: 'check' + (item.done ? ' done' : ''), 'aria-label': item.done ? 'Niet gehaald' : 'Gehaald',
      onclick: () => { item.done = !item.done; shopping.put(item); draw(); } }),
    h('button', { class: 'shop-text', onclick: () => editItem(item, draw) },
      h('span', { class: 'shop-name' }, item.name,
        item.qty != null ? h('span', { class: 'shop-qty' }, formatAmount(item.qty, item.unit)) : null),
      item.sources.length ? h('span', { class: 'shop-src' }, item.sources.join(', ')) : null));

  const clearBtn = h('button', { class: 'nav-btn', onclick: () => {
    shopping.all().filter(i => i.done).forEach(i => shopping.remove(i.id)); draw();
  } }, 'Wis afgevinkt');

  const menu = () => actionSheet([
    { label: 'Volgorde van de gangen', action: () => { location.hash = '#/shopping/aisles'; } },
    navigator.share && { label: 'Deel lijst', action: () => navigator.share({ text: shareText() }).catch(() => {}) },
    { label: 'Vinkjes weghalen', action: () => { shopping.all().forEach(i => { i.done = false; shopping.put(i); }); draw(); } },
    { label: 'Lijst leegmaken', danger: true, action: () => { shopping.all().forEach(i => shopping.remove(i.id)); draw(); } },
  ].filter(Boolean));

  view.append(
    h('header', { class: 'nav' },
      h('a', { class: 'nav-btn', href: '#/shopping/aisles' }, 'Gangen'),
      h('button', { class: 'nav-btn icon-only', 'aria-label': 'Meer', onclick: menu }, icon('more'))),
    h('div', { class: 'page' },
      h('h1', { class: 'large-title' }, 'Boodschappen'),
      h('div', { class: 'add-bar' }, input,
        h('button', { class: 'add-btn', 'aria-label': 'Toevoegen', onclick: add }, icon('plus'))),
      list),
    h('footer', { class: 'toolbar wide' }, h('span'), count, clearBtn),
  );
  draw();
}

function shareText() {
  const order = [...aisles().map(a => a.name), OTHER];
  const items = shopping.all().filter(i => !i.done);
  return order.flatMap(name => {
    const g = items.filter(i => (order.includes(i.aisle) ? i.aisle : OTHER) === name);
    return g.length ? [name + ':', ...g.map(i => `- ${[formatAmount(i.qty, i.unit), i.name].filter(Boolean).join(' ')}`), ''] : [];
  }).join('\n').trim();
}

// Edit sheet: name, amount and aisle. Picking an aisle is remembered for next time.
function editItem(item, redraw) {
  const name = h('input', { class: 'field', value: item.name });
  const amount = h('input', { class: 'field', value: formatAmount(item.qty, item.unit), placeholder: 'Bijv. 500 g of 2' });
  let aisle = aisles().some(a => a.name === item.aisle) ? item.aisle : OTHER;
  const picker = h('div', { class: 'group' });
  const drawPicker = () => picker.replaceChildren(...[...aisles().map(a => a.name), OTHER].map(n =>
    h('button', { class: 'pick-row' + (n === aisle ? ' active' : ''), type: 'button', onclick: () => { aisle = n; drawPicker(); } }, n)));
  drawPicker();

  const { close } = panel('Item', [
    h('label', { class: 'form-label' }, 'Naam'), name,
    h('label', { class: 'form-label' }, 'Hoeveelheid'), amount,
    h('label', { class: 'form-label' }, 'Gang'), picker,
    h('button', { class: 'danger-btn', type: 'button', onclick: () => { shopping.remove(item.id); close(); redraw(); } },
      icon('trash'), 'Verwijder van lijst'),
  ], {
    action: { label: 'Bewaar', run: () => {
      const n = name.value.trim();
      if (!n) return false;
      item.name = n;
      const p = amount.value.trim() ? parseLine(`${amount.value.trim()} ${n}`) : { qty: null, unit: '' };
      const base = toBase(p.qty, p.unit);
      item.qty = base.qty; item.unit = p.qty == null ? '' : base.unit;
      rememberAisle(n, aisle);
      item.aisle = aisle;
      shopping.put(item);
      redraw();
    } },
  });
}

// ---------- Aisle order ----------

function renderAisles(view) {
  let list = aisles();
  const box = h('div', { class: 'group aisle-list' });

  const persist = () => saveAisles(list);
  const draw = () => box.replaceChildren(...list.map((a, i) =>
    h('div', { class: 'aisle-row', 'data-i': i },
      h('span', { class: 'aisle-num' }, i + 1),
      h('button', { class: 'aisle-name', onclick: () => aisleMenu(a) }, a.name),
      h('span', { class: 'grip', 'aria-label': 'Versleep', onpointerdown: e => startDrag(e, i) }, icon('grip')))));

  const aisleMenu = a => actionSheet([
    { label: 'Naam wijzigen', action: () => {
        const name = prompt('Naam van de gang', a.name);
        if (name && name.trim()) renameAisle(a, name.trim());
      } },
    { label: 'Verwijder gang', danger: true, action: () => {
        list = list.filter(x => x !== a); persist();
        shopping.all().filter(i => i.aisle === a.name).forEach(i => { i.aisle = OTHER; shopping.put(i); });
        draw();
      } },
  ]);

  const renameAisle = (a, name) => {
    shopping.all().filter(i => i.aisle === a.name).forEach(i => { i.aisle = name; shopping.put(i); });
    const mem = JSON.parse(localStorage.getItem('pa:aisle-memory') || '[]');
    mem.forEach(m => { if (m.aisle === a.name) m.aisle = name; });
    localStorage.setItem('pa:aisle-memory', JSON.stringify(mem));
    a.name = name; persist(); draw();
  };

  // Drag a row by its handle to change the order.
  const startDrag = (e, from) => {
    e.preventDefault();
    const rows = [...box.children];
    const row = rows[from];
    const height = row.getBoundingClientRect().height;
    const startY = e.clientY;
    let to = from;
    row.classList.add('dragging');
    const move = ev => {
      const dy = ev.clientY - startY;
      to = Math.max(0, Math.min(list.length - 1, from + Math.round(dy / height)));
      row.style.transform = `translateY(${dy}px)`;
      rows.forEach((r, i) => {
        if (i === from) return;
        const shift = (from < to && i > from && i <= to) ? -height : (from > to && i < from && i >= to) ? height : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved);
      persist(); draw();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const addAisle = () => {
    const name = prompt('Naam van de nieuwe gang');
    if (name && name.trim()) { list.push({ id: uid(), name: name.trim() }); persist(); draw(); }
  };

  view.append(
    h('header', { class: 'nav' },
      h('a', { class: 'nav-btn', href: '#/shopping' }, icon('back'), 'Boodschappen'),
      h('span')),
    h('div', { class: 'page' },
      h('h1', { class: 'large-title' }, 'Gangen'),
      h('p', { class: 'muted small' }, 'Zet de gangen in de volgorde waarin je door jouw Jumbo loopt. Sleep met ☰ om te verplaatsen, tik op een naam om die te wijzigen.'),
      box,
      h('div', { class: 'group', style: 'margin-top:16px' },
        h('button', { class: 'list-btn', onclick: addAisle }, 'Gang toevoegen')),
      h('p', { class: 'muted small' }, `Items die de app niet kent komen onder "${OTHER}". Kies daar één keer de juiste gang, dan onthoudt de app het.`)),
  );
  draw();
}

export default {
  id: 'shopping',
  title: 'Boodschappen',
  icon: 'cart',
  render(view, params) {
    if (params[0] === 'aisles') return renderAisles(view);
    return renderList(view);
  },
};
