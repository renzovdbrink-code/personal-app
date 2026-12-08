// Sport module: gym (split days), cardio, sports, body weight and a simple coach.
//
// Data (all on the phone, via collection() from store.js):
//   workouts           sessions { id, date 'YYYY-MM-DD', kind 'gym'|'cardio'|'sport', day?, activity?,
//                                 minutes?, km?, entries?: [{ exId, kg, reps }], note?, created }
//   workout-exercises  { id, name, day, order }
//   body-weight        { id, date, kg }
//   workout-settings   one item { id: 'settings', goal, weighDays: [0-6], weighTime: 'HH:MM' }
// Routes: #/sport, #/sport/gym, #/sport/gym/<sessionId>, #/sport/log/<cardio|sport>[/<id>],
//         #/sport/gewicht, #/sport/voortgang, #/sport/oefening/<exId>, #/sport/schema, #/sport/instellingen

import { collection, uid } from '../store.js';
import { h, icon, icons, actionSheet } from '../ui.js';

Object.assign(icons, {
  dumbbell: '<svg viewBox="0 0 24 24"><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/></svg>',
  run: '<svg viewBox="0 0 24 24"><circle cx="14" cy="4.5" r="1.8"/><path d="M8 21l3-6 3 2v4M6 12l3-3.5 4 1 2.5 3 3 .5M13 9.5l-2 5.5"/></svg>',
  ball: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M4 9c4 1 8 4 9.5 11.5M20 15c-4-1-8-4-9.5-11.5"/></svg>',
  scale: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8.5 9a5 5 0 0 1 7 0M12 9.5l1-2"/></svg>',
  chart: '<svg viewBox="0 0 24 24"><path d="M4 20h16M7 16v-4M12 16V7M17 16v-7"/></svg>',
  woTrash: '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/></svg>',
  woChev: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
});

const sessions = collection('workouts');
const exercises = collection('workout-exercises');
const weights = collection('body-weight');
const settingsStore = collection('workout-settings');

const DAYS = [
  { id: 'armen', name: 'Armen & schouders' },
  { id: 'borst', name: 'Borst & rug' },
  { id: 'benen', name: 'Buik & benen' },
];
const STARTERS = {
  armen: ['Shoulder press', 'Lateral raise', 'Biceps curl', 'Hammer curl', 'Triceps pushdown', 'Dips'],
  borst: ['Bench press', 'Incline dumbbell press', 'Chest fly', 'Lat pulldown', 'Seated row', 'Deadlift'],
  benen: ['Squat', 'Leg press', 'Leg extension', 'Leg curl', 'Calf raise', 'Crunches', 'Plank'],
};
const ACTIVITIES = {
  cardio: ['Hardlopen', 'Wandelen', 'Fietsen', 'Zwemmen'],
  sport: ['Padel', 'Tennis', 'Voetbal'],
};
const KIND_LABEL = { gym: 'Gym', cardio: 'Cardio', sport: 'Sport' };
const WEEKDAYS = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];

// ---------- helpers ----------

const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDate(new Date());
const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 864e5);
const weekStart = s => { const d = parseDate(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDate(d); };
const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d); };
const nl = (n, dec = 1) => Number(n).toLocaleString('nl-NL', { maximumFractionDigits: dec });
const fmtKg = kg => kg == null || kg === '' ? '–' : `${nl(kg)} kg`;
const fmtDate = s => {
  const diff = daysBetween(s, today());
  if (diff === 0) return 'Vandaag';
  if (diff === 1) return 'Gisteren';
  if (diff > 1 && diff < 7) return parseDate(s).toLocaleDateString('nl-NL', { weekday: 'long' });
  return parseDate(s).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
};
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const go = path => { location.hash = path; };

function getSettings() {
  return { id: 'settings', goal: 3, weighDays: [3, 0], weighTime: '21:00', ...settingsStore.get('settings') };
}

function ensureStarters() {
  if (exercises.all().length || settingsStore.get('seeded')) return;
  for (const [day, names] of Object.entries(STARTERS)) {
    names.forEach((name, order) => exercises.put({ id: uid(), name, day, order }));
  }
  settingsStore.put({ id: 'seeded' });
}

const allSessions = () => sessions.all().sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
const dayExercises = day => exercises.all().filter(e => e.day === day).sort((a, b) => a.order - b.order);

// All logged weights for one exercise, oldest first: [{ date, kg, reps, sessionId }]
function history(exId, all = allSessions()) {
  const out = [];
  for (const s of all) {
    if (s.kind !== 'gym') continue;
    for (const e of s.entries || []) if (e.exId === exId && e.kg != null) out.push({ date: s.date, kg: e.kg, reps: e.reps, sessionId: s.id });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// Least squares slope in kg per week over the given points.
function trend(points) {
  if (points.length < 3) return null;
  const span = daysBetween(points[0].date, points[points.length - 1].date);
  if (span < 14) return null;
  const xs = points.map(p => daysBetween(points[0].date, p.date) / 7), ys = points.map(p => p.kg);
  const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
  let sxy = 0, sxx = 0;
  xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
  return sxx ? { perWeek: sxy / sxx, mean: my, weeks: span / 7 } : null;
}

function weekCounts(all, weeks) {
  const start = addDays(weekStart(today()), -7 * (weeks - 1));
  const counts = Array.from({ length: weeks }, (_, i) => ({ week: addDays(start, 7 * i), n: 0, minutes: 0 }));
  for (const s of all) {
    if (s.date < start) continue;
    const i = Math.floor(daysBetween(start, s.date) / 7);
    if (counts[i]) { counts[i].n++; counts[i].minutes += s.minutes || 0; }
  }
  return counts;
}

// Consecutive finished weeks (plus this week if already reached) that hit the goal.
function streak(all, goal) {
  const counts = weekCounts(all, 52);
  let n = 0;
  const thisWeek = counts.pop();
  for (let i = counts.length - 1; i >= 0 && counts[i].n >= goal; i--) n++;
  return n + (thisWeek.n >= goal ? 1 : 0);
}

function isWeighDay(st) {
  const d = new Date();
  if (!st.weighDays.includes(d.getDay())) return false;
  return !weights.all().some(w => w.date === today());
}

// ---------- coach ----------
// Looks at long-term trends (8 to 12 weeks), not just the last session.

function coach() {
  const st = getSettings();
  const all = allSessions();
  const tips = [];
  const add = (tone, text, prio) => tips.push({ tone, text, prio });

  if (!all.length) {
    add('tip', 'Log je eerste training. Na een paar weken zie ik hier hoe je ervoor staat en waar je kunt groeien.', 0);
    return tips;
  }

  // Consistency: this week, streak, and last 4 weeks vs the 4 before.
  const wc = weekCounts(all, 9);
  const thisWeek = wc[wc.length - 1].n;
  const recent = wc.slice(4, 8).reduce((a, w) => a + w.n, 0) / 4;
  const before = wc.slice(0, 4).reduce((a, w) => a + w.n, 0) / 4;
  const left = st.goal - thisWeek;
  const daysLeft = 7 - ((new Date().getDay() + 6) % 7);
  if (left <= 0) add('good', `Weekdoel gehaald: ${thisWeek} van ${st.goal} trainingen deze week.`, 5);
  else if (left >= daysLeft) add('warn', `Nog ${left} training${left > 1 ? 'en' : ''} nodig en nog ${daysLeft} dag${daysLeft > 1 ? 'en' : ''} deze week. Plan ze vandaag in.`, 9);
  else add('tip', `Nog ${left} training${left > 1 ? 'en' : ''} voor je weekdoel van ${st.goal}.`, 4);

  const s = streak(all, st.goal);
  if (s >= 2) add('good', `${s} weken op rij je doel gehaald. Hou die reeks vast!`, 6);
  if (before > 0 && recent < before * 0.7) add('warn', `Je traint de laatste 4 weken minder (${nl(recent)} per week, daarvoor ${nl(before)}). Kleine sessie is beter dan geen sessie.`, 8);
  else if (before > 0 && recent > before * 1.2) add('good', `Je traint vaker dan een maand geleden (${nl(recent)} per week, was ${nl(before)}).`, 5);

  // Exercises: long-term trend, records, plateaus and neglected ones.
  const ninety = addDays(today(), -84);
  const neglected = [], records = [], rising = [];
  for (const ex of exercises.all()) {
    const hist = history(ex.id, all);
    if (!hist.length) continue;
    const last = hist[hist.length - 1];
    const recentHist = hist.filter(p => p.date >= ninety);
    const t = trend(recentHist);
    const best = Math.max(...hist.slice(0, -1).map(p => p.kg), -Infinity);
    if (daysBetween(last.date, today()) <= 7 && last.kg > best && hist.length > 1) records.push(`${ex.name} (${fmtKg(last.kg)})`);
    if (t && t.weeks >= 4) {
      const pctMonth = (t.perWeek * 4.3 / t.mean) * 100;
      if (pctMonth >= 3) rising.push({ name: ex.name, month: t.perWeek * 4.3 });
      else if (recentHist.length >= 4 && pctMonth < 1) {
        add('tip', `${ex.name} staat al ${Math.round(t.weeks)} weken rond ${fmtKg(Math.round(t.mean * 2) / 2)}. Probeer meer herhalingen met hetzelfde gewicht, of 2,5 kg erbij met minder herhalingen.`, 6);
      }
    }
    const lastThree = hist.slice(-3);
    if (lastThree.length === 3 && lastThree.every(p => p.kg === last.kg) && !(t && t.weeks >= 4)) {
      add('tip', `${ex.name}: 3 keer ${fmtKg(last.kg)}. Tijd voor ${fmtKg(last.kg + 2.5)}?`, 5);
    }
    if (daysBetween(last.date, today()) > 21) neglected.push({ ex, days: daysBetween(last.date, today()) });
  }
  const listNames = arr => arr.length > 1 ? `${arr.slice(0, -1).join(', ')} en ${arr[arr.length - 1]}` : arr[0];
  if (records.length) add('good', `Nieuw${records.length > 1 ? 'e records' : ' record'} deze week: ${listNames(records.slice(0, 4))}${records.length > 4 ? ` en nog ${records.length - 4}` : ''}.`, 7);
  if (rising.length) {
    rising.sort((a, b) => b.month - a.month);
    const avg = rising.reduce((a, r) => a + r.month, 0) / rising.length;
    add('good', rising.length > 3
      ? `${rising.length} oefeningen gaan de laatste maanden omhoog, gemiddeld +${nl(avg)} kg per maand. Sterkste stijger: ${rising[0].name}.`
      : `Stijgend over de laatste maanden: ${listNames(rising.map(r => `${r.name} (+${nl(r.month)} kg/mnd)`))}.`, 3);
  }
  neglected.sort((a, b) => b.days - a.days);
  if (neglected.length) {
    const names = neglected.slice(0, 3).map(n => n.ex.name).join(', ');
    add('tip', `Al een tijd niet gedaan: ${names}. Pak ${neglected.length > 1 ? 'er een' : 'hem'} mee bij je volgende gymsessie.`, 4);
  }

  // Balance between the three gym days over the last 8 weeks.
  const gym8 = all.filter(x => x.kind === 'gym' && x.date >= addDays(today(), -56));
  if (gym8.length >= 4) {
    const per = DAYS.map(d => ({ d, n: gym8.filter(x => x.day === d.id).length })).sort((a, b) => a.n - b.n);
    if (per[0].n * 2 < per[2].n) add('tip', `${per[0].d.name} doe je het minst (${per[0].n}× in 8 weken, ${per[2].d.name} ${per[2].n}×). Kies die de volgende keer.`, 6);
  }

  // Cardio and sports minutes: last 4 weeks vs the 4 before.
  const mins = (from, to) => all.filter(x => x.kind !== 'gym' && x.date >= from && x.date < to).reduce((a, x) => a + (x.minutes || 0), 0);
  const m1 = mins(addDays(today(), -27), addDays(today(), 1)), m0 = mins(addDays(today(), -55), addDays(today(), -27));
  if (m1 && m0 && m1 > m0 * 1.2) add('good', `Meer cardio en sport dan vorige maand: ${Math.round(m1 / 60 * 10) / 10} uur tegen ${Math.round(m0 / 60 * 10) / 10} uur.`, 3);
  else if (m0 && m1 < m0 * 0.6) add('tip', `Minder cardio en sport dan vorige maand (${Math.round(m1)} min tegen ${Math.round(m0)} min). Een wandeling telt ook.`, 4);

  // Body weight: 4 week trend.
  const w = weights.all().sort((a, b) => a.date.localeCompare(b.date)).filter(x => x.date >= addDays(today(), -56));
  const wt = trend(w);
  if (wt && wt.weeks >= 3) {
    const dir = wt.perWeek > 0.1 ? 'omhoog' : wt.perWeek < -0.1 ? 'omlaag' : 'stabiel';
    add('tip', dir === 'stabiel' ? `Je gewicht is stabiel over de laatste ${Math.round(wt.weeks)} weken.` :
      `Je gewicht gaat ${dir}, gemiddeld ${nl(Math.abs(wt.perWeek), 2)} kg per week over ${Math.round(wt.weeks)} weken.`, 2);
  }
  if (isWeighDay(st)) add('tip', `Vandaag is weegdag. Weeg je vanavond rond ${st.weighTime} en vul het in.`, 7);

  return tips.sort((a, b) => b.prio - a.prio);
}

// ---------- small UI pieces ----------

function nav(backHref, backLabel, ...right) {
  return h('header', { class: 'nav' },
    backHref ? h('a', { class: 'nav-btn', href: backHref }, icon('back'), backLabel) : h('span'),
    h('div', { class: 'wo-nav-right' }, ...right));
}

function tipCard(t) {
  return h('div', { class: `wo-tip ${t.tone}` }, h('span', { class: 'wo-dot' }), h('span', {}, t.text));
}

// Single series line chart with tap-for-value. points: [{ date, kg }]
function lineChart(points, unit = 'kg') {
  if (points.length < 2) return h('p', { class: 'muted small' }, 'Na twee metingen verschijnt hier een grafiek.');
  const W = 340, H = 160, L = 34, R = 10, T = 12, B = 22;
  const xs = points.map(p => parseDate(p.date).getTime());
  const ys = points.map(p => p.kg);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo < 2) { lo -= 1; hi += 1; }
  const pad_ = (hi - lo) * 0.1; lo -= pad_; hi += pad_;
  const x0 = xs[0], x1 = xs[xs.length - 1] === x0 ? x0 + 1 : xs[xs.length - 1];
  const X = t => L + (t - x0) / (x1 - x0) * (W - L - R);
  const Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const ns = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'wo-chart', role: 'img' });
  for (let i = 0; i <= 3; i++) {
    const v = lo + (hi - lo) * i / 3, y = Y(v);
    svg.append(el('line', { x1: L, x2: W - R, y1: y, y2: y, class: 'grid' }));
    const tx = el('text', { x: L - 6, y: y + 4, class: 'axis', 'text-anchor': 'end' }); tx.textContent = nl(v, 0); svg.append(tx);
  }
  [0, points.length - 1].forEach((i, k) => {
    const tx = el('text', { x: X(xs[i]), y: H - 6, class: 'axis', 'text-anchor': k ? 'end' : 'start' });
    tx.textContent = parseDate(points[i].date).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }); svg.append(tx);
  });
  svg.append(el('path', { d: points.map((p, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)},${Y(p.kg).toFixed(1)}`).join(''), class: 'line' }));
  const last = points.length - 1;
  svg.append(el('circle', { cx: X(xs[last]), cy: Y(ys[last]), r: 4, class: 'end' }));
  const cross = el('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' });
  const dot = el('circle', { r: 4.5, class: 'end', visibility: 'hidden' });
  svg.append(cross, dot);
  const label = h('div', { class: 'wo-chart-label' },
    `Laatste: ${nl(ys[last])} ${unit} · ${fmtDate(points[last].date)}`);
  const pick = e => {
    const r = svg.getBoundingClientRect();
    const px = ((e.touches ? e.touches[0].clientX : e.clientX) - r.left) / r.width * W;
    let best = 0;
    xs.forEach((t, i) => { if (Math.abs(X(t) - px) < Math.abs(X(xs[best]) - px)) best = i; });
    const x = X(xs[best]), y = Y(ys[best]);
    cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('visibility', 'visible');
    const reps = points[best].reps ? ` × ${points[best].reps}` : '';
    label.textContent = `${nl(ys[best])} ${unit}${reps} · ${fmtDate(points[best].date)}`;
  };
  svg.addEventListener('pointerdown', pick);
  svg.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') pick(e); });
  return h('div', { class: 'wo-chart-wrap' }, svg, label);
}

// Bars: sessions per week, with the goal as a dashed line.
function weekBars(counts, goal) {
  const W = 340, H = 130, B = 20, T = 10;
  const max = Math.max(goal + 1, ...counts.map(c => c.n));
  const bw = (W - 8) / counts.length;
  const ns = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'wo-chart', role: 'img' });
  const Y = v => T + (1 - v / max) * (H - T - B);
  const label = h('div', { class: 'wo-chart-label' }, `Doel: ${goal} per week. Tik op een week.`);
  counts.forEach((c, i) => {
    const x = 4 + i * bw + 3, w = bw - 6;
    if (c.n) {
      const y = Y(c.n);
      svg.append(el('path', { d: `M${x},${H - B}V${y + 4}q0,-4 4,-4h${w - 8}q4,0 4,4V${H - B}Z`, class: c.n >= goal ? 'bar hit' : 'bar' }));
    }
    const hit = el('rect', { x: 4 + i * bw, y: 0, width: bw, height: H, fill: 'transparent' });
    hit.addEventListener('pointerdown', () => {
      label.textContent = `Week van ${parseDate(c.week).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}: ${c.n} training${c.n === 1 ? '' : 'en'}${c.minutes ? `, ${c.minutes} min cardio/sport` : ''}`;
    });
    svg.append(hit);
    if (i === counts.length - 1 || i % 4 === 0) {
      const tx = el('text', { x: x + w / 2, y: H - 5, class: 'axis', 'text-anchor': 'middle' });
      tx.textContent = i === counts.length - 1 ? 'nu' : parseDate(c.week).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
      svg.append(tx);
    }
  });
  svg.append(el('line', { x1: 4, x2: W - 4, y1: Y(goal), y2: Y(goal), class: 'goal' }));
  return h('div', { class: 'wo-chart-wrap' }, svg, label);
}

// ---------- screens ----------

function renderHome(view) {
  const st = getSettings();
  const all = allSessions();
  const wc = weekCounts(all, 1)[0];
  const tips = coach();
  const ws = weekStart(today());
  const dots = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(ws, i);
    const kinds = [...new Set(all.filter(s => s.date === d).map(s => s.kind))];
    return h('div', { class: 'wo-day' + (d === today() ? ' today' : '') },
      h('span', { class: 'wo-day-name' }, WEEKDAYS[(i + 1) % 7]),
      h('span', { class: 'wo-day-dot' + (kinds.length ? ' on' : '') }, kinds.length ? String(kinds.length > 1 ? kinds.length : '') : ''));
  });

  const weighBanner = isWeighDay(st) ? h('a', { class: 'wo-banner', href: '#/sport/gewicht' },
    icon('scale'), h('span', {}, h('b', {}, 'Vanavond wegen'), h('br'), `Rond ${st.weighTime}, tik om in te vullen`), icon('woChev')) : null;

  const quick = (href, ic, label) => h('a', { class: 'wo-quick', href }, icon(ic), h('span', {}, label));

  const recent = all.slice(0, 8);
  view.append(
    nav(null, null,
      h('a', { class: 'nav-btn icon-only', href: '#/sport/voortgang', 'aria-label': 'Voortgang' }, icon('chart')),
      h('a', { class: 'nav-btn icon-only', href: '#/sport/instellingen', 'aria-label': 'Instellingen' }, icon('gear'))),
    h('div', { class: 'page wo' },
      h('h1', { class: 'large-title' }, 'Sport'),
      weighBanner,
      h('div', { class: 'group wo-week' },
        h('div', { class: 'wo-week-head' },
          h('span', { class: 'wo-big' }, `${wc.n}`, h('small', {}, ` / ${st.goal}`)),
          h('span', { class: 'muted' }, 'trainingen deze week'),
          h('span', { class: 'wo-streak' }, streak(all, st.goal) ? `${streak(all, st.goal)} wkn op rij` : '')),
        h('div', { class: 'wo-days' }, dots)),
      h('div', { class: 'wo-quick-grid' },
        quick('#/sport/gym', 'dumbbell', 'Gym'),
        quick('#/sport/log/cardio', 'run', 'Cardio'),
        quick('#/sport/log/sport', 'ball', 'Sport'),
        quick('#/sport/gewicht', 'scale', 'Gewicht')),
      h('h2', { class: 'section-title' }, 'Coach'),
      h('div', { class: 'wo-tips' }, tips.slice(0, 3).map(tipCard)),
      tips.length > 3 ? h('a', { class: 'wo-more', href: '#/sport/voortgang' }, `Alle ${tips.length} tips en je voortgang`) : null,
      h('h2', { class: 'section-title' }, 'Recent'),
      recent.length ? h('div', { class: 'group' }, recent.map(sessionRow)) :
        h('p', { class: 'muted small' }, 'Nog niks gelogd. Kies hierboven Gym, Cardio of Sport.')));
}

export function sessionTitle(s) {
  if (s.kind === 'gym') return DAYS.find(d => d.id === s.day)?.name || 'Gym';
  return s.activity || KIND_LABEL[s.kind];
}
function sessionSub(s) {
  if (s.kind === 'gym') return `${(s.entries || []).length} oefening${(s.entries || []).length === 1 ? '' : 'en'}`;
  return [s.minutes ? `${s.minutes} min` : '', s.km ? `${nl(s.km)} km` : ''].filter(Boolean).join(' · ') || KIND_LABEL[s.kind];
}
function sessionRow(s) {
  const href = s.kind === 'gym' ? `#/sport/gym/${s.id}` : `#/sport/log/${s.kind}/${s.id}`;
  return h('a', { class: 'row wo-row', href },
    h('span', { class: `wo-kind ${s.kind}` }, icon(s.kind === 'gym' ? 'dumbbell' : s.kind === 'cardio' ? 'run' : 'ball')),
    h('span', { class: 'wo-row-main' },
      h('span', { class: 'row-title' }, sessionTitle(s)),
      h('span', { class: 'row-sub' }, h('span', { class: 'row-date' }, fmtDate(s.date)), h('span', {}, sessionSub(s)))));
}

// Gym: choose a day.
function renderGymPick(view) {
  const all = allSessions();
  view.append(nav('#/sport', 'Sport'),
    h('div', { class: 'page wo' },
      h('h1', { class: 'large-title' }, 'Gym'),
      h('p', { class: 'muted small' }, 'Welke dag train je vandaag?'),
      h('div', { class: 'group' }, DAYS.map(d => {
        const last = all.find(s => s.kind === 'gym' && s.day === d.id);
        return h('button', { class: 'row wo-row wo-pick', onclick: () => {
          const s = { id: uid(), kind: 'gym', day: d.id, date: today(), entries: [], created: Date.now() };
          sessions.put(s);
          go(`#/sport/gym/${s.id}`);
        } },
          h('span', { class: 'wo-row-main' },
            h('span', { class: 'row-title' }, d.name),
            h('span', { class: 'row-sub' }, last ? `Laatst: ${fmtDate(last.date)}` : 'Nog niet gedaan')),
          icon('woChev'));
      })),
      h('a', { class: 'wo-more', href: '#/sport/schema' }, 'Oefeningen per dag aanpassen')));
}

// Gym: log a session. Tap an exercise to mark it done; last weight is filled in.
function renderGymSession(view, id) {
  const s = sessions.get(id);
  if (!s) return go('#/sport');
  const all = allSessions().filter(x => x.id !== s.id && x.date <= s.date);
  const list = h('div', { class: 'group' });
  const save = () => sessions.put(s);

  const draw = () => {
    const exs = dayExercises(s.day);
    list.replaceChildren(...exs.map(ex => {
      const hist = history(ex.id, all);
      const prev = hist[hist.length - 1];
      const best = hist.length ? Math.max(...hist.map(p => p.kg)) : null;
      const entry = (s.entries || []).find(e => e.exId === ex.id);
      const prevText = prev ? `Vorige: ${fmtKg(prev.kg)}${prev.reps ? ` × ${prev.reps}` : ''} · ${fmtDate(prev.date)}` : 'Eerste keer';
      const check = h('button', { class: 'check' + (entry ? ' done' : ''), 'aria-label': 'Gedaan', onclick: () => {
        if (entry) s.entries = s.entries.filter(e => e !== entry);
        else s.entries.push({ exId: ex.id, kg: prev ? prev.kg : null, reps: null });
        save(); draw();
      } });
      const row = h('div', { class: 'wo-ex' + (entry ? ' on' : '') },
        check,
        h('div', { class: 'wo-ex-main' },
          h('a', { class: 'row-title', href: `#/sport/oefening/${ex.id}` }, ex.name),
          h('div', { class: 'row-sub' }, prevText)));
      if (entry) {
        const kg = h('input', { class: 'wo-num', inputmode: 'decimal', value: entry.kg ?? '', placeholder: 'kg',
          oninput: e => { entry.kg = num(e.target.value); save(); updatePr(); } });
        const reps = h('input', { class: 'wo-num small', inputmode: 'numeric', value: entry.reps ?? '', placeholder: 'herh.',
          oninput: e => { entry.reps = num(e.target.value); save(); } });
        const step = d => () => { entry.kg = Math.max(0, (entry.kg || 0) + d); kg.value = nl(entry.kg); save(); updatePr(); };
        const pr = h('span', { class: 'wo-pr' });
        const updatePr = () => { pr.textContent = best != null && entry.kg > best ? 'Record!' : ''; };
        updatePr();
        row.append(h('div', { class: 'wo-ex-inputs' },
          h('button', { class: 'wo-step', onclick: step(-2.5) }, '−'),
          kg, h('span', { class: 'muted' }, 'kg'),
          h('button', { class: 'wo-step', onclick: step(2.5) }, '+'),
          reps, pr));
      }
      return row;
    }), h('button', { class: 'list-btn', onclick: () => {
      const name = prompt('Naam van de oefening');
      if (!name || !name.trim()) return;
      exercises.put({ id: uid(), name: name.trim(), day: s.day, order: dayExercises(s.day).length });
      draw();
    } }, '+ Oefening toevoegen'));
  };
  draw();

  const dateInput = h('input', { type: 'date', class: 'wo-date', value: s.date, onchange: e => { if (e.target.value) { s.date = e.target.value; save(); } } });

  view.append(
    nav('#/sport', 'Sport', h('button', { class: 'nav-btn', onclick: () => actionSheet([
      { label: 'Training verwijderen', danger: true, action: () => { sessions.remove(s.id); go('#/sport'); } },
    ]) }, icon('more'))),
    h('div', { class: 'page wo' },
      h('h1', { class: 'large-title' }, DAYS.find(d => d.id === s.day)?.name || 'Gym'),
      h('div', { class: 'wo-meta' }, dateInput, h('span', { class: 'muted' }, 'Vink aan wat je doet. Herhalingen mag je leeg laten.')),
      list,
      h('a', { class: 'wo-done', href: '#/sport' }, 'Klaar')));

  // Drop a gym session that was opened but never used.
  return () => { const cur = sessions.get(s.id); if (cur && !(cur.entries || []).length) sessions.remove(s.id); };
}

// Cardio or sport: one simple form.
function renderLog(view, kind, id, prefill = {}) {
  const existing = id ? sessions.get(id) : null;
  const s = existing || { id: uid(), kind, date: today(), activity: ACTIVITIES[kind][0], minutes: null, km: null, created: Date.now(), ...prefill };
  const used = [...new Set(sessions.all().filter(x => x.kind === kind).map(x => x.activity))];
  const options = [...new Set([...ACTIVITIES[kind], ...used])];
  const chips = h('div', { class: 'wo-chips' });
  const drawChips = () => chips.replaceChildren(...options.map(a =>
    h('button', { class: 'wo-chip' + (a === s.activity ? ' on' : ''), onclick: () => { s.activity = a; drawChips(); } }, a)),
    h('button', { class: 'wo-chip', onclick: () => {
      const a = prompt('Welke activiteit?');
      if (a && a.trim()) { options.push(a.trim()); s.activity = a.trim(); drawChips(); }
    } }, '+ Andere'));
  drawChips();

  const field = (label, input) => h('label', { class: 'wo-field' }, h('span', {}, label), input);
  const minutes = h('input', { class: 'wo-num', inputmode: 'numeric', placeholder: '0', value: s.minutes ?? '' });
  const km = h('input', { class: 'wo-num', inputmode: 'decimal', placeholder: '0', value: s.km != null ? nl(s.km) : '' });
  const date = h('input', { type: 'date', class: 'wo-date', value: s.date });

  view.append(
    nav('#/sport', 'Sport', existing ? h('button', { class: 'nav-btn', onclick: () => actionSheet([
      { label: 'Verwijderen', danger: true, action: () => { sessions.remove(s.id); go('#/sport'); } },
    ]) }, icon('more')) : null),
    h('div', { class: 'page wo' },
      h('h1', { class: 'large-title' }, KIND_LABEL[kind]),
      chips,
      h('div', { class: 'group wo-form' },
        field('Datum', date),
        field('Duur (min)', minutes),
        kind === 'cardio' ? field('Afstand (km)', km) : null),
      h('button', { class: 'wo-done', onclick: () => {
        Object.assign(s, { date: date.value || today(), minutes: num(minutes.value), km: kind === 'cardio' ? num(km.value) : null });
        sessions.put(s);
        go('#/sport');
      } }, 'Opslaan')));
}

function renderWeight(view, preDate) {
  const list = () => weights.all().sort((a, b) => a.date.localeCompare(b.date));
  const last = list().slice(-1)[0];
  const kg = h('input', { class: 'wo-num big', inputmode: 'decimal', placeholder: last ? nl(last.kg) : '0,0' });
  const date = h('input', { type: 'date', class: 'wo-date', value: preDate || today() });
  const body = h('div');
  const draw = () => {
    const all = list();
    body.replaceChildren(
      h('h2', { class: 'section-title' }, 'Verloop'),
      h('div', { class: 'group wo-pad' }, lineChart(all.slice(-40))),
      all.length ? h('h2', { class: 'section-title' }, 'Metingen') : null,
      all.length ? h('div', { class: 'group' }, all.slice().reverse().slice(0, 30).map(w =>
        h('div', { class: 'row wo-line' }, h('span', {}, fmtDate(w.date)), h('b', {}, fmtKg(w.kg)),
          h('button', { class: 'wo-del', 'aria-label': 'Verwijder', onclick: () => { weights.remove(w.id); draw(); } }, icon('woTrash'))))) : null);
  };
  draw();
  view.append(nav('#/sport', 'Sport'),
    h('div', { class: 'page wo' },
      h('h1', { class: 'large-title' }, 'Gewicht'),
      h('div', { class: 'group wo-form' },
        h('label', { class: 'wo-field' }, h('span', {}, 'Gewicht (kg)'), kg),
        h('label', { class: 'wo-field' }, h('span', {}, 'Datum'), date)),
      h('button', { class: 'wo-done', onclick: () => {
        const v = num(kg.value);
        if (v == null) return kg.focus();
        const d = date.value || today();
        const same = weights.all().find(w => w.date === d);
        weights.put({ id: same ? same.id : uid(), date: d, kg: v });
        kg.value = ''; kg.placeholder = nl(v); draw();
      } }, 'Opslaan'),
      body));
}

function renderProgress(view) {
  const st = getSettings();
  const all = allSessions();
  const tips = coach();
  const exRows = exercises.all().map(ex => {
    const hist = history(ex.id, all);
    if (!hist.length) return null;
    const last = hist[hist.length - 1];
    const t = trend(hist.filter(p => p.date >= addDays(today(), -84)));
    return { ex, last, best: Math.max(...hist.map(p => p.kg)), t };
  }).filter(Boolean).sort((a, b) => b.last.date.localeCompare(a.last.date));

  const byKind = k => all.filter(s => s.kind === k && s.date >= addDays(today(), -27));
  const minutes = k => byKind(k).reduce((a, s) => a + (s.minutes || 0), 0);

  view.append(nav('#/sport', 'Sport'),
    h('div', { class: 'page wo' },
      h('h1', { class: 'large-title' }, 'Voortgang'),
      h('h2', { class: 'section-title' }, 'Coach'),
      h('div', { class: 'wo-tips' }, tips.map(tipCard)),
      h('h2', { class: 'section-title' }, 'Trainingen per week'),
      h('div', { class: 'group wo-pad' }, weekBars(weekCounts(all, 12), st.goal)),
      h('h2', { class: 'section-title' }, 'Laatste 4 weken'),
      h('div', { class: 'wo-stats' },
        ['gym', 'cardio', 'sport'].map(k => h('div', { class: 'group wo-stat' },
          h('span', { class: 'muted' }, KIND_LABEL[k]),
          h('b', {}, `${byKind(k).length}×`),
          k !== 'gym' ? h('span', { class: 'muted small' }, `${minutes(k)} min`) : h('span', { class: 'muted small' }, 'sessies')))),
      h('h2', { class: 'section-title' }, 'Oefeningen'),
      exRows.length ? h('div', { class: 'group' }, exRows.map(({ ex, last, best, t }) => {
        const month = t && t.weeks >= 3 ? t.perWeek * 4.3 : null;
        return h('a', { class: 'row wo-row', href: `#/sport/oefening/${ex.id}` },
          h('span', { class: 'wo-row-main' },
            h('span', { class: 'row-title' }, ex.name),
            h('span', { class: 'row-sub' }, `${fmtKg(last.kg)} · record ${fmtKg(best)} · ${fmtDate(last.date)}`)),
          month != null ? h('span', { class: 'wo-trend ' + (month > 0.2 ? 'up' : month < -0.2 ? 'down' : '') },
            `${month > 0 ? '+' : ''}${nl(month)} kg/mnd`) : null,
          icon('woChev'));
      })) : h('p', { class: 'muted small' }, 'Log een paar gymsessies, dan zie je hier per oefening hoe je vooruit gaat.'),
      h('h2', { class: 'section-title' }, 'Lichaamsgewicht'),
      h('div', { class: 'group wo-pad' }, lineChart(weights.all().sort((a, b) => a.date.localeCompare(b.date)).slice(-40)))));
}

function renderExercise(view, exId) {
  const ex = exercises.get(exId);
  if (!ex) return go('#/sport/voortgang');
  const hist = history(ex.id);
  const t = trend(hist.filter(p => p.date >= addDays(today(), -84)));
  const best = hist.length ? Math.max(...hist.map(p => p.kg)) : null;
  view.append(nav('javascript:history.back()', 'Terug', h('button', { class: 'nav-btn', onclick: () => actionSheet([
    { label: 'Naam wijzigen', action: () => { const n = prompt('Nieuwe naam', ex.name); if (n && n.trim()) { ex.name = n.trim(); exercises.put(ex); window.dispatchEvent(new Event('app:route')); } } },
  ]) }, icon('more'))),
    h('div', { class: 'page wo' },
      h('h1', { class: 'large-title' }, ex.name),
      h('div', { class: 'wo-stats' },
        h('div', { class: 'group wo-stat' }, h('span', { class: 'muted' }, 'Record'), h('b', {}, fmtKg(best))),
        h('div', { class: 'group wo-stat' }, h('span', { class: 'muted' }, 'Keer gedaan'), h('b', {}, String(hist.length))),
        h('div', { class: 'group wo-stat' }, h('span', { class: 'muted' }, 'Trend'), h('b', {}, t && t.weeks >= 3 ? `${t.perWeek >= 0 ? '+' : ''}${nl(t.perWeek * 4.3)}` : '–'), h('span', { class: 'muted small' }, 'kg per maand'))),
      h('div', { class: 'group wo-pad' }, lineChart(hist)),
      hist.length ? h('h2', { class: 'section-title' }, 'Geschiedenis') : null,
      hist.length ? h('div', { class: 'group' }, hist.slice().reverse().map(p =>
        h('div', { class: 'row wo-line' }, h('span', {}, fmtDate(p.date)), h('b', {}, `${fmtKg(p.kg)}${p.reps ? ` × ${p.reps}` : ''}`)))) : null));
}

// Edit which exercises belong to each gym day.
function renderSchema(view) {
  const body = h('div');
  const draw = () => body.replaceChildren(...DAYS.flatMap(d => [
    h('h2', { class: 'section-title' }, d.name),
    h('div', { class: 'group' },
      dayExercises(d.id).map((ex, i, arr) => h('div', { class: 'row wo-line' },
        h('span', {}, ex.name),
        h('span', { class: 'wo-row-actions' },
          i > 0 ? h('button', { class: 'wo-step', 'aria-label': 'Omhoog', onclick: () => {
            const prev = arr[i - 1]; [ex.order, prev.order] = [prev.order, ex.order];
            if (ex.order === prev.order) ex.order--; exercises.put(ex); exercises.put(prev); draw();
          } }, '↑') : null,
          h('button', { class: 'wo-del', 'aria-label': 'Verwijder', onclick: () => actionSheet([
            { label: `${ex.name} verwijderen`, danger: true, action: () => { exercises.remove(ex.id); draw(); } },
          ]) }, icon('woTrash'))))),
      h('button', { class: 'list-btn', onclick: () => {
        const name = prompt(`Nieuwe oefening voor ${d.name}`);
        if (name && name.trim()) { exercises.put({ id: uid(), name: name.trim(), day: d.id, order: Date.now() }); draw(); }
      } }, '+ Oefening toevoegen')),
  ]));
  draw();
  view.append(nav('#/sport/gym', 'Gym'),
    h('div', { class: 'page wo' }, h('h1', { class: 'large-title' }, 'Oefeningen'),
      h('p', { class: 'muted small' }, 'Verwijderen haalt een oefening van de lijst. Eerder gelogde gewichten blijven in je back-up.'),
      body));
}

// Calendar file with a repeating weigh-in reminder, so iPhone Calendar can notify.
function weighIcs(st) {
  const byday = st.weighDays.map(d => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(',');
  const [hh, mm] = st.weighTime.split(':');
  const start = today().replace(/-/g, '') + `T${hh}${mm}00`;
  const end = today().replace(/-/g, '') + `T${hh}${pad((+mm + 5) % 60)}00`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//personal-app//sport//NL', 'BEGIN:VEVENT',
    `UID:weegmoment-${Date.now()}@personal-app`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;TZID=Europe/Amsterdam:${start}`, `DTEND;TZID=Europe/Amsterdam:${end}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${byday}`, 'SUMMARY:Wegen', 'DESCRIPTION:Weeg jezelf en vul het in de app in (Sport > Gewicht).',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Tijd om te wegen', 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

function renderSettings(view) {
  const st = getSettings();
  const save = () => settingsStore.put(st);
  const goal = h('input', { class: 'wo-num', inputmode: 'numeric', value: st.goal, oninput: e => { const n = num(e.target.value); if (n) { st.goal = Math.round(n); save(); } } });
  const days = h('div', { class: 'wo-chips wo-weekdays' });
  const drawDays = () => days.replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map(d =>
    h('button', { class: 'wo-chip' + (st.weighDays.includes(d) ? ' on' : ''), onclick: () => {
      st.weighDays = st.weighDays.includes(d) ? st.weighDays.filter(x => x !== d) : [...st.weighDays, d];
      save(); drawDays();
    } }, WEEKDAYS[d])));
  drawDays();
  const time = h('input', { type: 'time', class: 'wo-date', value: st.weighTime, onchange: e => { st.weighTime = e.target.value || '21:00'; save(); } });
  const status = h('p', { class: 'muted small' });

  view.append(nav('#/sport', 'Sport'),
    h('div', { class: 'page wo' },
      h('h1', { class: 'large-title' }, 'Instellingen'),
      h('h2', { class: 'section-title' }, 'Weekdoel'),
      h('div', { class: 'group wo-form' }, h('label', { class: 'wo-field' }, h('span', {}, 'Trainingen per week'), goal)),
      h('p', { class: 'muted small' }, 'Gym, cardio en sport tellen allemaal mee.'),
      h('h2', { class: 'section-title' }, 'Weegmoment'),
      days,
      h('div', { class: 'group wo-form' }, h('label', { class: 'wo-field' }, h('span', {}, 'Tijd'), time)),
      h('button', { class: 'wo-done', onclick: async () => {
        const file = new File([weighIcs(st)], 'wegen.ics', { type: 'text/calendar' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file] }); } catch { /* cancelled */ }
        } else {
          h('a', { href: URL.createObjectURL(file), download: 'wegen.ics' }).click();
        }
        status.textContent = 'Kies "Agenda" of open het bestand om de herhaalde herinnering toe te voegen.';
      } }, 'Herinnering in iPhone Agenda zetten'),
      status,
      h('p', { class: 'muted small' }, 'De app kan zelf geen meldingen sturen, daarom gaat de herinnering via je Agenda. Op weegdagen zie je ook een melding bovenaan in Sport.'),
      h('h2', { class: 'section-title' }, 'Oefeningen'),
      h('div', { class: 'group' }, h('a', { class: 'list-btn', href: '#/sport/schema' }, 'Oefeningen per gymdag aanpassen'))));
}

export default {
  id: 'sport',
  title: 'Sport',
  icon: 'dumbbell',
  render(view, params) {
    ensureStarters();
    const [page, a, b] = params;
    view.classList.add('wo-view');
    const done = () => view.classList.remove('wo-view');
    let cleanup = null;
    if (!page) renderHome(view);
    else if (page === 'gym' && a) cleanup = renderGymSession(view, a);
    else if (page === 'gym') renderGymPick(view);
    else if (page === 'log' && ACTIVITIES[a]) renderLog(view, a, b);
    else if (page === 'gewicht') renderWeight(view, a);
    else if (page === 'nieuw') {
      // From the agenda: #/sport/nieuw/<gym|cardio|sport>/<YYYY-MM-DD>/<dagId of activiteit>/<agendaId>
      const [kind, date, choice, agendaId] = [a, b, params[3], params[4]];
      if (kind === 'gym') {
        const day = DAYS.some(d => d.id === choice) ? choice : DAYS[0].id;
        const s = { id: uid(), kind: 'gym', day, date: date || today(), entries: [], agendaId: agendaId || null, created: Date.now() };
        sessions.put(s);
        location.replace(`#/sport/gym/${s.id}`);
      } else if (ACTIVITIES[kind]) {
        renderLog(view, kind, null, { date: date || today(), ...(choice ? { activity: choice } : {}), agendaId: agendaId || null });
      } else renderHome(view);
    }
    else if (page === 'voortgang') renderProgress(view);
    else if (page === 'oefening') renderExercise(view, a);
    else if (page === 'schema') renderSchema(view);
    else if (page === 'instellingen') renderSettings(view);
    else renderHome(view);
    return () => { done(); if (cleanup) cleanup(); };
  },
};

// ---------- For the Vandaag screen ----------
export function weekSummary() {
  const st = getSettings();
  const all = allSessions();
  return { n: weekCounts(all, 1)[0].n, goal: st.goal, streak: streak(all, st.goal),
    todaySessions: all.filter(s => s.date === today()) };
}
