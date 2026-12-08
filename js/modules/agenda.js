// Agenda module: plan workouts, sport, weigh-ins and normal appointments.
//
// An agenda item:
//   { id, kind, detail, title, date 'YYYY-MM-DD', time 'HH:MM'|'', duration (min),
//     repeat: 'none'|'weekly', until 'YYYY-MM-DD'|'', note,
//     done: { [date]: true }, skipped: { [date]: true }, created }
// kind: 'gym' | 'cardio' | 'sport' | 'weigh' | 'other'
// A weekly item happens on every same weekday from `date` until `until`.
// `skipped` hides single occurrences of a weekly item, `done` marks them done.
//
// Planned sport only counts as a workout after "Gedaan": that opens the workout
// log (see LINK below) prefilled with date, type and split/sport.

import { collection, uid } from '../store.js';
import { h, icon, icons, actionSheet } from '../ui.js';
import modules from './index.js';

icons.calendar = '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
icons.plus = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
icons.chevL = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
icons.chevR = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';

const items = collection('agenda');

// ---------- Kinds ----------

export const KINDS = {
  gym:    { label: 'Gym',    emoji: '🏋️', color: '#ff9500', options: ['Armen & schouders', 'Borst & rug', 'Buik & benen'] },
  cardio: { label: 'Cardio', emoji: '🏃', color: '#34c759', options: ['Hardlopen', 'Wandelen', 'Fietsen'] },
  sport:  { label: 'Sport',  emoji: '🎾', color: '#007aff', options: ['Padel', 'Tennis', 'Voetbal'] },
  weigh:  { label: 'Wegen',  emoji: '⚖️', color: '#af52de', options: [] },
  other:  { label: 'Overig', emoji: '📌', color: '#8e8e93', options: [] },
};
// Split ids used by the workouts module.
const GYM_SPLITS = { 'Armen & schouders': 'armen', 'Borst & rug': 'borst', 'Buik & benen': 'benen' };
const SPLIT_NAMES = Object.fromEntries(Object.entries(GYM_SPLITS).map(([n, id]) => [id, n]));
const isWorkout = kind => kind === 'gym' || kind === 'cardio' || kind === 'sport';
const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function defaultTitle(kind, detail) {
  if (kind === 'gym') return detail ? `Gym: ${detail.toLowerCase()}` : 'Gym';
  if (kind === 'weigh') return 'Wegen';
  return detail || KINDS[kind].label;
}

// ---------- LINK with the workouts module ----------
// Kept in one place so it is easy to adjust to the workouts module's data.

// The workouts module has id 'sport'. Its data (see js/modules/workouts.js):
//   workouts:         { id, date, kind, day? (split id), activity?, agendaId?, ... }
//   body-weight:      { id, date, kg }
//   workout-settings: { id: 'settings', weighDays: [0-6], weighTime: 'HH:MM' }
const WORKOUTS = 'sport';
const workoutsInstalled = () => modules.some(m => m.id === WORKOUTS);
const readList = name => { try { return JSON.parse(localStorage.getItem('pa:' + name)) || []; } catch { return []; } };

const loggedWorkouts = () => readList('workouts').filter(w => w && w.date);
const loggedWeights = () => readList('body-weight').filter(w => w && w.date);
const workoutTitle = w => w.kind === 'gym' ? `Gym: ${(SPLIT_NAMES[w.day] || '').toLowerCase()}`.replace(/: $/, '') : (w.activity || KINDS[w.kind]?.label || 'Workout');

// Weigh-in moments are set in the workouts module; the agenda shows them as
// read-only weekly items with id 'weigh'.
function weighItem() {
  const s = readList('workout-settings').find(x => x && x.id === 'settings') || {};
  const days = Array.isArray(s.weighDays) && s.weighDays.length ? s.weighDays : [3, 0];
  return { id: 'weigh', kind: 'weigh', title: 'Wegen', detail: '', time: s.weighTime || '21:00', duration: 5,
    days, repeat: 'weekly', date: '2026-01-01', until: '', note: 'Weeg jezelf, bij voorkeur op hetzelfde moment.', done: {}, skipped: {} };
}

function isDone(item, date) {
  if (item.done && item.done[date]) return true;
  if (isWorkout(item.kind)) return loggedWorkouts().some(w => w.agendaId === item.id && w.date === date);
  if (item.kind === 'weigh') return loggedWeights().some(w => w.date === date);
  return false;
}

function markDone(item, date) {
  if (isWorkout(item.kind) && workoutsInstalled()) {
    const detail = item.kind === 'gym' ? (GYM_SPLITS[item.detail] || 'armen') : (item.detail || KINDS[item.kind].label);
    location.hash = `#/${WORKOUTS}/nieuw/${item.kind}/${date}/${encodeURIComponent(detail)}/${item.id}`;
    return;
  }
  if (item.kind === 'weigh' && workoutsInstalled()) {
    location.hash = `#/${WORKOUTS}/gewicht/${date}`;
    return;
  }
  toggleDone(item, date, true);
}

function toggleDone(item, date, value) {
  const fresh = items.get(item.id) || item;
  fresh.done = { ...(fresh.done || {}) };
  if (value) fresh.done[date] = true; else delete fresh.done[date];
  items.put(fresh);
  window.dispatchEvent(new Event('app:route'));
}

// ---------- Dates ----------

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const mondayOf = s => { const d = parse(s); return addDays(s, -((d.getDay() + 6) % 7)); };
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

const DAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const DAYS_SHORT = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

function dayLabel(s) {
  const t = today();
  const d = parse(s);
  const base = `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  if (s === t) return `Vandaag · ${base}`;
  if (s === addDays(t, 1)) return `Morgen · ${base}`;
  if (s === addDays(t, -1)) return `Gisteren · ${base}`;
  return base[0].toUpperCase() + base.slice(1);
}

// Does `item` happen on `date`?
function occursOn(item, date) {
  if (item.skipped && item.skipped[date]) return false;
  if (item.days) return item.days.includes(parse(date).getDay());
  if (item.repeat !== 'weekly') return item.date === date;
  if (date < item.date || (item.until && date > item.until)) return false;
  return parse(date).getDay() === parse(item.date).getDay();
}

const byTime = (a, b) => (a.time || '99') < (b.time || '99') ? -1 : 1;
const allItems = () => [...items.all(), weighItem()];
const itemsOn = date => allItems().filter(i => occursOn(i, date)).sort(byTime);

// Status of an item on a date: 'done' | 'missed' | 'due' | 'planned'
function status(item, date) {
  if (isDone(item, date)) return 'done';
  const t = today();
  if (date < t) return item.kind === 'other' ? 'past' : 'missed';
  if (date === t && item.kind !== 'other') return 'due';
  return 'planned';
}

// ---------- Calendar export (.ics with alarm) ----------

function ics(item, date) {
  const stamp = s => s.replace(/-/g, '');
  const esc = s => String(s || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const start = item.time ? `${stamp(date)}T${item.time.replace(':', '')}00` : stamp(date);
  let end;
  if (item.time) {
    const d = parse(date); const [hh, mm] = item.time.split(':').map(Number);
    d.setHours(hh, mm + (Number(item.duration) || 60));
    end = `${iso(d).replace(/-/g, '')}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  } else end = stamp(addDays(date, 1));
  const val = item.time ? '' : ';VALUE=DATE';
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//personal-app//agenda//NL', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${item.id}@personal-app`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART${val}:${start}`, `DTEND${val}:${end}`,
    `SUMMARY:${esc(`${KINDS[item.kind].emoji} ${item.title}`)}`,
    item.note ? `DESCRIPTION:${esc(item.note)}` : null,
    item.repeat === 'weekly' ? `RRULE:FREQ=WEEKLY${item.days ? ';BYDAY=' + item.days.map(d => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(',') : ''}${item.until ? `;UNTIL=${stamp(item.until)}T235959` : ''}` : null,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(item.title)}`,
    `TRIGGER:${item.kind === 'weigh' || !item.time ? 'PT0M' : '-PT30M'}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean);
  return lines.join('\r\n') + '\r\n';
}

function nextWeighDay(item) {
  let d = today();
  while (!item.days.includes(parse(d).getDay())) d = addDays(d, 1);
  return d;
}

async function addToCalendar(item, date) {
  const name = `${slug(item.title) || 'agenda'}.ics`;
  const first = item.days ? nextWeighDay(item) : item.repeat === 'weekly' ? item.date : date;
  const file = new File([ics(item, first)], name, { type: 'text/calendar' });
  // Safari opens .ics files with "Add to Calendar". In the home screen app a
  // download may not work, so offer the share sheet there.
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (standalone && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: item.title }); } catch { /* cancelled */ }
    return;
  }
  const a = h('a', { href: URL.createObjectURL(file), download: name });
  document.body.append(a); a.click(); a.remove();
}

// ---------- List view ----------

function renderList(view, anchorParam) {
  const t = today();
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(anchorParam || '') ? anchorParam : t;
  let weekStart = mondayOf(anchor);
  let span = 14;

  const strip = h('div', { class: 'ag-strip' });
  const stripTitle = h('div', { class: 'ag-strip-title' });
  const list = h('div', { class: 'ag-list' });

  const drawStrip = () => {
    const ws = parse(weekStart), we = parse(addDays(weekStart, 6));
    stripTitle.textContent = ws.getMonth() === we.getMonth()
      ? `${MONTHS[ws.getMonth()]} ${ws.getFullYear()}`
      : `${MONTHS[ws.getMonth()].slice(0, 3)} – ${MONTHS[we.getMonth()].slice(0, 3)} ${we.getFullYear()}`;
    strip.replaceChildren(...Array.from({ length: 7 }, (_, i) => {
      const d = addDays(weekStart, i);
      const kinds = [...new Set(itemsOn(d).map(x => x.kind))].slice(0, 3);
      return h('button', {
        class: 'ag-day' + (d === t ? ' today' : '') + (d === anchor ? ' selected' : ''),
        onclick: () => { location.hash = `#/agenda/${d}`; },
      },
        h('span', { class: 'ag-day-name' }, DAYS_SHORT[parse(d).getDay()]),
        h('span', { class: 'ag-day-num' }, parse(d).getDate()),
        h('span', { class: 'ag-dots' }, kinds.map(k => h('i', { style: `background:${KINDS[k].color}` }))));
    }));
  };

  // Workouts from the last 7 days that were planned but not logged.
  const drawMissed = () => {
    if (anchor !== t) return null;
    const missed = [];
    for (let i = 7; i >= 1; i--) {
      const d = addDays(t, -i);
      itemsOn(d).filter(x => isWorkout(x.kind) && status(x, d) === 'missed').forEach(x => missed.push([x, d]));
    }
    if (!missed.length) return null;
    return h('section', { class: 'ag-section' },
      h('h2', { class: 'ag-date ag-missed-title' }, 'Nog niet gelogd'),
      h('div', { class: 'group' }, missed.map(([x, d]) => row(x, d, true))),
      h('p', { class: 'muted small' }, 'Wel gedaan? Tik op Gemist om hem alsnog te loggen.'));
  };

  const drawList = () => {
    const days = Array.from({ length: span }, (_, i) => addDays(anchor, i));
    // Workouts logged without an agenda item still show, so the agenda is complete.
    const extra = loggedWorkouts().filter(w => !w.agendaId);
    list.replaceChildren(...[drawMissed()].filter(Boolean), ...days.map(d => {
      const its = itemsOn(d);
      const logs = extra.filter(w => w.date === d);
      return h('section', { class: 'ag-section' + (d === t ? ' is-today' : '') },
        h('h2', { class: 'ag-date' }, dayLabel(d)),
        its.length || logs.length
          ? h('div', { class: 'group' }, its.map(i => row(i, d)), logs.map(logRow))
          : h('button', { class: 'ag-empty', onclick: () => openNew(d) }, 'Niets gepland'));
    }), h('button', { class: 'list-btn ag-more', onclick: () => { span += 14; drawList(); } }, 'Meer dagen tonen'));
  };

  const row = (item, date, showDate) => {
    const st = status(item, date);
    const k = KINDS[item.kind];
    const meta = [showDate ? dayLabel(date) : null, item.time || 'Hele dag', item.repeat === 'weekly' && !item.days && !showDate ? 'elke week' : null].filter(Boolean).join(' · ');
    const action =
      st === 'done' ? h('span', { class: 'ag-badge done' }, '✓ Gedaan')
      : st === 'missed' ? h('button', { class: 'ag-badge missed', onclick: e => { e.preventDefault(); markDone(item, date); } }, 'Gemist')
      : st === 'due' ? h('button', { class: 'ag-btn', onclick: e => { e.preventDefault(); markDone(item, date); } }, item.kind === 'weigh' ? 'Invullen' : 'Gedaan')
      : null;
    return h('a', { class: 'row ag-row' + (st === 'done' ? ' is-done' : ''), href: item.id === 'weigh' ? `#/agenda/weigh/${date}` : `#/agenda/item/${item.id}/${date}` },
      h('span', { class: 'ag-icon', style: `background:${k.color}` }, k.emoji),
      h('span', { class: 'ag-main' },
        h('span', { class: 'ag-title' }, item.title),
        h('span', { class: 'ag-meta' }, meta)),
      action);
  };

  const logRow = w => {
    const k = KINDS[w.kind] || KINDS.other;
    return h('a', { class: 'row ag-row is-done', href: `#/${WORKOUTS}` },
      h('span', { class: 'ag-icon', style: `background:${k.color}` }, k.emoji),
      h('span', { class: 'ag-main' },
        h('span', { class: 'ag-title' }, workoutTitle(w)),
        h('span', { class: 'ag-meta' }, 'Gelogde workout')),
      h('span', { class: 'ag-badge done' }, '✓'));
  };

  // Banner on weigh-in days that are not done yet.
  const weighToday = itemsOn(t).find(i => i.kind === 'weigh' && !isDone(i, t));
  const banner = weighToday ? h('button', { class: 'ag-banner', onclick: () => markDone(weighToday, t) },
    h('span', {}, '⚖️'),
    h('span', {}, h('b', {}, 'Weegmoment vandaag'), h('br'), h('span', { class: 'muted' },
      nowTime() >= (weighToday.time || '00:00') ? 'Tik om je gewicht in te vullen.' : `Vanavond om ${weighToday.time}.`))) : null;

  const shiftWeek = n => { weekStart = addDays(weekStart, 7 * n); drawStrip(); };

  view.append(
    h('header', { class: 'nav' },
      anchor !== t ? h('a', { class: 'nav-btn', href: '#/agenda' }, 'Vandaag') : h('span'),
      h('button', { class: 'nav-btn icon-only', 'aria-label': 'Nieuw', onclick: () => openNew(anchor) }, icon('plus'))),
    h('div', { class: 'page' },
      h('h1', { class: 'large-title' }, 'Agenda'),
      h('div', { class: 'ag-week' },
        h('div', { class: 'ag-week-head' },
          h('button', { class: 'nav-btn icon-only', 'aria-label': 'Vorige week', onclick: () => shiftWeek(-1) }, icon('chevL')),
          stripTitle,
          h('button', { class: 'nav-btn icon-only', 'aria-label': 'Volgende week', onclick: () => shiftWeek(1) }, icon('chevR'))),
        strip),
      banner,
      list),
  );
  drawStrip();
  drawList();

  // Swipe the week strip left/right.
  let x0 = null;
  strip.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  strip.addEventListener('touchend', e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 50) shiftWeek(dx < 0 ? 1 : -1);
  });
}

function openNew(date) {
  location.hash = `#/agenda/new/${date}`;
}

// ---------- Editor ----------

function renderEditor(view, item, occDate, isNew) {
  const form = { ...item };
  const page = h('div', { class: 'page ag-form' });

  const field = (label, input) => h('label', { class: 'ag-field' }, h('span', {}, label), input);
  const inp = (key, attrs) => {
    const el = h('input', attrs);
    el.value = form[key] ?? '';
    el.addEventListener('input', () => { form[key] = el.value; if (key === 'title') form.customTitle = true; });
    if (key === 'date') el.addEventListener('change', draw);
    return el;
  };

  const draw = () => {
    const k = KINDS[form.kind];
    const kindSeg = h('div', { class: 'ag-seg' }, Object.entries(KINDS).filter(([id]) => id !== 'weigh').map(([id, kk]) =>
      h('button', { class: id === form.kind ? 'on' : '', type: 'button', onclick: () => {
        form.kind = id; form.detail = KINDS[id].options[0] || '';
        if (!form.customTitle) form.title = defaultTitle(form.kind, form.detail);
        draw();
      } }, h('span', {}, kk.emoji), kk.label)));

    const detailChips = k.options.length ? h('div', { class: 'ag-chips' },
      [...k.options, ...(form.detail && !k.options.includes(form.detail) ? [form.detail] : [])].map(o =>
        h('button', { type: 'button', class: o === form.detail ? 'on' : '', onclick: () => {
          form.detail = o; if (!form.customTitle) form.title = defaultTitle(form.kind, o); draw();
        } }, o)),
      form.kind !== 'gym' ? h('button', { type: 'button', onclick: () => {
        const o = prompt('Welke?'); if (o && o.trim()) { form.detail = o.trim(); if (!form.customTitle) form.title = defaultTitle(form.kind, form.detail); draw(); }
      } }, '+ Anders') : null) : null;

    const repeat = h('input', { type: 'checkbox', class: 'ag-switch', checked: form.repeat === 'weekly' || null,
      onchange: e => { form.repeat = e.target.checked ? 'weekly' : 'none'; draw(); } });

    page.replaceChildren(...[
      h('h1', { class: 'large-title' }, isNew ? 'Nieuw' : 'Bewerk'),
      kindSeg,
      detailChips,
      h('div', { class: 'group ag-fields' },
        field('Titel', inp('title', { type: 'text', placeholder: 'Titel' })),
        field('Datum', inp('date', { type: 'date', required: true })),
        field('Tijd', inp('time', { type: 'time' })),
        form.kind !== 'weigh' && form.kind !== 'other'
          ? field('Duur (min)', inp('duration', { type: 'number', inputmode: 'numeric', min: 5, step: 5 })) : null,
        field(`Elke week op ${DAYS[parse(form.date || today()).getDay()]}`, repeat),
        form.repeat === 'weekly' ? field('Tot en met', inp('until', { type: 'date' })) : null),
      h('div', { class: 'group ag-fields' },
        h('textarea', { class: 'ag-note', placeholder: 'Notitie', rows: 3,
          oninput: e => { form.note = e.target.value; } }, form.note || '')),
      !isNew ? h('div', { class: 'group' },
        isWorkout(form.kind) || form.kind === 'weigh'
          ? (isDone(item, occDate)
            ? h('button', { class: 'list-btn', onclick: () => toggleDone(item, occDate, false) }, 'Markeer als niet gedaan')
            : h('button', { class: 'list-btn', onclick: () => markDone(item, occDate) },
                form.kind === 'weigh' ? 'Gewicht invullen' : 'Gedaan: workout loggen'))
          : null,
        h('button', { class: 'list-btn', onclick: () => addToCalendar(item, occDate) }, 'Zet in iPhone Agenda'),
        h('button', { class: 'list-btn danger', onclick: () => remove(item, occDate) }, 'Verwijder')) : null,
      !isNew ? null : h('p', { class: 'muted small' },
        'Na opslaan kun je het ook in je iPhone Agenda zetten, dan krijg je een melding van iOS.'),
    ].filter(Boolean));
  };

  const save = () => {
    if (!form.date) { alert('Kies een datum.'); return; }
    if (!form.title || !form.title.trim()) form.title = defaultTitle(form.kind, form.detail);
    if (form.repeat !== 'weekly') form.until = '';
    delete form.customTitle;
    items.put({ ...form, title: form.title.trim(), duration: Number(form.duration) || '' });
    location.hash = `#/agenda/${isNew ? form.date : occDate}`;
  };

  view.append(
    h('header', { class: 'nav' },
      h('a', { class: 'nav-btn', href: `#/agenda/${occDate}` }, icon('back'), 'Agenda'),
      h('button', { class: 'nav-btn', style: 'font-weight:600', onclick: save }, isNew ? 'Voeg toe' : 'Bewaar')),
    page);
  form.customTitle = !isNew && form.title !== defaultTitle(form.kind, form.detail);
  draw();
}

function renderWeigh(view, date) {
  const item = weighItem();
  const names = item.days.map(d => DAYS[d]).join(' en ');
  view.append(
    h('header', { class: 'nav' },
      h('a', { class: 'nav-btn', href: `#/agenda/${date}` }, icon('back'), 'Agenda'), h('span')),
    h('div', { class: 'page' },
      h('h1', { class: 'large-title' }, '⚖️ Wegen'),
      h('p', { class: 'muted small' }, `Elke ${names} om ${item.time}. ${item.note}`),
      h('div', { class: 'group' },
        isDone(item, date) ? h('div', { class: 'list-btn muted' }, `✓ Gewicht ingevuld voor ${dayLabel(date).toLowerCase()}`)
          : h('button', { class: 'list-btn', onclick: () => markDone(item, date) }, 'Gewicht invullen'),
        h('button', { class: 'list-btn', onclick: () => addToCalendar(item, date) }, 'Zet weegmomenten in iPhone Agenda'),
        workoutsInstalled() ? h('a', { class: 'list-btn', href: `#/${WORKOUTS}` }, 'Weegdagen wijzigen (bij Sport)') : null),
      h('p', { class: 'muted small' },
        'Met "Zet in iPhone Agenda" krijg je op die avonden een melding van je iPhone. Wijzig je later de weegdagen, zet ze dan opnieuw in je iPhone Agenda en verwijder de oude.')));
}

function remove(item, date) {
  const back = () => { location.hash = `#/agenda/${date}`; };
  if (item.repeat !== 'weekly') {
    actionSheet([{ label: 'Verwijder', danger: true, action: () => { items.remove(item.id); back(); } }]);
    return;
  }
  actionSheet([
    { label: 'Alleen deze keer', danger: true, action: () => {
      items.put({ ...item, skipped: { ...(item.skipped || {}), [date]: true } }); back();
    } },
    { label: 'Deze en alle volgende', danger: true, action: () => {
      if (date <= item.date) items.remove(item.id);
      else items.put({ ...item, until: addDays(date, -1) });
      back();
    } },
  ]);
}

// ---------- Module ----------

export default {
  id: 'agenda',
  title: 'Agenda',
  icon: 'calendar',
  render(view, params) {
    const [a, b, c] = params;
    if (a === 'new') {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(b || '') ? b : today();
      return renderEditor(view, {
        id: uid(), kind: 'gym', detail: KINDS.gym.options[0], title: defaultTitle('gym', KINDS.gym.options[0]),
        date, time: '', duration: 60, repeat: 'none', until: '', note: '', done: {}, skipped: {}, created: Date.now(),
      }, date, true);
    }
    if (a === 'weigh') return renderWeigh(view, b || today());
    if (a === 'item') {
      const item = items.get(b);
      if (!item) { location.replace('#/agenda'); return; }
      return renderEditor(view, item, c || item.date, false);
    }
    return renderList(view, a);
  },
};

// ---------- For the Vandaag screen ----------
// Today's items with their status: [{ item, status, workout }]
export function agendaOn(date = today()) {
  return itemsOn(date).map(item => ({ item, status: status(item, date), workout: isWorkout(item.kind) }));
}
// Open an item the way the agenda does: due sport/weigh-ins go straight to logging.
export function openAgendaItem(item, date = today()) {
  if ((isWorkout(item.kind) || item.kind === 'weigh') && !isDone(item, date)) return markDone(item, date);
  if (item.id === 'weigh') { location.hash = '#/agenda'; return; }
  location.hash = `#/agenda/item/${item.id}/${date}`;
}
