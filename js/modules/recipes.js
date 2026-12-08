// Recepten: save meals you eat often, and put their groceries on the
// shopping list (scaled to the number of portions) with one tap.
//
// A recipe: { id, name, servings, ingredients: ['200 g kipfilet', ...],
//             steps: ['Snijd de ui', ...], tags: ['avond'], photo, created, updated }
// Ingredients are stored as the lines you typed and parsed when used.

import { collection, uid } from '../store.js';
import { h, icon, actionSheet } from '../ui.js';
import { parseLine, scale, formatIngredient, addItem } from './groceries.js';
import { panel, stepper, toast } from './groceries-ui.js';

const recipes = collection('recipes');

const go = hash => { location.hash = hash; };

// ---------- List ----------

function renderList(view) {
  let query = '', tag = null;
  const list = h('div');
  const chips = h('div', { class: 'chips' });

  const draw = () => {
    const all = recipes.all().sort((a, b) => a.name.localeCompare(b.name, 'nl'));
    const tags = [...new Set(all.flatMap(r => r.tags))].sort((a, b) => a.localeCompare(b, 'nl'));
    if (tag && !tags.includes(tag)) tag = null;
    chips.replaceChildren(...(tags.length ? [null, ...tags] : []).map(t =>
      h('button', { class: 'chip' + (t === tag ? ' active' : ''), onclick: () => { tag = t; draw(); } }, t || 'Alles')));

    const q = query.toLowerCase();
    const shown = all.filter(r => (!tag || r.tags.includes(tag)) &&
      (!q || r.name.toLowerCase().includes(q) || r.ingredients.some(i => i.toLowerCase().includes(q))));

    list.replaceChildren(shown.length
      ? h('div', { class: 'group' }, shown.map(row))
      : h('div', { class: 'empty' },
          all.length ? 'Geen recepten gevonden' : [
            h('p', {}, 'Nog geen recepten.'),
            h('button', { class: 'pill-btn', onclick: () => go('#/recipes/new') }, 'Voeg je eerste recept toe')]));
    count.textContent = all.length === 1 ? '1 recept' : `${all.length} recepten`;
  };

  const row = r => h('a', { class: 'row recipe-row', href: `#/recipes/${r.id}` },
    r.photo ? h('img', { class: 'thumb', src: r.photo, alt: '' }) : h('span', { class: 'thumb' }, icon('recipe')),
    h('div', { class: 'recipe-row-text' },
      h('div', { class: 'row-title' }, r.name),
      h('div', { class: 'row-sub' },
        h('span', {}, `${r.ingredients.length} ingrediënten`),
        r.tags.length ? h('span', { class: 'row-badge' }, r.tags.join(', ')) : null)));

  const count = h('span', { class: 'toolbar-label' });

  view.append(
    h('header', { class: 'nav' }, h('span'),
      h('a', { class: 'nav-btn icon-only', href: '#/settings', 'aria-label': 'Instellingen' }, icon('gear'))),
    h('div', { class: 'page' },
      h('h1', { class: 'large-title' }, 'Recepten'),
      h('label', { class: 'search' }, icon('search'),
        h('input', { type: 'search', placeholder: 'Zoek recept of ingrediënt', oninput: e => { query = e.target.value; draw(); } })),
      chips, list),
    h('footer', { class: 'toolbar' }, h('span'), count,
      h('button', { class: 'nav-btn icon-only', 'aria-label': 'Nieuw recept', onclick: () => go('#/recipes/new') }, icon('plus'))),
  );
  draw();
}

// ---------- Detail ----------

function renderDetail(view, id) {
  const r = recipes.get(id);
  if (!r) { location.replace('#/recipes'); return; }
  let portions = r.servings;

  const ingList = h('ul', { class: 'ingredients' });
  const drawIngredients = () => ingList.replaceChildren(...r.ingredients.map(line => {
    const p = scale(parseLine(line), portions / r.servings);
    return h('li', {}, formatIngredient(p));
  }));

  const menu = () => actionSheet([
    { label: 'Bewerk recept', action: () => go(`#/recipes/${r.id}/edit`) },
    { label: 'Dupliceer', action: () => {
        const copy = { ...r, id: uid(), name: r.name + ' (kopie)', created: Date.now(), updated: Date.now() };
        recipes.put(copy); go(`#/recipes/${copy.id}`); } },
    navigator.share && { label: 'Deel', action: () => navigator.share({ text: shareText(r) }).catch(() => {}) },
    { label: 'Verwijder recept', danger: true, action: () => { recipes.remove(r.id); go('#/recipes'); } },
  ].filter(Boolean));

  view.append(
    h('header', { class: 'nav' },
      h('a', { class: 'nav-btn', href: '#/recipes' }, icon('back'), 'Recepten'),
      h('button', { class: 'nav-btn icon-only', 'aria-label': 'Meer', onclick: menu }, icon('more'))),
    h('div', { class: 'page recipe-page' },
      r.photo ? h('img', { class: 'hero', src: r.photo, alt: '' }) : null,
      h('h1', { class: 'large-title' }, r.name),
      r.tags.length ? h('div', { class: 'chips static' }, r.tags.map(t => h('span', { class: 'chip' }, t))) : null,
      h('button', { class: 'primary-btn', onclick: () => addToListSheet(r, portions) },
        icon('cart'), 'Op boodschappenlijst'),
      h('div', { class: 'section-row' },
        h('h2', { class: 'section-title' }, 'Ingrediënten'),
        stepper(portions, v => { portions = v; drawIngredients(); }, { label: 'pers.' })),
      h('div', { class: 'group pad' }, r.ingredients.length ? ingList : h('p', { class: 'muted' }, 'Nog geen ingrediënten.')),
      r.steps.length ? [
        h('h2', { class: 'section-title' }, 'Bereiding'),
        h('ol', { class: 'steps' }, r.steps.map(s => h('li', {}, s))),
      ] : null),
  );
  drawIngredients();
}

// Sheet: choose portions, untick what you already have, add the rest.
function addToListSheet(r, portions) {
  const parsed = r.ingredients.map(parseLine).filter(p => p.name);
  const selected = parsed.map(() => true);
  const rows = h('div', { class: 'group' });
  const draw = () => rows.replaceChildren(...parsed.map((p, i) =>
    h('button', { class: 'check-row' + (selected[i] ? '' : ' off'), type: 'button',
      onclick: () => { selected[i] = !selected[i]; draw(); } },
      h('span', { class: 'check' + (selected[i] ? ' done' : '') }),
      h('span', {}, formatIngredient(scale(p, portions / r.servings, true))))));
  draw();

  panel(r.name, [
    h('div', { class: 'section-row' }, h('span', {}, 'Voor hoeveel personen?'),
      stepper(portions, v => { portions = v; draw(); }, { label: 'pers.' })),
    h('p', { class: 'muted small' }, 'Vink uit wat je al in huis hebt.'),
    rows,
  ], {
    action: {
      label: 'Voeg toe', run: () => {
        const factor = portions / r.servings;
        const picked = parsed.filter((_, i) => selected[i]);
        picked.forEach(p => addItem(scale(p, factor, true), r.name));
        toast(`${picked.length} ${picked.length === 1 ? 'item' : 'items'} toegevoegd`, { href: '#/shopping', label: 'Bekijk lijst' });
      },
    },
  });
}

function shareText(r) {
  return [r.name, '', `Ingrediënten (${r.servings} pers.):`, ...r.ingredients.map(i => `- ${i}`),
    ...(r.steps.length ? ['', 'Bereiding:', ...r.steps.map((s, i) => `${i + 1}. ${s}`)] : [])].join('\n');
}

// ---------- Editor ----------

function renderEditor(view, id) {
  const existing = id ? recipes.get(id) : null;
  if (id && !existing) { location.replace('#/recipes'); return; }
  const r = existing ? { ...existing } :
    { id: uid(), name: '', servings: 2, ingredients: [], steps: [], tags: [], photo: null, created: Date.now() };

  const autosize = ta => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  const area = (value, placeholder) => {
    const ta = h('textarea', { rows: 4, placeholder, oninput: () => autosize(ta) });
    ta.value = value;
    requestAnimationFrame(() => autosize(ta));
    return ta;
  };

  const name = h('input', { class: 'field', placeholder: 'Naam, bijv. Pasta pesto met kip', value: r.name });
  const tags = h('input', { class: 'field', placeholder: 'Bijv. avondeten, snel, vega', value: r.tags.join(', ') });
  const ingredients = area(r.ingredients.join('\n'), '300 g pasta\n200 g kipfilet\n1 potje pesto\n1 bakje cherrytomaten\nzout en peper');
  const steps = area(r.steps.join('\n'), 'Kook de pasta.\nBak de kip goudbruin.\nMeng alles met de pesto.');

  const photoBox = h('button', { class: 'photo-box', type: 'button', onclick: () => fileInput.click() });
  const drawPhoto = () => photoBox.replaceChildren(r.photo
    ? h('img', { src: r.photo, alt: '' })
    : h('span', { class: 'muted' }, icon('camera'), ' Foto toevoegen'));
  const fileInput = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async e => {
    const f = e.target.files[0];
    if (f) { r.photo = await shrinkPhoto(f); drawPhoto(); }
  } });
  drawPhoto();

  const save = () => {
    r.name = name.value.trim();
    if (!r.name) { name.focus(); name.classList.add('invalid'); return; }
    const lines = ta => ta.value.split('\n').map(s => s.trim().replace(/^(\d+[.)]|[-•*])\s+/, '')).filter(Boolean);
    r.ingredients = ingredients.value.split('\n').map(s => s.trim()).filter(Boolean);
    r.steps = lines(steps);
    r.tags = [...new Set(tags.value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean))];
    r.updated = Date.now();
    recipes.put(r);
    location.replace(`#/recipes/${r.id}`);
  };

  view.append(
    h('header', { class: 'nav' },
      h('a', { class: 'nav-btn', href: existing ? `#/recipes/${r.id}` : '#/recipes' }, 'Annuleer'),
      h('strong', {}, existing ? 'Bewerk recept' : 'Nieuw recept'),
      h('button', { class: 'nav-btn bold', onclick: save }, 'Bewaar')),
    h('div', { class: 'page form-page' },
      photoBox, fileInput,
      h('label', { class: 'form-label' }, 'Naam'), name,
      h('div', { class: 'section-row' },
        h('span', { class: 'form-label' }, 'Aantal personen'),
        stepper(r.servings, v => { r.servings = v; })),
      h('label', { class: 'form-label' }, 'Ingrediënten'),
      h('p', { class: 'muted small' }, 'Eén per regel, met hoeveelheid ervoor. Bijv. "200 g kipfilet", "2 uien" of "1 el olijfolie".'),
      ingredients,
      h('label', { class: 'form-label' }, 'Bereiding (optioneel)'),
      h('p', { class: 'muted small' }, 'Eén stap per regel.'),
      steps,
      h('label', { class: 'form-label' }, 'Labels (optioneel)'), tags,
      existing ? null : h('p', { class: 'muted small' }, 'Tip: plak een recept van een website gewoon in de velden.')),
  );
  if (!existing) name.focus();
}

// Resize a photo so it fits comfortably in the phone's local storage.
function shrinkPhoto(file, max = 900) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => resolve(null);
    img.src = URL.createObjectURL(file);
  });
}

export default {
  id: 'recipes',
  title: 'Recepten',
  icon: 'recipe',
  render(view, params) {
    if (params[0] === 'new') return renderEditor(view, null);
    if (params[0] && params[1] === 'edit') return renderEditor(view, params[0]);
    if (params[0]) return renderDetail(view, params[0]);
    return renderList(view);
  },
};
