// Shared grocery helpers for the recipes and shopping list modules:
// parsing "200 g kipfilet", scaling and merging amounts, and sorting items
// into supermarket aisles (Jumbo-style order, reorderable by the user).

import { collection, uid } from '../store.js';

// ---------- Aisles ----------

const DEFAULT_AISLES = [
  'Groente & fruit',
  'Brood & bakkerij',
  'Vlees, vis & vega',
  'Kaas & vleeswaren',
  'Zuivel & eieren',
  'Pasta, rijst & wereldkeuken',
  'Soepen, sauzen & kruiden',
  'Conserven & potten',
  'Ontbijt & beleg',
  'Koek, snoep & chips',
  'Diepvries',
  'Dranken',
  'Huishouden & verzorging',
];
export const OTHER = 'Overig';

const aisleStore = collection('aisles');
const memory = collection('aisle-memory'); // { id: itemName, aisle }

export function aisles() {
  let list = aisleStore.all();
  if (!list.length) {
    list = DEFAULT_AISLES.map(name => ({ id: uid(), name }));
    saveAisles(list);
  }
  return list;
}
export function saveAisles(list) {
  localStorage.setItem('pa:aisles', JSON.stringify(list));
}

// Keywords per aisle, comma separated (phrases allowed). Matched against the item
// name; the longest match wins, so "kokosmelk" beats "melk".
const KEYWORDS = {
  'Groente & fruit': `ui, uien, rode ui, sjalot, sjalotten, knoflook, tomaat, tomaten, cherrytomaatjes, paprika, komkommer,
    courgette, aubergine, wortel, wortels, winterpeen, sla, ijsbergsla, rucola, spinazie, andijvie, boerenkool, spruitjes,
    broccoli, bloemkool, prei, champignon, champignons, paddenstoelen, aardappel, aardappelen, kriel, krieltjes,
    zoete aardappel, avocado, citroen, limoen, sinaasappel, appel, appels, peer, peren, banaan, bananen, druiven,
    aardbeien, blauwe bessen, frambozen, mango, ananas, kiwi, meloen, gember, rode peper, lente-ui, bosui, selderij,
    bleekselderij, venkel, pompoen, bieten, maiskolf, sperziebonen, peultjes, taugé, koriander, peterselie, basilicum,
    bieslook, munt, dille, tijm, rozemarijn, salade, spitskool, rode kool, witte kool, zuurkool, radijs, groente, fruit`,
  'Brood & bakkerij': `brood, volkorenbrood, bruin brood, wit brood, stokbrood, baguette, pistolet, pistolets, croissant,
    croissants, bolletjes, broodjes, tortilla, tortilla's, wraps, wrap, pita, pitabroodjes, naan, focaccia, ciabatta,
    krentenbollen, beschuit`,
  'Vlees, vis & vega': `kip, kipfilet, kippendijen, kippendijfilet, kipdrumsticks, gehakt, rundergehakt, half-om-half,
    biefstuk, rundvlees, stoofvlees, varkensvlees, varkenshaas, speklapjes, spekjes, ontbijtspek, bacon, rookworst,
    braadworst, worstjes, hamburger, hamburgers, shoarma, kipshoarma, kipgyros, gyros, zalm, zalmfilet, kabeljauw,
    tonijnsteak, vis, visfilet, garnalen, pangasius, mosselen, tofu, tempeh, vegaburger, vegetarisch gehakt, kipstuckjes`,
  'Kaas & vleeswaren': `kaas, geraspte kaas, jonge kaas, belegen kaas, oude kaas, mozzarella, feta, parmezaan, geitenkaas,
    brie, camembert, ham, achterham, salami, chorizo, rosbief, filet americain, cervelaat, smeerkaas, roomkaas,
    mascarpone, ricotta, halloumi, kipfilet plakjes`,
  'Zuivel & eieren': `melk, halfvolle melk, volle melk, karnemelk, yoghurt, griekse yoghurt, kwark, skyr, vla, room,
    slagroom, kookroom, crème fraîche, zure room, boter, roomboter, margarine, ei, eieren`,
  'Pasta, rijst & wereldkeuken': `pasta, spaghetti, penne, macaroni, fusilli, tagliatelle, lasagnebladen, noedels, mie,
    mienestjes, rijstnoedels, rijst, basmatirijst, zilvervliesrijst, risottorijst, couscous, bulgur, quinoa, sojasaus,
    ketjap, sambal, kokosmelk, currypasta, rode currypasta, groene currypasta, tacoschelpen, taco kruiden, nachos,
    woksaus, oestersaus, sweet chilisaus, chilisaus`,
  'Soepen, sauzen & kruiden': `bouillon, bouillonblokje, bouillonblokjes, soep, pastasaus, tomatenpuree, passata,
    mayonaise, ketchup, mosterd, azijn, olijfolie, olie, zonnebloemolie, zout, peper, zwarte peper, paprikapoeder,
    kerrie, komijn, kurkuma, oregano, italiaanse kruiden, kruidenmix, nootmuskaat, kaneel, chilivlokken, knoflookpoeder,
    dressing, pesto, bloem, zelfrijzend bakmeel, suiker, basterdsuiker, poedersuiker, bakpoeder, gist, maizena,
    vanillesuiker`,
  'Conserven & potten': `kidneybonen, kikkererwten, linzen, witte bonen, bruine bonen, tomatenblokjes, gepelde tomaten,
    tonijn, mais, olijven, augurken, kappertjes, zongedroogde tomaten, bonen in tomatensaus`,
  'Ontbijt & beleg': `hagelslag, pindakaas, jam, honing, muesli, cruesli, havermout, cornflakes, granola, chocoladepasta,
    appelstroop, koffie, koffiebonen, koffiepads, koffiecups, thee`,
  'Koek, snoep & chips': `koek, koekjes, biscuit, chocolade, snoep, drop, chips, nootjes, noten, pinda's, cashewnoten,
    amandelen, walnoten, rozijnen, popcorn, ontbijtkoek, stroopwafels, eiwitreep, mueslirepen`,
  'Diepvries': `diepvries, ijs, doperwten, diepvriesgroente, friet, patat, pizza, diepvriespizza, vissticks, bladerdeeg,
    bevroren fruit, ijsblokjes`,
  'Dranken': `water, spa, bruiswater, frisdrank, cola, sinas, sap, jus d'orange, sinaasappelsap, appelsap, bier, wijn,
    rode wijn, witte wijn, limonade, siroop, ice tea, energiedrank, tonic`,
  'Huishouden & verzorging': `wc-papier, toiletpapier, keukenrol, tissues, afwasmiddel, vaatwastabletten, wasmiddel,
    wasverzachter, schoonmaakmiddel, allesreiniger, vuilniszakken, aluminiumfolie, bakpapier, vershoudfolie,
    diepvrieszakjes, sponsjes, tandpasta, tandenborstel, shampoo, douchegel, deodorant, scheermesjes, handzeep, zeep,
    batterijen`,
};

const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

const KEYWORD_LIST = Object.entries(KEYWORDS)
  .flatMap(([aisle, list]) => list.split(',').map(k => [norm(k), aisle]))
  .filter(([k]) => k)
  .sort((a, b) => b[0].length - a[0].length); // longest first

// Returns the aisle name for an item, or OTHER if unknown.
export function guessAisle(name) {
  const n = norm(name);
  if (!n) return OTHER;
  const names = aisles().map(a => a.name);
  const remembered = memory.get(n);
  if (remembered && names.includes(remembered.aisle)) return remembered.aisle;

  const padded = ` ${n.replace(/[^a-z0-9'-]+/g, ' ')} `;
  const words = padded.trim().split(' ');
  for (const [k, aisle] of KEYWORD_LIST) {
    if (!names.includes(aisle)) continue;
    if (padded.includes(` ${k} `)) return aisle;  // whole word or phrase
    // compound words: "kipfilet" in "kipfiletreepjes", "tomaten" in "cherrytomaten"
    if (k.length >= 4 && !k.includes(' ') && words.some(w => w.startsWith(k) || w.endsWith(k))) return aisle;
  }
  return OTHER;
}

export function rememberAisle(name, aisle) {
  memory.put({ id: norm(name), aisle });
}

// ---------- Amounts ----------

const UNIT_ALIASES = {
  g: ['g', 'gr', 'gram', 'grams'], kg: ['kg', 'kilo', 'kilogram'],
  ml: ['ml', 'milliliter'], cl: ['cl'], dl: ['dl', 'deciliter'], l: ['l', 'liter', 'ltr'],
  el: ['el', 'eetlepel', 'eetlepels', 'eetl'], tl: ['tl', 'theelepel', 'theelepels', 'theel'],
  stuk: ['st', 'stuk', 'stuks'], teen: ['teen', 'teentje', 'teentjes', 'tenen'],
  blik: ['blik', 'blikje', 'blikken', 'blikjes'], pak: ['pak', 'pakje', 'pakken', 'pakjes'],
  zak: ['zak', 'zakje', 'zakken', 'zakjes'], bos: ['bos', 'bosje', 'bossen', 'bosjes'],
  pot: ['pot', 'potje', 'potten', 'potjes'], plak: ['plak', 'plakje', 'plakken', 'plakjes'],
  snuf: ['snuf', 'snufje'], scheut: ['scheut', 'scheutje'], takje: ['takje', 'takjes'],
  bak: ['bak', 'bakje', 'bakjes'], net: ['net', 'netje', 'netjes'], krop: ['krop', 'kropje', 'kroppen'],
  kop: ['kop', 'kopje', 'kopjes'], fles: ['fles', 'flesje', 'flessen'], doos: ['doos', 'doosje', 'dozen'],
};
const UNIT_OF = Object.fromEntries(Object.entries(UNIT_ALIASES).flatMap(([u, list]) => list.map(a => [a, u])));
// Units that convert to a base unit so 500 g + 1 kg merge into 1,5 kg.
const BASE = { g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], cl: ['ml', 10], dl: ['ml', 100], l: ['ml', 1000] };

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };

function parseNumber(s) {
  if (!s) return null;
  if (FRACTIONS[s] != null) return FRACTIONS[s];
  const mixed = s.match(/^(\d+)([½¼¾⅓⅔])$/);
  if (mixed) return +mixed[1] + FRACTIONS[mixed[2]];
  const frac = s.match(/^(\d+)\/(\d+)$/);
  if (frac) return +frac[1] / +frac[2];
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

// "200 g kipfilet" -> { qty: 200, unit: 'g', name: 'kipfilet' }
// "2 uien" -> { qty: 2, unit: '', name: 'uien' };  "zout" -> { qty: null, unit: '', name: 'zout' }
export function parseLine(line) {
  let s = line.trim().replace(/^[-•*]\s*/, '');
  const m = s.match(/^(\d+[.,]\d+|\d+\/\d+|\d+[½¼¾⅓⅔]|\d+|[½¼¾⅓⅔])\s*(?:-\s*\d+\s*)?(.*)$/);
  let qty = null, unit = '';
  if (m) {
    qty = parseNumber(m[1]);
    s = m[2].trim();
    const u = s.match(/^([a-zA-Z.]+)\s+(.+)$/) || s.match(/^(g|gr|kg|ml|cl|dl|l)(?=\d|$)/i) && [null, s, ''];
    if (u && UNIT_OF[u[1].toLowerCase().replace(/\.$/, '')]) {
      unit = UNIT_OF[u[1].toLowerCase().replace(/\.$/, '')];
      s = (u[2] || '').trim();
    }
  }
  return { qty, unit, name: s };
}

function round(n) {
  if (n >= 100) return Math.round(n / 5) * 5;
  if (n >= 10) return Math.round(n);
  return Math.round(n * 4) / 4; // quarters for small amounts
}

const COUNTABLE = ['', 'stuk', 'teen', 'blik', 'pak', 'zak', 'bos', 'pot', 'fles', 'doos', 'plak', 'bak', 'net', 'krop'];

// Scale an ingredient. With wholeUnits, countable things round up (1½ blik -> 2 blik),
// which is what you want on a shopping list.
export function scale(ing, factor, wholeUnits = false) {
  if (ing.qty == null) return { ...ing };
  const q = ing.qty * factor;
  return { ...ing, qty: wholeUnits && COUNTABLE.includes(ing.unit) ? Math.ceil(q - 1e-9) : round(q) };
}

const fmtNum = n => {
  const whole = Math.floor(n), rest = n - whole;
  const frac = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[Math.round(rest * 100) / 100];
  if (frac && n < 10) return (whole || '') + frac;
  return String(Math.round(n * 100) / 100).replace('.', ',');
};

// Nicely formatted amount, e.g. "1,5 kg", "2 el", "3".
export function formatAmount(qty, unit) {
  if (qty == null) return '';
  if (unit === 'g' && qty >= 1000) return `${fmtNum(qty / 1000)} kg`;
  if (unit === 'ml' && qty >= 1000) return `${fmtNum(qty / 1000)} l`;
  return unit ? `${fmtNum(qty)} ${unit}` : fmtNum(qty);
}

export const formatIngredient = i => [formatAmount(i.qty, i.unit), i.name].filter(Boolean).join(' ');

// Key used to merge shopping items: same name and same (base) unit.
export function toBase(qty, unit) {
  const b = BASE[unit];
  return b ? { qty: qty == null ? null : qty * b[1], unit: b[0] } : { qty, unit };
}
export const mergeKey = (name, unit) => norm(name) + '|' + toBase(1, unit).unit;

// ---------- Shopping list items ----------
// { id, name, qty, unit, aisle, done, sources: [recipe names], created }

export const shopping = collection('shopping');

// Add an ingredient to the shopping list, merging with an open item that has
// the same name and unit. Returns the stored item.
export function addItem({ name, qty = null, unit = '' }, source = null) {
  name = name.trim();
  if (!name) return null;
  const base = toBase(qty, unit);
  const key = mergeKey(name, unit);
  const existing = shopping.all().find(i => !i.done && mergeKey(i.name, i.unit) === key);
  if (existing) {
    if (existing.qty != null || base.qty != null) {
      existing.qty = (existing.qty || 0) + (base.qty || 0);
    }
    if (source && !existing.sources.includes(source)) existing.sources.push(source);
    return shopping.put(existing);
  }
  return shopping.put({
    id: uid(), name, qty: base.qty, unit: base.unit, aisle: guessAisle(name), done: false,
    sources: source ? [source] : [], created: Date.now(),
  });
}
