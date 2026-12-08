// Gewoontes: a few daily habits, each worth 1-3 points. Every day gets a score
// out of 100, so you can see how you're doing over weeks and months.
//
// Data (on the phone, via collection() from store.js):
//   habits      { id, name, points 1|2|3, days: [0-6] (0 = zondag), auto: ''|'sport'|'todo',
//                 todoId?, order, created }
//   habit-days  { id: 'YYYY-MM-DD', done: [habitId] }   one item per day with ticks
//   habit-meta  { id: 'meta', start: 'YYYY-MM-DD' }     first day that is scored
//
// Fair scoring:
//  - A habit only counts on the days it is set for.
//  - "Sporten" ticks itself when a workout is logged in Sport. It only counts on days a
//    workout is planned in Agenda (or done), so rest days never lower the score.
//  - A habit linked to a repeating task in Taken (e.g. Huishouden on Saturday) ticks
//    itself when that task is done, and only counts on its planned days. Doing it a
//    day early still counts.
//
// For the Vandaag screen: import { todayCard } from './habits.js' gives a compact card
// with today's score and tick buttons.

import { collection, uid } from '../store.js';
import { h, icon, icons } from '../ui.js';

icons.habits = '<svg viewBox="0 0 24 24"><path d="M4 20h16"/><path d="M6.5 16.5v-4M12 16.5V8M17.5 16.5V5"/><path d="M15.5 7l2-2 2 2"/></svg>';
icons.plus = icons.plus || '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
icons.chevL = icons.chevL || '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
icons.chevR = icons.chevR || '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';

const habits = collection('habits');
const days = collection('habit-days');
const meta = collection('habit-meta');

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [[1, 'ma'], [2, 'di'], [3, 'wo'], [4, 'do'], [5, 'vr'], [6, 'za'], [0, 'zo']];
const DAY_NAMES = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const GOOD = 80;   // a day with this score or more is a "goede dag"

const SUGGESTIONS = [
  ['2 liter water drinken', 1], ['10 minuten lezen', 1], ['8.000 stappen', 2], ['Groente bij het avondeten', 1],
  ['Geen snoep of chips', 2], ['5 minuten mediteren', 1], ['Geen scherm na 22:00', 2], ['10 minuten opruimen', 1],
];

// Dates as local 'YYYY-MM-DD' strings.
const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = s => new Date(s + 'T00:00');
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return dstr(d); };
const today = () => dstr(new Date());
const weekday = s => parse(s).getDay();
const fmtDay = s => {
  const d = parse(s), t = today();
  const base = `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  if (s === t) return `Vandaag · ${base}`;
  if (s === addDays(t, -1)) return `Gisteren · ${base}`;
  return base[0].toUpperCase() + base.slice(1);
};

// ---------- First use ----------

function seed() {
  if (localStorage.getItem('pa:habits') !== null) return;
  const chores = collection('todos').all().find(t => t.repeat && /huishouden/i.test(t.title));
  const list = [
    { name: 'Tanden poetsen 2×', points: 1 },
    { name: 'Flossen', points: 2 },
    { name: 'In bed voor 22:30', points: 3 },
    { name: 'Telefoon niet in de slaapkamer', points: 2 },
    { name: 'Sporten', points: 3, auto: 'sport' },
    chores ? { name: 'Huishouden', points: 2, auto: 'todo', todoId: chores.id } : null,
  ].filter(Boolean);
  list.forEach((x, i) => habits.put({ id: uid(), days: ALL_DAYS, auto: '', order: i, created: Date.now(), ...x }));
  meta.put({ id: 'meta', start: today() });
}

const startDate = () => (meta.get('meta') || {}).start || today();
const allHabits = () => habits.all().sort((a, b) => a.order - b.order);

// ---------- Automatic habits (read from Sport, Agenda and Taken) ----------

function workoutDone(date) {
  return collection('workouts').all().some(s => s.date === date);
}
function workoutPlanned(date) {
  return collection('agenda').all().some(i => {
    if (!['gym', 'cardio', 'sport'].includes(i.kind)) return false;
    if (i.skipped && i.skipped[date]) return false;
    if (i.days) return i.days.includes(weekday(date));
    if (i.repeat !== 'weekly') return i.date === date;
    if (date < i.date || (i.until && date > i.until)) return false;
    return weekday(date) === weekday(i.date);
  });
}

function todoPlannedOn(t, date) {
  if (t.repeat === 'daily') return true;
  if (t.repeat === 'weekly') return (t.weekdays || []).includes(weekday(date));
  if (t.repeat === 'monthly') return parse(date).getDate() === (t.monthDay || 1);
  return false;
}
// Done on its planned day if it was ticked since the previous planned day.
function todoDoneFor(t, date) {
  let prev = addDays(date, -1);
  for (let i = 0; i < 31 && !todoPlannedOn(t, prev); i++) prev = addDays(prev, -1);
  const from = parse(addDays(prev, 1)).getTime(), to = parse(addDays(date, 1)).getTime();
  return (t.doneLog || []).some(x => x >= from && x < to);
}

// { counts: does it count today, done: is it done } for one habit on one date.
function state(habit, date, ticks) {
  if (habit.auto === 'sport') {
    const done = workoutDone(date);
    return { counts: done || workoutPlanned(date), done };
  }
  if (habit.auto === 'todo') {
    const t = collection('todos').get(habit.todoId);
    if (!t || !todoPlannedOn(t, date)) return { counts: false, done: false };
    return { counts: true, done: todoDoneFor(t, date) };
  }
  if (!(habit.days || ALL_DAYS).includes(weekday(date))) return { counts: false, done: false };
  return { counts: true, done: ticks.includes(habit.id) };
}

const ticksOn = date => (days.get(date) || {}).done || [];

function toggle(habit, date) {
  const done = ticksOn(date);
  const next = done.includes(habit.id) ? done.filter(x => x !== habit.id) : [...done, habit.id];
  days.put({ id: date, done: next });
  if (date < startDate()) meta.put({ id: 'meta', start: date });
}

// Score 0-100 for a day, or null when nothing counts that day or it's before the start.
function score(date, list = allHabits()) {
  if (date < startDate() || date > today()) return null;
  const ticks = ticksOn(date);
  let earned = 0, possible = 0;
  for (const hb of list) {
    const s = state(hb, date, ticks);
    if (!s.counts) continue;
    possible += hb.points;
    if (s.done) earned += hb.points;
  }
  return possible ? Math.round(100 * earned / possible) : null;
}

const avg = xs => { const v = xs.filter(x => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
const range = (end, n) => Array.from({ length: n }, (_, i) => addDays(end, i - n + 1));

// Good days in a row (today only counts once it's good, so an unfinished day doesn't break it).
function goodStreak() {
  let n = 0, d = today();
  if ((score(d) ?? 0) < GOOD) d = addDays(d, -1);
  for (; d >= startDate(); d = addDays(d, -1)) {
    const s = score(d);
    if (s == null) continue;
    if (s < GOOD) break;
    n++;
  }
  return n;
}

// Per habit: days in a row done (skipping days it doesn't count), and % done in the last 30 days.
function habitStats(hb) {
  let streak = 0, d = today();
  const first = state(hb, d, ticksOn(d));
  if (first.counts && !first.done) d = addDays(d, -1);
  for (; d >= startDate(); d = addDays(d, -1)) {
    const s = state(hb, d, ticksOn(d));
    if (!s.counts) continue;
    if (!s.done) break;
    streak++;
  }
  let counted = 0, done = 0;
  for (const day of range(addDays(today(), -1), 30)) {
    if (day < startDate()) continue;
    const s = state(hb, day, ticksOn(day));
    if (s.counts) { counted++; if (s.done) done++; }
  }
  return { streak, pct: counted ? Math.round(100 * done / counted) : null, counted };
}

const scoreColor = s => s == null ? 'var(--field)' : s >= GOOD ? '#34c759' : s >= 50 ? 'var(--accent)' : '#ff9500';

// ---------- Shared tick list (also used on Vandaag) ----------

function tickRows(date, onChange) {
  const ticks = ticksOn(date);
  return allHabits().map(hb => {
    const s = state(hb, date, ticks);
    if (!s.counts && hb.auto !== 'sport') return null;
    const auto = !!hb.auto;
    const sub = hb.auto === 'sport' ? (s.counts ? 'Automatisch uit Sport' : 'Rustdag, telt niet mee')
      : hb.auto === 'todo' ? 'Automatisch uit Taken' : null;
    return h('div', { class: 'row hb-row' + (s.done ? ' is-done' : '') + (!s.counts ? ' is-off' : '') },
      h('button', { class: 'check' + (s.done ? ' done' : '') + (auto ? ' hb-auto' : ''), disabled: auto,
        'aria-label': s.done ? 'Niet gedaan' : 'Gedaan',
        onclick: () => { toggle(hb, date); onChange(); } }),
      h('div', { class: 'hb-row-main' },
        h('div', { class: 'hb-name' }, hb.name),
        sub ? h('div', { class: 'hb-sub' }, sub) : null),
      h('span', { class: 'hb-pts' }, `${hb.points} pt`));
  });
}

function scoreRing(s, size = 64) {
  const r = 26, c = 2 * Math.PI * r, v = s ?? 0;
  return h('div', { class: 'hb-ring', style: `width:${size}px;height:${size}px`, html:
    `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="${r}" class="hb-ring-bg"/>` +
    `<circle cx="32" cy="32" r="${r}" stroke="${scoreColor(s)}" stroke-dasharray="${c * v / 100} ${c}" transform="rotate(-90 32 32)"/>` +
    `<text x="32" y="38" text-anchor="middle">${s == null ? '–' : s}</text></svg>` });
}

// Compact card for the Vandaag screen: score + tick buttons. Re-renders itself.
export function todayCard() {
  seed();
  const card = h('div', { class: 'hb-card' });
  const draw = () => {
    const d = today();
    card.replaceChildren(
      h('a', { class: 'hb-card-head', href: '#/gewoontes' },
        scoreRing(score(d), 48),
        h('div', {}, h('div', { class: 'hb-name' }, 'Gewoontes'), h('div', { class: 'hb-sub' }, 'Score van vandaag'))),
      h('div', { class: 'group' }, tickRows(d, draw)));
  };
  draw();
  return card;
}

// ---------- Main screen ----------

function renderMain(view) {
  seed();
  let date = today();
  let span = 7;
  const page = h('div', { class: 'page' });

  const draw = () => {
    const s = score(date);
    const last7 = range(today(), 7).map(d => score(d)), prev7 = range(addDays(today(), -7), 7).map(d => score(d));
    const a7 = avg(last7), p7 = avg(prev7);
    const stats = allHabits().map(hb => ({ hb, ...habitStats(hb) }));
    const skipped = stats.filter(x => x.pct != null && x.counted >= 3).sort((a, b) => a.pct - b.pct)[0];

    page.replaceChildren(
      h('h1', { class: 'large-title' }, 'Gewoontes'),

      // Day picker + score
      h('div', { class: 'hb-day' },
        h('button', { class: 'nav-btn icon-only', 'aria-label': 'Vorige dag', onclick: () => { date = addDays(date, -1); draw(); } }, icon('chevL')),
        h('div', { class: 'hb-day-mid' }, scoreRing(s), h('div', { class: 'hb-day-label' }, fmtDay(date))),
        h('button', { class: 'nav-btn icon-only', 'aria-label': 'Volgende dag', disabled: date >= today(),
          onclick: () => { date = addDays(date, 1); draw(); } }, icon('chevR'))),
      h('div', { class: 'group' }, tickRows(date, draw)),
      date === today() ? null : h('p', { class: 'hb-hint' }, 'Je kunt een dag later nog aanvinken, handig voor "in bed voor 22:30".'),

      // Chart
      h('div', { class: 'hb-head' },
        h('h2', { class: 'section-title' }, 'Verloop'),
        h('div', { class: 'td-seg hb-seg' }, [[7, 'Week'], [30, 'Maand']].map(([n, label]) =>
          h('button', { class: n === span ? 'active' : '', onclick: () => { span = n; draw(); } }, label)))),
      chart(range(today(), span)),

      // Stats
      h('div', { class: 'hb-stats' },
        h('div', {}, h('strong', {}, a7 == null ? '–' : String(a7)), h('span', {}, 'gemiddeld, 7 dagen'),
          a7 != null && p7 != null ? h('em', { class: a7 >= p7 ? 'up' : 'down' }, `${a7 >= p7 ? '+' : ''}${a7 - p7} t.o.v. week ervoor`) : null),
        h('div', {}, h('strong', {}, String(goodStreak())), h('span', {}, `goede dagen op rij (${GOOD}+)`))),

      h('h2', { class: 'section-title' }, 'Per gewoonte'),
      h('div', { class: 'group' }, stats.map(x => h('div', { class: 'row hb-row' },
        h('div', { class: 'hb-row-main' },
          h('div', { class: 'hb-name' }, x.hb.name),
          h('div', { class: 'hb-sub' }, x.pct == null ? 'Nog geen gegevens' : `${x.pct}% gedaan, laatste 30 dagen`)),
        x.streak > 1 ? h('span', { class: 'hb-streak' }, `🔥 ${x.streak}`) : null))),
      skipped && skipped.pct < 70
        ? h('p', { class: 'hb-hint' }, `Meest overgeslagen: ${skipped.hb.name.toLowerCase()} (${skipped.pct}%). Tip: koppel het aan iets wat je al doet, bijvoorbeeld "na het tandenpoetsen".`)
        : null,
    );
  };

  view.append(
    h('header', { class: 'nav' },
      h('span'),
      h('a', { class: 'nav-btn', href: '#/gewoontes/bewerk' }, 'Wijzig')),
    page);
  draw();
  const refresh = () => { if (document.visibilityState === 'visible') draw(); };
  document.addEventListener('visibilitychange', refresh);
  return () => document.removeEventListener('visibilitychange', refresh);
}

function chart(dates) {
  const W = 320, H = 120, n = dates.length, gap = n > 10 ? 2 : 8, bw = (W - gap * (n - 1)) / n;
  let bars = '';
  dates.forEach((d, i) => {
    const s = score(d), x = i * (bw + gap), bh = s == null ? 3 : Math.max(3, (H - 20) * s / 100);
    bars += `<rect x="${x.toFixed(1)}" y="${(H - 18 - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="${Math.min(4, bw / 3)}" fill="${scoreColor(s)}"/>`;
    const label = n <= 7 ? WEEKDAYS.find(w => w[0] === weekday(d))[1] : (parse(d).getDate() === 1 || i === 0 || i === n - 1) ? `${parse(d).getDate()}/${parse(d).getMonth() + 1}` : '';
    if (label) bars += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 3}" text-anchor="middle">${label}</text>`;
    if (n <= 7 && s != null) bars += `<text x="${(x + bw / 2).toFixed(1)}" y="${(H - 22 - bh).toFixed(1)}" text-anchor="middle" class="hb-val">${s}</text>`;
  });
  const goodY = (H - 18 - (H - 20) * GOOD / 100).toFixed(1);
  return h('div', { class: 'hb-chart', html:
    `<svg viewBox="0 -12 ${W} ${H + 12}"><line x1="0" x2="${W}" y1="${goodY}" y2="${goodY}" class="hb-goal"/>${bars}</svg>` });
}

// ---------- Edit habits ----------

function renderEdit(view) {
  seed();
  const list = h('div');
  const todosRepeating = () => collection('todos').all().filter(t => t.repeat);

  const draw = () => {
    const all = allHabits();
    const names = new Set(all.map(x => x.name.toLowerCase()));
    list.replaceChildren(
      all.map((hb, i) => card(hb, i, all)),
      h('button', { class: 'hb-add', onclick: () => add('') }, icon('plus'), 'Nieuwe gewoonte'),
      h('h2', { class: 'section-title' }, 'Suggesties'),
      h('p', { class: 'hb-hint' }, 'Begin klein: 3 tot 6 gewoontes werkt beter dan 10. Voeg pas iets toe als je het mist.'),
      h('div', { class: 'td-chips wrap' }, SUGGESTIONS.filter(([n]) => !names.has(n.toLowerCase())).map(([n, p]) =>
        h('button', { class: 'td-chip', onclick: () => add(n, p) }, '+ ', n))),
      !all.some(x => x.auto === 'sport') ? h('button', { class: 'td-chip hb-chip-auto', onclick: () => add('Sporten', 3, { auto: 'sport' }) }, '+ Sporten (automatisch uit Sport)') : null,
      todosRepeating().filter(t => !all.some(x => x.todoId === t.id)).map(t =>
        h('button', { class: 'td-chip hb-chip-auto', onclick: () => add(t.title, 2, { auto: 'todo', todoId: t.id }) }, `+ ${t.title} (automatisch uit Taken)`)),
    );
  };

  const add = (name, points = 2, extra = {}) => {
    const all = allHabits();
    habits.put({ id: uid(), name, points, days: ALL_DAYS, auto: '', order: all.length ? all[all.length - 1].order + 1 : 0, created: Date.now(), ...extra });
    draw();
    if (!name) list.querySelector('.hb-edit:last-of-type input')?.focus();
  };

  const card = (hb, i, all) => {
    const save = () => habits.put(hb);
    const move = dir => {
      const other = all[i + dir]; if (!other) return;
      [hb.order, other.order] = [other.order, hb.order]; habits.put(hb); habits.put(other); draw();
    };
    return h('div', { class: 'td-card hb-edit' },
      h('div', { class: 'hb-edit-top' },
        h('input', { value: hb.name, placeholder: 'Naam, bijv. 10 minuten lezen', oninput: e => { hb.name = e.target.value; save(); } }),
        h('button', { class: 'hb-mini', 'aria-label': 'Omhoog', disabled: i === 0, onclick: () => move(-1) }, '↑'),
        h('button', { class: 'hb-mini danger', 'aria-label': 'Verwijder', onclick: () => {
          if (confirmDelete(hb)) { habits.remove(hb.id); draw(); }
        } }, '✕')),
      h('div', { class: 'hb-edit-line' }, h('span', { class: 'hb-sub' }, 'Punten'),
        h('div', { class: 'td-seg' }, [1, 2, 3].map(p =>
          h('button', { class: hb.points === p ? 'active' : '', onclick: () => { hb.points = p; save(); draw(); } },
            ['', '1 · klein', '2 · normaal', '3 · belangrijk'][p])))),
      hb.auto
        ? h('p', { class: 'hb-sub' }, hb.auto === 'sport'
          ? 'Telt automatisch: afgevinkt als je een training logt in Sport. Telt alleen op dagen met een training in je Agenda.'
          : 'Telt automatisch: afgevinkt als je deze taak afrondt in Taken. Telt alleen op de geplande dagen.')
        : h('div', { class: 'hb-edit-line' }, h('span', { class: 'hb-sub' }, 'Dagen'),
          h('div', { class: 'hb-days' }, WEEKDAYS.map(([d, label]) => {
            const on = (hb.days || ALL_DAYS).includes(d);
            return h('button', { class: 'hb-dayb' + (on ? ' active' : ''), onclick: () => {
              const cur = hb.days || ALL_DAYS;
              const next = on ? cur.filter(x => x !== d) : [...cur, d];
              if (!next.length) return;
              hb.days = next; save(); draw();
            } }, label);
          }))));
  };

  view.append(
    h('header', { class: 'nav' },
      h('a', { class: 'nav-btn', href: '#/gewoontes' }, icon('back'), 'Gewoontes'),
      h('a', { class: 'nav-btn', href: '#/gewoontes', style: 'font-weight:600' }, 'Klaar')),
    h('div', { class: 'page hb-edit-page' }, h('h1', { class: 'large-title' }, 'Wijzig'), list));
  draw();
  // Drop habits left without a name.
  return () => habits.all().filter(x => !x.name.trim()).forEach(x => habits.remove(x.id));
}

function confirmDelete(hb) {
  // Ticks in the past stay stored; removing a habit only stops it counting.
  return window.confirm(`"${hb.name || 'Gewoonte'}" verwijderen? Eerdere scores tellen hem dan ook niet meer mee.`);
}

export default {
  id: 'gewoontes',
  title: 'Gewoontes',
  icon: 'habits',
  render(view, params) {
    if (params[0] === 'bewerk') return renderEdit(view);
    return renderMain(view);
  },
};
