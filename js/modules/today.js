// Vandaag: the home screen. One glance at today, every block opens its module.
//
// Blocks: weather (Open-Meteo, free, no key), agenda, sport, taken, gewoontes.
// Weather place: { id: 'weer', name, lat, lon } in collection('vandaag'), so it is in backups.
// Forecast is cached in localStorage 'wx-cache' for 30 minutes (and shown offline).
// Routes: #/vandaag, #/vandaag/weer

import { collection } from '../store.js';
import { h, icon, icons } from '../ui.js';
import modules from './index.js';
import { agendaOn, openAgendaItem, KINDS } from './agenda.js';
import { weekSummary, sessionTitle } from './workouts.js';

Object.assign(icons, {
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>',
  vdChev: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  locate: '<svg viewBox="0 0 24 24"><path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
});

const store = collection('vandaag');
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return iso(d); };
const go = href => { location.hash = href; };
const has = id => modules.some(m => m.id === id);

function greeting() {
  const hr = new Date().getHours();
  return hr < 6 ? 'Goedenacht' : hr < 12 ? 'Goedemorgen' : hr < 18 ? 'Goedemiddag' : 'Goedenavond';
}

// A tappable card: header (icon, title, right text, chevron) + body.
function card({ href, cls = '', ic, emoji, title, right }, ...body) {
  return h('section', { class: `vd-card ${cls}`, onclick: e => { if (!e.target.closest('a,button')) go(href); } },
    h('a', { class: 'vd-head', href },
      emoji ? h('span', { class: 'vd-emoji' }, emoji) : icon(ic),
      h('span', { class: 'vd-title' }, title),
      right ? h('span', { class: 'vd-right' }, right) : null,
      icon('vdChev')),
    ...body);
}

// ---------- Weather ----------

const WMO = [
  [[0], '☀️', 'Zonnig'], [[1], '🌤️', 'Overwegend zonnig'], [[2], '⛅', 'Half bewolkt'], [[3], '☁️', 'Bewolkt'],
  [[45, 48], '🌫️', 'Mist'], [[51, 53, 55, 56, 57], '🌦️', 'Motregen'], [[61, 63, 65, 66, 67], '🌧️', 'Regen'],
  [[71, 73, 75, 77], '🌨️', 'Sneeuw'], [[80, 81, 82], '🌦️', 'Buien'], [[85, 86], '🌨️', 'Sneeuwbuien'], [[95, 96, 99], '⛈️', 'Onweer'],
];
function wmo(code, night) {
  const [, emoji, label] = WMO.find(([c]) => c.includes(code)) || [0, '🌡️', ''];
  return { emoji: night && code <= 1 ? '🌙' : emoji, label };
}
const place = () => store.get('weer');
const round = n => Math.round(n);

function readCache(p) {
  try {
    const c = JSON.parse(localStorage.getItem('wx-cache'));
    if (c && c.lat === p.lat && c.lon === p.lon) return c;
  } catch {}
  return null;
}

async function forecast(p, force) {
  const c = readCache(p);
  if (c && !force && Date.now() - c.at < 30 * 60e3) return c.data;
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + p.lat + '&longitude=' + p.lon +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day' +
    '&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,is_day' +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset' +
    '&timezone=auto&forecast_days=2';
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error();
    const data = await res.json();
    localStorage.setItem('wx-cache', JSON.stringify({ at: Date.now(), lat: p.lat, lon: p.lon, data }));
    return data;
  } catch {
    return c ? c.data : null; // offline: show the last forecast
  }
}

// Next hours from now: [{ time 'HH:00', temp, prob, mm, code, day }]
function nextHours(data, n) {
  const H = data.hourly;
  const nowKey = data.current.time.slice(0, 13);
  let i = H.time.findIndex(t => t.slice(0, 13) === nowKey);
  if (i < 0) i = 0;
  return H.time.slice(i, i + n).map((t, k) => ({ time: t.slice(11, 16), temp: H.temperature_2m[i + k],
    prob: H.precipitation_probability[i + k] ?? 0, mm: H.precipitation[i + k] ?? 0, code: H.weather_code[i + k], day: H.is_day[i + k] }));
}

function rainLine(data) {
  const hrs = nextHours(data, 13);
  const wet = x => x.prob >= 50 || x.mm >= 0.3;
  if (wet(hrs[0])) {
    const dry = hrs.find(x => !wet(x));
    return dry ? `Nu nat, droog rond ${dry.time}` : 'Nat de komende uren';
  }
  const first = hrs.find(wet);
  return first ? `Kans op regen rond ${first.time} (${first.prob}%)` : 'Droog de komende 12 uur';
}

function weatherCard() {
  const p = place();
  if (!p) {
    return card({ href: '#/vandaag/weer', cls: 'vd-wx', ic: 'sun', title: 'Weer' },
      h('p', { class: 'vd-empty' }, 'Kies waar je het weer wilt zien.'),
      h('div', { class: 'vd-actions' },
        h('button', { class: 'vd-pill', onclick: () => useMyLocation(() => window.dispatchEvent(new Event('app:route'))) }, icon('locate'), 'Mijn locatie'),
        h('a', { class: 'vd-pill', href: '#/vandaag/weer' }, 'Kies een stad')));
  }
  const body = h('div', { class: 'vd-wx-body' }, h('p', { class: 'vd-empty' }, 'Weer laden…'));
  const el = card({ href: '#/vandaag/weer', cls: 'vd-wx', ic: 'sun', title: `Weer · ${p.name}` }, body);
  const c = readCache(p);
  if (c) fillWeather(body, c.data);
  forecast(p).then(data => {
    if (data) fillWeather(body, data);
    else if (!c) body.replaceChildren(h('p', { class: 'vd-empty' }, 'Geen verbinding, weer niet beschikbaar.'));
  });
  return el;
}

function fillWeather(body, data) {
  const cur = data.current, d = data.daily;
  const w = wmo(cur.weather_code, !cur.is_day);
  body.replaceChildren(
    h('div', { class: 'vd-wx-now' },
      h('span', { class: 'vd-wx-icon' }, w.emoji),
      h('span', { class: 'vd-wx-temp' }, `${round(cur.temperature_2m)}°`),
      h('span', { class: 'vd-wx-info' },
        h('b', {}, w.label),
        h('span', {}, `${round(d.temperature_2m_min[0])}° / ${round(d.temperature_2m_max[0])}° · voelt als ${round(cur.apparent_temperature)}°`))),
    h('div', { class: 'vd-wx-rain' }, rainLine(data)),
    h('div', { class: 'vd-wx-hours' }, nextHours(data, 6).map((x, i) => h('div', { class: 'vd-wx-hour' },
      h('span', {}, i === 0 ? 'Nu' : x.time.slice(0, 2)),
      h('span', { class: 'vd-wx-hicon' }, wmo(x.code, !x.day).emoji),
      h('b', {}, `${round(x.temp)}°`),
      h('small', {}, x.prob >= 20 ? `${x.prob}%` : '')))));
}

function useMyLocation(done, onError) {
  if (!navigator.geolocation) { onError && onError('Je telefoon geeft geen locatie door.'); return; }
  navigator.geolocation.getCurrentPosition(pos => {
    store.put({ id: 'weer', name: 'Mijn locatie', lat: +pos.coords.latitude.toFixed(3), lon: +pos.coords.longitude.toFixed(3) });
    done();
  }, () => onError && onError('Locatie niet gekregen. Sta locatie toe of kies een stad.'), { timeout: 15000, maximumAge: 6 * 3600e3 });
}

function renderWeather(view) {
  const status = h('p', { class: 'muted small' });
  const results = h('div', { class: 'group', hidden: true });
  const input = h('input', { type: 'search', placeholder: 'Stad, bijvoorbeeld Utrecht', enterkeyhint: 'search' });
  const search = async () => {
    const q = input.value.trim();
    if (!q) return;
    status.textContent = 'Zoeken…';
    try {
      const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=nl`);
      const list = (await res.json()).results || [];
      status.textContent = list.length ? '' : 'Niets gevonden.';
      results.hidden = !list.length;
      results.replaceChildren(...list.map(r => h('button', { class: 'list-btn vd-place', onclick: () => {
        store.put({ id: 'weer', name: r.name, lat: +r.latitude.toFixed(3), lon: +r.longitude.toFixed(3) });
        go('#/vandaag');
      } }, h('b', {}, r.name), h('span', { class: 'muted' }, [r.admin1, r.country].filter(Boolean).join(', ')))));
    } catch { status.textContent = 'Geen verbinding.'; }
  };
  const p = place();
  const hours = h('div', {});
  view.append(
    h('header', { class: 'nav' }, h('a', { class: 'nav-btn', href: '#/vandaag' }, icon('back'), 'Vandaag')),
    h('div', { class: 'page vd' },
      h('h1', { class: 'large-title' }, 'Weer'),
      p ? hours : null,
      h('h2', { class: 'section-title' }, 'Locatie'),
      p ? h('p', { class: 'muted small' }, `Nu: ${p.name}`) : null,
      h('div', { class: 'group' },
        h('button', { class: 'list-btn', onclick: () => { status.textContent = 'Locatie opvragen…'; useMyLocation(() => go('#/vandaag'), m => { status.textContent = m; }); } },
          'Gebruik mijn locatie')),
      h('form', { class: 'search vd-search', onsubmit: e => { e.preventDefault(); input.blur(); search(); } }, icon('search'), input),
      status, results,
      h('p', { class: 'muted small' }, 'Weerdata van Open-Meteo (gratis, zonder account). Je locatie wordt alleen gebruikt om het weer op te halen.')));
  if (p) forecast(p).then(data => {
    if (!data) return;
    hours.append(h('div', { class: 'group' }, nextHours(data, 24).map(x => h('div', { class: 'row vd-hour-row' },
      h('span', { class: 'vd-hour-t' }, x.time),
      h('span', {}, wmo(x.code, !x.day).emoji),
      h('span', { class: 'vd-hour-temp' }, `${round(x.temp)}°`),
      h('span', { class: 'muted' }, x.prob ? `${x.prob}% regen` : '')))));
  });
}

// ---------- Agenda (appointments and weigh-ins; sport is in its own block) ----------

function agendaRow({ item, status }, date) {
  const k = KINDS[item.kind] || KINDS.other;
  const label = status === 'done' ? '✓' : status === 'due' ? (item.kind === 'weigh' ? 'Invullen' : 'Log') : '';
  return h('button', { class: 'vd-row' + (status === 'done' ? ' done' : ''), onclick: () => openAgendaItem(item, date) },
    h('span', { class: 'vd-time' }, item.time || 'Hele dag'),
    h('span', { class: 'vd-dot', style: `background:${k.color}` }),
    h('span', { class: 'vd-row-title' }, item.title || k.label),
    label ? h('span', { class: 'vd-tag' + (status === 'done' ? ' ok' : '') }, label) : null);
}

function agendaCard() {
  const list = agendaOn(today()).filter(x => !x.workout);
  let body;
  if (list.length) body = h('div', { class: 'vd-rows' }, list.map(x => agendaRow(x, today())));
  else {
    const next = agendaOn(tomorrow()).filter(x => !x.workout)[0];
    body = h('p', { class: 'vd-empty' }, 'Geen afspraken vandaag.',
      next ? h('span', { class: 'vd-next' }, ` Morgen: ${next.item.time ? next.item.time + ' ' : ''}${next.item.title}`) : null);
  }
  return card({ href: '#/agenda', ic: 'calendar', title: 'Agenda' }, body);
}

// ---------- Sport ----------

function sportCard() {
  const s = weekSummary();
  const planned = agendaOn(today()).filter(x => x.workout);
  const linked = new Set(s.todaySessions.map(x => x.agendaId).filter(Boolean));
  const extra = s.todaySessions.filter(x => !x.agendaId || !planned.some(p => p.item.id === x.agendaId));
  const rows = [
    ...planned.map(({ item, status }) => {
      const k = KINDS[item.kind];
      const done = status === 'done' || linked.has(item.id);
      return h('button', { class: 'vd-row' + (done ? ' done' : ''), onclick: () => openAgendaItem(item, today()) },
        h('span', { class: 'vd-emoji-sm' }, k.emoji),
        h('span', { class: 'vd-row-title' }, item.title, item.time ? h('small', {}, ` · ${item.time}`) : null),
        h('span', { class: 'vd-tag' + (done ? ' ok' : ' go') }, done ? '✓ Gedaan' : 'Start'));
    }),
    ...extra.map(x => h('a', { class: 'vd-row done', href: x.kind === 'gym' ? `#/sport/gym/${x.id}` : `#/sport/log/${x.kind}/${x.id}` },
      h('span', { class: 'vd-emoji-sm' }, '✅'), h('span', { class: 'vd-row-title' }, sessionTitle(x)), h('span', { class: 'vd-tag ok' }, '✓'))),
  ];
  const quick = (href, ic, label) => h('a', { class: 'vd-quick', href }, icon(ic), h('span', {}, label));
  const right = `${s.n} / ${s.goal} deze week`;
  return card({ href: '#/sport', cls: 'vd-sport', ic: 'dumbbell', title: 'Sport', right },
    rows.length ? h('div', { class: 'vd-rows' }, rows) : null,
    h('div', { class: 'vd-bar' }, h('span', { style: `width:${Math.min(100, Math.round(100 * s.n / (s.goal || 1)))}%` })),
    s.streak ? h('p', { class: 'vd-sub' }, `${s.streak} ${s.streak === 1 ? 'week' : 'weken'} op rij je doel gehaald`) : null,
    planned.length ? null : h('div', { class: 'vd-quick-grid' },
      quick('#/sport/gym', 'dumbbell', 'Gym'), quick('#/sport/log/cardio', 'run', 'Cardio'), quick('#/sport/log/sport', 'ball', 'Sport')));
}

// ---------- Taken: due today or overdue ----------

const readTodos = () => { try { return JSON.parse(localStorage.getItem('pa:todos')) || []; } catch { return []; } };

function todosCard() {
  const t = today();
  const all = readTodos().filter(x => x && x.title && x.title.trim());
  const doneToday = x => x.lastDone && iso(new Date(x.lastDone)) === t;
  const due = all.filter(x => x.repeat ? (x.nextDue && x.nextDue <= t && !doneToday(x)) : (!x.done && x.due && x.due <= t))
    .sort((a, b) => (a.repeat ? a.nextDue : a.due).localeCompare(b.repeat ? b.nextDue : b.due) || a.importance - b.importance);
  const open = all.filter(x => !x.repeat && !x.done).length;
  const shown = due.slice(0, 5);
  const row = x => {
    const when = x.repeat ? x.nextDue : x.due;
    const late = when < t;
    return h('a', { class: 'vd-row', href: `#/todos/${x.id}` },
      h('span', { class: 'vd-prio p' + (x.importance || 2) }),
      h('span', { class: 'vd-row-title' }, x.title),
      h('span', { class: 'vd-tag' + (late ? ' late' : '') }, late ? (x.repeat ? 'Nog te doen' : 'Verlopen') : 'Vandaag'));
  };
  return card({ href: '#/todos', ic: 'target', title: 'Taken', right: open ? `${open} open` : '' },
    shown.length ? h('div', { class: 'vd-rows' }, shown.map(row)) :
      h('p', { class: 'vd-empty' }, 'Niets dat vandaag moet.'),
    due.length > shown.length ? h('p', { class: 'vd-sub' }, `En nog ${due.length - shown.length}…`) : null);
}

// ---------- Screen ----------

function renderHome(view) {
  const d = new Date();
  const date = d.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
  const habits = h('div', { class: 'vd-slot' });
  view.append(
    h('header', { class: 'nav' }, h('span'),
      h('a', { class: 'nav-btn icon-only', href: '#/settings', 'aria-label': 'Instellingen' }, icon('gear'))),
    h('div', { class: 'page vd' },
      h('p', { class: 'vd-date' }, date[0].toUpperCase() + date.slice(1)),
      h('h1', { class: 'large-title' }, greeting()),
      weatherCard(),
      agendaCard(),
      sportCard(),
      todosCard(),
      habits));
  // Habits block comes from the Gewoontes module when it is installed.
  if (has('gewoontes')) import('./habits.js').then(m => m.todayCard && habits.append(m.todayCard())).catch(() => {});

  // Coming back to the app (e.g. next morning): refresh.
  const onShow = () => { if (document.visibilityState === 'visible') window.dispatchEvent(new Event('app:route')); };
  document.addEventListener('visibilitychange', onShow);
  return () => document.removeEventListener('visibilitychange', onShow);
}

export default {
  id: 'vandaag',
  title: 'Vandaag',
  icon: 'sun',
  render(view, params) {
    if (params[0] === 'weer') return renderWeather(view);
    return renderHome(view);
  },
};
