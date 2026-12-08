// Taken: a prioritized personal todo list for things you keep putting off.
//
// A task:
//   { id, title, note, importance: 1|2|3 (hoog|middel|laag), minutes, category,
//     due: 'YYYY-MM-DD' | '', steps: [{ id, text, done }],
//     plan: 'Als ... dan ...', reward: '...',
//     created, touched, done: bool, doneAt }
//
// Motivation features are based on research on procrastination:
//  - Implementation intentions ("Als X, dan Y"): Gollwitzer & Sheeran 2006.
//  - Small next steps + visible progress (goal-gradient): Kivetz et al. 2006.
//  - Starting for just 5 minutes lowers the dread of starting.
//  - A progress log of what you finished (progress principle): Amabile & Kramer 2011.
//  - Self-chosen rewards / temptation bundling: Milkman et al. 2014.
//  - Kind, non-judging wording after a delay (self-forgiveness): Wohl et al. 2010.

import { collection, uid } from '../store.js';
import { h, icon, icons, actionSheet } from '../ui.js';

const todos = collection('todos');

icons.target = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>';
icons.plus = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
icons.trash = '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>';

const IMPORTANCE = { 1: 'Hoog', 2: 'Middel', 3: 'Laag' };
const DURATIONS = [[15, '15 min'], [30, '30 min'], [60, '1 uur'], [120, '2 uur'], [240, '½ dag'], [480, 'Dag']];
const DEFAULT_CATEGORIES = ['Huis', 'Administratie', 'Gezondheid', 'Persoonlijke groei'];
const QUICK = 30;              // minutes or less counts as a quick win
const STALE_DAYS = 14;
const DAY = 864e5;

const WEEKDAYS = [[1, 'ma'], [2, 'di'], [3, 'wo'], [4, 'do'], [5, 'vr'], [6, 'za'], [0, 'zo']];
const REPEATS = [['', 'Nooit'], ['daily', 'Dagelijks'], ['weekly', 'Wekelijks'], ['monthly', 'Maandelijks']];

const durationLabel = m => (DURATIONS.find(d => d[0] === m) || [0, ''])[1];
// Dates as local 'YYYY-MM-DD' strings (not UTC, so midnight in Amsterdam is right).
const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = s => new Date(s + 'T00:00');
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return dstr(d); };
const today = () => dstr(new Date());
const startOfWeek = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return +d; };
const startOfMonth = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(1); return +d; };
// Every completion (one-off or repeating) is logged, so the weekly count includes both.
const log = t => t.doneLog || (t.done && t.doneAt ? [t.doneAt] : []);
const doneThisWeek = () => todos.all().reduce((n, t) => n + log(t).filter(x => x >= startOfWeek()).length, 0);

// ---------- Repeating tasks ----------
// t.repeat: '' | 'daily' | 'weekly' | 'monthly'; t.weekdays: [0..6] (0 = zondag); t.monthDay: 1..31
// t.nextDue: the next date it is planned. Ticking it off (on any day) moves nextDue to the
// next planned date after today, so doing Saturday's chores on Friday also counts.
function nextOccurrence(t, after) {
  if (t.repeat === 'daily') return addDays(after, 1);
  if (t.repeat === 'weekly') {
    const days = t.weekdays && t.weekdays.length ? t.weekdays : [parse(after).getDay()];
    for (let i = 1; i <= 7; i++) { const s = addDays(after, i); if (days.includes(parse(s).getDay())) return s; }
  }
  if (t.repeat === 'monthly') {
    const d = parse(after), day = t.monthDay || 1;
    for (let m = 0; m < 3; m++) {
      const last = new Date(d.getFullYear(), d.getMonth() + m + 1, 0).getDate();
      const c = dstr(new Date(d.getFullYear(), d.getMonth() + m, Math.min(day, last)));
      if (c > after) return c;
    }
  }
  return '';
}
const doneToday = t => t.repeat && t.lastDone && dstr(new Date(t.lastDone)) === today();

function repeatLabel(t) {
  if (t.repeat === 'daily') return 'Elke dag';
  if (t.repeat === 'monthly') return `Elke maand op de ${t.monthDay || 1}e`;
  const days = (t.weekdays || []);
  if (days.length === 7) return 'Elke dag';
  return 'Elke ' + WEEKDAYS.filter(([d]) => days.includes(d)).map(([, l]) => l).join(', ');
}

function nextLabel(t) {
  if (!t.nextDue) return null;
  const days = Math.round((parse(t.nextDue) - parse(today())) / DAY);
  if (days < 0) return { text: 'Nog te doen', cls: 'late' };
  if (days === 0) return { text: 'Vandaag', cls: 'soon' };
  if (days === 1) return { text: 'Morgen', cls: '' };
  if (days < 7) return { text: parse(t.nextDue).toLocaleDateString('nl-NL', { weekday: 'long' }), cls: '' };
  return { text: parse(t.nextDue).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }), cls: '' };
}
const categories = () => [...new Set([...DEFAULT_CATEGORIES, ...todos.all().map(t => t.category).filter(Boolean)])];

function dueLabel(due) {
  if (!due) return null;
  const days = Math.round((parse(due) - parse(today())) / DAY);
  if (days < 0) return { text: 'Verlopen', cls: 'late' };
  if (days === 0) return { text: 'Vandaag', cls: 'soon' };
  if (days === 1) return { text: 'Morgen', cls: 'soon' };
  if (days < 7) return { text: parse(due).toLocaleDateString('nl-NL', { weekday: 'long' }), cls: 'soon' };
  return { text: parse(due).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }), cls: '' };
}

function staleLabel(t) {
  const days = Math.floor((Date.now() - (t.touched || t.created)) / DAY);
  if (days < STALE_DAYS) return null;
  return days < 60 ? `Ligt ${Math.floor(days / 7)} weken stil` : `Ligt ${Math.floor(days / 30)} maanden stil`;
}

// Close this module's popups when navigating away.
window.addEventListener('hashchange', () => document.querySelectorAll('.td-overlay').forEach(el => el.remove()));

const nextStep = t => (t.steps || []).find(s => !s.done && s.text.trim());

// First time the module opens: start with Renzo's Saturday chores as an example.
function seed() {
  if (localStorage.getItem('pa:todos') !== null) return;
  const t = { id: uid(), title: 'Huishouden', note: '', importance: 2, minutes: 120, category: 'Huis', due: '',
    steps: ['Planten water geven', 'Badkamer schoonmaken', 'Toiletten schoonmaken', 'Stofzuigen', 'Afstoffen', 'Met een doekje afnemen']
      .map(text => ({ id: uid(), text, done: false })),
    plan: 'Als ik zaterdag ontbeten heb, dan begin ik met de badkamer', reward: '',
    created: Date.now(), touched: Date.now(), done: false, doneAt: 0, doneLog: [], weekdays: [6] };
  setRepeat(t, 'weekly');
  todos.put(t);
}

function newTask() {
  const t = { id: uid(), title: '', note: '', importance: 2, minutes: 0, category: '', due: '', steps: [],
    plan: '', reward: '', created: Date.now(), touched: Date.now(), done: false, doneAt: 0 };
  todos.put(t);
  history.pushState(null, '', `#/todos/${t.id}?new`);
  window.dispatchEvent(new Event('app:route'));
}

// Shown when a task is finished: progress this week, plus the reward you promised yourself.
function celebrate(t) {
  const n = doneThisWeek();
  const close = () => el.remove();
  const el = h('div', { class: 'sheet-backdrop td-overlay', onclick: e => { if (e.target === el) close(); } },
    h('div', { class: 'sheet' },
      h('div', { class: 'td-card' },
        h('div', { class: 'td-done-mark' }),
        h('h2', {}, 'Afgerond'),
        h('p', { class: 'td-done-title' }, t.title),
        h('p', { class: 'muted' }, n === 1 ? 'Je eerste afgeronde taak deze week.' : `Al ${n} taken afgerond deze week.`),
        t.repeat ? h('p', { class: 'muted' }, `Deze maand ${log(t).filter(x => x >= startOfMonth()).length}× gedaan. Volgende keer: ${nextLabel(t).text.toLowerCase()}.`) : null,
        t.reward ? h('div', { class: 'td-reward' }, h('span', { class: 'muted' }, 'Je hebt verdiend'), h('strong', {}, t.reward)) : null,
        h('button', { class: 'td-primary', onclick: close }, 'Top'))));
  document.body.append(el);
}

function complete(t, done = true) {
  const now = Date.now();
  t.doneLog = log(t);
  t.touched = now;
  if (t.repeat) {
    if (done) {
      t.prevDue = t.nextDue;
      t.doneLog.push(now); t.lastDone = now;
      t.nextDue = nextOccurrence(t, t.nextDue > today() ? t.nextDue : today());
      t.steps.forEach(s => { s.done = false; });   // fresh checklist for next time
    } else if (doneToday(t)) {                      // undo today's tick
      t.doneLog.pop(); t.lastDone = t.doneLog[t.doneLog.length - 1] || 0;
      t.nextDue = t.prevDue || today();
    }
  } else {
    t.done = done; t.doneAt = done ? now : 0;
    if (done) t.doneLog.push(now); else t.doneLog.pop();
  }
  todos.put(t);
  if (done) celebrate(t);
}

// Set or change how a task repeats.
function setRepeat(t, repeat) {
  t.repeat = repeat;
  if (repeat === 'weekly' && !(t.weekdays && t.weekdays.length)) t.weekdays = [new Date().getDay()];
  if (repeat === 'monthly' && !t.monthDay) t.monthDay = new Date().getDate();
  t.nextDue = repeat ? nextOccurrence(t, addDays(today(), -1)) : '';
  if (repeat) { t.done = false; t.due = ''; }
}

// ---------- 5 minute start timer ----------

function startTimer(t, onEnd) {
  const MIN = 5;
  let end = Date.now() + MIN * 60e3, tick;
  t.touched = Date.now(); todos.put(t);
  const time = h('div', { class: 'td-timer-time' });
  const msg = h('p', { class: 'td-timer-msg' });
  const actions = h('div', { class: 'td-timer-actions' });
  const step = nextStep(t);
  const close = () => { clearInterval(tick); el.remove(); onEnd && onEnd(); };

  const running = () => {
    msg.textContent = 'Alleen beginnen. Na 5 minuten mag je stoppen.';
    actions.replaceChildren(h('button', { class: 'td-secondary', onclick: close }, 'Stoppen'));
  };
  const finished = () => {
    time.textContent = '0:00';
    msg.textContent = 'Goed bezig. Je bent begonnen, en dat is het moeilijkste deel.';
    actions.replaceChildren(
      h('button', { class: 'td-primary', onclick: () => { end = Date.now() + MIN * 60e3; running(); run(); } }, 'Nog 5 minuten'),
      h('button', { class: 'td-secondary', onclick: close }, 'Klaar voor nu'));
  };
  const run = () => {
    clearInterval(tick);
    const draw = () => {
      if (!el.isConnected) return clearInterval(tick);
      const left = Math.max(0, end - Date.now());
      time.textContent = `${Math.floor(left / 60e3)}:${String(Math.floor(left / 1e3) % 60).padStart(2, '0')}`;
      if (!left) { clearInterval(tick); finished(); navigator.vibrate && navigator.vibrate(200); }
    };
    draw(); tick = setInterval(draw, 500);
  };

  const el = h('div', { class: 'td-timer td-overlay' },
    h('p', { class: 'muted' }, 'Start 5 minuten'),
    h('h2', {}, t.title),
    step ? h('p', { class: 'td-timer-step' }, 'Eerste stap: ', h('strong', {}, step.text)) : null,
    time, msg, actions);
  document.body.append(el);
  running(); run();
}

// ---------- List ----------

function renderList(view) {
  seed();
  let filter = '';
  let showDone = false;
  const list = h('div', { class: 'list-wrap' });
  const chips = h('div', { class: 'td-chips' });
  const stat = h('div', { class: 'td-stat' });

  todos.all().filter(t => !t.title.trim()).forEach(t => todos.remove(t.id));

  const draw = () => {
    const all = todos.all();
    const inFilter = t => !filter || t.category === filter;
    const repeating = all.filter(t => t.repeat && inFilter(t)).sort((a, b) => a.nextDue.localeCompare(b.nextDue) || a.importance - b.importance);
    const open = all.filter(t => !t.repeat && !t.done && inFilter(t));
    const done = all.filter(t => !t.repeat && t.done && inFilter(t)).sort((a, b) => b.doneAt - a.doneAt);

    const used = [...new Set(all.filter(t => !t.done).map(t => t.category).filter(Boolean))];
    chips.hidden = used.length < 1;
    chips.replaceChildren(...['', ...used].map(c =>
      h('button', { class: 'td-chip' + (c === filter ? ' active' : ''), onclick: () => { filter = c; draw(); } }, c || 'Alles')));

    const n = doneThisWeek();
    stat.replaceChildren(
      h('div', {}, h('strong', {}, String(n)), h('span', {}, 'afgerond deze week')),
      h('div', {}, h('strong', {}, String(all.filter(t => t.repeat ? t.nextDue <= today() : !t.done).length)), h('span', {}, 'open')));

    // Within each importance level: overdue first, then quick wins, then by due date, then oldest first.
    const order = (a, b) => {
      const late = t => (t.due && t.due < today()) ? 0 : 1;
      const quick = t => (t.minutes && t.minutes <= QUICK) ? 0 : 1;
      return late(a) - late(b) || quick(a) - quick(b) || (a.due || '9').localeCompare(b.due || '9') || a.created - b.created;
    };
    const sections = [1, 2, 3].map(level => {
      const items = open.filter(t => t.importance === level).sort(order);
      return items.length ? [h('h2', { class: 'section-title' }, `${IMPORTANCE[level]} prioriteit`),
        h('div', { class: 'group' }, items.map(row))] : [];
    });

    list.replaceChildren(
      ...(repeating.length ? [h('h2', { class: 'section-title' }, 'Terugkerend'), h('div', { class: 'group' }, repeating.map(row))] : []),
      ...sections.flat(),
      open.length || repeating.length ? '' : h('p', { class: 'empty' }, all.some(t => !t.done) ? 'Niets in deze categorie.' : 'Niets te doen. Tik op + om iets toe te voegen.'),
      done.length ? h('button', { class: 'td-done-toggle', onclick: () => { showDone = !showDone; draw(); } },
        `${showDone ? 'Verberg' : 'Toon'} afgerond (${done.length})`) : '',
      showDone && done.length ? h('div', { class: 'group' }, done.slice(0, 50).map(row)) : '',
      h('button', { class: 'td-why', onclick: whySheet }, 'Waarom werkt dit?'),
    );
    const c = open.length + repeating.length; count.textContent = c === 1 ? '1 taak' : `${c} taken`;
  };

  const row = t => {
    if (t.repeat) return repeatRow(t);
    const due = dueLabel(t.due);
    const stale = !t.done && staleLabel(t);
    const step = nextStep(t);
    const steps = (t.steps || []).filter(s => s.text.trim());
    const meta = [
      t.minutes && t.minutes <= QUICK && !t.done ? h('span', { class: 'td-tag quick' }, 'Snelle winst') : null,
      t.minutes ? h('span', {}, durationLabel(t.minutes)) : null,
      steps.length ? h('span', {}, `${steps.filter(s => s.done).length}/${steps.length} stappen`) : null,
      t.category ? h('span', {}, t.category) : null,
      due && !t.done ? h('span', { class: 'td-due ' + due.cls }, due.text) : null,
    ].filter(Boolean);
    return h('div', { class: 'row td-row' + (t.done ? ' is-done' : '') },
      h('button', { class: 'check' + (t.done ? ' done' : ''), 'aria-label': t.done ? 'Niet afgerond' : 'Afronden',
        onclick: () => { complete(t, !t.done); draw(); } }),
      h('a', { class: 'td-row-main', href: `#/todos/${t.id}` },
        h('div', { class: 'td-row-title' }, t.title),
        meta.length ? h('div', { class: 'td-meta' }, meta) : null,
        !t.done && step ? h('div', { class: 'td-next' }, 'Volgende stap: ', step.text) : null,
        !t.done && !step && t.plan ? h('div', { class: 'td-next' }, t.plan) : null,
        stale ? h('div', { class: 'td-stale' }, stale, ' · maak de eerste stap kleiner') : null));
  };

  // Repeating task: ticked = done today. Can be ticked early (counts for the next planned day).
  const repeatRow = t => {
    const ticked = doneToday(t);
    const next = nextLabel(t);
    const steps = (t.steps || []).filter(s => s.text.trim());
    const month = log(t).filter(x => x >= startOfMonth()).length;
    const step = nextStep(t);
    const meta = [
      h('span', {}, repeatLabel(t)),
      // Weekly tasks already say their day, so only show the date when it is close or when done.
      next && (ticked || t.repeat !== 'weekly' || next.cls || next.text === 'Morgen')
        ? h('span', { class: 'td-due ' + (ticked ? '' : next.cls) }, ticked ? `Volgende: ${next.text}` : next.text) : null,
      steps.length && !ticked ? h('span', {}, `${steps.filter(s => s.done).length}/${steps.length} taken`) : null,
      month ? h('span', {}, `${month}× deze maand`) : null,
    ].filter(Boolean);
    return h('div', { class: 'row td-row' + (ticked ? ' is-done' : '') },
      h('button', { class: 'check' + (ticked ? ' done' : ''), 'aria-label': ticked ? 'Niet gedaan' : 'Gedaan',
        onclick: () => { complete(t, !ticked); draw(); } }),
      h('a', { class: 'td-row-main', href: `#/todos/${t.id}` },
        h('div', { class: 'td-row-title' }, t.title),
        h('div', { class: 'td-meta' }, meta),
        !ticked && step && steps.some(s => s.done) ? h('div', { class: 'td-next' }, 'Volgende: ', step.text) : null));
  };

  const count = h('span', { class: 'toolbar-label' });

  view.append(
    h('header', { class: 'nav' },
      h('span'),
      h('a', { class: 'nav-btn icon-only', href: '#/settings', 'aria-label': 'Instellingen' }, icon('gear'))),
    h('div', { class: 'page' },
      h('h1', { class: 'large-title' }, 'Taken'),
      stat, chips, list),
    h('footer', { class: 'toolbar' },
      h('span'), count,
      h('button', { class: 'nav-btn icon-only', 'aria-label': 'Nieuwe taak', onclick: newTask }, icon('plus'))),
  );
  draw();
}

function whySheet() {
  const close = () => el.remove();
  const item = (title, text) => h('div', { class: 'td-why-item' }, h('strong', {}, title), h('p', {}, text));
  const el = h('div', { class: 'sheet-backdrop td-overlay', onclick: e => { if (e.target === el) close(); } },
    h('div', { class: 'sheet' },
      h('div', { class: 'td-card td-why-card' },
        h('h2', {}, 'Waarom werkt dit?'),
        item('Als-dan plan', 'Vooraf bepalen wanneer en waar je begint ("Als ik zaterdag ontbeten heb, dan bel ik de verzekeraar") verdubbelt ongeveer de kans dat je het echt doet. Gollwitzer & Sheeran, 2006.'),
        item('Kleine eerste stap', 'Uitstellen komt vaak doordat een taak vaag of groot voelt. Een concrete, kleine volgende stap maakt beginnen makkelijker, en zichtbare voortgang trekt je naar het einde. Kivetz e.a., 2006.'),
        item('Start 5 minuten', 'Het vervelende gevoel zit vooral vóór het beginnen. Wie eenmaal bezig is, gaat meestal door. Stoppen na 5 minuten mag.'),
        item('Beloning', 'Koppel iets wat je leuk vindt aan het afronden. Zelfgekozen beloningen en "temptation bundling" verhogen aantoonbaar de opvolging. Milkman e.a., 2014.'),
        item('Zie wat je gedaan hebt', 'Kleine zichtbare vooruitgang is een van de sterkste motivatoren. Daarom tellen we je afgeronde taken per week. Amabile & Kramer, 2011.'),
        item('Wees mild', 'Jezelf vergeven voor uitstel vermindert uitstel de volgende keer. Een verlopen datum is geen falen, kies gewoon een nieuw moment. Wohl e.a., 2010.'),
        h('button', { class: 'td-primary', onclick: close }, 'Sluiten'))));
  document.body.append(el);
}

// ---------- Detail / edit ----------

function renderDetail(view, id, isNew) {
  let t = todos.get(id);
  if (!t) { location.replace('#/todos'); return; }
  t.steps = t.steps || [];

  let timer = null;
  const save = (touch = true) => {
    clearTimeout(timer); timer = null;
    if (touch) t.touched = Date.now();
    todos.put(t);
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(save, 400); };
  const flush = () => { if (timer) save(); };
  window.addEventListener('app:flush', flush);

  const autosize = ta => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  const field = (key, attrs = {}, multiline = false) => {
    const el = h(multiline ? 'textarea' : 'input', { rows: multiline ? 1 : null, ...attrs });
    el.value = t[key] || '';
    el.addEventListener('input', () => { t[key] = el.value; if (multiline) autosize(el); later(); });
    return el;
  };

  // Segmented control. With toggle, tapping the active option clears it.
  const segmented = (options, key, toggle) => {
    const wrap = h('div', { class: 'td-seg' });
    const draw = () => wrap.replaceChildren(...options.map(([value, label]) =>
      h('button', { class: t[key] === value ? 'active' : '',
        onclick: () => { t[key] = toggle && t[key] === value ? 0 : value; save(); draw(); } }, label)));
    draw();
    return wrap;
  };

  const importance = segmented([[1, 'Hoog'], [2, 'Middel'], [3, 'Laag']], 'importance', false);
  const minutes = segmented(DURATIONS, 'minutes', true);

  // Category chips with "Anders…" for a new one.
  const cats = h('div', { class: 'td-chips wrap' });
  const drawCats = () => {
    const other = h('input', { class: 'td-chip-input', placeholder: 'Nieuwe categorie', enterkeyhint: 'done',
      onchange: e => { const v = e.target.value.trim(); if (v) { t.category = v; save(); } drawCats(); } });
    cats.replaceChildren(
      ...[...new Set([...categories(), t.category].filter(Boolean))].map(c =>
        h('button', { class: 'td-chip' + (t.category === c ? ' active' : ''),
          onclick: () => { t.category = t.category === c ? '' : c; save(); drawCats(); } }, c)),
      other);
  };
  drawCats();

  // Due date
  const dueInput = h('input', { type: 'date', class: 'td-date' });
  dueInput.value = t.due || '';
  const dueNote = h('p', { class: 'td-hint' });
  const drawDue = () => {
    const late = t.due && t.due < today() && !t.done;
    dueNote.hidden = !late;
    dueNote.textContent = 'Uitgesteld? Dat gebeurt. Kies gewoon een nieuw moment.';
  };
  dueInput.addEventListener('change', () => { t.due = dueInput.value; save(); drawDue(); });
  drawDue();

  // Steps
  const stepsEl = h('div', { class: 'td-steps' });
  const progress = h('div', { class: 'td-progress' }, h('span'));
  const drawSteps = (focusId) => {
    const real = t.steps.filter(x => x.text.trim());
    const pct = real.length ? Math.round(100 * real.filter(s => s.done).length / real.length) : 0;
    progress.hidden = !real.length;
    progress.firstChild.style.width = pct + '%';
    stepsEl.replaceChildren(...t.steps.map(s => {
      const ta = h('textarea', { rows: 1, placeholder: 'Stap', enterkeyhint: 'next' });
      ta.value = s.text;
      ta.addEventListener('input', () => { s.text = ta.value; autosize(ta); later(); });
      ta.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); addStep(t.steps.indexOf(s) + 1); }
        if (e.key === 'Backspace' && !ta.value) { e.preventDefault(); const i = t.steps.indexOf(s); t.steps.splice(i, 1); save(); drawSteps(t.steps[i - 1]?.id); }
      });
      ta.addEventListener('blur', () => { if (!s.text.trim()) { t.steps = t.steps.filter(x => x !== s); save(); setTimeout(() => drawSteps(), 0); } });
      return h('div', { class: 'block is-check' + (s.done ? ' is-done' : ''), 'data-id': s.id },
        h('button', { class: 'check' + (s.done ? ' done' : ''), 'aria-label': 'Stap afvinken',
          onclick: () => {
            s.done = !s.done; save();
            // Repeating task: ticking the last subtask finishes it for this time.
            const real = t.steps.filter(x => x.text.trim());
            if (t.repeat && s.done && real.every(x => x.done)) { complete(t, true); drawRepeat(); drawDone(); }
            drawSteps();
          } }),
        ta);
    }));
    stepsEl.querySelectorAll('textarea').forEach(autosize);
    if (focusId) stepsEl.querySelector(`[data-id="${focusId}"] textarea`)?.focus();
  };
  const addStep = (at = t.steps.length) => {
    const s = { id: uid(), text: '', done: false };
    t.steps.splice(at, 0, s); drawSteps(s.id);
  };
  drawSteps();

  const title = field('title', { class: 'td-title', placeholder: 'Wat moet er gebeuren?' }, true);
  const doneBtn = h('button', { class: 'td-secondary' });
  const isDone = () => t.repeat ? doneToday(t) : t.done;
  const drawDone = () => {
    doneBtn.textContent = t.repeat
      ? (doneToday(t) ? 'Vandaag gedaan (ongedaan maken)' : 'Gedaan')
      : (t.done ? 'Markeer als niet afgerond' : 'Markeer als afgerond');
  };
  doneBtn.addEventListener('click', () => { complete(t, !isDone()); drawDone(); drawRepeat(); drawSteps(); });

  // Repeat: Nooit / Dagelijks / Wekelijks (pick days) / Maandelijks (pick day of month)
  const repeatEl = h('div');
  const deadlineSection = h('div');
  const stepsLabel = h('div', { class: 'td-label' });
  const drawRepeat = () => {
    const seg = h('div', { class: 'td-seg' }, REPEATS.map(([value, label]) =>
      h('button', { class: (t.repeat || '') === value ? 'active' : '',
        onclick: () => { setRepeat(t, value); save(); drawRepeat(); drawDone(); } }, label)));
    const extra = [];
    if (t.repeat === 'weekly') {
      extra.push(h('div', { class: 'td-chips td-days' }, WEEKDAYS.map(([d, l]) =>
        h('button', { class: 'td-chip' + (t.weekdays.includes(d) ? ' active' : ''), onclick: () => {
          const has = t.weekdays.includes(d);
          if (has && t.weekdays.length === 1) return;          // keep at least one day
          t.weekdays = has ? t.weekdays.filter(x => x !== d) : [...t.weekdays, d];
          if (!doneToday(t)) t.nextDue = nextOccurrence(t, addDays(today(), -1));
          else t.nextDue = nextOccurrence(t, today());
          save(); drawRepeat();
        } }, l))));
    }
    if (t.repeat === 'monthly') {
      const inp = h('input', { type: 'number', min: 1, max: 31, inputmode: 'numeric', class: 'td-daynum' });
      inp.value = t.monthDay;
      inp.addEventListener('change', () => {
        t.monthDay = Math.min(31, Math.max(1, parseInt(inp.value) || 1));
        t.nextDue = nextOccurrence(t, doneToday(t) ? today() : addDays(today(), -1));
        save(); drawRepeat();
      });
      extra.push(h('div', { class: 'td-date-row td-month' }, 'Elke maand op dag', inp));
    }
    const next = t.repeat && nextLabel(t);
    if (next) extra.push(h('p', { class: 'td-hint' }, `Volgende keer: ${next.text.toLowerCase()}. Je kunt hem ook op een andere dag afvinken.`));
    repeatEl.replaceChildren(seg, ...extra);
    deadlineSection.hidden = !!t.repeat;
    stepsLabel.textContent = t.repeat ? 'Subtaken' : 'Stappen';
  };
  drawRepeat();
  drawDone();

  const section = (label, ...children) => h('div', { class: 'td-section' }, label ? h('div', { class: 'td-label' }, label) : null, ...children);

  deadlineSection.append(section('Deadline', h('div', { class: 'td-date-row' }, dueInput,
    h('button', { class: 'td-link', onclick: () => { t.due = ''; dueInput.value = ''; save(); drawDue(); } }, 'Wissen')), dueNote));

  const menu = () => actionSheet([
    { label: 'Taak verwijderen', danger: true, action: () => { todos.remove(t.id); t = null; location.hash = '#/todos'; } },
  ]);

  view.append(
    h('header', { class: 'nav' },
      h('a', { class: 'nav-btn', href: '#/todos' }, icon('back'), 'Taken'),
      h('button', { class: 'nav-btn icon-only', 'aria-label': 'Meer', onclick: menu }, icon('more'))),
    h('div', { class: 'page td-detail' },
      h('div', { class: 'td-card' }, title, field('note', { class: 'td-note', placeholder: 'Notitie' }, true)),
      h('button', { class: 'td-primary', onclick: () => { flush(); startTimer(t); } }, 'Start 5 minuten'),
      h('div', { class: 'td-section' }, stepsLabel, progress, h('div', { class: 'td-card' }, stepsEl,
        h('button', { class: 'td-link', onclick: () => addStep() }, '+ Toevoegen')),
        h('p', { class: 'td-hint' }, 'Maak de eerste stap zo klein dat hij binnen 5 minuten kan.')),
      section('Herhalen', repeatEl),
      section('Prioriteit', importance),
      section('Tijd nodig', minutes),
      section('Categorie', cats),
      deadlineSection,
      section('Als-dan plan', h('div', { class: 'td-card' },
        field('plan', { placeholder: 'Als ik zaterdag ontbeten heb, dan…' }, true)),
        h('p', { class: 'td-hint' }, 'Wanneer en waar ga je beginnen?')),
      section('Beloning', h('div', { class: 'td-card' },
        field('reward', { placeholder: 'Als het klaar is, mag ik…' }, true))),
      doneBtn,
    ),
  );
  view.querySelectorAll('.td-detail textarea').forEach(autosize);
  if (isNew) title.focus();

  return () => {
    window.removeEventListener('app:flush', flush);
    if (!t) return;
    flush();
    if (!t.title.trim()) todos.remove(t.id);
  };
}

export default {
  id: 'todos',
  title: 'Taken',
  icon: 'target',
  render(view, params) {
    if (params[0]) {
      const [id, flag] = params[0].split('?');
      return renderDetail(view, id, flag === 'new');
    }
    return renderList(view);
  },
};
