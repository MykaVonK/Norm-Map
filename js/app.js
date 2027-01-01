// Norm Mapa - page logic.
// Reads what the running game shows on its own local map page (through serve.py) and draws it,
// together with the SAM, radar and AA positions, on the game's original map picture.
(() => {
'use strict';
const $ = id => document.getElementById(id);
const cv = $('view');
let ctx = cv.getContext('2d');           // swapped for a moment while the symbols in the panel are drawn
const HAS_SERVER = location.protocol.startsWith('http');

// ---------- persisted settings ----------
const KEY = 'wtam.v1';
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } })();
// The settings of a new installation. As soon as you change anything, your own settings are saved in the browser and used instead.
const FIRST = {
  focusSec: 10, icon: 70, heatMin: 2, nearN: 2, nearCol: 'white', beep: 'voice-f', loud: 100, reachSub: true,
  units: { ally: { air: true, ship: false, ad: false, airfield: true, ground: false }, enemy: { air: true, ship: true, ad: true, airfield: true, ground: true } },
  unitsOn: { ally: true, enemy: true },
  all: { on: true, strong: true, depot: true, spaa: true, ship: true, launch: false },
  fold: { ally: true, enemy: true, all: true, cycle: true },
  show: { lr: true, sr: true, ews: true, aa: true, aaRng: false, fr: false, veh: true, rng: false, det: false, lbl: true, me: true, poi: true, focus: true, track: false, fuel: true, homeLine: true },
  sb: { dist: false, line: false, r60: false, reachA: false, r65: false, reachB: false, reachC: false, r90: false, zone: true, z101: false, best: true, cue: false, cueSnd: false, heat: true, heatN: true, near: true },
  liveFollow: false, liveSpan: 1e6             // the whole map: far enough out that only SAM sites and EWRs have names
};
const S = Object.assign({
  map: 'kamchatka', swapped: false, myTeam: 1, era: 'rank-31-33',
  show: { lr: true, sr: true, ews: true, aa: true, aaRng: false, fr: false, veh: true, rng: false, det: false, lbl: true, me: true },
  liveFollow: true, liveSpan: 100000
}, saved || FIRST);
if (!(S.icon >= 50 && S.icon <= 250)) S.icon = 100;
delete S.refMode;                              // the map picture is always chosen by itself
// what to show from the game, and the measuring tools
const KINDS = ['air', 'ship', 'ad', 'airfield', 'ground'];
if (!S.units) {                                 // ally and enemy units have switches of their own; older settings carry over
  const old = S.sb || {}, all = on => Object.fromEntries(KINDS.map(k => [k, on && old[k] !== false]));
  S.units = { ally: all(old.friend !== false), enemy: all(true) };
  for (const k of [...KINDS, 'spawn', 'point', 'friend']) delete old[k];
}
S.sb = Object.assign({ dist: false, line: true, zone: true, z101: true, best: true, r60: false, r65: false, r90: false, near: false, reachA: false, reachB: false, reachC: false }, S.sb || {});
const SUB_OF = { cueSnd: 'cue', heatN: 'heat', zone: 'r90', z101: 'r90', best: 'r90', reachA: 'r60', reachB: 'r65', reachC: 'r65' };     // options that work only with their ring
if (!S.reachSub) { if (S.sb.reachA) S.sb.r60 = true; if (S.sb.reachB || S.sb.reachC) S.sb.r65 = true; S.reachSub = true; }     // the live reach used to have its own section
if (S.show.safe) S.sb.r90 = true;     // the 101 km zone used to have its own switch
delete S.show.safe;
S.nearN = Math.max(1, Math.min(4, Math.round(+S.nearN) || 1));       // how many of the nearest air targets to show
if (!S.unitsOn) {                               // one switch for each whole side; a side with everything off becomes "side off"
  S.unitsOn = { ally: true, enemy: true };
  for (const who of ['ally', 'enemy']) if (!KINDS.some(k => S.units[who][k])) { S.unitsOn[who] = false; for (const k of KINDS) S.units[who][k] = true; }
}
S.fold = Object.assign({ ally: false, enemy: false, all: true, cycle: true }, S.fold || {});       // folded parts of the panel
const NOT_IN_TEST = { ally: ['air', 'ad', 'ground', 'base', 'aa', 'mods'], enemy: ['spot', 'place', 'aa', 'mods'] };          // what a test flight does not show and has no switch for (data-only="match" in index.html)
const inMode = (who, kind) => S.mode !== 'test' || !NOT_IN_TEST[who].includes(kind);
const unitOn = (who, kind) => inMode(who, kind) && S.unitsOn[who] && S.units[who][kind];
S.all = Object.assign({ on: false, strong: true, depot: true, spaa: true, ship: true, launch: true }, S.all || {});      // units from the mission files
if (!/^#[0-9a-f]{6}$/i.test(S.gridCol)) S.gridCol = '#ffffff';
if (!(S.gridW >= 1 && S.gridW <= 6)) S.gridW = 1; if (!(S.gridA >= 0 && S.gridA <= 100)) S.gridA = 100;       // gridA: how strong the grid and its letters are, per cent
if (S.show.poi === undefined) S.show.poi = true;
if (!['voice-f', 'voice-k'].includes(S.beep)) S.beep = 'voice-f';       // which sound the launch cue makes
if (!(S.loud >= 10 && S.loud <= 100)) S.loud = 100;       // how loud, in %
if (S.show.focus === undefined) S.show.focus = false;
if (S.updOn === undefined) S.updOn = true;     // look for a newer version at every start
S.upd = Object.assign({ at: 0, tag: '', hide: '' }, S.upd);
S.wide = !!S.wide;                             // the side panel is folded away
delete S.nick; if (S.adv === undefined || !S.advHits) S.adv = true; S.advHits = true; if (S.letGo === undefined) S.letGo = true;       // advanced target managing
S.offline = !!S.offline;                       // offline map: look at the maps without a match
function keptView() { if (S.keep) { S.liveFollow = S.keep.follow; S.liveSpan = S.keep.span; delete S.keep; } }
keptView();       // the view of the live map, kept while the offline map is open
if (S.show.track === undefined) S.show.track = false;       // munition tracker
if (!['', 'reachA', 'reachB', 'reachC', 'r90', 'gb6a'].includes(S.mun)) S.mun = 'reachB';          // '': none chosen
if (!(S.key && S.key.vk >= 1 && S.key.vk <= 254)) S.key = null;       // launch key: { vk: Windows key code, name }
if (!(Number.isInteger(S.focusSec) && S.focusSec >= 5 && S.focusSec <= 30)) S.focusSec = 15;       // seconds until focus mode goes back
for (const k of ['fuel', 'homeLine']) if (S.show[k] === undefined) S.show[k] = true;
if (!(Number.isInteger(S.heatMin) && S.heatMin >= 1 && S.heatMin <= 10)) S.heatMin = 5;
for (const k of ['cue', 'cueSnd']) if (S.sb[k] === undefined) S.sb[k] = false;       // launch cue before the ring, and its sound
for (const k of ['heat', 'heatN']) if (S.sb[k] === undefined) S.sb[k] = true;
delete S.show.dead;
const NEAR_COL = { white: '#ffffff', green: '#5dff6e', yellow: '#ffe14d', red: '#ff4a3d', purple: '#c77dff', cyan: '#4de8ff', orange: '#ff9d3c' };
if (!Object.hasOwn(NEAR_COL, S.nearCol)) S.nearCol = 'white';       // colour of the nearest air targets' line and light
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
// ---------- game mode ----------
// 'ne' Nuclear Escalation, 'sim' Simulator Battles, 'test' the test flight of an aircraft (bases and an airfield, like 'sim'). Each keeps its own map, bracket and view; the one you are not in waits in S.modes.
const bombing = mode => mode === 'sim' || mode === 'test';
if (!bombing(S.mode)) S.mode = 'ne';
S.modes = S.modes || {};
S.sim = Object.assign({ cycle: true, sayMinute: false, sayEnd: false, voice: {}, glow: false, all: false }, S.sim || {});       // Simulator Battles
const SIM_KINDS = { ally: ['base', 'aa', 'mods'], enemy: ['base', 'spot', 'timer', 'dist', 'place', 'aa', 'mods'] };          // what each side can show besides its units: 'base' bases, 'spot' places where one can appear, 'timer' and 'dist' of bases, 'place' where an airfield can be, 'aa' the anti-air of airfields, 'mods' its modules
for (const who in SIM_KINDS) { const old = S.sim[who] || {}; S.sim[who] = Object.fromEntries(SIM_KINDS[who].map(k => [k, old[k] !== false])); }
const simOn = (foe, kind) => { const who = foe ? 'enemy' : 'ally'; return inMode(who, kind) && S.unitsOn[who] && !!S.sim[who][kind]; };
// Notes for this browser tab only, so that reloading the page in a match forgets nothing. A browser that forbids it just forgets.
const noteDown = (key, v) => { try { sessionStorage.setItem(key, JSON.stringify(v)); } catch { /* only for reloads */ } };
const noted = key => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };
const sim = () => bombing(S.mode);
const FIRST_MAP = { ne: 'kamchatka', sim: 'sim_smolensk', test: 'test_denmark' };
const MODE_KEYS = ['map', 'swapped', 'myTeam', 'era', 'units', 'unitsOn', 'all', 'show', 'sb', 'preset', 'before', 'adv', 'liveFollow', 'liveSpan'];
const copyOf = q => JSON.parse(JSON.stringify(q));
function firstSim(map) {                          // the same view as before, without everything that needs SAM sites
  const off = o => Object.fromEntries(Object.keys(o).map(k => [k, false]));
  return copyOf({ map, swapped: false, myTeam: 1, era: 'rank-29-50', units: { ally: { air: true, ship: true, ad: true, airfield: true, ground: true }, enemy: { air: true, ship: true, ad: true, airfield: true, ground: true } }, unitsOn: { ally: true, enemy: true },
    all: off(S.all), show: { ...S.show, lr: false, sr: false, ews: false, aa: false, aaRng: false, fr: false, rng: false, det: false }, sb: off(S.sb), preset: '', before: null, adv: false, liveFollow: false, liveSpan: 1e6 });
}
function changeMode(mode) {                    // the settings only; the map is loaded by whoever asked for it
  if (mode === S.mode) return false;
  if (S.keep) { keptView(); if (lv.off) lv.off = null; }
  const now = {}; for (const k of MODE_KEYS) if (S[k] !== undefined) now[k] = S[k];
  S.modes[S.mode] = copyOf(now); S.mode = mode;
  const next = S.modes[mode] || (bombing(mode) ? firstSim(FIRST_MAP[mode]) : null); if (next) for (const k of MODE_KEYS) { if (next[k] === undefined) delete S[k]; else S[k] = next[k]; }
  delete S.modes[mode]; save(); fillMaps(); return true;
}

// ---------- language ----------
// English is written in index.html and here; js/lang.js holds the Russian texts, data/lang/<code>.json those of the other languages (loaded when chosen).
// code: [name, how numbers are written]; the same languages as in the game
const LANGS = { en: ['English', 'en-US'], ru: ['Русский', 'ru-RU'], fr: ['Français', 'fr-FR'], it: ['Italiano', 'it-IT'], de: ['Deutsch', 'de-DE'], es: ['Español', 'es-ES'], pt: ['Português', 'pt-BR'], pl: ['Polski', 'pl-PL'], cs: ['Česky', 'cs-CZ'], hu: ['Magyar', 'hu-HU'],
  sr: ['Srpski', 'sr-Latn-RS'], ro: ['Română', 'ro-RO'], be: ['Беларуская', 'be-BY'], uk: ['Українська', 'uk-UA'], tr: ['Türkçe', 'tr-TR'], zh: ['简体中文', 'zh-CN'], tw: ['繁體中文', 'zh-TW'], ko: ['한국어', 'ko-KR'], ja: ['日本語', 'ja-JP'], vi: ['Tiếng Việt', 'vi-VN'] };
const flagPic = c => `<svg viewBox="0 0 30 20" aria-hidden="true">${(window.NORM_FLAGS || {})[c] || ''}</svg>`;
const HTML_LANG = { zh: 'zh-Hans', tw: 'zh-Hant', sr: 'sr-Latn' };
if (!Object.hasOwn(LANGS, S.lang)) {           // first start: the language of the browser
  const w = (navigator.language || 'en').toLowerCase(); S.lang = /^zh-(tw|hk|mo|hant)/.test(w) ? 'tw' : Object.hasOwn(LANGS, w.slice(0, 2)) ? w.slice(0, 2) : 'en';
}
async function needLang(code) {                // -> true when the texts of that language are there
  if (code === 'en' || (window.NORM_LANG && NORM_LANG[code])) return true;
  const w = await getJSON(`data/lang/${code}.json`); if (!w || !w.text) return false;
  (window.NORM_LANG ||= {})[code] = w; return true;
}
async function chooseLang(code) {              // stays as it is when the file cannot be read
  if (!await needLang(code)) return; S.lang = code; save(); showLang(); loadJets();
}
const words = () => (window.NORM_LANG || {})[S.lang];
const tr = (t, ...v) => { const w = words(), x = w && Object.hasOwn(w.text, t) ? w.text[t] : t; return v.length ? x.replace(/\{(\d)\}/g, (q, i) => v[i]) : x; };
const nameCache = new Map();
const nm = n => {                              // names of vehicles, ships and weapons
  const w = words(); if (!w || !n) return n;
  const k = S.lang + n; if (!nameCache.has(k)) nameCache.set(k, w.names.reduce((q, [a, b]) => q.split(a).join(b), n));
  return nameCache.get(k);
};
const staticTexts = [];                        // the texts of index.html: [set, English, version]
function collectTexts() {
  const T0 = window.NORM_LANG ? NORM_LANG.ru.text : {}, add = (t, set) => {
    const c = t.trim(), v = (c.match(/^Version (.+?)\. /) || [])[1], k = v ? c.replace(v, '{0}') : c;
    if (Object.hasOwn(T0, k)) staticTexts.push([x => set(t.replace(c, () => x)), k, v]);
  };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.parentElement.tagName !== 'SCRIPT' && !['bSwap', 'bTeam', 'hud'].includes(n.parentElement.id)) { const q = n; add(q.data, x => { q.data = x; }); }
  for (const e of document.querySelectorAll('[aria-label],[title],[placeholder]')) for (const a of ['aria-label', 'title', 'placeholder']) if (e.hasAttribute(a)) add(e.getAttribute(a), x => e.setAttribute(a, x));
}
function showLang() {
  document.documentElement.lang = HTML_LANG[S.lang] || S.lang;
  for (const [set, k, v] of staticTexts) set(v ? tr(k, v) : tr(k));
  for (const box of document.querySelectorAll('.langs')) {
    box.querySelector('button').innerHTML = `${flagPic(S.lang)}<span>${LANGS[S.lang][0]}</span><i aria-hidden="true">▾</i>`;
    for (const b of box.querySelectorAll('li')) b.setAttribute('aria-selected', b.dataset.lang === S.lang);
  }
  fillMaps(); fillEras(); showNote(); updateBox(!$('update').hidden); $('updNote').textContent = ''; syncButtons(); siteNote(); hud(); fuelBox(); flightNote(); lv.dirty = true;
}

// ---------- state ----------
let INDEX = [], M = null;            // mission data for current map/variant
let REF = null;                      // {w,h,minX,maxX,minZ,maxZ,grid:{zx,zz,sx,sz,exact}}
let T = null;                         // how map picture pixels land on the canvas
let player = null;                   // {x,z} world
let view = { k: 1, ox: 0, oy: 0 };

// ---------- data ----------
const SITE_NAME = n => {
  const num = +(n.match(/(\d+)$/) || [0, 0])[1];
  if (n.includes('long_sam')) return tr('Long-range SAM {0}', num);
  if (n.includes('short_sam')) return tr('Short-range SAM {0}', num);
  return tr('EWR {0}', num);
};
const AA_COL = '#c58bff';
const AA_NAME = (a, i) => {
  const num = +(a[0].match(/(\d+)$/) || [0, 0])[1];
  if (a[1] === 'af_main') return tr('Main airfield AA');
  if (a[1] === 'af') return tr('Airfield {0} AA', num);
  if (a[1] === 'samcov') { const g = M.guard && M.guard[i]; return g >= 0 ? tr('AA cover of {0}', SITE_NAME(M.sites[g][0])) : tr('SAM cover AA {0}', num); }
  return tr('AA cover {0}', num);
};
// short names for the labels on the map
const AA_SHORT = [[/M163/, 'M163'], [/Shilka-M4/, 'Shilka-M4'], [/Shilka/, 'Shilka'], [/Osa/, 'Osa'], [/Strela-10/, 'Strela-10'], [/Tunguska/, 'Tunguska'], [/Pantsir/, 'Pantsir'], [/Roland/, 'Roland'], [/Gepard/, 'Gepard'], [/HQ-?11/, 'HQ-11'], [/SPYDER/, 'SPYDER'], [/Ilmatorjunta/, 'ItO 90M']];
const SAM_SHORT = [[/I-HAWK/i, 'I-HAWK'], [/HAWK/i, 'HAWK'], [/Patriot/i, 'Patriot'], [/S-300/, 'S-300'], [/S-75/, 'S-75'], [/BUK-M3/i, 'Buk-M3'], [/BUK-M1/i, 'Buk-M1'], [/BUK/i, 'Buk'], [/SAMP\/T/, 'SAMP/T'], [/Chu-SAM/i, 'Type 03'], [/Nebo/, 'EWR Nebo'], [/TPS-59/, 'EWR TPS-59']];
const short = (list, n) => { const h = list.find(([re]) => re.test(n)); return h ? h[1] : n.replace(/"/g, ''); };
const aaShort = n => short(AA_SHORT, n);
function systemName(vehicles, site) {   // one name for the whole site
  for (const [re, name] of SAM_SHORT) if (vehicles.some(v => re.test(v[1]))) return name;
  return '';
}
const siteName = i => typeof i === 'string' ? (q => q.name.split('|').map(t => nm(tr(t))).join(' '))(marks.find(e => e.id === i)) : nm(siteSpread(S.era)[i].name) || SITE_NAME(M.sites[i][0]);
const aaVisible = a => S.show.aa && (a[2] !== S.myTeam || S.show.fr);
const AAG = {};
function aaGroups(era) {                // per AA group: vehicles, centroid, radius
  const key = M.map + M.variant + era;
  if (AAG[key]) return AAG[key];
  const out = M.aa.map(() => ({ v: [], cx: 0, cz: 0, r: 0 }));
  for (const v of M.AV[era]) out[v[0]].v.push(v);
  out.forEach((o, i) => { const a = M.aa[i]; o.gap = nearestGap(o.v.map(v => [v[2], v[3]])); o.cx = o.v.length ? o.v.reduce((t, v) => t + v[2], 0) / o.v.length : a[3]; o.cz = o.v.length ? o.v.reduce((t, v) => t + v[3], 0) / o.v.length : a[4]; o.r = Math.max(60, ...o.v.map(v => Math.hypot(v[2] - o.cx, v[3] - o.cz))); });
  return (AAG[key] = out);
}
// Symbols of the sites, in the look of the in-game map: one colour for the side, black outline, the type by its shape.
// Drawn in a box of about 22 x 22 around the middle.
const SITE_GLYPH = (() => {
  const turn = (p, a, dx, dy) => p.map(([u, v]) => [u * Math.cos(a) - v * Math.sin(a) + dx, u * Math.sin(a) + v * Math.cos(a) + dy]);
  const missile = (x, top, bottom, w, fin) => [[x, top], [x + w, top + 4], [x + w, bottom - 4], [x + fin, bottom], [x - fin, bottom], [x - w, bottom - 4], [x - w, top + 4]];
  const bar = w => [[-w, 8], [w, 8], [w, 10.8], [-w, 10.8]];
  const dish = Array.from({ length: 17 }, (_, i) => { const a = (28 + i * 9.5) * Math.PI / 180; return [10 * Math.cos(a) + 1.2, 10 * Math.sin(a) - 3.6]; });
  return {
    lr_sam: [missile(-6.2, -7, 7, 1.7, 3.6), missile(0, -10.5, 7, 1.7, 3.6), missile(6.2, -7, 7, 1.7, 3.6), bar(10.5)],                    // three upright missiles
    sr_sam: [turn(missile(-3.6, -9.5, 7, 1.8, 3.9), 0.32, 1.2, 0), turn(missile(3.6, -9.5, 7, 1.8, 3.9), 0.32, 1.2, 0), bar(9.5)],        // two tilted ones
    ews: [turn(dish, 0.42, 0, -1.5), turn([[-0.9, -2], [0.9, -2], [0.9, -10], [-0.9, -10]], 0.55, 1, 1), [[-1.2, 5], [1.2, 5], [5.5, 10.8], [-5.5, 10.8]]],      // a radar dish
  };
})();
const SITE_SCALE = 0.85, SIDE_RED = '#fa0C00', SIDE_BLUE = '#174DFF', SIDE_OFF = '#9aa1a5';
function siteGlyph(type, x, y, k, col) {       // k: canvas px per unit
  ctx.save(); ctx.lineJoin = 'round'; ctx.beginPath();
  for (const q of SITE_GLYPH[type]) { q.forEach(([u, v], i) => i ? ctx.lineTo(x + u * k, y + v * k) : ctx.moveTo(x + u * k, y + v * k)); ctx.closePath(); }
  ctx.strokeStyle = '#000'; ctx.lineWidth = 3 * k; ctx.stroke(); ctx.fillStyle = col; ctx.fill(); ctx.restore();
}
const TYPE_COL = { lr_sam: '#ff4d8d', sr_sam: '#ffd166', ews: '#5ee0c8' };
const br = r => (1 + r / 3).toFixed(1);
const eraLabel = e => { const [a, b] = e.slice(5).split('-').map(Number); return a === 0 ? tr('Up to BR {0}', br(b)) : tr('BR {0}', a === b ? br(a) : b >= 50 ? br(a) + '+' : `${br(a)} – ${br(b)}`); };

async function loadIndex() {
  INDEX = await (await fetch('data/index.json')).json();
  if (!INDEX.some(i => i.id === S.map && i.mode === S.mode)) S.map = FIRST_MAP[S.mode];
  fillMaps();
}
function fillMaps() {
  $('selMap').innerHTML = [...new Map(INDEX.filter(i => i.mode === S.mode).map(i => [i.id, i.label])).entries()].map(([id, l]) => `<option value="${id}">${tr(l)}</option>`).join('');
  $('selMap').value = S.map;
}
function fillEras() {
  if (!M) return;
  $('selEra').innerHTML = M.eras.map(e => `<option value="${e}">${eraLabel(e)}</option>`).join('');
  $('selEra').value = S.era;
}
// ---------- own side, from the airfield colours in the game's own list (blue = ours, red = the enemy's) ----------
// Collects what each airfield looked like; an airfield counts once it has looked the same twice in a row.
class SideVotes {
  constructor() { this.clear(); }
  clear() { this.seen = new Map(); }
  add(id, team, colour) {              // team = owner in the standard mission
    if (!colour) return;
    const o = this.seen.get(id), own = colour === 'blue' ? team : 3 - team;
    this.seen.set(id, { own, colour, n: o && o.own === own ? o.n + 1 : 1 });
  }
  // The team whose standard positions are the player's own side (1 or 2), or 0 while undecided.
  result() {
    const c = [0, 0, 0], kinds = [null, new Set(), new Set()];
    for (const o of this.seen.values()) if (o.n >= 2) { c[o.own]++; kinds[o.own].add(o.colour); }
    const t = c[1] >= c[2] ? 1 : 2, a = c[t], b = c[3 - t];
    return b * 5 <= a && (a >= 3 || (a === 2 && b === 0 && kinds[t].size === 2)) ? t : 0;
  }
}

// votes.result() = the team whose standard positions are ours; with your team that decides standard or mirrored.
const side = { votes: new SideVotes(), at: 0, team: 0, manual: false, map: null };
function resetSide() { baseReset(); side.votes.clear(); side.team = 0; side.manual = false; lv.sites = []; marks.length = shots.length = 0; air.k = 1; air.list.length = 0; syncButtons(); }     // new match or other map
function simSide() {                           // Simulator Battles: whose half an airfield stands in is fixed, its colour says whether that is yours
  if (performance.now() - side.at < 1000) return; side.at = performance.now();
  for (const o of game.objs) { const f = o.type === 'airfield' && fieldOf(o); if (f) side.votes.add(f.key, f.team, isEnemy(o) ? 'red' : 'blue'); }
  const own = side.votes.result();
  if (own && own !== side.team) { side.team = own; if (S.myTeam !== own) { S.myTeam = own; save(); } syncButtons(); }
}
function sideFromGame() {
  if (M && bombing(M.mode)) return simSide();
  if (!M || !M.aa || performance.now() - side.at < 1000) return;
  side.at = performance.now();
  for (const o of game.objs) {
    if (o.type !== 'airfield' || !hasEnds(o)) continue;
    const c = parseInt(gameColour(o).slice(1), 16), r = c >> 16, b = c & 255, col = isEnemy(o) ? 'red' : b > 130 && b > r * 1.7 ? 'blue' : null;
    const p = gameXZ((o.sx + o.ex) / 2, (o.sy + o.ey) / 2);
    const a = M.aa.filter(q => q[1] === 'af' || q[1] === 'af_main').map(q => [Math.hypot(q[3] - p.x, q[4] - p.z), q]).sort((u, v) => u[0] - v[0])[0];
    if (a && a[0] < 4000) side.votes.add(Math.round(a[1][3] / 1000) + ',' + Math.round(a[1][4] / 1000), M.variant === 'mirrored' ? 3 - a[1][2] : a[1][2], col);
  }
  const own = side.votes.result();
  if (own && own !== side.team) { side.team = own; applySide(); }
}
function applySide() {
  if (!side.team || sim()) return syncButtons();
  const swapped = side.team !== S.myTeam;
  if (swapped === S.swapped) side.manual = false;
  if (side.manual) return syncButtons();
  if (swapped !== S.swapped) { S.swapped = swapped; save(); loadMission(); } else syncButtons();
}
async function loadMission() {
  if (side.map !== S.map) { side.map = S.map; resetSide(); }
  const ent = INDEX.find(i => i.id === S.map && i.variant === (S.swapped && !sim() ? 'mirrored' : 'standard'));
  const fresh = await (await fetch(ent.file)).json(); if (ent.id !== S.map) return;          // another map was chosen meanwhile
  if (bombing(fresh.mode)) for (const k of ['V', 'AV', 'R', 'AR']) fresh[k] = Object.fromEntries(fresh.eras.map(e => [e, []]));       // no SAM sites here
  M = fresh;
  if (!M.eras.includes(S.era)) S.era = M.eras[3];
  placeSites(); fillEras();
  syncButtons();
  loadPlanned(); loadHills();
}
// Reference map picture, best first:
//   1. the game's own map.img while a match is running (exact, current version)
//   2. the copy saved from an earlier match (maps/live/<map>)
//   3. the built-in picture (may be older than the game's)
let refKey = '';
const infoBounds = info => info && info.map_min && info.map_max ? { minX: info.map_min[0], maxX: info.map_max[0], minZ: info.map_min[1], maxZ: info.map_max[1] } : null;
const infoGrid = info => info && info.grid_steps && info.grid_zero ? { zx: info.grid_zero[0], zz: info.grid_zero[1], sx: info.grid_steps[0], sz: info.grid_steps[1], exact: true } : null;
async function getJSON(u) { try { const r = await fetch(u, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; } }
async function loadReference(force) {
  const ent = INDEX.find(i => i.id === S.map);
  const H = ent.half;
  let img = null, info = null, src = '';
  if (HAS_SERVER) {
    const live = await getJSON('/wt/map_info.json');
    if (live && live.valid !== false && liveMapId === S.map) {
      const saved = await getJSON('/cache_ref?map=' + S.map);           // saves a copy and returns the info
      if (saved && saved.image) { info = saved; src = "game's map (live)"; img = await loadImg(saved.image + '?t=' + Date.now()); }
    }
    if (!img) {
      const cached = await getJSON(`maps/live/${S.map}.json?t=${Date.now()}`);
      if (cached && cached.image && spanFits(cached, H)) { info = cached; src = `game's map (saved ${cached.saved || ''})`; img = await loadImg(cached.image + '?t=' + Date.now()); }
    }
  }
  if (img) {
    // The built-in pictures are the originals the in-game map itself draws. The game's own map.img is a heavily
    // compressed copy, so it only decides whether the original is still current (and gives the exact size).
    try {
      const bi = await loadImg(ent.image + '?v=2.0');
      if (bi.width >= img.width || bombing(ent.mode)) {
        const v = bombing(ent.mode) ? null : sameVersion(img, bi);
        if (v ? v.tiles > 50 && v.share < 0.004 : sameMap(img, bi)) { if (img.close) img.close(); img = bi; src = 'original map picture (checked against the game)'; }
        else { bi.close(); src += ' · differs from the original, which was not used'; }
      } else bi.close();
    } catch {}
  }
  if (!img) { img = await loadImg(ent.image + '?v=2.0'); info = null; src = 'original map picture'; }
  src += ` · ${img.width} px`;
  const key = src + img.width + 'x' + img.height + S.map + JSON.stringify(infoBounds(info));
  if (!force && key === refKey && REF) return;
  refKey = key;
  const bounds = infoBounds(info) || { minX: -H, maxX: H, minZ: -H, maxZ: H };
  const grid = infoGrid(info) || { zx: -H, zz: H, sx: M.grid, sz: M.grid, exact: false };
  REF = Object.assign({ map: ent.id, w: img.width, h: img.height, src, grid, img }, bounds);
  if (mapPic && mapPic !== img && mapPic.close) mapPic.close();
  mapPic = REF.img; REF.img = null; lv.dirty = true;
}
// Simulator and test flight: the game gives their picture out so compressed that single tiles never agree. So only: is it the same map? Shrunk to 64 px and compared as a whole, the same map
// gave 0.94 and more with any compression, two different maps 0.66 at most.
function sameMap(live, builtin) {
  const N = 64, g = im => { let w = Math.min(im.width, 1024), c = null; for (let from = im; ; from = c, w /= 2) { c = document.createElement('canvas'); c.width = c.height = Math.max(N, w); const x = c.getContext('2d'); x.drawImage(from, 0, 0, c.width, c.width); if (c.width <= N) { const d = x.getImageData(0, 0, N, N).data; return Array.from({ length: N * N }, (_, i) => d[4 * i] * 0.3 + d[4 * i + 1] * 0.59 + d[4 * i + 2] * 0.11); } } };
  const A = g(live), B = g(builtin), mean = l => l.reduce((t, v) => t + v, 0) / l.length, a = mean(A), b = mean(B); let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < A.length; i++) { const p = A[i] - a, q = B[i] - b; ab += p * q; aa += p * p; bb += q * q; }
  return ab / Math.sqrt(Math.max(1, aa * bb)) > 0.85;
}
// Is the built-in picture the same map version as the game's? Compared at the game picture's
// resolution in 32 px tiles: changed roads or buildings make whole tiles disagree.
function sameVersion(live, builtin) {
  const N = Math.min(2048, live.width);
  const g = im => { const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); x.drawImage(im, 0, 0, N, N); const d = x.getImageData(0, 0, N, N).data, o = new Float32Array(N * N); for (let i = 0; i < N * N; i++) o[i] = d[4 * i] * 0.3 + d[4 * i + 1] * 0.59 + d[4 * i + 2] * 0.11; c.width = c.height = 0; return o; };
  const A = g(live), B = g(builtin), T = 32;
  let tiles = 0, bad = 0;
  for (let ty = 0; ty + T <= N; ty += T) for (let tx = 0; tx + T <= N; tx += T) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let y = ty; y < ty + T; y++) for (let x = tx; x < tx + T; x++) { const i = y * N + x, p = A[i], q = B[i]; sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q; }
    const n = T * T, va = saa - sa * sa / n, vb = sbb - sb * sb / n;
    if (va < n * 25 && vb < n * 25) continue;                 // flat tile (sea, plain field): no evidence
    tiles++;
    if ((sab - sa * sb / n) / Math.sqrt(Math.max(1, va * vb)) < 0.6) bad++;
  }
  return { tiles, bad, share: tiles ? bad / tiles : 1 };
}
async function loadImg(u) { const r = await fetch(u); if (!r.ok) throw new Error('missing ' + u); return createImageBitmap(await r.blob()); }

// ---------- automatic map detection from the game ----------
let liveMapId = null, liveGen = null, liveBest = null, triedGen = null;
const thumbCache = {};
function thumb(b) { const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d'); x.drawImage(b, 0, 0, 48, 48); return x.getImageData(0, 0, 48, 48).data; }
const spanFits = (info, half) => { const b = infoBounds(info); return !!b && Math.abs((b.maxX - b.minX) / (2 * half) - 1) < 0.05; };
async function identify(liveImg, info) {       // null when the game shows some other map
  const L = thumb(liveImg);
  let best = null;
  for (const id of [...new Set(INDEX.filter(i => i.mode === 'ne').map(i => i.id))]) {
    const e = INDEX.find(i => i.id === id);
    if (!spanFits(info, e.half)) continue;
    if (!thumbCache[id]) thumbCache[id] = thumb(await loadImg(e.image + '?v=2.0'));
    const D = thumbCache[id];
    let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0;
    for (let i = 0; i < D.length; i++) if (i % 4 !== 3) { const p = D[i], q = L[i]; n++; a += p; b += q; aa += p * p; bb += q * q; ab += p * q; }
    const score = (ab - a * b / n) / Math.sqrt(Math.max(1, (aa - a * a / n) * (bb - b * b / n)));
    if (score > 0.7 && (!best || score > best.score)) best = { id, score, label: e.label };
  }
  return best;
}
// The map of a Simulator Battle is recognised by its airfields and bases: each stands at one of the places that mission allows. (A Realistic Battle on the same map has others.)
const simData = {};
async function identifySim(info, liveImg) {
  const objs = await getJSON('/wt/map_obj.json'), b = infoBounds(info); if (!Array.isArray(objs) || !b) return null;
  const at = (x, y) => [b.minX + x * (b.maxX - b.minX), b.maxZ - y * (b.maxZ - b.minZ)], fields = [], points = [];
  for (const o of objs) {
    if (isStrip(o)) fields.push(at((o.sx + o.ex) / 2, (o.sy + o.ey) / 2));
    else if (isBase(o)) points.push(at(o.x, o.y));
  }
  if (!(fields.length + points.length)) return null;
  const found = [];
  for (const e of INDEX.filter(i => bombing(i.mode) && spanFits(info, i.half))) {
    const D = simData[e.id] = simData[e.id] || await getJSON(e.file); if (!D) continue;
    const near = (list, p, m) => list.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < m), F = D.airfields.flatMap(t => t.list).map(q => fieldMid(q[2]));
    const f = fields.filter(p => near(F, p, 500)).length, c = points.filter(p => near(D.bases.map(q => [q[1], q[2]]), p, 700)).length, all = fields.length + points.length;
    if (f + c >= (e.mode === 'test' ? 1 : 2) && f + c >= 0.7 * all) found.push({ id: e.id, label: e.label, image: e.image, hits: f + c });
  }
  const top = Math.max(0, ...found.map(q => q.hits)), best = found.filter(q => q.hits === top);
  if (best.length < 2 || !liveImg) return best[0] || null;
  const tone = d => [0, 1, 2].map(k => { let t = 0; for (let i = k; i < d.length; i += 4) t += d[i]; return t / (d.length / 4); }), L = tone(thumb(liveImg));          // the same places in summer and winter: the colours tell them apart
  for (const q of best) { const c = tone(thumb(await loadImg(q.image + '?v=2.0'))); q.off = Math.hypot(...c.map((v, i) => v - L[i])); }
  return best.sort((a, c) => a.off - c.off)[0];
}
async function useMap(best) {                  // the game shows this map: switch to it, and to its game mode
  changeMode(INDEX.find(i => i.id === best.id).mode);
  if (S.map !== best.id || !M || M.map !== best.id) { S.map = best.id; save(); $('selMap').value = S.map; await loadMission(); }
  await loadReference(true); liveButtons();
}
async function watchGame() {
  if (HAS_SERVER) {
    const info = await getJSON('/wt/map_info.json');
    if (info && info.valid !== false) {
      const gen = info.map_generation !== undefined ? info.map_generation : JSON.stringify([info.map_min, info.map_max]);
      offMatch(gen);
      if (gen !== liveGen) {                      // a new match (or the first one we see)
        try {
          const img = await loadImg('/wt/map.img?t=' + Date.now()), best = await identify(img, info) || await identifySim(info, img);
          if (gen !== triedGen) { if (liveGen !== null) resetSide(); triedGen = gen; }
          liveGen = best ? gen : -1; liveBest = liveMapId = best && best.id;          // not recognised yet: the airfields may still be missing from the list, so it asks again
          if (best) { await useMap(best); setNote("Match detected: {0}. Using the game's own map picture.", best.label); }
        } catch (e) { /* game server busy: try again next time */ }
      } else liveMapId = liveBest;
    } else if (info === null || info.valid === false) { liveMapId = null; }
  }
  setTimeout(watchGame, 4000);
}
let mapPic = null;                     // the map picture
let noteNow = [''];                    // kept, so that it can change its language
function setNote(...t) { noteNow = t; showNote(); }
function showNote() { const [t, ...v] = noteNow; $('srcInfo').textContent = tr(t, ...v.map(q => tr(q))); }

// ---------- geometry ----------
const w2r = (x, z) => [(x - REF.minX) / (REF.maxX - REF.minX) * REF.w, (REF.maxZ - z) / (REF.maxZ - REF.minZ) * REF.h];
const r2s = (u, v) => [view.ox + (T.s * u + T.tx) * view.k, view.oy + (T.s * v + T.ty) * view.k];   // ref px -> canvas px
const w2s = (x, z) => { const [u, v] = w2r(x, z); return r2s(u, v); };
const m2px = m => m * REF.w / (REF.maxX - REF.minX) * T.s * view.k;                             // metres -> canvas px
const bearing = (x0, z0, x1, z1) => ((Math.atan2(x1 - x0, z1 - z0) * 180 / Math.PI) + 360) % 360;

// ---------- frame loop ----------
function resize() {
  const d = devicePixelRatio || 1, r = cv.getBoundingClientRect();
  if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return [cv.width, cv.height, d];
}
function loop() {
  requestAnimationFrame(loop);
  const [W, H, d] = resize();
  const live = liveReady();
  if (live) lastLive = performance.now();
  const off = !live && S.offline && (performance.now() - lastLive > 6000 || (liveMapId && S.map !== liveMapId));          // a short gap in the game's data is no reason to leave the match
  if (off && !(mapPic && M && REF && M.map === S.map && REF.map === S.map)) { hud(); return; }              // another map is being loaded
  setOffline(off);
  if (live || off) { showLive(true); drawLive(W, H, d); }
  else { showLive(false); view = { k: 1, ox: 0, oy: 0, d }; waiting(W, H); }
  drawShots(W, H, d); hud(); cycleBox(); baseBox();
}
// The offline map shows what the mission files say: sites, short-range AA, airfields and planned units. It has a view of its own; that of the live map comes back afterwards.
const OFFLINE_NOTE = 'Offline map: positions from the mission files, nothing on it is live.';
let lastLive = -1e9;
function setOffline(on) {
  if (!!lv.off === on) return;
  lv.off = on; if (M) placeSites(); focus.on = false; focus.glide = null; zoomGoal = null;
  if (on) { S.keep = { follow: S.liveFollow, span: S.liveSpan }; S.liveFollow = false; S.liveSpan = mapSize() * 1.04; lv.cx = lv.cz = 0; lv.last = player = null; game.objs = []; setNote(OFFLINE_NOTE); }
  else { keptView(); if (noteNow[0] === OFFLINE_NOTE) setNote(''); }
  $('bFollow').hidden = on; save(); liveButtons();
}
function waiting(W, H) {
  const d = view.d;
  ctx.fillStyle = '#0b0f11'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.fillStyle = '#93a09a';
  ctx.font = `600 ${22 * d}px Segoe UI, sans-serif`; ctx.fillText(tr('Waiting for a match'), W / 2, H / 2 - 6 * d);
  ctx.font = `${14 * d}px Segoe UI, sans-serif`; ctx.fillText(tr('The map appears here when a Nuclear Escalation match runs'), W / 2, H / 2 + 20 * d);
  ctx.fillText(tr('To look at a map now, switch on "Offline map" at the top of the panel'), W / 2, H / 2 + 42 * d);
  ctx.textAlign = 'start';
}

// ---------- overlay ----------
// Vehicle icons grow gently with the zoom (radius 4 to 10 px), times the size set in the panel.
function nearestGap(P) {                // typical distance (m) from a vehicle to its closest neighbour
  if (P.length < 2) return 1e9;
  const g = P.map((a, i) => Math.min(...P.map((b, j) => i === j ? 1e9 : Math.hypot(a[0] - b[0], a[1] - b[1])))).sort((a, b) => a - b);
  return g[g.length >> 1];
}
const iconSize = (gap, d) => Math.max(4 * d, Math.min(10 * d, m2px(Math.min(gap, 90) * 0.22))) * S.icon / 100;
function label(t, x, y, size, col, weight = 600, align = 'left') {
  ctx.font = `${weight} ${size}px Segoe UI, sans-serif`; ctx.textAlign = align; ctx.lineJoin = 'round';
  ctx.lineWidth = size / 4; ctx.strokeStyle = '#000b'; ctx.strokeText(t, x, y); ctx.fillStyle = col; ctx.fillText(t, x, y); ctx.textAlign = 'left';
}
// How a SAM site stands since update 2.63.0.53: the launchers and radars have fixed places around its middle (metres to the east and north, from the game's
// dyn_sam_site_wide_arragement), filled in this order, and the whole pattern is turned by a random angle at the start of each battle. Every place of a kind has its
// own distance from the middle, so a single vehicle the game shows tells the angle, and with it where all the others are.
const PLACES = { launcher: [[132.95, 23.44], [95.43, 122.14], [-86.99, 96.61], [-159.39, 13.95], [-55.44, -137.22], [43.88, -135.05]], tracker_radar: [[62.32, -71.71], [55.7, 39.1]], detector_radar: [[-41.23, -36.41], [-38.22, 70.28]] };
const turns = new Map(), stoodAt = new Map(), turnId = i => [M.map, M.variant, i].join('|');       // turns: { a: radians clockwise, n: how many vehicles say so }; stoodAt: since when something stands there
function placeSites() {                        // puts the vehicles of each site where they stand; with the angle still unknown: in the middle, marked `lost`
  for (const era of M.eras) {
    const had = {};
    for (const v of M.V[era]) {
      const s = M.sites[v[0]]; if (s[1] === 'ews') continue;
      const id = v[0] + v[2], k = had[id] = (had[id] || 0) + 1, at = PLACES[v[2]][k - 1], t = !lv.off && turns.get(turnId(v[0])), c = t ? Math.cos(t.a) : 0, n = t ? Math.sin(t.a) : 0;
      v.place = at; v.lost = !t; v[3] = s[3] + at[0] * c + at[1] * n; v[4] = s[4] - at[0] * n + at[1] * c;
    }
  }
  for (const k in SPREAD) delete SPREAD[k]; lv.dirty = true;
}
const standing = () => (M.V[S.era] || []).filter(v => !v.lost);
function noteTurns(objs) {                     // objs as the game lists them: launchers are "SAM", all radars "Radar"
  if (!M || lv.off || off.gen === null) return;
  const now = performance.now(), seen = new Set(); let news = false;
  const units = objs.filter(o => /^(sam|spaa|radar)$/i.test(o.icon || '') && hasPos(o)).map(o => ({ ...gameXZ(o.x, o.y), radar: /radar/i.test(o.icon), foe: isEnemy(o) }));
  M.sites.forEach((s, i) => {
    if (s[1] === 'ews') return;
    const say = [];
    for (const u of units) {
      const dx = u.x - s[3], dz = u.z - s[4], m = Math.hypot(dx, dz); if (m < 50 || m > 165 || u.foe !== (s[2] !== S.myTeam)) continue;
      const list = u.radar ? [...PLACES.tracker_radar, ...PLACES.detector_radar] : PLACES.launcher, gap = q => Math.abs(Math.hypot(...q) - m), q = list.reduce((a, b) => gap(b) < gap(a) ? b : a); if (gap(q) > 2.4) continue;
      const id = [i, Math.round(u.x), Math.round(u.z)].join(); seen.add(id); if (!stoodAt.has(id)) stoodAt.set(id, now);
      say.push({ a: Math.atan2(dx, dz) - Math.atan2(q[0], q[1]), t: now - stoodAt.get(id) });
    }
    let best = null; for (const q of say) { const g = say.filter(e => Math.cos(e.a - q.a) > 0.9990); if (!best || g.length > best.length) best = g; }         // those within 2.5 degrees agree
    const old = turns.get(turnId(i)); if (!best || (best.length < 2 && best[0].t < 3000) || (old && old.n >= best.length)) return;            // a lone one must stand still first: it could be one driving by
    turns.set(turnId(i), { a: Math.atan2(best.reduce((t, q) => t + Math.sin(q.a), 0), best.reduce((t, q) => t + Math.cos(q.a), 0)), n: best.length }); news = true;
  });
  for (const id of stoodAt.keys()) if (!seen.has(id)) stoodAt.delete(id);
  if (news) { seenAA.n = -1; placeSites(); }   // seenAA.n: to be kept for a reload
}
const SPREAD = {};
function siteSpread(era) {          // per site: vehicle list and radius (m) around the site centre
  if (SPREAD[M.map + M.variant + era]) return SPREAD[M.map + M.variant + era];
  const out = M.sites.map(() => ({ v: [], r: 0 }));
  for (const v of M.V[era]) out[v[0]].v.push(v);
  out.forEach((o, i) => { const s = M.sites[i]; o.name = systemName(o.v, s); o.gap = nearestGap(o.v.map(v => v.place || [v[3], v[4]])); o.cx = s[3]; o.cz = s[4]; o.lost = o.v.some(v => v.lost); o.r = Math.max(60, ...o.v.map(v => v.place ? Math.hypot(...v.place) : 0)); });
  return (SPREAD[M.map + M.variant + era] = out);
}
function siteVisible(s) {
  const enemy = s[2] !== S.myTeam;
  if (!enemy && !S.show.fr) return false;
  return (s[1] === 'lr_sam' && S.show.lr) || (s[1] === 'sr_sam' && S.show.sr) || (s[1] === 'ews' && S.show.ews);
}
function shape(role, x, y, r) {
  ctx.beginPath();
  if (role === 'launcher') { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r * 1.1, y + r * .8); ctx.lineTo(x - r * 1.1, y + r * .8); ctx.closePath(); }
  else if (role === 'tracker_radar') ctx.rect(x - r * .85, y - r * .85, r * 1.7, r * 1.7);
  else if (role === 'detector_radar') { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r * 1.2, y); ctx.lineTo(x, y + r * 1.2); ctx.lineTo(x - r * 1.2, y); ctx.closePath(); }
  else ctx.arc(x, y, r, 0, 7);
}
// ---- the zone out of reach: everywhere at least SAFE_KM from every enemy SPAA you know of, every enemy factory and every enemy SAM site, as green diagonal stripes
const SAFE_KM = 90, SAFE_FADE = 0.03;         // the stripes fade in inside the zone, over this share of the map's width
const safe = { key: '', mask: null, area: 0, tile: null, tileP: 0, layer: newLayer() };
// ---- SAM sites you disabled yourself with a right click (destroyed, or not of interest): grey, without rings, and not
// counted for the safe zone, and neither are the SPAA beside them. Kept for this match, also when the page is reloaded.
const OFF_KEY = 'off.v1', off = { set: new Set(), gen: null };
const offId = i => [M.map, M.variant, M.sites[i][0]].join('|');
const siteOff = i => typeof i === 'number' && off.set.size > 0 && off.set.has(offId(i));        // chosen targets that are no SAM sites have a text for a number
const offList = () => M ? M.sites.map((q, i) => i).filter(siteOff) : [];
function offChanged() { noteDown(OFF_KEY, { gen: off.gen, ids: [...off.set] }); siteNote(); lv.dirty = true; }
function offMatch(gen) {                       // called with the number of the match the game shows
  gen = String(gen); if (off.gen === gen) return;
  if (off.gen === null) { try { const o = noted(OFF_KEY); if (o && (o.gen === gen || o.gen === null)) for (const k of o.ids) off.set.add(k); const a = noted(SEEN_KEY); if (a && a.gen === gen) { seenAA.list = a.list; for (const k of a.flips || []) flips.add(k); seenShips.list = a.ships || []; for (const [k, t] of a.turns || []) turns.set(k, t); if (M) placeSites(); } } catch { /* nothing kept */ } }
  else { off.set.clear(); lostPlaces.clear(); flips.clear(); turns.clear(); if (M) placeSites(); seenShips.list = []; seenAA.list = []; heatReset(); huntReset(); }          // a new match: everything stands again
  off.gen = gen; offChanged();
}
// The factories (depots) at the front and their SPAA are there whether spotted or not, so the enemy's always count, until the game shows a friendly building on that place.
// The other way round, an enemy building on the place of one of your factories makes that one count. flips: numbers of the places that changed hands, for this match.
const flips = new Set();                       // map and sides|number of the place
const planNow = () => planned && planned.key === M.map + '_' + M.variant ? planned : null;
const FRONT = ['depot', 'fuel', 'ammo'];       // factories, fuel and ammo storages: their SPAA count even if nobody has spotted them
function noteFront() {
  const plan = planNow(); if (!plan) return;
  const houses = game.objs.filter(o => isBuilding(o) && hasPos(o)).map(o => ({ ...gameXZ(o.x, o.y), foe: isEnemy(o) })), before = [...flips].join();
  plan.P.forEach(([kind, team, x, z], i) => {
    if (!FRONT.includes(kind)) return;
    const here = houses.filter(q => Math.hypot(q.x - x, q.z - z) < plan.P[i].r + 300); if (!here.length || here.some(q => q.foe !== here[0].foe)) return;       // out of sight or both sides: as before
    const id = [sideKey(), i].join('|'); if (here[0].foe === (team !== S.myTeam)) flips.delete(id); else flips.add(id);
  });
  if ([...flips].join() !== before) { seenAA.n = -1; lv.dirty = true; }            // seenAA.n: to be kept for a reload
}
// Enemy ships out of sight stay on the map where they were seen last, until they are seen again, the match ends or you remove them. The game never tells that one was
// sunk out of sight. Friendly ships are always listed: a missing one is gone. The game can list a friendly one in red for a moment: a red one that goes while
// a friendly one is at that place was this friendly one, and is not kept.
const SHIP_NEAR = 800, SHIP_SPEED = 25, OWN_TIME = 60000, seenShips = { list: [], n: '' };          // metres, m/s: how far from there it may turn up and still be the same one
function noteShips() {
  const now = Date.now(), here = sideKey(), mine = seenShips.list.filter(q => q.key === here), pairs = [], had = new Set(), used = new Set();
  const ships = game.objs.filter(o => gameKind(o) === 'ship' && isEnemy(o) && hasPos(o)).map(o => ({ ...gameXZ(o.x, o.y), dx: o.dx, dy: o.dy, icon: String(o.icon || '') }));
  ships.forEach((s, i) => mine.forEach(q => { const m = Math.hypot(q.x - s.x, q.z - s.z); if (m < SHIP_NEAR + SHIP_SPEED * (now - q.t) / 1000) pairs.push([m, i, q]); }));
  for (const [, i, q] of pairs.sort((a, b) => a[0] - b[0])) if (!used.has(i) && !had.has(q)) { used.add(i); had.add(q); Object.assign(q, ships[i], { t: now, away: false }); }
  ships.forEach((s, i) => { if (!used.has(i)) { const q = { key: here, ...s, t: now, away: false }; seenShips.list.push(q); had.add(q); } });
  for (const q of mine) if (!had.has(q)) q.away = true;
  const own = game.objs.filter(o => gameKind(o) === 'ship' && !isEnemy(o) && hasPos(o)).map(o => gameXZ(o.x, o.y));
  seenShips.list = seenShips.list.filter(q => !(q.away && q.key === here && now - q.t < OWN_TIME && own.some(e => Math.hypot(e.x - q.x, e.z - q.z) < SHIP_NEAR)));
  const n = seenShips.list.map(q => +q.away).join(''); if (n !== seenShips.n) { seenShips.n = n; seenAA.n = -1; lv.dirty = true; }
}
const lostShips = () => M && !lv.off ? seenShips.list.filter(q => q.away && q.key === sideKey()) : [];
function plannedSpaa() {                       // -> [[x, z]]: the SPAA of the enemy's factories, storages and airfields
  if (!M) return [];
  const plan = planNow(), foe = team => team !== S.myTeam;
  const front = !plan ? [] : (plan.V[S.era] || []).filter(q => { const p = plan.P[q[0]]; return q[2] === 'a' && FRONT.includes(p[0]) && foe(p[1]) !== (!lv.off && flips.has([sideKey(), q[0]].join('|'))); }).map(q => [q[3], q[4], 'spaa']);
  return [...front, ...(M.AV && M.AV[S.era] || []).filter(q => M.aa[q[0]][1].startsWith('af') && foe(M.aa[q[0]][2])).map(q => [q[2], q[3], 'spaa'])];
}
// All other enemy SPAA count only when the game has shown them in this match: not the ones known from the mission files alone, like at strongholds. Once seen standing at
// its place it is remembered until the match ends. Convoys never count: they drive on while the missile is still flying. SAM sites always stand where the mission has them, so they always count.
const SEEN_KEY = 'spaa.v2', seenAA = { list: [], n: -1 };
const sideKey = () => [M.map, M.variant, S.myTeam].join('|');
function noteSpaa() {                          // after each list from the game
  if (!M || lv.off || off.gen === null) return;      // before the match is known nothing may overwrite what is kept for a reload
  noteFront(); noteShips(); const now = Date.now(), here = sideKey(), mine = seenAA.list.filter(q => q.key === here), taken = new Set();
  const posts = [...(M.AV && M.AV[S.era] || []).map(q => [q[2], q[3]]), ...(planned && planned.V && planned.V[S.era] || []).map(q => [q[3], q[4]])];
  for (const o of game.objs) {
    if (gameKind(o) !== 'ad' || !isEnemy(o) || !hasPos(o)) continue;
    const g = gameXZ(o.x, o.y); let best = null, bd = Infinity;
    for (const q of mine) { const m = Math.hypot(q.x - g.x, q.z - g.z), most = q.stands ? 60 : 60 + 40 * Math.min(20, (now - q.t) / 1000); if (!taken.has(q) && m < most && m < bd) { bd = m; best = q; } }
    if (!best) seenAA.list.push(best = { key: here, x0: g.x, z0: g.z, t0: now, stands: false });
    taken.add(best); Object.assign(best, { x: g.x, z: g.z, t: now });
    if (Math.hypot(g.x - best.x0, g.z - best.z0) > 25) Object.assign(best, { x0: g.x, z0: g.z, t0: now, stands: false });      // it drives
    else if (!best.stands && now - best.t0 >= 3000 && posts.some(p => Math.hypot(p[0] - g.x, p[1] - g.z) < 200)) { best.stands = true; seenAA.n = -1; }
  }
  const own = game.objs.filter(o => gameKind(o) === 'ad' && !isEnemy(o) && hasPos(o)).map(o => gameXZ(o.x, o.y));      // a friendly one at the very place: it was listed in red for a moment
  seenAA.list = seenAA.list.filter(q => q.t === now || q.key !== here || !own.some(e => Math.hypot(e.x - q.x, e.z - q.z) < 60)).filter(q => q.stands || now - q.t < 20000);
  if (seenAA.list.length !== seenAA.n) { seenAA.n = seenAA.list.length; noteDown(SEEN_KEY, { gen: off.gen, list: seenAA.list, flips: [...flips], ships: seenShips.list, turns: [...turns] }); lv.dirty = true; }
}
// Not counted: the ones beside a SAM site you disabled, and one that is out of sight at a place your munition has hit.
function knownSpaa() {
  if (!M || lv.off) return [];
  const now = Date.now(), here = sideKey(), dead = offList().map(siteAt);
  return seenAA.list.filter(q => q.stands && q.key === here && !dead.some(([x, z]) => Math.hypot(x - q.x, z - q.z) < 1500) && (now - q.t < 5000 || !hunt.wrecks.some(w => w.map === M.map && Math.hypot(w.x - q.x, w.z - q.z) < 300))).map(q => [q.x, q.z, 'spaa']);
}
const enemySams = () => M.sites.map((q, i) => i).filter(i => M.sites[i][1] !== 'ews' && M.sites[i][2] !== S.myTeam && siteSpread(S.era)[i].v.length && !siteOff(i)).map(siteAt);
const ZONE_REST = 10000;                       // SPAA get spotted and drive: the zone follows at most this often (ms)
function safeMask() {                          // a small picture of the whole map: how solid the zone is at each place
  const fixed = [...enemySams(), ...plannedSpaa()], base = [fixed.length, [...flips].join(), M.map, M.variant, S.era, S.myTeam, !!lv.off, ...offList(), REF.minX, REF.maxX, REF.minZ, REF.maxZ].join(), now = performance.now();
  if (safe.base === base && now - safe.at < ZONE_REST) return safe.mask;
  const moving = [...new Set(knownSpaa().map(q => q.slice(0, 2).map(v => Math.round(v / 500)).join()))].sort().map(q => q.split(',').map(v => v * 500)), key = base + '|' + moving.join(';');
  Object.assign(safe, { base, at: now }); if (safe.key === key) return safe.mask;
  const N = 512, P = [...fixed, ...moving], c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'), im = x.createImageData(N, N), fade = SAFE_FADE * mapSize() / 1000; let area = 0;
  if (P.length) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const wx = REF.minX + (i + 0.5) / N * (REF.maxX - REF.minX), wz = REF.maxZ - (j + 0.5) / N * (REF.maxZ - REF.minZ), near = SAFE_KM * SAFE_KM * 1e6; let m = Infinity;
    for (const q of P) { const r = (wx - q[0]) ** 2 + (wz - q[1]) ** 2; if (r < m && (m = r) < near) break; }
    const t = m < near ? 0 : Math.min(1, (Math.sqrt(m) / 1000 - SAFE_KM) / fade); if (t > 0) area++;
    im.data[4 * (j * N + i) + 3] = 255 * t * t * (3 - 2 * t);
  }
  x.putImageData(im, 0, 0);
  return Object.assign(safe, { key, mask: c, area: area / N / N }).mask;
}
// "Extended safe range": for each chosen target the known enemy SPAA or SAM site closest to you among those within PATH_WIDE of the missile's way to the target; with none,
// the target itself. The way is the straight line: the missile turns to the target right after the launch and then flies straight. On the offline map your main airfield stands in for you.
const PATH_WIDE = 3000;                        // metres to either side. The SPAA fire at munitions that pass within 2 km (their files), the rest is for safety
function firstThreat(me, tx, tz, P) {          // -> [x, z, metres from me]: who counts for a launch from me at this target
  const ux = tx - me.x, uz = tz - me.z, L = Math.hypot(ux, uz) || 1; let best = null, bd = Infinity;
  for (const q of P) {
    const m = Math.hypot(q[0] - me.x, q[1] - me.z); if (m >= bd) continue;
    const ahead = ((q[0] - me.x) * ux + (q[1] - me.z) * uz) / L, k = Math.min(ahead, L) / L;
    if (ahead > 0 && Math.hypot(q[0] - me.x - ux * k, q[1] - me.z - uz * k) <= PATH_WIDE) { bd = m; best = q; }         // also the ones around the target
  }
  return best ? [best[0], best[1], bd, best[2]] : [tx, tz, L];
}
function launcher() {                          // where you are; on the offline map your main airfield
  const home = lv.off && M.aa.find(q => q[1] === 'af_main' && q[2] === S.myTeam);
  return lv.off ? home ? { x: home[3], z: home[4] } : null : player;
}
const threats = () => [...knownSpaa(), ...plannedSpaa(), ...enemySams()], openTargets = () => targets().filter(i => !siteOff(i));
function firstSpaa() {
  if (!S.sb.r90 || !S.sb.z101 || !M || !REF) return [];
  const me = launcher(), all = openTargets(); if (!me || !all.length) return [];
  const P = threats(), out = new Map();
  for (const id of all) { const [x, z, m, kind] = firstThreat(me, ...siteAt(id), P); out.set([x, z].join(), { x, z, m, kind, from: me }); }
  return [...out.values()];
}
// "Optimal launch point": the place closest to you from which a Kh-69/GB6A can be launched at a chosen target: BEST_KM or more from the target and from the first threat on its way,
// no summit in the way (Kamchatka) and on the map. Looked for in circles around you, then drawn back towards you as far as it goes.
const BEST_REST = 1000, BEST_STEP = 1500, BEST_EDGE = 100, BEST_KEEP = 3000, best = { at: 0, key: '', one: [], list: [] };       // one: a point for each target; list: after fusing. edge: metres to spare; keep: a new place must be this much closer than the old one
const BEST_KM = 91;                            // 1 more than the ring, to have time for the launch
const FUSE = 10000;                            // launch points closer together than this become one, somewhere between them
function launchTest(tx, tz, P) {          // -> (x, z, metres to spare) => can it be launched there at this target?
  let peaks = 0; const h = lv.off ? 1500 : Math.max(HOLD, flight.h || HOLD), v = lv.off ? 280 : Math.max(200, flight.v || 280);
  return (x, z, spare = BEST_EDGE) => {
    const far = Math.hypot(tx - x, tz - z), min = BEST_KM * 1000 + spare; if (far < min || far > KH69_REACH || firstThreat({ x, z }, tx, tz, P)[2] < min) return false;
    if (!PEAK_MAPS.includes(M.map) || !hills.a) return true; if (peaks++ > 120) return false;          // the flight there is worked out only on the map with the summits, and not endlessly often
    const a = { x, z }, m = Math.hypot(tx - x, tz - z); return !peakOf(kh69Fly(m, v, 0, null, { h, land: landFrom(a, { x: tx, z: tz }, m) }));
  };
}
const onMap = (x, z) => x > REF.minX + 1000 && x < REF.maxX - 1000 && z > REF.minZ + 1000 && z < REF.maxZ - 1000;
function closestGood(me, good, most) {         // the closest good place around me, within most metres
  for (let r = BEST_STEP; r < most; r += BEST_STEP) {
    const n = Math.max(24, Math.min(240, Math.ceil(2 * Math.PI * r / BEST_STEP)));
    for (let k = 0; k < n; k++) {
      const a = 2 * Math.PI * k / n, x = me.x + r * Math.sin(a), z = me.z + r * Math.cos(a); if (!onMap(x, z) || !good(x, z)) continue;
      let lo = r - BEST_STEP, hi = r; for (let i = 0; i < 6; i++) { const q = (lo + hi) / 2, u = me.x + q * Math.sin(a), w = me.z + q * Math.cos(a); if (onMap(u, w) && good(u, w)) hi = q; else lo = q; }
      return { x: me.x + hi * Math.sin(a), z: me.z + hi * Math.cos(a), m: hi };
    }
  }
  return null;
}
function launchPoint(me, tx, tz, P, old) {     // -> { x, z, m } (m = 0: from where you are), or null when there is none on this map
  if (launchTest(tx, tz, P)(me.x, me.z, old && !old.m ? -BEST_EDGE : 0)) return { x: me.x, z: me.z, m: 0 };
  const found = closestGood(me, launchTest(tx, tz, P), Math.hypot(REF.maxX - REF.minX, REF.maxZ - REF.minZ));
  if (old && old.m && onMap(old.x, old.z)) { const m = Math.hypot(old.x - me.x, old.z - me.z); if ((!found || m < found.m + BEST_KEEP) && launchTest(tx, tz, P)(old.x, old.z, 0)) return { x: old.x, z: old.z, m }; }       // no jumping to and fro
  return found;
}
// Points close together become one that works for all of their targets: the good place closest to their middle. Without one they stay apart.
function fusePoints(list, P, old) {            // list: { id, me, p } -> { ids, me, p }
  const moving = q => q.p && q.p.m, here = list.filter(q => q.p && !q.p.m), none = list.filter(q => !q.p), out = [], apart = new Set();
  for (const g of [here, none]) if (g.length) out.push({ id: g[0].id, ids: g.map(q => q.id), me: g[0].me, p: g[0].p });
  const G = list.filter(moving).map(q => ({ id: q.id, ids: [q.id], me: q.me, p: q.p })), gap = (a, b) => Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z);
  while (true) {                               // the closest pair first, until none is left
    let best = null;
    for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
      const ids = [...G[i].ids, ...G[j].ids], before = old.some(o => ids.every(k => o.ids.includes(k))), m = gap(G[i], G[j]);          // once together, they part a little later
      if (m < FUSE * (before ? 1.4 : 1) && !apart.has(ids.join()) && (!best || m < best.m)) best = { i, j, m, ids };
    }
    if (!best) break;
    const a = G[best.i], b = G[best.j], n = a.ids.length, k = b.ids.length, me = a.me, tests = best.ids.map(id => launchTest(...siteAt(id), P)), all = (x, z, spare) => tests.every(t => t(x, z, spare));
    const c = { x: (a.p.x * n + b.p.x * k) / (n + k), z: (a.p.z * n + b.p.z * k) / (n + k) }, last = old.find(o => o.p && o.p.m && o.ids.length === best.ids.length && best.ids.every(q => o.ids.includes(q)));
    const at = last && Math.hypot(last.p.x - c.x, last.p.z - c.z) < 2 * BEST_KEEP && all(last.p.x, last.p.z, 0) ? last.p : onMap(c.x, c.z) && all(c.x, c.z) ? c : closestGood(c, all, 1.5 * FUSE);
    if (!at) { apart.add(best.ids.join()); continue; }
    G.splice(best.j, 1); G[best.i] = { id: a.id, ids: best.ids, me, p: { x: at.x, z: at.z, m: Math.max(1, Math.hypot(at.x - me.x, at.z - me.z)) } };
  }
  return [...out, ...G];
}
function launchPoints() {
  if (!S.sb.r90 || !S.sb.best || !M || !REF) return best.list = [];
  const me = launcher(), all = openTargets(), now = performance.now(), key = [M.map, M.variant, S.era, S.myTeam, !!lv.off, ...all, ...offList()].join(); if (!me || !all.length) return best.list = [];
  if (best.key === key && now - best.at < BEST_REST) return best.list;
  const P = threats(), old = best.key === key ? best.one : [], one = all.map(id => ({ id, me, p: launchPoint(me, ...siteAt(id), P, old.find(q => q.id === id)?.p) }));
  return Object.assign(best, { at: now, list: fusePoints(one, P, best.key === key ? best.list : []), key, one }).list;
}
function stripeTile(P) {                       // one stripe green, one empty, both equally wide
  const c = document.createElement('canvas'); c.width = c.height = P; const x = c.getContext('2d'); x.fillStyle = '#35e06a';
  for (const o of [-P, 0, P]) { x.beginPath(); x.moveTo(o, P); x.lineTo(o + P, 0); x.lineTo(o + P * 1.5, 0); x.lineTo(o + P * 0.5, P); x.closePath(); x.fill(); }
  return c;
}
// A finished picture of things that lie still on the map, a bit larger than the screen. Panning only slides it, a zoom in progress
// stretches it; it is painted again when the zoom has come to rest, its edge comes into view, or what it shows (sig) has changed.
const LAYER_EDGE = 0.25, LAYER_REST = 160;     // extra on each side, as a share of the screen; ms without zooming
function newLayer() { return { cv: document.createElement('canvas'), sig: '', s: 0, tx: 0, ty: 0, mx: 0, my: 0, seen: 0, at: 0 }; }
function drawLayer(L, W, H, sig, paint) {      // paint(g, w, h, mx, my): everything moved by the edge mx, my
  const now = performance.now(), sc = T.s * view.k, tx = T.tx * view.k + view.ox, ty = T.ty * view.k + view.oy; sig = [sig, W, H, REF.w].join('|');
  if (sc !== L.seen) { L.seen = sc; L.at = now; }
  const q = sc / L.s; let x = tx - (L.tx + L.mx) * q, y = ty - (L.ty + L.my) * q;
  const fits = L.sig === sig && x <= 0 && y <= 0 && x + L.cv.width * q >= W && y + L.cv.height * q >= H;
  if (!fits || (q !== 1 && now - L.at > LAYER_REST)) {
    L.mx = Math.round(W * LAYER_EDGE); L.my = Math.round(H * LAYER_EDGE);
    const w = W + 2 * L.mx, h = H + 2 * L.my, g = L.cv.getContext('2d');
    if (L.cv.width !== w || L.cv.height !== h) { L.cv.width = w; L.cv.height = h; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h);
    paint(g, w, h, L.mx, L.my);
    Object.assign(L, { sig, s: sc, tx, ty }); ctx.drawImage(L.cv, -L.mx, -L.my); return;
  }
  if (q === 1) ctx.drawImage(L.cv, Math.round(x), Math.round(y));
  else { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low'; ctx.drawImage(L.cv, x, y, L.cv.width * q, L.cv.height * q); }
}
function drawSafeZone(d) {
  if (!S.sb.r90 || !S.sb.zone || !REF) return;
  const mask = safeMask(); if (!safe.area) return;
  const P = Math.round(22 * d);
  ctx.save(); ctx.globalAlpha = 0.42;
  drawLayer(safe.layer, cv.width, cv.height, safe.key + '|' + P, (x, W, H, mx, my) => {
    const [u0, v0] = w2s(REF.minX, REF.maxZ), [u1] = w2s(REF.maxX, REF.minZ), x0 = u0 + mx, y0 = v0 + my, x1 = u1 + mx;
    // only the part of the map that is on screen, so the deepest zoom stays exact
    const N = mask.width, q = (x1 - x0) / N, a = Math.max(0, Math.floor(-x0 / q) - 1), b = Math.max(0, Math.floor(-y0 / q) - 1);
    const w = Math.min(N, Math.ceil((W - x0) / q) + 1) - a, h = Math.min(N, Math.ceil((H - y0) / q) + 1) - b;
    if (w <= 0 || h <= 0) return;
    x.imageSmoothingEnabled = true; x.drawImage(mask, a, b, w, h, x0 + a * q, y0 + b * q, w * q, h * q);
    if (safe.tileP !== P) { safe.tile = stripeTile(P); safe.tileP = P; }
    fillTiles(x, safe.tile, P, x0, y0, W, H);
  });
  ctx.restore();
}
// The SHORADs beside a SAM site or a radar stand so close to it that a click would often hit them instead. They show only when zoomed in this far
// (100 pixels per km), or when the site itself is not in the way: disabled, destroyed or switched off.
const GUARD_ZOOM = 100;
// The mission file names the site for half of them; the other half (one per site, 250 to 800 m away) is matched by distance.
function guardOf(i) {
  if (M.guardOf) return M.guardOf[i];
  M.guardOf = M.aa.map((a, n) => {
    if (a[1] !== 'samcov' && a[1] !== 'aacov') return -1;
    if (M.guard && M.guard[n] >= 0) return M.guard[n];
    let best = -1, bd = 1500; M.sites.forEach((q, k) => { const r = Math.hypot(q[3] - a[3], q[4] - a[4]); if (q[2] === a[2] && r < bd) { bd = r; best = k; } });
    return best;
  });
  return M.guardOf[i];
}
const guardHidden = (i, d) => { const g = guardOf(i); return g >= 0 && m2px(1000) < GUARD_ZOOM * d && siteVisible(M.sites[g]) && !siteOff(g); };
// A site whose angle is not known yet: grey squares in the pattern of the site, not turned, on two bands: each vehicle stands somewhere on its band
const UNKNOWN_COL = '#8d959a';
function siteBands(g, x, y, r, d) {
  for (const test of [q => q === 'launcher', q => q !== 'launcher']) {
    const far = g.v.filter(q => test(q[2])).map(q => Math.hypot(...q.place)); if (!far.length) continue;
    ctx.beginPath(); ctx.arc(x, y, m2px(Math.max(...far) + 6), 0, 7); ctx.arc(x, y, m2px(Math.min(...far) - 6), 7, 0, true); ctx.save(); ctx.globalAlpha *= 0.2; ctx.fillStyle = UNKNOWN_COL; ctx.fill('evenodd'); ctx.restore();
  }
  for (const { place: [u, w] } of g.v) { shape('tracker_radar', x + m2px(u), y - m2px(w), r); ctx.fillStyle = UNKNOWN_COL; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.2 * d, r * 0.12); ctx.stroke(); }
}
// The yellow glow around an enemy site whose layout is known
function siteAura(x, y, r, d) {
  const R = r + 26 * d, g = ctx.createRadialGradient(x, y, Math.max(0, r - 12 * d), x, y, R);
  g.addColorStop(0, '#ffe14d00'); g.addColorStop(0.3, '#ffe14dcc'); g.addColorStop(1, '#ffe14d00');
  ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fillStyle = g; ctx.fill();
}
let nameLater = [];                            // names of the chosen sites: drawn after the yellow lines, so that no line crosses them
function drawOverlay() {
  const d = view.d, era = S.era;
  ctx.save();
  ctx.beginPath(); ctx.rect(view.ox, view.oy, cv.width - 2 * view.ox, cv.height - 2 * view.oy); ctx.clip();
  drawSafeZone(d);
  const ranges = M.R[era];
  const pxKm = m2px(1000);
  // rings first
  M.sites.forEach((s, i) => {
    if (!siteVisible(s) || siteOff(i)) return;
    const [x, y] = w2s(s[3], s[4]);
    const enemy = s[2] !== S.myTeam, col = enemy ? '#ff5248' : '#4da3ff';
    const [sam, rad] = ranges[i];
    if (S.show.rng && sam > 0 && s[1] !== 'ews') { ctx.beginPath(); ctx.arc(x, y, m2px(sam), 0, 7); ctx.strokeStyle = col + 'dd'; ctx.lineWidth = 2 * d; ctx.stroke(); }
    if (S.show.det && rad > 0) { ctx.beginPath(); ctx.setLineDash([6 * d, 6 * d]); ctx.arc(x, y, m2px(rad), 0, 7); ctx.strokeStyle = col + '88'; ctx.lineWidth = 1 * d; ctx.stroke(); ctx.setLineDash([]); }
  });
  if (M.aa) {
    const AG = aaGroups(era);
    M.aa.forEach((a, i) => {
      const g = AG[i]; if (!aaVisible(a) || !g.v.length) return;
      const enemy = a[2] !== S.myTeam, col = enemy ? '#ff5248' : '#4da3ff';
      const [x, y] = w2s(g.cx, g.cz);
      if (S.show.aaRng && M.AR[era][i] > 0) { ctx.beginPath(); ctx.setLineDash([2 * d, 4 * d]); ctx.arc(x, y, m2px(M.AR[era][i]), 0, 7); ctx.strokeStyle = AA_COL + 'cc'; ctx.lineWidth = 1.5 * d; ctx.stroke(); ctx.setLineDash([]); }
      if (guardHidden(i, d)) return;
      const spread = m2px(g.r) >= 18 * d || g.v.length === 1;
      const ir = iconSize(g.gap, d);
      const isAf = a[1] === 'af' || a[1] === 'af_main';
      if (spread) {
        const each = pxKm > 60 * d;                          // zoomed in enough to name every vehicle
        for (const v of g.v) {
          const [vx, vy] = w2s(v[2], v[3]);
          const k = Math.max(ir / 6.5, d * S.icon / 100); mapSymbol('spaa', vx, vy, enemy ? SIDE_RED : SIDE_BLUE, k); if (enemy) spot(vx, vy, v[2], v[3], aaShort(v[1]));
          if (S.show.lbl && each) label(nm(aaShort(v[1])), vx, vy + 6 * k + 14 * d, 12 * d, '#e6d4ff', 600, 'center');
        }
        if (each && !isAf) return;
      } else { mapSymbol('spaa', x, y, enemy ? SIDE_RED : SIDE_BLUE, d); if (enemy) spot(x, y, g.cx, g.cz, aaShort(g.v[0][1])); }
      if (S.show.lbl && pxKm > (isAf ? 25 : 60) * d) label(isAf ? AA_NAME(a, i) : [...new Set(g.v.map(v => nm(aaShort(v[1]))))].join(', '), x + 9 * d, y + 15 * d, 11 * d, '#e6d4ff');
    });
  }
  const SP = siteSpread(era);
  const picked = new Set(chosenSites()); nameLater = [];
  const expanded = M.sites.map((s, i) => S.show.veh && SP[i].v.length && m2px(SP[i].r) >= 18 * d);
  M.sites.forEach((s, i) => {
    if (!siteVisible(s)) return;
    const enemy = s[2] !== S.myTeam, dead = siteOff(i), side = dead ? '#777e82' : enemy ? '#ff5248' : '#4da3ff', tint = dead ? '#4b5154' : TYPE_COL[s[1]];
    if (dead) ctx.globalAlpha = 0.75;
    let [x, y] = w2s(s[3], s[4]), top = 11 * SITE_SCALE * d;
    if (enemy && !dead && s[1] !== 'ews' && SP[i].v.length && !SP[i].lost) siteAura(x, y, siteRadius(i, d), d);
    if (expanded[i]) {
      const vr = iconSize(SP[i].gap, d);
      if (SP[i].lost) siteBands(SP[i], x, y, vr, d); else for (const v of SP[i].v) {
        const [vx, vy] = w2s(v[3], v[4]);
        shape(v[2], vx, vy, vr); ctx.fillStyle = side; ctx.fill(); ctx.strokeStyle = dead ? '#c5cbce' : '#fff'; ctx.lineWidth = Math.max(1.2 * d, vr * 0.12); ctx.stroke();
      }
      [x, y] = w2s(SP[i].cx, SP[i].cz); top = m2px(SP[i].r) + vr * 1.6 + 4 * d;
      ctx.beginPath(); ctx.arc(x, y, top, 0, 7); ctx.setLineDash([4 * d, 4 * d]); ctx.strokeStyle = tint; ctx.lineWidth = 1.5 * d; ctx.stroke(); ctx.setLineDash([]);
    } else siteGlyph(s[1], x, y, SITE_SCALE * d, dead ? SIDE_OFF : enemy ? SIDE_RED : SIDE_BLUE);
    if (picked.has(i)) top = Math.max(top, siteRadius(i, d) + 5 * d + 2.5 * d);      // above the yellow circle too
    if (S.show.lbl) { const t = [nm(SP[i].name) || SITE_NAME(M.sites[i][0]), x, y - top - 6 * d, (expanded[i] ? 15 : 12) * d, dead ? '#b9c0c4' : '#fff', 700, 'center']; if (picked.has(i)) nameLater.push(t); else label(...t); }   // the whole system, above the circle
    ctx.globalAlpha = 1;
  });
  drawMe(d);
  ctx.restore();
}
function drawMe(d) {
  if (S.show.me && player) {
    const [x, y] = w2s(player.x, player.z);
    if (Number.isFinite(player.dx) && Number.isFinite(player.dy)) arrow(x, y, 9 * d, player.dx, player.dy); else { ctx.beginPath(); ctx.arc(x, y, 7 * d, 0, 7); }
    ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2 * d; ctx.stroke();
  }
}
// ---------- side panel ----------
let hudText = '';
function hud() {                               // only while waiting for a match and on the offline map: in a match the map has the place to itself
  $('hud').hidden = !!lv.shown && !lv.off; if ($('hud').hidden) return;
  const t = tr(lv.off ? 'Offline map' : 'Waiting for a match');
  const h = `<b>${t}</b><br><span class="dim">${M ? tr(M.label) + (S.swapped ? tr(' (mirrored)') : '') : ''} · ${eraLabel(S.era)}<br>Norm Mapa ${VERSION.replace('-', ' ')}</span>${newTag() ? ` · <b>${tr('{0} is available', newTag().slice(1))}</b>` : ''}`;
  if (h !== hudText) $('hud').innerHTML = hudText = h;
}
// Presets for what is shown on the map. "Default" ('') is what you set yourself: every change made while it is on belongs to it. Another preset puts it aside in
// S.before and Default brings it back; changes made while the other one is on last until you leave it.
const PRESETS = { hunt: { unitsOn: { ally: false, enemy: false }, all: { on: false }, show: { lr: true, sr: true, ews: true, veh: true, aa: false, aaRng: false, fr: false } } };
const SEEN_SHOW = ['lr', 'sr', 'ews', 'aa', 'aaRng', 'fr', 'veh', 'rng', 'det', 'lbl'];
const ownView = () => JSON.parse(JSON.stringify({ unitsOn: S.unitsOn, units: S.units, all: S.all, show: Object.fromEntries(SEEN_SHOW.map(k => [k, S.show[k]])) }));
const setView = p => { for (const part in p) for (const k in p[part]) { if (typeof p[part][k] === 'object') Object.assign(S[part][k], p[part][k]); else S[part][k] = p[part][k]; } };
function choosePreset(id) {
  if (!S.preset && !id) return;
  if (!S.preset) S.before = ownView();
  setView(S.before || {}); if (id) setView(PRESETS[id]); else S.before = null;
  S.preset = id; save(); syncButtons(); loadPlanned();
}
const SHOW_BOXES = [['lr', 'kLr'], ['sr', 'kSr'], ['ews', 'kEws'], ['aa', 'kAa'], ['aaRng', 'kAaRng'], ['fr', 'kFr'], ['veh', 'kVeh'], ['rng', 'kRng'], ['det', 'kDet'], ['lbl', 'kLbl'], ['me', 'kMe'], ['grid', 'kGrid'], ['cap', 'kCap'], ['poi', 'kPoi'], ['focus', 'kFocus'], ['track', 'kTrack'], ['fuel', 'kFuel'], ['homeLine', 'kHome']];          // which box of the panel switches which part of S.show
function syncButtons() {
  for (const [name, on] of [['sim', sim()], ['sb', S.mode === 'sim'], ['test', S.mode === 'test']]) document.body.classList.toggle(name, on); if (sim() && S.sim.plane && !load.wait) loadData();
  if (document.activeElement !== $('plane')) planeShow();
  for (const e of document.querySelectorAll('[data-gamemode]')) e.setAttribute('aria-pressed', e.dataset.gamemode === S.mode);
  for (const e of document.querySelectorAll('[data-sim]')) { const [a, b] = e.dataset.sim.split('.'); e.checked = b ? S.sim[a][b] : S.sim[a]; e.disabled = b ? !S.unitsOn[a] : (a.startsWith('say') || a === 'glow') && !S.sim.cycle; }
  if (S.preset && !PRESETS[S.preset]) S.preset = '';
  for (const e of document.querySelectorAll('[data-preset]')) e.setAttribute('aria-pressed', e.dataset.preset === (S.preset || ''));
  $('bSwap').textContent = tr('Sides: ') + tr(S.swapped ? 'mirrored' : 'standard') + (side.manual ? tr(' (manual)') : side.team ? tr(' (auto)') : ''); $('bSwap').setAttribute('aria-pressed', S.swapped);
  $('bTeam').textContent = sim() ? tr(S.myTeam === 1 ? 'My side: Allies' : 'My side: Axis') + (side.team ? tr(' (auto)') : '') : tr(S.myTeam === 1 ? 'Redfor' : 'Bluefor'); $('bTeam').className = sim() ? '' : S.myTeam === 1 ? 'red' : 'blue';       // team 1 owns the S-300, team 2 the NATO SAMs
  $('cGrid').value = S.gridCol; $('rGrid').value = S.gridW; $('vGrid').textContent = S.gridW + ' px'; $('rGridA').value = S.gridA; $('vGridA').textContent = S.gridA + '%';
  for (const k of ['grid', 'cap']) if (S.show[k] === undefined) S.show[k] = true;
  for (const [k, id] of SHOW_BOXES) $(id).checked = S.show[k];
  $('rIcon').value = S.icon; $('vIcon').textContent = S.icon + '%';
  for (const e of document.querySelectorAll('[data-sb]')) { e.checked = S.sb[e.dataset.sb]; if (SUB_OF[e.dataset.sb]) e.disabled = !S.sb[SUB_OF[e.dataset.sb]] && !(sim() && GLIDE.some(b => b.key === e.dataset.sb)); }
  for (const e of document.querySelectorAll('[data-all]')) { e.checked = S.all[e.dataset.all]; if (e.dataset.all !== 'on') e.disabled = !S.all.on && !S.offline; }
  for (const e of document.querySelectorAll('[data-unit]')) { const [who, kind] = e.dataset.unit.split('.'); e.checked = S.units[who][kind]; e.disabled = !S.unitsOn[who]; }
  for (const e of document.querySelectorAll('[data-side]')) e.checked = S.unitsOn[e.dataset.side];
  for (const e of document.querySelectorAll('[data-fold]')) e.open = !S.fold[e.dataset.fold];
  $('kHome').disabled = !S.show.fuel; 
  $('rFocus').value = S.focusSec; $('vFocus').textContent = tr('{0} s', S.focusSec); $('rFocus').disabled = !S.show.focus;
  $('rHeat').value = S.heatMin; $('vHeat').textContent = tr('{0} min', S.heatMin); $('rHeat').disabled = !S.sb.heat;
  $('selNear').value = S.nearN; $('selNearCol').value = S.nearCol;
  for (const [n, on] of [['', S.sb.cue && S.sb.cueSnd], ['2', cycleTalks()]]) {        // one volume for the launch cue and the reward cycle
    $('rLoud' + n).value = S.loud; $('vLoud' + n).textContent = S.loud + '%';
    $('rLoud' + n).disabled = !on;
  }
  $('selBeep').value = S.beep; $('selBeep').disabled = $('bBeep').disabled = !S.sb.cue || !S.sb.cueSnd;
  for (const k of ['minute', 'end']) { const e = document.querySelector(`[data-voice=${k}]`); e.value = cycleVoice(k); e.disabled = document.querySelector(`[data-try=${k}]`).disabled = !S.sim.cycle || !S.sim[k === 'end' ? 'sayEnd' : 'sayMinute']; }
  $('kOffline').checked = S.offline; $('kUpd').checked = S.updOn; munButtons(); $('selMun').disabled = $('bKey').disabled = !S.show.track; trackNote();
  siteNote(); soundNote(); advNote(); foldSide(); lv.dirty = true;
}
const game = { t: 0, objs: [], ok: false, info: null, infoAt: 0 };      // what the game's own local map page shows
async function pollGame() {
  if (HAS_SERVER && M) {
    try {
      const now = performance.now();
      if (!game.info || now - game.infoAt > 4000) { game.info = await getJSON('/wt/map_info.json'); game.infoAt = now; }
      const info = game.info, objs = info && info.valid !== false && info.map_min ? await getJSON('/wt/map_obj.json') : null;
      game.ok = Array.isArray(objs) && spanFits(info, M.half || INDEX.find(i => i.id === S.map).half) && liveMapId === S.map;
      game.objs = game.ok ? tidyObjects(objs) : [];
      if (Array.isArray(objs)) game.t = performance.now();
      if (info && info.valid === false) lv.last = null;         // match over
      const me = game.objs.find(o => o.icon === 'Player'); if (me) cycle.me = Date.now();
      player = me ? Object.assign(gameXZ(me.x, me.y), { dx: me.dx, dy: me.dy }) : null;
      if (player) { lv.last = player; shotLog.push({ t: performance.now(), ...player }); if (shotLog.length > 40) shotLog.shift(); }
      turnedAway();
      heatTracks();
      sideFromGame(); if (bombing(M.mode)) noteBases(); else noteSpaa();
    } catch { player = null; game.ok = false; game.info = null; }
  } else { player = null; game.ok = false; }
  setTimeout(pollGame, game.ok ? 250 : 1000);
}
const hasPos = o => Number.isFinite(o.x) && Number.isFinite(o.y), hasEnds = o => [o.sx, o.sy, o.ex, o.ey].every(Number.isFinite), isStrip = o => o.type === 'airfield' && hasEnds(o);          // what the game's list gives: one place, or the two ends of a runway
const gameXZ = (x, y) => { const a = game.info.map_min, b = game.info.map_max; return { x: a[0] + x * (b[0] - a[0]), z: b[1] - y * (b[1] - a[1]) }; };

// ---------- the map ----------
const lv = { cx: 0, cz: 0, last: null, map: null, at: 0, dirty: true, shown: false, W: 0, H: 0, drag: null, sites: [] };
const liveReady = () => game.ok && performance.now() - game.t < 4000 && mapPic && M && REF && M.map === S.map;
const mapSize = () => REF.maxX - REF.minX;
function showLive(on) {
  if (lv.shown === on) return;
  lv.shown = on; lv.dirty = true; lv.drag = null; $('liveBar').hidden = !on; cv.style.cursor = on ? 'grab' : '';
}
function liveButtons() { $('bFollow').setAttribute('aria-pressed', !focus.on && S.liveFollow); $('bWhole').setAttribute('aria-pressed', !focus.on && !S.liveFollow && S.liveSpan >= mapSize()); lv.dirty = true; }
// The background, drawn the way the game draws it: plain linear blending when zoomed in, averaged when zoomed out.
// Only the visible part is handed over, so the deepest zoom stays exact and cheap.
const small = { of: null, pics: [] };          // the map picture at half and quarter size, so a zoomed-out view need not shrink all of it every time
function picFor(q) {                           // q: canvas px per px of the full picture
  if (q > 0.5) return mapPic;
  if (small.of !== mapPic) {
    small.of = mapPic; small.pics = []; let from = mapPic;
    for (let n = 0; n < 2; n++) {
      const c = document.createElement('canvas'); c.width = Math.round(from.width / 2); c.height = Math.round(from.height / 2);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height); small.pics.push(c); from = c;
    }
  }
  return small.pics[q > 0.25 ? 0 : 1];
}
function drawMapPic(W, H, k) {
  const pic = picFor(k * REF.w / mapPic.width), w = pic.width, h = pic.height, q = k * REF.w / w;               // canvas px per picture px
  const x0 = Math.max(0, Math.floor(-T.tx / q) - 2), y0 = Math.max(0, Math.floor(-T.ty / q) - 2);
  const x1 = Math.min(w, Math.ceil((W - T.tx) / q) + 2), y1 = Math.min(h, Math.ceil((H - T.ty) / q) + 2);
  if (x1 <= x0 || y1 <= y0) return;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = q > 1 ? 'low' : 'high';
  ctx.drawImage(pic, x0, y0, x1 - x0, y1 - y0, T.tx + x0 * q, T.ty + y0 * q, (x1 - x0) * q, (y1 - y0) * q);
}
// Focus mode: while your point of interest is on the map, the view sits on it at the deepest zoom. Your normal view (S.liveFollow,
// S.liveSpan) is left alone and comes back after S.focusSec seconds, or when the marker is gone. Dragging, "Follow me" and "Whole map" let go until you set a new marker.
const focus = { on: false, x: NaN, z: NaN, seen: -1e9, since: 0, span: 0, let: false, glide: null };
const FOCUS_NEW = 30, FOCUS_GONE = 1500, FOCUS_GLIDE = 700;     // metres that make it a new marker; ms without it before going back; ms of the flight there
function glideFrom(ms) { focus.glide = lv.T ? { cx: lv.vx, cz: lv.vz, span: lv.mpp * Math.min(cv.width, cv.height), at: performance.now(), ms } : null; lv.dirty = true; }
function focusStep(now) {
  const want = S.show.focus, o = want && game.ok && game.objs.find(q => gameKind(q) === 'poi' && hasPos(q));
  let fresh = false;
  if (o) {
    const p = gameXZ(o.x, o.y); fresh = !(Math.hypot(p.x - focus.x, p.z - focus.z) < FOCUS_NEW);
    Object.assign(focus, { x: p.x, z: p.z, seen: now }); if (fresh) focus.let = false;
  } else if (!want || now - focus.seen > FOCUS_GONE) focus.x = focus.z = NaN;
  if (focus.on && !fresh && now - focus.since > S.focusSec * 1000) focus.let = true;       // time is up: back to the view you had, until the next marker
  const on = Number.isFinite(focus.x) && !focus.let;
  if (on && (fresh || !focus.on)) { focus.span = minSpan(); focus.since = now; zoomGoal = null; glideFrom(FOCUS_GLIDE); }
  else if (!on && focus.on) glideFrom(FOCUS_GLIDE);
  if (on !== focus.on) { focus.on = on; liveButtons(); }
}
function letGo() { if (focus.on) { focus.let = true; focus.on = false; focus.glide = null; } }      // you took over the view
function drawLive(W, H, d) {
  const now = performance.now();
  if (lv.map !== S.map) { lv.map = S.map; lv.last = player; lv.cx = lv.cz = 0; if (lv.off) S.liveSpan = mapSize() * 1.04; Object.assign(focus, { on: false, x: NaN, z: NaN, let: false, glide: null }); }
  focusStep(now);
  if (zoomGoal) zoomStep(now);
  if (!lv.dirty && now - lv.at < 100 && lv.W === W && lv.H === H) return;       // ten pictures a second are plenty
  Object.assign(lv, { at: now, dirty: false, W, H });
  const follow = S.liveFollow && lv.last;
  if (follow) { lv.cx = lv.last.x; lv.cz = lv.last.z; }
  let span = S.liveFollow && !lv.last ? mapSize() * 1.04 : Math.min(S.liveSpan, maxSpan());     // not spawned yet: whole map
  let cx = S.liveFollow && !lv.last ? 0 : lv.cx, cz = S.liveFollow && !lv.last ? 0 : lv.cz;
  if (focus.on) { cx = focus.x; cz = focus.z; span = Math.max(minSpan(), Math.min(maxSpan(), focus.span)); }
  if (focus.glide) {                           // on the way: zoom evenly, and move so that the target grows out of its place on the screen
    const g = focus.glide, t = Math.min(1, (now - g.at) / g.ms), e = t * t * (3 - 2 * t), s = g.span * (span / g.span) ** e, left = Math.abs(g.span - span) > span * 0.01 ? (s - span) / (g.span - span) : 1 - e;
    cx += (g.cx - cx) * left; cz += (g.cz - cz) * left; span = s;
    if (t < 1) lv.dirty = true; else focus.glide = null;
  }
  const k = Math.min(W, H) / (span / mapSize() * REF.w);                     // canvas px per map picture px
  lv.mpp = span / Math.min(W, H); lv.vx = cx; lv.vz = cz;
  const [u, v] = w2r(cx, cz), keepT = T, keepV = view;
  T = lv.T = { s: k, tx: W / 2 - k * u, ty: H / 2 - k * v }; view = lv.view = { k: 1, ox: 0, oy: 0, d };
  ctx.fillStyle = '#0b0f11'; ctx.fillRect(0, 0, W, H);
  drawMapPic(W, H, k); if (bombing(M.mode)) drawGrid(W, H, d);
  boxK = 0.62 + 0.38 * Math.max(0, Math.min(1, (m2px(1000) / d - 15) / 85));       // full size from 100 px per km
  if (!lv.off) drawHeat(W, H, d);
  spots = [];
  drawPlanned(d); if (bombing(M.mode)) drawFields(d);
  drawAuras(d);
  drawGameObjects(d); if (bombing(M.mode)) { drawBases(d); drawCapture(d); }
  keepClear(W, H, d); placeSiteCues(W, H, d); if (!lv.off) placeHeatText(W, H, d); drawRangeRings(W, H, d);
  drawOverlay();
  drawReach(W, H, d);
  drawInterest(d);
  drawMeasures(W, H, d);
  drawHome(W, H, d);
  drawBoxes(d);
  drawRuler(W, H, d);
  drawMe(d);                                   // again, so the lines do not cover your aircraft
  if (bombing(M.mode)) drawGridNames(W, H, d);
  drawScale(W, H, d); boxK = 1;
  T = keepT; view = keepV;
}
// What the game lists on its local map page, sorted into the kinds that can be switched on and off.
function gameKind(o) {
  const t = String(o.type || '') + ' ' + String(o.icon || '');
  if (o.icon === 'Player') return 'me';
  if (o.type === 'airfield') return 'airfield';
  if (/point_of_interest/i.test(t)) return 'poi';               // the point you marked yourself
  if (/respawn/i.test(t)) return 'spawn';                         // like mission points: not part of Nuclear Escalation, never drawn
  if (/airdefence|air_defence|spaa|\bsam\b/i.test(t)) return 'ad';
  if (/aircraft|air_|fighter|bomber|assault|helicopter/i.test(t)) return 'air';
  if (/point|zone/i.test(t)) return 'point';                    // mission points: not part of Nuclear Escalation, never drawn
  if (/ship|boat|naval/i.test(t)) return 'ship';
  return 'ground';
}
// ---------- Simulator Battles: bases and airfields ----------
// A base is a mission point in the game's list, red to bomb or blue to defend. The mission files (data/sim_*.json) hold every place where one can stand. When a base is gone, its slot
// waits M.respawn seconds; then the game picks a free place by chance, in land its side still holds and not close to another base. So only the time is known, not the place.
const isBlue = o => { const c = parseInt(gameColour(o).slice(1), 16), r = c >> 16, b = c & 255; return b > 130 && b > r * 1.7; };
const isBase = o => /bombing_point|defending_point/i.test(String(o.type || '') + ' ' + String(o.icon || '')) && hasPos(o);
const bases = { up: new Map(), gone: [], since: 0, heard: 0, text: '' };
const BASE_GAP = 3000, BASE_LATE = 180, BASE_KEY = 'bases.v1';           // ms without the icon until it counts as destroyed; seconds after the time is up until a timer is dropped
function baseReset() { bases.up.clear(); bases.gone.length = 0; bases.since = bases.heard = 0; }
function baseSave() { noteDown(BASE_KEY, { gen: liveGen, map: M.map, gone: bases.gone }); }
function noteBases() {
  const now = Date.now(), P = game.objs.filter(isBase).map(o => ({ ...gameXZ(o.x, o.y), foe: !/defending/i.test(String(o.type) + o.icon) && !isBlue(o) })), at = p => q => Math.hypot(q.x - p.x, q.z - p.z) < 300;
  if (!P.length && !game.objs.some(o => o.type === 'airfield')) return;          // an empty list: nothing was destroyed, the game just shows nothing
  if (!bases.since) {
    bases.since = now;
    const k = noted(BASE_KEY); if (k && k.gen === liveGen && k.map === M.map) bases.gone = k.gone;        // the page was opened again in the same match
  }
  const pause = bases.heard && now - bases.heard > 2 * BASE_GAP; bases.heard = now;
  for (const p of P) {
    const old = [...bases.up.values()].find(at(p)), back = bases.gone.findIndex(at(p));
    if (back >= 0) { bases.gone.splice(back, 1); baseSave(); }                   // it stands there, so its icon was only away for a moment
    if (old) { old.last = now; if (old.foe !== p.foe) { old.foe = p.foe; if (!p.foe) dropBase(old); } continue; }          // before you join a side the game shows the bases in the colours of the other one
    bases.up.set(Math.round(p.x / 200) + ',' + Math.round(p.z / 200), { ...p, last: now }); if (now - bases.since < 5000 || back >= 0) continue;
    const due = bases.gone.findIndex(q => q.foe === p.foe && (now - q.at) / 1000 > M.respawn * 0.8); if (due >= 0) { bases.gone.splice(due, 1); baseSave(); }          // the new one of the oldest slot
  }
  const left = pause ? [] : [...bases.up].filter(([, q]) => now - q.last > BASE_GAP), many = left.length > 2;          // three at the very same time were not bombed: the game stopped listing them
  for (const [key, q] of left) { bases.up.delete(key); if (!many) { bases.gone.push({ x: q.x, z: q.z, foe: q.foe, at: q.last }); baseSave(); } dropBase(q); }
  if (pause) for (const q of bases.up.values()) q.last = Math.max(q.last, now - BASE_GAP / 2);
  const n = bases.gone.length; bases.gone = bases.gone.filter(q => (now - q.at) / 1000 < M.respawn + BASE_LATE); if (n !== bases.gone.length) baseSave();
}
const chosenBases = () => marks.filter(q => q.name === 'Base' && M && q.map === M.map);
function dropBase(q) {                         // destroyed: no longer a target of yours
  for (let i = marks.length - 1; i >= 0; i--) if (marks[i].name === 'Base' && Math.hypot(marks[i].x - q.x, marks[i].z - q.z) < 500) { marks.splice(i, 1); siteNote(); }
}
// ---------- bomb load ----------
// What to hang under your aircraft for the chosen bases, drawn like the row of slots in the game's loadout manager. The arithmetic is in js/bombs.js.
const load = { D: null, wait: null, at: -1, list: [], key: '' };
const loadData = () => load.wait = load.wait || getJSON('data/bombs.json').then(d => { load.D = d; loadShow(); });
const myPlane = () => load.D && load.D.P.find(q => q.n === S.sim.plane);
const letters = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
const planeName = p => (S.lang === 'ru' && p.r || p.n).replace(/^[^\p{L}\p{N}(«“'"]+/u, ''),           // without the game's own signs for a country, which only its font can draw: the flag says it
   planeBR = p => br(p.b);
function planeFind(text) {                     // letters and digits only, so "f16c", "F-16 C" and "f 16c" find the same; names that start with it come first
  const q = letters(text); if (!q || !load.D) return [];
  const hits = []; for (const p of load.D.P) { let best = 9; for (const t of [p.n, p.s, p.r]) if (t) { const w = letters(t), i = w.indexOf(q); if (i >= 0) best = Math.min(best, w === q ? 0 : i === 0 ? 1 : 2); } if (best < 9) hits.push([best, p]); }
  return hits.sort((a, b) => a[0] - b[0] || a[1].n.length - b[1].n.length || a[1].n.localeCompare(b[1].n)).slice(0, 12).map(q => q[1]);
}
function flagOn(el, p) { el.hidden = !p; if (p) el.style.backgroundPosition = p.k * 100 / (load.D.flags - 1) + '% 0'; }       // p.k: which flag of data/flags.webp, the one the plane has in the game's hangar
function planeShow() { const p = myPlane(); $('plane').value = p ? planeName(p) : load.D ? '' : S.sim.plane || ''; flagOn($('planeFlag'), p); }
function planeList(open) {
  const el = $('planeList'), box = $('plane'); load.list = open ? planeFind(box.value) : []; load.at = -1;
  el.innerHTML = ''; for (const p of load.list) { const li = document.createElement('li'); li.id = 'pl' + el.children.length; li.setAttribute('role', 'option'); li.innerHTML = '<b class="flag"></b><span></span><i></i>'; flagOn(li.firstChild, p); li.children[1].textContent = planeName(p); li.lastChild.textContent = tr('BR {0}', planeBR(p)); li.onpointerdown = e => { e.preventDefault(); planePick(p); }; el.append(li); }
  el.hidden = !load.list.length; box.setAttribute('aria-expanded', !el.hidden); box.removeAttribute('aria-activedescendant');
}
function planePick(p) { S.sim.plane = p.n; save(); planeShow(); planeList(false); loadShow(); }
const LOAD_KIND = { plain: 'Free-fall bombs', guided: 'Guided bombs', fire: 'Incendiary bombs', mixed: 'Mixed bombs' };
function loadShow() {
  if (!sim() || !M) return;
  const B = window.NORM_BOMBS, hp = B.health(rankOf(S.era)), n = chosenBases().length, want = n || 1, p = myPlane(), num = v => v.toLocaleString(LANGS[S.lang][1]);
  $('baseHp').textContent = tr('Health of a base at {0}: {1}', eraLabel(S.era), num(hp));
  $('baseCount').textContent = n ? tr('Bases chosen: {0}', n) : tr('Click the bases you want to bomb on the map. Until then this is for one base.'); $('bBases').hidden = !n;
  const key = [S.sim.plane, want, hp, S.lang, !!load.D, S.sim.all].join('|'); if (key === load.key) return; load.key = key;
  const box = $('loads'); box.innerHTML = ''; if (!p) return;
  const add = (to, tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; to.append(e); return e; };
  const name = b => nm(load.D.B[b][0]), list = l => l.map(([b, k]) => `${k} × ${name(b)}`).join(' + '), cols = load.D.cols;
  const pic = (to, i, title) => { const e = add(to, 'span', 'slot' + (i >= 0 ? ' full' : '')); e.title = title; if (i >= 0) { e.setAttribute('role', 'img'); e.setAttribute('aria-label', title); e.style.backgroundPosition = `${i % cols * 100 / (cols - 1)}% ${Math.floor(i / cols) * 100 / (Math.ceil(WEAPON_PICS / cols) - 1)}%`; } return e; };
  const every = B.plan(p, want, hp, load.D.B), loads = S.sim.all ? every : every.slice(0, 1);          // the first one pays best
  if (!loads.length) { add(box, 'p', '', tr('With bombs alone this aircraft cannot destroy a base in one flight here.')); return; }
  loads.forEach((r, i) => {
    const c = add(box, 'div', 'load' + (i ? '' : ' top')), head = add(c, 'div', 'loadHead'); add(head, 'b', '', tr(LOAD_KIND[r.kind]));
    add(head, 'span', '', p.M ? tr('Mass: {0} / {1} kg', num(Math.round(r.m)), num(p.M[0])) : tr('Mass: {0} kg', num(Math.round(r.m))));
    const row = add(c, 'div', 'slots');
    if (r.on) {                                // one square for each slot of the loadout manager, in its order
      const on = new Map(r.on.map(([s, e]) => [s[1], e])), there = new Set(p.S.map(s => s[1])), last = Math.max(12, ...there);
      for (let t = 0; t <= last; t++) { const e = on.get(t), q = pic(row, e ? e[0] : -1, e ? e[2] ? list(e[2]) : tr('Targeting pod') : ''); if (!there.has(t)) q.classList.add('none'); }
    } else for (const [b, k] of r.counts) { const q = pic(row, load.D.B[b][4], `${k} × ${name(b)}`); add(q, 'i', '', '×' + k); }
    add(c, 'div', 'what', list(r.counts));
    const same = r.bases.every(q => JSON.stringify(q) === JSON.stringify(r.bases[0]));
    if (same) add(c, 'div', 'dim', tr('Each base: {0}', list(r.bases[0]))); else r.bases.forEach((q, k) => add(c, 'div', 'dim', tr('Base {0}: {1}', k + 1, list(q))));
    add(c, 'div', 'pay', tr('Reward multiplier: {0} of 10', r.mult.toLocaleString(LANGS[S.lang][1], { minimumFractionDigits: 1, maximumFractionDigits: 1 })) + (i && loads[0].pay - r.pay > loads[0].pay * 0.005 ? ' · ' + tr('{0}% less score', Math.round(100 - 100 * r.pay / loads[0].pay)) : ''));
    if (r.n < want) add(c, 'div', 'few', tr('Enough for {0} of {1} bases.', r.n, want));
  });
}
const WEAPON_PICS = 207;                // pictures in data/weapons.webp
const baseLeft = q => M.respawn - (Date.now() - q.at) / 1000;            // seconds until its slot is free again; below 0: any moment now
const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function baseMark(x, y, col, d, k = 1) {       // a bomb target: ring, cross and dot, outlined in black
  const r = 8 * d * k;
  for (const [c, w] of [['#000', 5], [col, 2.4]]) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x + u * r * 0.55, y + v * r * 0.55); ctx.lineTo(x + u * r * 1.45, y + v * r * 1.45); }
    ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(x, y, 2 * d, 0, 7); ctx.fillStyle = col; ctx.fill();
}
function drawBases(d) {
  const mine = S.myTeam, shown = (foe, kind = 'base') => simOn(foe, kind), taken = [...bases.up.values(), ...bases.gone];
  ctx.save(); ctx.lineCap = 'butt';
  for (const [team, px, pz] of M.bases) {        // where one can stand: small empty diamonds
    const foe = team !== mine; if (!shown(foe, 'spot') || taken.some(q => Math.hypot(q.x - px, q.z - pz) < 700)) continue;
    const [x, y] = w2s(px, pz), r = (lv.off ? 6 : 4) * d; diamond(ctx, x, y, r);
    ctx.globalAlpha = lv.off ? 1 : 0.7; ctx.strokeStyle = '#000'; ctx.lineWidth = 3.5 * d; ctx.stroke(); ctx.strokeStyle = foe ? '#ff7a70' : '#7db4ff'; ctx.lineWidth = 1.5 * d; ctx.stroke(); ctx.globalAlpha = 1; if (lv.off && foe) spot(x, y, px, pz, 'Base', 12);
  }
  for (const q of bases.up.values()) {
    if (!shown(q.foe)) continue;
    const [x, y] = w2s(q.x, q.z); baseMark(x, y, q.foe ? SIDE_RED : '#4da3ff', d); if (q.foe) spot(x, y, q.x, q.z, 'Base', 14);
    if (shown(q.foe, 'dist')) farLabel(q, x, y, d, '#ffd0cc');
  }
  for (const q of bases.gone) {
    if (!shown(q.foe, 'timer')) continue;
    const [x, y] = w2s(q.x, q.z), left = baseLeft(q), r = 9 * d, part = Math.max(0, Math.min(1, left / M.respawn));
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = '#1a2024d0'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 5 * d; ctx.stroke(); ctx.strokeStyle = '#6b7479'; ctx.lineWidth = 2.6 * d; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * (1 - part)); ctx.strokeStyle = q.foe ? '#ff7a70' : '#7db4ff'; ctx.stroke();
    ctx.beginPath(); for (const k of [-1, 1]) { ctx.moveTo(x - 3.5 * d, y - 3.5 * d * k); ctx.lineTo(x + 3.5 * d, y + 3.5 * d * k); } ctx.strokeStyle = '#b9c0c4'; ctx.lineWidth = 2 * d; ctx.stroke();
    label(left > 0 ? clock(left) : tr('new base soon'), x, y - 15 * d, 13 * d, '#ffffff', 700, 'center');
  }
  ctx.restore();
}
function baseBox() {                           // the line in the corner: how many enemy bases stand, and when the next ones come
  const el = $('bases'), on = sim() && lv.shown && !lv.off && simOn(true, 'timer') && M && bombing(M.mode) && (bases.up.size || bases.gone.length);
  if (el.hidden === !!on) el.hidden = !on; if (!on) return;
  const up = [...bases.up.values()].filter(q => q.foe).length, T = bases.gone.filter(q => q.foe).map(baseLeft).sort((a, b) => a - b);
  const h = `<div class="foe"><b>${tr('Enemy bases')}: ${up}</b>${T.length ? `<span>${tr('next: {0}', T.map(t => t > 0 ? clock(t) : tr('any moment')).join(', '))}</span>` : ''}</div>`; if (h !== bases.text) el.innerHTML = bases.text = h;
}
// The point to capture in the air: the game lists it while that task runs, white or in the colour of the side that holds it.
function drawCapture(d) {
  if (!S.show.cap || lv.off) return;
  for (const o of game.objs) if (/capture_?zone/i.test(o.type + ' ' + o.icon) && hasPos(o)) {
    const q = gameXZ(o.x, o.y), [x, y] = w2s(q.x, q.z), col = isEnemy(o) ? SIDE_RED : isBlue(o) ? '#4da3ff' : '#ffffff';
    diamond(ctx, x, y, 9 * d); ctx.strokeStyle = '#000'; ctx.lineWidth = 4 * d; ctx.lineJoin = 'miter'; ctx.stroke(); ctx.fillStyle = col; ctx.fill(); spot(x, y, q.x, q.z, 'Capture point', 14);
  }
}
function farLabel(q, x, y, d, col) {           // distance and heading from you, under a mark
  if (!player || !S.show.lbl) return; const b = Math.round(bearing(player.x, player.z, q.x, q.z)) % 360;
  label(`${kmText(Math.hypot(q.x - player.x, q.z - player.z))} · ${String(b).padStart(3, '0')}°`, x, y + 27 * d, 12 * d, col, 700, 'center');
}
// The grid of the game's own map: lines, numbers from left to right, letters from top to bottom. Its place and distance come from the game; without a match from the size of the map.
function drawGrid(W, H, d) {
  const g = REF.grid; if (!S.show.grid || !g || !(g.sx > 0) || !(g.sz > 0)) return;
  const [x0, y0] = w2s(REF.minX, REF.maxZ), [x1, y1] = w2s(REF.maxX, REF.minZ), top = Math.max(0, y0), left = Math.max(0, x0), low = Math.min(H, y1), right = Math.min(W, x1); ctx.save(); ctx.beginPath();
  for (let k = Math.ceil((REF.minX - g.zx) / g.sx); g.zx + k * g.sx <= REF.maxX; k++) { const x = Math.round(w2s(g.zx + k * g.sx, 0)[0]) + 0.5; if (x > 0 && x < W) { ctx.moveTo(x, top); ctx.lineTo(x, low); } }
  for (let k = Math.ceil((g.zz - REF.maxZ) / g.sz); g.zz - k * g.sz >= REF.minZ; k++) { const y = Math.round(w2s(0, g.zz - k * g.sz)[1]) + 0.5; if (y > 0 && y < H) { ctx.moveTo(left, y); ctx.lineTo(right, y); } }
  ctx.globalAlpha = 0.45 * S.gridA / 100; ctx.strokeStyle = S.gridCol; ctx.lineWidth = S.gridW * d; ctx.stroke(); ctx.restore();
}
document.fonts.load('24px "PT Sans"').then(() => { lv.dirty = true; }, () => { });        // the letters of the game's own map: the same font and size
function gridName(t, x, y, d) {                // x, y: its middle. A thin edge in the opposite shade keeps it readable on any ground
  const n = parseInt(S.gridCol.slice(1), 16), dark = (n >> 16) * 0.3 + (n >> 8 & 255) * 0.59 + (n & 255) * 0.11 < 110;
  ctx.font = `${24 * d}px "PT Sans", Segoe UI, sans-serif`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = (dark ? 2 : 3) * d;
  ctx.strokeStyle = dark ? '#ffffff50' : '#000000a0'; ctx.strokeText(t, x, y + 8.4 * d); ctx.fillStyle = ctx.strokeStyle = S.gridCol; ctx.fillText(t, x, y + 8.4 * d); ctx.lineWidth = 0.6 * d; ctx.strokeText(t, x, y + 8.4 * d); ctx.textAlign = 'left';
}
function drawGridNames(W, H, d) {              // at all four edges of what you see of the map, so they stay in view when you zoom in; at the bottom above the buttons. Drawn last, over everything else on the map
  const g = REF.grid; if (!S.show.grid || !g || !(g.sx > 0) || !(g.sz > 0)) return;
  const [x0, y0] = w2s(REF.minX, REF.maxZ), [x1, y1] = w2s(REF.maxX, REF.minZ), top = Math.max(0, y0), left = Math.max(0, x0), low = Math.min(H, y1), right = Math.min(W, x1), size = 20 * d;
  ctx.save(); ctx.globalAlpha = S.gridA / 100;
  for (let k = 0; g.zx + (k + 0.5) * g.sx < REF.maxX; k++) { const x = w2s(g.zx + (k + 0.5) * g.sx, 0)[0]; if (x > left + size && x < right - size) for (const y of [top + 16 * d, Math.min(low - 15 * d, H - 62 * d)]) gridName(String(k + 1), x, y, d); }
  for (let k = 0; k < 26 && g.zz - (k + 0.5) * g.sz > REF.minZ; k++) { const y = w2s(0, g.zz - (k + 0.5) * g.sz)[1]; if (y > top + size && y < low - size) for (const x of [left + 16 * d, right - 16 * d]) gridName(String.fromCharCode(65 + k), x, y, d); }
  ctx.restore();
}
// ---------- the 15-minute reward cycle ("useful actions") ----------
// Simulator Battles pay every 15 minutes, counted from the moment your aircraft appears (what players measured; the game's files do not say it). 80% comes with the message "Useful
// actions", the rest when you land after it. A lost aircraft ends the cycle; the next one starts a new one. Your aircraft is there while the game's local page gives its state.
const CYCLE = 900, CYCLE_KEY = 'cycle.v1', cycle = { on: false, start: 0, guess: false, away: 0, seenAway: false, me: 0, data: '', fresh: 0, paid: 0, flew: false, slow: 0, undo: null, text: '', saved: 0 };       // start: ms; paid: cycles you have landed for
const cycleOver = () => cycle.start ? Math.max(0, Math.floor((Date.now() - cycle.start) / 1000 / CYCLE)) : 0;        // how many are complete
function cycleSave() { cycle.saved = Date.now(); noteDown(CYCLE_KEY, cycle.on ? { at: cycle.saved, start: cycle.start, guess: cycle.guess, paid: cycle.paid, flew: cycle.flew } : null); }
// Is your aircraft alive? Yes while its flight data streams. Lost (ms until it counts): the game says "not valid" (3000), no answer at all, the numbers of a moving aircraft stand
// still (they never do in flight), or your marker is gone from a map list that still comes in (6000 each). All of them together mean a death ends the cycle however the game goes quiet.
function aircraftLost(q, now) {
  if (!q) return 6000;
  if (q.valid === false || !['H, m', 'TAS, km/h'].every(k => q[k] !== undefined && Number.isFinite(+q[k]))) return 3000;
  const t = JSON.stringify(q); if (t !== cycle.data || !(+q['TAS, km/h'] > 50)) { cycle.data = t; cycle.fresh = now; }
  if (now - cycle.fresh >= 1500) return 6000;
  return game.ok && cycle.me && now - cycle.me > 1500 ? 6000 : 0;
}
function noteCycle(q, now = Date.now()) {      // q: the game's state page, once a second; null: no answer
  const limit = aircraftLost(q, now);
  if (limit) {
    if (!cycle.on) { cycle.seenAway = true; return; }
    cycle.away = cycle.away || now; if (now - cycle.away >= limit) { Object.assign(cycle, { on: false, start: 0, seenAway: true, undo: null }); cycleSave(); }
    return;
  }
  cycle.away = 0; const v = +q['TAS, km/h'] / 3.6;
  if (!cycle.on) {
    Object.assign(cycle, { on: true, start: now, guess: !cycle.seenAway && +q['TAS, km/h'] > 180, paid: 0, flew: false, slow: 0 });          // guess: already flying when the page was opened, so the start is later than the real one
    const k = !cycle.seenAway && noted(CYCLE_KEY); if (k && now - k.at < 60000) Object.assign(cycle, { start: k.start, guess: !!k.guess, paid: k.paid, flew: k.flew });          // the page was opened again in flight
  }
  if (v > 50) { cycle.flew = true; cycle.slow = 0; } else if (v < 20 && cycle.flew) { cycle.slow = cycle.slow || now; if (now - cycle.slow > 3000) { cycle.paid = cycleOver(); cycle.flew = false; } } else cycle.slow = 0;      // 20 m/s: a carrier moves too
  if (now - cycle.saved > 5000) cycleSave();
}
async function pollCycle() {
  let wait = 1000;
  if (HAS_SERVER) { const q = await getJSON('/wt/state').catch(() => null); noteCycle(q); if (!q && !cycle.on && !game.ok) wait = 3000; }
  setTimeout(pollCycle, wait);
}
function cycleClick() {                        // the message has just appeared: count from now. Another click within 10 seconds takes it back
  const now = Date.now(), u = cycle.undo;
  if (u && now - u.at < 10000) { Object.assign(cycle, { start: u.start, guess: u.guess, undo: null }); cycleSave(); cycleBox(); return; }
  cycle.undo = { at: now, start: cycle.start, guess: cycle.guess }; cycle.guess = false; cycle.saidEnd = now; const n = cycle.start ? Math.max(1, Math.round((now - cycle.start) / 1000 / CYCLE)) : 1;
  cycle.start = now - n * CYCLE * 1000; cycleSave(); cycleBox();
}
const cycleShown = () => S.mode === 'sim' && lv.shown && !lv.off && S.sim.cycle && M && bombing(M.mode) && game.ok && cycle.on;
function glow(on) { const e = $('glow'); e.classList.remove('on'); if (on) { void e.offsetWidth; e.classList.add('on'); } }       // two slow pulses, 5 seconds, at the edge of the map (index.html); also shown once when you switch it on
const cycleVoice = k => ['voice-f', 'voice-k'].includes(S.sim.voice[k]) ? S.sim.voice[k] : S.beep;        // k: 'minute' or 'end'. Until you choose, the voice of the launch cue
const cycleTalks = () => S.sim.cycle && (S.sim.sayMinute || S.sim.sayEnd);
function cycleSay(now = Date.now()) {          // the voice and the green glow, once each: in the first 3 seconds after "one minute left" and after the end. Not when you have just clicked the timer: then you saw the message yourself
  if (!(cycleTalks() || S.sim.glow) || !cycleShown() || !cycle.start) return;
  const all = (now - cycle.start) / 1000, gone = all % CYCLE, left = CYCLE - gone;
  if (S.sim.sayMinute && left <= 60 && left > 57 && now - (cycle.saidMinute || 0) > 30000) { cycle.saidMinute = now; beep('cycle-minute', cycleVoice('minute')); }
  if (all >= CYCLE && gone < 3 && now - (cycle.saidEnd || 0) > 30000) { cycle.saidEnd = now; if (S.sim.sayEnd) beep('cycle-end', cycleVoice('end')); if (S.sim.glow) glow(true); }
}
setInterval(() => cycleSay(), 200);
function cycleBox() {
  const el = $('cycle'), on = cycleShown();
  if (el.hidden === !!on) el.hidden = !on; if (!on) return;
  const gone = cycle.start ? (Date.now() - cycle.start) / 1000 % CYCLE : 0, left = CYCLE - gone, due = cycle.start && cycleOver() > cycle.paid && cycle.flew;
  const h = `<b>${tr('Reward cycle')}</b><span>${cycle.guess ? '≈ ' : ''}${clock(Math.ceil(left))}</span>` + (due ? `<em>${tr('Land now for the other 20%')}</em>` : '');
  if (h !== cycle.text) { el.innerHTML = cycle.text = h; el.classList.toggle('soon', !!cycle.start && left <= 60); }
  el.style.setProperty('--part', (gone / CYCLE * 100).toFixed(1) + '%');
}
// Airfields: the runway and the three other modules, exactly as the game places them: [kind, x, z, x, z, width].
const MODULE = { r: ['Runway', '#e8ecea'], p: ['Parking', '#ffd84d'], s: ['Fuel storage', '#ff9d3c'], d: ['Living quarters', '#5ee0c8'] };
const fieldMid = mods => { const r = mods.find(q => q[0] === 'r'); return [(r[1] + r[3]) / 2, (r[2] + r[4]) / 2]; };
const rankOf = e => +e.slice(5).split('-')[0];
const fieldKey = mods => fieldMid(mods).map(v => Math.round(v / 100)).join();
const fieldTier = () => M.airfields.find(t => rankOf(S.era) >= t.r[0] && rankOf(S.era) <= t.r[1]) || M.airfields[0];
function fieldOf(o) {                          // which airfield of the mission files the game shows: both ends of the runway have to fit, in either direction
  const a = gameXZ(o.sx, o.sy), b = gameXZ(o.ex, o.ey); let best = null, bd = 600;
  for (const t of [fieldTier(), ...M.airfields]) for (const q of t.list) {
    const r = q[2].find(m => m[0] === 'r'), e = (u, v) => Math.hypot(u.x - r[1], u.z - r[2]) + Math.hypot(v.x - r[3], v.z - r[4]), m = Math.min(e(a, b), e(b, a));
    if (m < bd) { bd = m; best = { team: q[0], row: q[1], mods: q[2], key: fieldKey(q[2]) }; }
  }
  return best;
}
function drawModules(mods, d, foe, faint = 1) {
  const close = m2px(1000) / d; if (!simOn(foe, 'mods') || close < 45) return;
  ctx.save(); ctx.lineJoin = 'miter'; ctx.globalAlpha = Math.min(1, (close - 45) / 30) * faint;
  for (const [kind, x0, z0, x1, z1, w] of mods) {
    const L = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / L * w / 2, nz = (x1 - x0) / L * w / 2, P = [[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]].map(q => w2s(...q)), [name, col] = MODULE[kind];
    ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(...q) : ctx.moveTo(...q)); ctx.closePath();
    if (kind !== 'r') { ctx.fillStyle = col + '2e'; ctx.fill(); }
    ctx.strokeStyle = '#000b'; ctx.lineWidth = 4 * d; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 1.8 * d; ctx.stroke();
    if (S.show.lbl && close > 110 && kind !== 'r') { const [x, y] = w2s((x0 + x1) / 2, (z0 + z1) / 2); label(tr(name), x, y + 4 * d, 12 * d, col, 700, 'center'); }
  }
  ctx.restore();
}
// The game hides an enemy airfield until somebody of your team has been within about 4.5 km of it. Until then the places where one can be are drawn faintly. At the start of the match the
// game draws lots for the airfields, t.n[row - 1] of each row. It tries to keep them apart, but gives up after ten tries, so one that is known does not rule out its neighbours for certain.
// Only when all of a row are known, the other places of that row go away.
const PLACE_ALPHA = 0.38, FIELD_KEY = 'fields.v1';
const fields = { gen: null, map: '', seen: new Map(), key: '', places: [] };          // seen: every airfield the game has shown in this match, by its place; it stays on the map
function noteFields() {
  if (fields.gen !== liveGen || fields.map !== M.map) {
    Object.assign(fields, { gen: liveGen, map: M.map, key: '' }); fields.seen.clear();
    const k = noted(FIELD_KEY); if (k && k.gen === liveGen && k.map === M.map) for (const q of k.seen) fields.seen.set(q.key, { ...q, at: Date.now() });
  }
  const now = Date.now(); let fresh = false;
  for (const o of game.objs) if (isStrip(o)) { const f = fieldOf(o); if (!f) continue; if (!fields.seen.has(f.key)) fresh = true; fields.seen.set(f.key, { key: f.key, team: f.team, row: f.row, at: now }); }
  if (game.objs.length && !game.objs.some(o => o.type === 'airfield')) for (const q of fields.seen.values()) q.at = now;          // the list has no airfields at all: that says nothing about any of them
  if (fresh) noteDown(FIELD_KEY, { gen: fields.gen, map: fields.map, seen: [...fields.seen.values()] });
}
function fieldPlaces(known) {                  // known: [{ key, team, row }] -> [[team, row, modules], ...]: the places where one can still be
  const key = [M.map, S.era, S.myTeam, ...known.map(f => f.key).sort()].join('|'); if (key === fields.key) return fields.places;
  const has = new Set(known.map(f => f.key)), row = (t, team, n) => t.list.filter(q => q[0] === team && q[1] === n), full = (t, team, n) => { const L = row(t, team, n); return L.filter(q => has.has(fieldKey(q[2]))).length >= Math.min(L.length, t.n[n - 1] || 0); };
  const fits = t => known.length && [1, 2, 3].every(n => full(t, S.myTeam, n)) && known.every(f => f.team !== S.myTeam || t.n[f.row - 1]), now = fieldTier(), t = fits(now) ? now : M.airfields.find(fits) || now;          // your own airfields tell which BR bracket it is, whatever is chosen in the menu
  fields.key = key; return fields.places = t.list.filter(q => t.n[q[1] - 1] && !has.has(fieldKey(q[2])) && !full(t, q[0], q[1]));
}
// The anti-air of an airfield gets its places from the same file as the runway: about 15 fixed ones, more than there are vehicles (M.guns: how many of which, by side, BR and row). Which of
// them are taken is not known. A vehicle the game shows itself replaces the mark at its place.
function drawFieldAA(q, d, faint) {
  const close = m2px(1000) / d; if (!simOn(true, 'aa') || close < 22 || !q[3]) return;
  const real = game.objs.filter(o => o.type === 'ground_model' && isEnemy(o)).map(o => gameXZ(o.x, o.y)), rank = rankOf(S.era), A = ((M.guns[q[0]] || []).find(e => rank >= e[0][0] && rank <= e[0][1]) || [0, []])[1][q[1] - 1] || [];
  ctx.save(); ctx.globalAlpha = Math.min(1, (close - 22) / 15) * faint * 0.6;
  for (const [x, z] of q[3]) if (!real.some(p => Math.hypot(p.x - x, p.z - z) < 60)) mapSymbol('spaa', ...w2s(x, z), SIDE_RED, d);
  ctx.globalAlpha = Math.min(1, (close - 22) / 15) * Math.max(faint, 0.7);
  if (S.show.lbl && A.length) { const [x] = w2s(...fieldMid(q[2])), r = q[2].find(e => e[0] === 'r'), y = Math.max(...[...q[3], [r[1], r[2]], [r[3], r[4]]].map(p => w2s(...p)[1])); label(A.map(([n, name]) => `${n} × ${nm(name)}`).join(', '), x, y + 24 * d, 12.5 * d, '#ffd0cc', 700, 'center'); }
  ctx.restore();
}
function drawField(team, mods, d, faint, gone) {
  const r = mods.find(q => q[0] === 'r'), foe = team !== S.myTeam, [x, y] = w2s(...fieldMid(mods));
  ctx.save(); ctx.globalAlpha = faint; strip(...r.slice(1, 5), foe ? SIDE_RED : SIDE_BLUE, d, foe); ctx.restore(); drawModules(mods, d, foe, faint);
  if (gone) for (const [c, w] of [['#000', 5], ['#fff', 2.2]]) { ctx.beginPath(); for (const k of [-1, 1]) { ctx.moveTo(x - 6 * d, y - 6 * d * k); ctx.lineTo(x + 6 * d, y + 6 * d * k); } ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.stroke(); }
}
function drawFields(d) {
  if (!lv.off) {
    if (!game.ok) return; noteFields();
    const seen = [...fields.seen.values()], now = Date.now(), all = new Map(M.airfields.flatMap(t => t.list).map(q => [fieldKey(q[2]), q]));
    for (const q of fieldPlaces(seen)) if (q[0] !== S.myTeam && simOn(true, 'place')) { drawField(q[0], q[2], d, PLACE_ALPHA, false); drawFieldAA(q, d, 0.65); }          // your own ones the game shows from the start
    for (const f of seen) if (unitOn(f.team !== S.myTeam ? 'enemy' : 'ally', 'airfield')) { const q = all.get(f.key), gone = now - f.at > 5000; drawField(f.team, q[2], d, 1, gone); if (f.team !== S.myTeam && !gone) drawFieldAA(q, d, 1); }          // no longer in the game's list: destroyed
    return;
  }
  const t = fieldTier();                       // the offline map: every airfield that can be in use in this bracket
  for (const q of t.list) { const [team, row, mods] = q; if (!t.n[row - 1]) continue; if (team !== S.myTeam) drawFieldAA(q, d, 1); if (unitOn(team !== S.myTeam ? 'enemy' : 'ally', 'airfield')) drawField(team, mods, d, 1, false); }
}
const gameColour = o => typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#cccccc';
function isEnemy(o) { const c = parseInt(gameColour(o).slice(1), 16), r = c >> 16, g = c >> 8 & 255, b = c & 255; return r > 130 && r > g * 1.7 && r > b * 1.7; }    // the game draws enemies red
// The in-game map's own symbols, measured from screenshots of it (game pixels around the middle of the symbol).
const MAP_SYMBOL = {
  arch: [[-6.2, -3.7], [6.2, -3.7], [6.2, 3.7], [3, 3.7], [3, 0.8], [-3, 0.8], [-3, 3.7], [-6.2, 3.7]],
  bar: [[-6.7, -2.4], [6.7, -2.4], [6.7, 2.4], [-6.7, 2.4]],
  spaa: [[-6.5, 4.7], [-6.5, 0.7], [-4.4, 0.7], [-4.4, -4.7], [-2.1, -4.7], [-2.1, 0.7], [2.1, 0.7], [2.1, -4.7], [4.4, -4.7], [4.4, 0.7], [6.5, 0.7], [6.5, 4.7]],
  dot: 2.9,                                    // its radius
  storage: [[-6, -6], [6, -6], [6, 6], [-6, 6]],         // depots, ammo and fuel storage: a larger square than the medium tank
  spg: [[-6.3, 5], [-6.3, 0.2], [-1.3, -5], [3.4, -5], [-1.9, 0.7], [6.2, 0.7], [6.2, 5]],
  ship: [[[-5, -5], [5, -5], [0, 0.8]], [[-5, 2], [5, 2], [5, 5], [-5, 5]]]             // two parts
};
const SYMBOL_OF = { structure: 'building', wheeled: 'dot', spaa: 'spaa', airdefence: 'spaa', lighttank: 'bar', mediumtank: 'arch', tankdestroyer: 'spg', artillery: 'spg' };      // 'arch': what the game's map drew for all "MediumTank" units compared so far (two convoys)
MAP_SYMBOL.building = MAP_SYMBOL.storage;          // buildings are boxes, like the planned depots and storages
let boxK = 1;                                  // buildings are drawn smaller when the map is zoomed out
function diamond(x, u, v, r) { x.beginPath(); x.moveTo(u, v - r); x.lineTo(u + r, v); x.lineTo(u, v + r); x.lineTo(u - r, v); x.closePath(); }
function mapSymbol(name, x, y, col, d) {
  if (name === 'building' || name === 'storage') d *= boxK;
  const q = MAP_SYMBOL[name]; ctx.beginPath();
  if (typeof q === 'number') ctx.arc(x, y, q * d, 0, 7);
  else for (const part of Array.isArray(q[0][0]) ? q : [q]) { part.forEach(([a, b], i) => i ? ctx.lineTo(x + a * d, y + b * d) : ctx.moveTo(x + a * d, y + b * d)); ctx.closePath(); }
  ctx.save(); ctx.lineJoin = 'miter'; ctx.miterLimit = name === 'ship' ? 2 : 10; ctx.strokeStyle = '#000'; ctx.lineWidth = 3 * d; ctx.stroke(); ctx.fillStyle = col; ctx.fill(); ctx.restore();
}
function unitIcon(x, y, kind, icon, col, d) {
  const n = icon.toLowerCase(), sym = SYMBOL_OF[n] || (kind === 'ad' ? 'spaa' : kind === 'ship' ? 'ship' : '');
  if (sym) return mapSymbol(sym, x, y, col, d);
  const P = (...q) => { ctx.beginPath(); q.forEach(([a, b], i) => i ? ctx.lineTo(x + a * d, y + b * d) : ctx.moveTo(x + a * d, y + b * d)); ctx.closePath(); ctx.fill(); ctx.stroke(); };
  ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2 * d;
  if (n === 'tracked') { ctx.beginPath(); ctx.roundRect(x - 7 * d, y - 4 * d, 14 * d, 8 * d, 4 * d); ctx.fill(); ctx.stroke(); return; }                       // track
  if (n === 'ewr') return siteGlyph('ews', x, y, SITE_SCALE * d, col);
  if (n === 'pillbox') return P([-7, 5], [-4, -5], [4, -5], [7, 5]);
  mapSymbol('bar', x, y, col, d);               // a name that is not known here: the one seen so far is a flat bar in the game
}
// ---- every unit the mission places, spotted or not (data/<map>_<sides>_units.json)
// These are the positions written in the mission files, the same for every match. Nothing here says where a unit is
// at this moment: that is only known for the units the game itself lists, and those take the place of the planned ones.
let planned = null, plannedKey = '';
async function loadPlanned() {
  if (!M) return;                              // also needed to tell the game's unnamed units apart
  const key = M.map + '_' + M.variant;
  if (key === plannedKey) return;
  plannedKey = key; planned = null;
  const d = await getJSON(`data/${key}_units.json`);
  if (key !== plannedKey) return;
  if (!d) { plannedKey = ''; return; }
  d.P.forEach((p, i) => {                       // radius of each place, from its buildings and vehicles
    const q = [...d.B.filter(b => b[0] === i).map(b => [b[2], b[3]]), ...d.V[M.eras[0]].filter(v => v[0] === i).map(v => [v[3], v[4]])];
    p.r = Math.max(60, ...q.map(([a, b]) => Math.hypot(a - p[2], b - p[3])));
  });
  planned = Object.assign(d, { key }); lv.dirty = true;
}
// The front moves: a side can build where the mission had a place of the other side. When the game shows such a building,
// the planned place is wrong and stays hidden for the rest of the match, also after that building is gone or out of sight.
const lostPlaces = new Set();                  // map and sides|your side|number of the place
const isBuilding = o => gameKind(o) === 'ground' && SYMBOL_OF[String(o.icon || '').toLowerCase()] === 'building';
const PLACE = { strong: 'Stronghold', depot: 'Depot', ammo: 'Ammo storage', fuel: 'Fuel storage' };
function drawPlanned(d) {
  if ((!S.all.on && !lv.off) || !planned || planned.key !== M.map + '_' + M.variant) return;
  const faint = lv.off ? 1 : 0.65;             // fainter than units the game shows; the offline map has no others
  const who = t => t === S.myTeam ? 'ally' : 'enemy', colour = t => t === S.myTeam ? '#174DFF' : '#fa0C00', pxKm = m2px(1000), W = cv.width, H = cv.height;
  const on = (t, kind) => unitOn(who(t), kind), seen = (x, y, m) => x > -m && y > -m && x < W + m && y < H + m;
  // what the game lists right now
  const live = game.objs.filter(o => hasPos(o)).map(o => ({ ...gameXZ(o.x, o.y), kind: gameKind(o), who: isEnemy(o) ? 'enemy' : 'ally', building: isBuilding(o) }));
  for (const q of lostShips()) live.push({ x: q.x, z: q.z, kind: 'ship', who: 'enemy' });          // its route is enough here too
  const houses = live.filter(l => l.building);
  const listed = (x, z, t, kind, m) => live.some(l => l.kind === kind && l.who === who(t) && Math.hypot(l.x - x, l.z - z) < m);
  const sailing = (q, t) => live.some(l => l.kind === 'ship' && l.who === who(t) && q.some((_, i) => {        // a listed ship within 2 km of this route
    if (i % 2) return false;
    const ax = q[i], az = q[i + 1], bx = q[(i + 2) % q.length], bz = q[(i + 3) % q.length], n = (bx - ax) ** 2 + (bz - az) ** 2;
    const k = n ? Math.max(0, Math.min(1, ((l.x - ax) * (bx - ax) + (l.z - az) * (bz - az)) / n)) : 0;
    return Math.hypot(l.x - ax - k * (bx - ax), l.z - az - k * (bz - az)) < 2000;
  }));
  const text = (t, x, y, size = 11) => { if (S.show.lbl) { ctx.globalAlpha = 0.9; label(t, x, y, size * d, '#dfe5e0', 600, 'center'); ctx.globalAlpha = faint; } };
  const V = planned.V[S.era] || [];
  ctx.save(); ctx.lineJoin = 'round'; ctx.globalAlpha = faint;
  if (lv.off) for (const [t, x0, z0, x1, z1] of planned.A || []) {         // airfields: during a match the game lists them itself
    if (!on(t, 'airfield')) continue;
    strip(x0, z0, x1, z1, colour(t), d, t !== S.myTeam);
  }
  if (S.all.ship) for (const [t, names, q] of planned.S) {
    const name = names[M.eras.indexOf(S.era)]; if (!name || !on(t, 'ship')) continue;
    const p = []; for (let i = 0; i < q.length; i += 2) p.push(w2s(q[i], q[i + 1]));
    ctx.beginPath(); p.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
    ctx.setLineDash([5 * d, 5 * d]); ctx.lineWidth = 1.3 * d; ctx.strokeStyle = colour(t); ctx.stroke(); ctx.setLineDash([]);
    const [x, y] = p[0]; if (!seen(x, y, 40 * d) || sailing(q, t)) continue;        // the game shows the ship itself: the route is enough
    mapSymbol('ship', x, y, colour(t), d); if (pxKm > 12 * d) text(tr('{0} (route)', nm(name)), x, y + 18 * d);
  }
  if (S.all.launch) for (const [t, wx, wz, name] of planned.G[S.era] || []) {
    const [x, y] = w2s(wx, wz); if (!on(t, 'ground') || !seen(x, y, 40 * d)) continue;
    mapSymbol('spg', x, y, colour(t), d); if (pxKm > 12 * d) text('≈ ' + nm(name), x, y + 18 * d);
  }
  planned.P.forEach((p, i) => {
    const [kind, t, wx, wz] = p, strong = kind === 'strong', col = colour(t), [x, y] = w2s(wx, wz), R = m2px(p.r);
    const main = on(t, 'ground') && (strong ? S.all.strong : S.all.depot), aa = on(t, 'ad') && (strong ? S.all.strong : S.all.spaa);
    const id = [planned.key, S.myTeam, i].join('|'), here = houses.filter(l => Math.hypot(l.x - wx, l.z - wz) < p.r + 300);
    if (here.some(l => l.who !== who(t)) && !here.some(l => l.who === who(t))) lostPlaces.add(id);
    if ((!lv.off && lostPlaces.has(id)) || (!main && !aa) || !seen(x, y, R + 60 * d)) return;
    if (R < 26 * d) {                          // too small on screen for single units: one symbol for the place
      if (main && here.length) return;            // the game shows the building itself
      if (main && strong) unitIcon(x, y, 'ground', 'Pillbox', col, d); else mapSymbol(main ? 'storage' : 'spaa', x, y, col, d);
      if (t !== S.myTeam) spot(x, y, wx, wz, PLACE[kind]);
      if (pxKm > 12 * d) text(main ? tr(PLACE[kind]) : tr('{0} AA', tr(PLACE[kind])), x, y + 18 * d);
      return;
    }
    const names = pxKm > 420 * d;
    if (main) for (const b of planned.B) {
      if (b[0] !== i || listed(b[2], b[3], t, 'ground', 60) || here.some(l => Math.hypot(l.x - b[2], l.z - b[3]) < 200)) continue;
      const [u, v] = w2s(b[2], b[3]); mapSymbol('storage', u, v, col, d); if (t !== S.myTeam) spot(u, v, b[2], b[3], b[1]); if (names) text(tr(b[1]), u, v + 17 * d);
    }
    for (const q of V) {
      const air = q[2] === 'a'; if (q[0] !== i || !(air ? aa : main) || listed(q[3], q[4], t, air ? 'ad' : 'ground', 60)) continue;
      const [u, v] = w2s(q[3], q[4]); mapSymbol(air ? 'spaa' : q[2] === 'l' ? 'bar' : 'arch', u, v, col, d); if (t !== S.myTeam) spot(u, v, q[3], q[4], q[1]); if (names) text(nm(q[1]), u, v + 17 * d);
    }
    text(tr(PLACE[kind]), x, y - R - 14 * d, 13);
  });
  ctx.restore();
}
function runway(x0, y0, x1, y1, col, d) {
  const L = Math.hypot(x1 - x0, y1 - y0), far = Math.max(0, Math.min(1, (45 * d - L) / (30 * d)));      // 0: close, 1: zoomed out. Then a bit longer and wider
  if (L > 0 && L < 21 * d) { const k = (21 * d / L - 1) / 2, a = (x1 - x0) * k, b = (y1 - y0) * k; x0 -= a; y0 -= b; x1 += a; y1 += b; }
  for (const [c, w] of [['#000a', 7 + 2.5 * far], [col, 4 + 1.8 * far]]) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.stroke(); }
}
function strip(x0, z0, x1, z1, col, d, foe) {   // a runway between two places on the map; an enemy one can be clicked
  const p = w2s(x0, z0), q = w2s(x1, z1); runway(...p, ...q, col, d);
  if (foe) spot((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (x0 + x1) / 2, (z0 + z1) / 2, 'Airfield', Math.max(12, Math.hypot(p[0] - q[0], p[1] - q[1]) / 2 / d));
}
function unitSymbol(kind, x, y, icon, dx, dy, col, d) {
  ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2 * d;
  if (kind === 'air') { arrow(x, y, (/bomber/i.test(icon) ? 10.5 : 8) * d, dx, dy); ctx.fill(); ctx.stroke(); }
  else unitIcon(x, y, kind, icon, col, d);
}
// The same symbols beside the switches in the panel, drawn by the same code as on the map.
function drawKeys() {
  const d = Math.max(1, devicePixelRatio || 1), keep = ctx, W = 22, H = 22, sized = (c, n = 1) => { c.width = Math.round(W * n * d); c.height = Math.round(H * d); c.style.width = W * n + 'px'; c.style.height = H + 'px'; };
  for (const c of document.querySelectorAll('canvas[data-key]')) {
    const [who, kind] = c.dataset.key.split('.'), col = who === 'enemy' ? '#fa0C00' : '#174DFF';
    const icons = kind === 'ground' ? ['Structure', 'Wheeled', 'LightTank', 'MediumTank', 'TankDestroyer'] : [{ ad: 'SPAA', ship: 'Ship' }[kind] || ''];
    sized(c, icons.length);
    ctx = c.getContext('2d'); ctx.lineJoin = 'round';
    icons.forEach((icon, i) => {
      const x = (i + 0.5) * W * d, y = H / 2 * d;
      if (kind === 'base') baseMark(x, y, who === 'enemy' ? SIDE_RED : '#4da3ff', d, 0.72);
      else if (kind === 'spot') { diamond(ctx, x, y, 5 * d); ctx.strokeStyle = who === 'enemy' ? '#ff7a70' : '#7db4ff'; ctx.lineWidth = 1.6 * d; ctx.stroke(); }
      else if (kind === 'place') { ctx.globalAlpha = 0.45; runway(x - 7 * d, y + 4 * d, x + 7 * d, y - 4 * d, col, d); ctx.globalAlpha = 1; }
      else if (kind === 'airfield') runway(x - 7 * d, y + 4 * d, x + 7 * d, y - 4 * d, col, d);
      else unitSymbol(kind, x, y, icon, 1, 0, col, d);
    });
  }
  for (const c of document.querySelectorAll('canvas[data-site]')) {
    sized(c);
    ctx = c.getContext('2d'); if (c.dataset.site === 'aa') mapSymbol('spaa', W / 2 * d, H / 2 * d, SIDE_RED, d); else siteGlyph(c.dataset.site, W / 2 * d, H / 2 * d, 0.82 * d, SIDE_RED);
  }
  ctx = keep;
  for (const c of document.querySelectorAll('canvas[data-zone]')) {          // the Kh-69 options: the stripes and the ring of the map
    sized(c);
    const x = c.getContext('2d');
    if (c.dataset.zone === 'stripes') { x.beginPath(); x.roundRect(2 * d, 4 * d, 18 * d, 14 * d, 3 * d); x.clip(); x.fillStyle = x.createPattern(stripeTile(Math.round(8 * d)), 'repeat'); x.fillRect(0, 0, c.width, c.height); }
    else if (c.dataset.zone === 'point') { diamond(x, 11 * d, 11 * d, 8 * d); x.strokeStyle = BEST_COL; x.lineWidth = 2 * d; x.stroke(); x.beginPath(); x.arc(11 * d, 11 * d, 2 * d, 0, 7); x.fillStyle = BEST_COL; x.fill(); }
    else { x.beginPath(); x.arc(20 * d, 11 * d, 14 * d, Math.PI - 0.7, Math.PI + 0.7); x.strokeStyle = '#ffe14d'; x.lineWidth = 2 * d; x.stroke(); }
  }
}
// Water or land, read from the map picture (checked against the mission files: all ship routes are water, no ground position is).
const water = { pic: null, px: null, N: 1024 };
function onWater(x, z) {
  if (!mapPic || !REF) return false;
  const N = water.N;
  if (water.pic !== mapPic) {
    const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(mapPic, 0, 0, N, N); water.px = g.getImageData(0, 0, N, N).data; water.pic = mapPic;
  }
  const u = Math.floor((x - REF.minX) / (REF.maxX - REF.minX) * N), v = Math.floor((REF.maxZ - z) / (REF.maxZ - REF.minZ) * N);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {                 // all around too, so a bridge or a shore stays land
    if (u + i < 0 || v + j < 0 || u + i >= N || v + j >= N) return false;
    const k = 4 * ((v + j) * N + u + i), [R, G, B] = [water.px[k], water.px[k + 1], water.px[k + 2]]; if (!(B > R + 12 && B > G + 4)) return false;
  }
  return true;
}
// The game's list puts some things into odd classes. Buildings (depots, ammo and fuel storage) come as very short "airfields",
// and so do aircraft carriers; ships come with a ground unit's symbol. Only the airfields of the mission are real ones: a short
// one on land is a building, and whatever is not an aircraft and swims is a ship.
// Buildings, radars, missile launchers and some vehicles reach us under a name that says nothing. What they are follows from
// where they stand (the mission files know the buildings, radars and launcher areas) and from whether they drive.
const NAMED = new Set(['structure', 'wheeled', 'tracked', 'spaa', 'airdefence', 'mediumtank', 'tankdestroyer', 'artillery', 'pillbox', 'ship', 'player']);
let vague = [];                                // the unnamed ones, followed from list to list: x, z, where and when first seen, moved, launcher
function closest(list, x, z, X, Z, max) { let best = null; for (const q of list) { const m = Math.hypot(q[X] - x, q[Z] - z); if (m < max && (!best || m < best.m)) best = { q, m }; } return best; }
function nameVague(units, all) {               // units: { o, x, z } of the unnamed ones; all: every ground unit, to see who drives in a group
  const now = performance.now() / 1000, plan = planned && planned.key === M.map + '_' + M.variant ? planned : null, pairs = [];
  vague = vague.filter(t => now - t.t < 20);
  vague.forEach((t, i) => units.forEach((u, j) => { const m = Math.hypot(t.x - u.x, t.z - u.z); if (m < 60 + 40 * (now - t.t)) pairs.push([m, i, j]); }));
  const ti = new Set(), uj = new Map();
  for (const [, i, j] of pairs.sort((a, b) => a[0] - b[0])) if (!ti.has(i) && !uj.has(j)) { ti.add(i); uj.set(j, vague[i]); }
  units.forEach((u, j) => {
    let t = uj.get(j); if (!t) vague.push(t = { x0: u.x, z0: u.z, t0: now, moved: false, launcher: false });
    Object.assign(t, { x: u.x, z: u.z, t: now }); if (Math.hypot(u.x - t.x0, u.z - t.z0) > 40) t.moved = true;
    const light = /^lighttank$/i.test(u.o.icon || ''), set = (icon, more) => Object.assign(u.o, { icon }, more);
    const site = closest(standing(), u.x, u.z, 3, 4, 20); if (site && !t.moved) return set(M.sites[site.q[0]][1] === 'ews' ? 'EWR' : site.q[2] === 'launcher' ? 'SiteLauncher' : 'SiteRadar', { site: site.q[0] });
    if (plan && !t.moved) {
      const b = closest(plan.B, u.x, u.z, 2, 3, light ? 40 : 100), v = closest(plan.V[S.era] || [], u.x, u.z, 3, 4, 40);
      if (b && !(v && v.m < b.m)) return set('Structure');
      if (v) return set(v.q[2] === 'a' ? 'SPAA' : v.q[2] === 'l' ? 'LightTank' : 'MediumTank');
    }
    if (light) return;
    const alone = !all.some(q => q.o !== u.o && Math.hypot(q.x - u.x, q.z - u.z) < 150);
    if (plan && !t.moved && alone && (plan.G[S.era] || []).some(q => (q[0] === S.myTeam) !== isEnemy(u.o) && Math.hypot(q[1] - u.x, q[2] - u.z) < 2000)) t.launcher = true;
    if (t.launcher) return set('TankDestroyer');                   // stays one when it drives on
    set(!t.moved && now - t.t0 > 20 ? 'Structure' : 'Vehicle');
  });
}
// SHORADs that guard an airfield, a SAM site or a radar stand where the mission put them (also after a respawn): they belong to
// "Short-range AA", launchers of a SAM site to the site. All others (convoys, strongholds, depots) are the frontline: "Air defence".
const stood = { at: 0, old: null, now: [] };   // where air defence stood 3 to 6 seconds ago, to tell the ones driving by
function markRear(units) {
  const now = performance.now() / 1000; if (now - stood.at > 3) { stood.old = stood.at && now - stood.at < 10 ? stood.now : null; stood.now = units.map(u => [u.x, u.z]); stood.at = now; }
  for (const u of units) {
    if (stood.old && !stood.old.some(q => Math.hypot(q[0] - u.x, q[1] - u.z) < 10)) continue;           // on the move
    const same = t => (t === S.myTeam) !== isEnemy(u.o);
    const a = M.AV && closest(M.AV[S.era] || [], u.x, u.z, 2, 3, 100), v = closest(standing(), u.x, u.z, 3, 4, 20);
    if ((a && same(M.aa[a.q[0]][2])) || (v && same(M.sites[v.q[0]][2]))) u.o.rear = true;
  }
}
const SHIP_ICON = /^(missile)?(destroyer|frigate|cruiser|battleship|corvette|carrier)|aircraft.?carrier|cargo|torpedo|submarine|barge/i;
function tidyObjects(objs) {
  if (bombing(M.mode)) return objs.map(o => o.type === 'ground_model' && SHIP_ICON.test(o.icon || '') ? { ...o, type: 'ship' } : o);
  noteTurns(objs); const out = sortObjects(objs), ground = out.filter(o => gameKind(o) === 'ground' || gameKind(o) === 'ad').map((o, i) => ({ o, ...gameXZ(o.x, o.y) }));
  const unknown = ground.filter(u => gameKind(u.o) === 'ground' && !NAMED.has(String(u.o.icon || '').toLowerCase()));
  if (unknown.length && M.V[S.era]) nameVague(unknown, ground);
  markRear(ground.filter(u => gameKind(u.o) === 'ad'));
  return out;
}
function sortObjects(objs) {
  const out = [];
  for (const o of objs) {
    const strip = isStrip(o);
    if (strip && realAirfield(o)) { out.push(o); continue; }
    const x = strip ? (o.sx + o.ex) / 2 : o.x, y = strip ? (o.sy + o.ey) / 2 : o.y, kind = strip ? '' : gameKind(o);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !(strip || kind === 'ground' || kind === 'ad')) { out.push(o); continue; }
    const g = gameXZ(x, y), near = (q, m) => { const e = gameXZ(q.x, q.y); return Math.hypot(e.x - g.x, e.z - g.z) < m; };
    if (onWater(g.x, g.z)) { out.push({ ...o, type: 'ship', icon: 'Ship', x, y }); continue; }
    if (!strip) { out.push({ ...o }); continue; }
    if (!objs.some(q => /structure/i.test(q.icon || '') && Number.isFinite(q.x) && near(q, 150))) out.push({ type: 'ground_model', icon: 'Structure', color: o.color, blink: o.blink, x, y, dx: 0, dy: 0 });
  }
  return out;
}
function realAirfield(o) {
  if (!hasEnds(o)) return false;
  if (M && bombing(M.mode)) return true;
  const p = gameXZ((o.sx + o.ex) / 2, (o.sy + o.ey) / 2);
  return !M || !M.aa || M.aa.some(q => (q[1] === 'af' || q[1] === 'af_main') && Math.hypot(q[3] - p.x, q[4] - p.z) < 3000);
}
// Simulator Battles: air defence at one of the fixed places of an airfield belongs to that airfield and its switch, all other counts as ground units.
const fieldGuns = { of: null, P: [] };
function guardsField(o) {
  if (fieldGuns.of !== M) { fieldGuns.of = M; fieldGuns.P = M.airfields.flatMap(t => t.list).flatMap(q => q[3] || []); }
  if (!hasPos(o)) return false; const g = gameXZ(o.x, o.y); return fieldGuns.P.some(([x, z]) => Math.abs(x - g.x) < 250 && Math.abs(z - g.z) < 250);
}
function drawGameObjects(d) {
  ctx.save(); ctx.lineJoin = 'round';
  const shown = M.sites.map((q, i) => q[1] !== 'ews' && siteVisible(q) && siteSpread(S.era)[i]).filter(g => g && g.v.length);
  if (unitOn('enemy', 'ship')) for (const q of lostShips()) { ctx.globalAlpha = 0.55; const [x, y] = w2s(q.x, q.z); unitSymbol('ship', x, y, q.icon, q.dx, q.dy, '#fa0C00', d); ctx.globalAlpha = 1; }      // out of sight: fainter, where it was last
  for (const o of game.objs) {
    const kind = gameKind(o), col = gameColour(o);
    if (kind === 'me' || kind === 'spawn' || kind === 'point' || !(kind === 'ad' && S.mode === 'sim' ? guardsField(o) ? simOn(isEnemy(o), 'aa') : unitOn(isEnemy(o) ? 'enemy' : 'ally', 'ground') : unitOn(isEnemy(o) ? 'enemy' : 'ally', kind))) continue;
    if (kind === 'airfield') {
      if (!realAirfield(o) || (bombing(M.mode) && fieldOf(o))) continue;          // Simulator Battles: drawFields() has drawn it
      const a = gameXZ(o.sx, o.sy), b = gameXZ(o.ex, o.ey); strip(a.x, a.z, b.x, b.z, col, d, isEnemy(o));
      continue;
    }
    if (!hasPos(o)) continue;
    if (o.rear) continue;                      // drawn with the sites, if those are switched on
    if (o.site !== undefined && M.sites[o.site] && (o.icon !== 'EWR' || siteVisible(M.sites[o.site]))) continue;         // part of a SAM site: only the switches of the sites show it. An EWR stands alone, so it keeps its dish
    const g = gameXZ(o.x, o.y), [x, y] = w2s(g.x, g.z);
    // a SAM site keeps its own symbols: nothing is drawn over the ones already there
    if ((kind === 'ad' || kind === 'ground') && shown.some(q => Math.hypot(g.x - q.cx, g.z - q.cz) < q.r + 30)) continue;
    unitSymbol(kind, x, y, String(o.icon || ''), o.dx, o.dy, col, d);
    if (isEnemy(o) && (kind === 'ad' || isBuilding(o))) spot(x, y, g.x, g.z, kind === 'ad' ? 'SPAA' : 'Building');
  }
  ctx.restore();
}
// ---- measuring from your aircraft
const RINGS = [['r60', 60, 'JSOW', '#6fe3ff', -40], ['r65', 65, 'SDB', '#9dff8a', 40], ['r90', 90, 'Kh-69/GB6A', '#ffb35c', 0]];     // key, km, name, colour, label bearing
// ---- live reach of glide bombs, from your height and speed (a small flight simulation: an estimate)
// Mass, size, drag factor, wing factor, fin and load limits and the 5 degree glide attitude come from the game's weapon files.
// The drag curve was fitted to the drop-speed tables in the GBU-39 and AGM-154C1 files (0.5 to 10 km).
// Lift is the weak spot: these bombs' files leave out CyK. 2.2 is the default the user was told, not confirmed. The wing area
// is length x caliber x wingAreaMult x 0.3 (told by a player; it also fits the ranges players reported).
const GLIDE = [
  { key: 'reachA', name: 'JSOW', col: '#6fe3ff', m: 497, d: 0.3302, l: 4.2672, cx: 1.075, k: 0.8925, ind: 1.1538, w: 3.5, aoa: 0.246, load: 2.75, life: 750, dive: 70, omega: 1.15, rise: 3.4, nav: 3.72, sag: 0.929 },
  { key: 'reachB', name: 'GBU-39', col: '#9dff8a', m: 121.563, d: 0.1905, l: 1.798, cx: 1.275, k: 0.9263, ind: 1.2971, w: 3.5, aoa: 0.3, load: 10, life: 700, dive: 65, omega: 1.25, rise: 4.99, nav: 3.36, sag: 0.777 },
  { key: 'reachC', name: 'GBU-53', col: '#d3a6ff', m: 92.533, d: 0.1778, l: 1.778, cx: 1.55, k: 0.9080, ind: 1.4649, w: 3.75, aoa: 0.3, load: 4, life: 800, dive: 50, omega: 1.25, rise: 7.78, nav: 4.87, sag: 1.192 }];
const WAVE = { more: 1.5617, at: 0.9998, over: 0.0268 };         // extra drag near the speed of sound (Mach), the same for the three bombs
const GLIDE_CYK = 2.2, G0 = 9.81;
// The air of this map, measured on your own flight: indicated against true air speed gives its density. 1: standard air (15 degrees C at sea level); warm air is thinner.
const air = { k: 1, list: [] };
const stdAir = h => { const T = h < 11000 ? 288.15 - 0.0065 * h : 216.65, p = h < 11000 ? (T / 288.15) ** 5.2559 : 0.22336 * Math.exp((11000 - h) / 6341.6); return [T, p * 288.15 / T]; };
function readAir(h, ias, tas) {                // km/h; the middle of the last readings, so that a single odd one does not matter
  if (!(ias > 300 && tas > 300 && h >= 0 && h < 18000)) return;
  const k = (ias / tas) ** 2 / stdAir(h)[1]; if (!(k > 0.8 && k < 1.25)) return;
  air.list.push(k); if (air.list.length > 60) air.list.shift();
  if (air.list.length >= 10) { const q = [...air.list].sort((a, b) => a - b); air.k = Math.max(0.85, Math.min(1.18, q[q.length >> 1])); if (Math.abs(air.k - 1) < 0.006) air.k = 1; }      // the numbers are rounded: smaller differences mean nothing
}
const airWarm = h => stdAir(h)[0] * (1 / air.k - 1);                            // degrees warmer than standard at this height
// Without a goal: glides until it is down at sea level. With a goal (metres ahead): glides until the target is steeply
// below (70, 65 or 50 degrees, from the weapon file), then dives at it. Returns metres over the ground and seconds.
// off: how far the target is off the nose at the launch, in radians (+ right). The bomb then turns while it glides: steering as in
// the weapon files (starts after 2.5 s, 4 times the drift of the target, never harder than its load limit), and the turn costs lift, speed and way.
// path: filled with [seconds, metres towards the target, metres to the side] on the way.
// base: height of the ground at the target, in metres above the sea; the flight ends there.
const NAV = 4;
const airAt = (h, V) => { const [T, thick] = stdAir(h); return [0.5 * 1.225 * thick * air.k * V * V, V / Math.sqrt(401.87 * T / air.k)]; };          // dynamic pressure and Mach number in the air measured in this match
// Checked against the game's own launch simulator, 4 launches each (from 10 and 2 km, 9 to 60 km away, one target 1500 m up): hits within 0.6 s;
// and against real flights: four timed GBU-39 drops within 5 s, GBU-39 and GBU-53 in flight within 100 to 400 m.
// Mass, size, wing (w), lift limits, dive angle and omega are from the weapon files. Fitted to the simulator: k and ind (drag of the body and of the lift), WAVE,
// rise (seconds the nose takes to come up to its 5 degrees), nav and sag (steering in the dive).
function glideFly(b, h, v, vy, goal = 0, off = 0, path = null, base = 0) {
  const S0 = Math.PI * b.d * b.d / 4, hold = 5 * Math.PI / 180, steep = Math.tan(b.dive * Math.PI / 180), fast = b.omega * Math.PI / 180, dt = 0.1;
  let x = 0, y = 0, t = 0, head = -off, nose = null, seen = false, dive = false, V = Math.max(30, v), gm = Math.asin(Math.max(-0.95, Math.min(0.95, vy / V)));
  for (; h > base && t < b.life; t += dt) {
    const R = Math.hypot(goal - x, y), err = goal > 0 ? turnTo(Math.atan2(-y, goal - x) - head) : 0;      // distance to the target, and how far it is off the flight direction
    if (Math.abs(err) < 1) seen = true;
    const left = seen ? R * Math.cos(err) : R, up = h - base, down = Math.atan2(up, Math.max(left, 1)), turn = V * Math.sin(down + gm) / Math.hypot(left, up);      // how far below the target is, and how fast that angle grows
    if (goal > 0 && t > 2.5 && (left <= 0 || (Math.abs(err) < 0.5 && (up / left > steep || turn > fast)))) dive = true;           // the dive starts at the dive angle, or when the line to the target turns faster than omega
    if (goal > 0 && left < 60 && up < 60) break;
    if (path && t >= path.length) path.push([t, x, y]);
    if (path && dive && !path.dive) path.dive = t;
    const [Q, M] = airAt(h, V), lift = Q * b.d * b.l * b.w * 0.3 * GLIDE_CYK / b.m;
    const lim = Math.min(b.aoa, b.load * G0 / Math.max(lift, 1e-6)); let al = 0, side = 0;
    if (t >= 2.5) {                            // the wings start working after 2.5 s
      if (nose === null) nose = gm;
      nose += Math.max(-fast * dt, (hold - nose) * dt / b.rise);                  // a bomb thrown upwards comes over slower: about omega (degrees a second). The simulator has no such launch; this comes from one lofted JSOW, which hit 8 to 10 s later than without it
      const aim = dive ? (b.sag * G0 * Math.cos(gm) - (left > 0 ? b.nav * turn * V : 2 * G0)) / Math.max(lift, 1e-6) : nose - gm; al = Math.max(-lim, Math.min(lim, aim));
      if (off && R >= 100) {                   // sideways it has fins of its own
        const flat = V * Math.cos(gm), pull = Math.abs(err) > Math.PI / 2 ? Math.sign(err) : Math.sin(err);
        side = Math.max(-lim, Math.min(lim, NAV * flat * flat * pull / R / Math.max(lift, 1e-6))); head += lift * side / Math.max(flat, 5) * dt;
      }
    }
    const drag = Q * S0 * (b.w * b.cx * b.k * 0.0956 * (1 + WAVE.more * 0.9288 / (1 + Math.exp((WAVE.at - M) / WAVE.over))) + 9 * b.ind * (al * al + side * side)) / b.m;
    V = Math.max(5, V - (drag + G0 * Math.sin(gm)) * dt); gm += (lift * al - G0 * Math.cos(gm)) / V * dt;
    x += V * Math.cos(gm) * Math.cos(head) * dt; y += V * Math.cos(gm) * Math.sin(head) * dt; h += V * Math.sin(gm) * dt;
  }
  return { m: x, y, miss: goal > 0 ? Math.hypot(goal - x, y) : 0, s: t };
}
// ---- the height of the ground (data/<map>_heights.bin): 1024 x 1024 bytes, first row = north, in steps of `step` metres; water is 0.
// Made from contour lines, so it is good to a few tens of metres. A map without a file counts as flat, at sea level.
const HILL_STEP = { archipelago: 20, kamchatka: 20, city: 5 }, HILLS = 1024, hills = { map: '', a: null, half: 1, step: 0 };
async function loadHills() {
  const map = M && M.map; if (!map || hills.map === map) return;
  Object.assign(hills, { map, a: null, half: M.half || INDEX.find(q => q.id === map).half, step: M.hill || HILL_STEP[map] || 0 });
  if (!hills.step) return;
  try { const r = await fetch(`data/${M.heights || map}_heights.bin`), a = r.ok ? new Uint8Array(await r.arrayBuffer()) : null; if (hills.map === map && a && a.length === HILLS * HILLS) hills.a = a; } catch { /* flat, then */ }
}
function ground(x, z) {                        // metres above the sea, between the four nearest points
  if (!hills.a || !M || hills.map !== M.map) return 0;
  const k = HILLS / 2 / hills.half, u = Math.max(0, Math.min(HILLS - 1.001, (x + hills.half) * k - 0.5)), w = Math.max(0, Math.min(HILLS - 1.001, (hills.half - z) * k - 0.5));
  const i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j, q = (c, r) => hills.a[r * HILLS + c];
  return ((q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b) * hills.step;
}
const flight = { at: 0, h: 0, v: 0, vy: 0, reach: {}, ring: {}, poi: null, cue: {}, sites: new Map() };       // sites: cues for each chosen site, by its number         // reach: metres and seconds for each bomb; poi: times to your point of interest
const timeText = s => Math.floor(Math.round(s) / 60) + ':' + String(Math.round(s) % 60).padStart(2, '0');
function aimAt(x, z) {                         // a place, with its distance and how far it is off your nose (side: the same with + for right)
  const ex = x - player.x, ez = z - player.z, m = Math.hypot(ex, ez), n = Math.hypot(player.dx, player.dy) * m;
  return { x, z, m, side: n > 0 ? turnTo(Math.atan2(ex, ez) - Math.atan2(player.dx, -player.dy)) * 180 / Math.PI : 0, off: n > 0 ? Math.acos(Math.max(-1, Math.min(1, (ex * player.dx - ez * player.dy) / n))) * 180 / Math.PI : 0 };
}
function interest() {                          // the point of interest the game lists, with its distance and how far it is off the nose
  if (!S.show.poi || !player || !game.ok) return null;
  const o = game.objs.find(q => gameKind(q) === 'poi' && hasPos(q)); if (!o) return null;
  const g = gameXZ(o.x, o.y); return aimAt(g.x, g.z);
}
const REACH_MAX = 90000;                       // the live reach arcs never go further out than this
// The stealth cruise missiles: mass, size, wings, engine (newtons) and fuel (kg a second) from their files.
// Checked against the game's launch simulator, two launches each: hits within 0.3 s, way within 150 m. Both cruise at 283 m/s, 600 m above the ground.
const KH69 = { m: 770, d: 0.4, l: 4.2, cx: 2.3, w: 5.75, push: 4400, burn: 86 / 1050 }, GB6A = { m: 500, d: 0.62, l: 4.5, cx: 1.1, w: 5, push: 5000, burn: 95 / 1025 };
const CRUISE = { r90: KH69, gb6a: GB6A };      // by the name in the munition list
const FLY = { cx: 0.3202, ind: 3.1989, wave: 1.1219, wm: 1.0072, wd: 0.0197, fins: 0.15, pull: 0.3451, gain: 3, rough: 0.8 };       // drag as for the bombs; fins: largest angle; pull and gain: how hard they steer up/down and sideways; rough: more drag over hills, as they climb and sink all the time (from one Kh-69 flight in the game: 268 m/s over the hills of South Eastern City, 283 over flat ground)
// Terrain following, the same in both files: they hold 600 m above the ground, never steeper than 15 degrees up or 20 down, and dive at the target when it is 11 degrees below.
// They do not look ahead, so a mountain that rises steeper and higher than that is flown into.
const HOLD = 600, HOLD_GAIN = 0.4491, UP_MAX = Math.sin(15 * Math.PI / 180), DOWN_MAX = Math.sin(20 * Math.PI / 180), DIVE_AT = 11 * Math.PI / 180;
const PEAK_MAPS = ['kamchatka'], PEAK_DEPTH = 200;     // where flights through a summit are pointed out. Only a flight this deep (metres) into the mountain counts: in the game the missiles get over the slopes
const KH69_NEAR = 2000;                        // closest target it can take, from the same file
const KH69_REACH = 290000;                     // from the same file: further than any target on these maps. The 90 km ring is about staying unnoticed, not about reach
const bombOn = b => (sim() || S.sb[SUB_OF[b.key]]) && S.sb[b.key], reachOn = () => GLIDE.some(bombOn), timesOn = () => sim() ? reachOn() : RINGS.some(r => S.sb[r[0]]);          // Simulator Battles have no SAM sites and no rings: there the reach stands alone
const kh69Time = (m, v, h, w) => kh69Fly(m, v, 0, null, { h, w }).s;
const turnTo = a => Math.atan2(Math.sin(a), Math.cos(a));                         // an angle between half a turn left and half a turn right
// The Kh-69 with a target off the nose (off in radians, + right): steering starts after 2 s and is never more than 5 g (its file). It turns hard at once and then flies straight at the target (measured in the game).
// h: height at the launch; land(ahead, side): height of the ground there, 0 without a height map; w: which missile.
// peak: [seconds, ahead, side] where it would fly into a mountain, or null.
function kh69Fly(m, v, off, path = null, { h = HOLD, land = () => 0, w = KH69 } = {}) {
  const dt = 0.1, end = land(m, 0), S0 = Math.PI * w.d * w.d / 4; let x = 0, y = 0, t = 0, head = -off, R = m, round = 0, V = Math.max(30, v), gm = 0, high = false, low = 1e9, hit = null, last = land(0, 0), hilly = 0;
  for (; t < 1100; t += dt) {
    const err = turnTo(Math.atan2(-y, m - x) - head), under = land(x, y), over = h - under; R = Math.hypot(m - x, y);
    if (path && t >= path.length) path.push([t, x, y]);
    if (R <= V * dt || (R < 400 && Math.cos(err) < 0)) break;
    if (R < 5000 && Math.abs(err) > 1 && (round += dt) > 25) break;                // too close for its turn: it would only circle the target
    const dive = Math.atan2(h - end, R) > DIVE_AT && Math.abs(err) < 0.5;
    if (over > 300) high = true;
    if (!dive && t > 3) { if (over < -PEAK_DEPTH && !hit) hit = [t, x, y]; if (high && over < low) low = over; }
    hilly += (Math.min(1, Math.abs(under - last) / (V * dt)) - hilly) * dt / 5; last = under;
    const [Q, M] = airAt(Math.max(0, h), V), mass = w.m - w.burn * t, lift = Q * w.d * w.l * w.w * 0.3 * GLIDE_CYK / mass, most = Math.min(5, FLY.fins * lift / G0);      // most: g it can pull, never more than 5
    let nz = 0, ny = 0;
    if (t >= 2) {                              // steering starts after 2 s; it turns towards the target at once and then flies straight at it
      const want = dive ? -Math.atan2(h - end, R) : Math.asin(Math.max(-DOWN_MAX, Math.min(UP_MAX, HOLD_GAIN * (HOLD - over) / V)));
      nz = Math.max(-most, Math.min(most, Math.cos(gm) + (want - gm) * FLY.pull * V / G0));
      ny = Math.min(most, Math.max(FLY.gain * Math.abs(err), NAV * V * V * Math.abs(Math.sin(err)) / R / G0)); head += Math.sign(err) * Math.min(Math.abs(err), ny * G0 / V / Math.cos(gm) * dt);
    }
    gm += (nz - Math.cos(gm)) * G0 / V * dt;
    const al2 = (nz * nz + ny * ny) * (G0 / lift) ** 2, drag = Q * S0 * (w.cx * FLY.cx * (1 + FLY.wave * 0.9288 / (1 + Math.exp((FLY.wm - M) / FLY.wd))) + 9 * FLY.ind * al2) * (1 + FLY.rough * hilly) / mass;
    V = Math.max(60, V + ((t > 0.6 ? w.push / mass : 0) - drag - G0 * Math.sin(gm)) * dt);
    x += V * Math.cos(gm) * Math.cos(head) * dt; y += V * Math.cos(gm) * Math.sin(head) * dt; h = Math.max(0, h + V * Math.sin(gm) * dt);
  }
  return { s: t, x, y, miss: R > 500 ? R : 0, low, peak: hit };
}
// the ground between two places on the map, for a flight from a to b: metres ahead and to the side (+ as in the paths)
const landFrom = (a, b, m) => { if (!hills.a) return undefined; const ux = (b.x - a.x) / m, uz = (b.z - a.z) / m; return (p, q) => ground(a.x + ux * p + uz * q, a.z + uz * p - ux * q); };
const peakOf = e => M && PEAK_MAPS.includes(M.map) && !e.miss ? e.peak : null;
// Launch cue for your point of interest and the chosen SAM sites. dist: metres to it; reach: how far the weapon gets from here; hit: flight time to it.
// wait: seconds until it is in reach if you keep flying as you do now, from your own speed towards the point.
function launchCue(old, key, p, reach, hit, v) {
  const ok = p.off <= 45 && p.m <= reach, close = v * Math.cos(p.off * Math.PI / 180), was = old && old[key];
  const same = was && Math.hypot(was.x - p.x, was.z - p.z) < 300;                     // still the same point
  if (key === 'r90') { const hits = hit.map(e => e.miss ? null : e.s), pk = hit.map(peakOf).find(Boolean); return { x: p.x, z: p.z, far: true, ok: false, hit: p.m <= reach ? hits[0] ?? hits[1] : null, hits, peak: pk ? { x: player.x + (p.x - player.x) / p.m * pk[1] + (p.z - player.z) / p.m * pk[2], z: player.z + (p.z - player.z) / p.m * pk[1] - (p.x - player.x) / p.m * pk[2] } : null }; }       // guided all the way: the direction does not matter much
  return { x: p.x, z: p.z, ok, hit, edge: p.m > 0.9 * reach, wait: p.m > reach ? (p.m - reach) / close : 0, turn: p.off > 45, since: ok ? (same && was.ok ? was.since : same ? performance.now() : -1e9) : 0 };
}
// ---- launch cue at the rings: 60, 65 and 90 km are the closest you should get, so it starts CUE_LEAD before the ring and ends at it
const SAY_TIMES = 3, SAY_EVERY = 3500, SAY_LEFT = 1.7;      // the voice: at most so often per target, ms from one start to the next, seconds that must be left for a repeat
const CUE_LEAD = 4000, cueZone = new Map();       // "target|ring" -> { x, z, in, left, ok, since, rung }
let audio = null;
const voices = {};                             // sounds/launch-f.wav and launch-k.wav: two beeps and a computer voice that says "Launch, launch"; cycle-minute and cycle-end: the same beeps and voices for the reward cycle
const beepWave = rate => {                     // in case a voice file is missing: two short beeps, the second one higher
  const w = new Float32Array(Math.ceil(0.36 * rate));
  for (const [t0, len, hz] of [[0, 0.09, 880], [0.15, 0.16, 1175]]) for (let i = 0, n = Math.round(len * rate), at = Math.round(t0 * rate); i < n; i++) {
    const t = i / rate, p = 2 * Math.PI * hz * t; w[at + i] = 0.4 * Math.min(1, t / 0.006, (len - t) / 0.012) * (Math.sin(p) + 0.25 * Math.sin(2 * p) + 0.1 * Math.sin(3 * p));
  }
  return w;
};
async function soundData(kind, what) {
  if (kind !== 'beep') try { return await (voices[what + kind] ||= fetch(`sounds/${what}-${kind.slice(-1)}.wav`).then(q => q.ok ? q.arrayBuffer() : Promise.reject()).then(q => audio.decodeAudioData(q))); } catch { delete voices[what + kind]; }       // no file: beep instead
  const w = beepWave(audio.sampleRate), b = audio.createBuffer(1, w.length, audio.sampleRate); b.copyToChannel(w, 0); return b;
}
const loudness = () => (S.loud / 100) ** 2;     // squared, so that the slider feels even to the ear
async function beep(what = 'launch', voice = S.beep) {
  try {
    audio ||= new AudioContext(); const want = performance.now();
    if (audio.state !== 'running') await Promise.race([audio.resume(), new Promise(q => setTimeout(q, 400))]);
    if (audio.state === 'running') {
      const data = await soundData(voice, what);
      if (performance.now() - want < 2000) { try { beep.now?.stop(); } catch { } const s = beep.now = audio.createBufferSource(); s.buffer = data; const vol = beep.gain = audio.createGain(); vol.gain.value = loudness(); s.connect(vol); vol.connect(audio.destination); s.start(); beep.count = (beep.count || 0) + 1; beep.last = [voice, what, +data.duration.toFixed(2)]; }       // too late is worse than silent
    }
  } catch { /* no sound on this computer */ }
  soundNote();
}
function soundNote() {                         // browsers keep a page silent until you clicked on it once
  const quiet = !(navigator.userActivation ? navigator.userActivation.hasBeenActive : true);
  $('sndNote').hidden = !(quiet && S.sb.cue && S.sb.cueSnd); $('sndNote2').hidden = !(quiet && cycleTalks());
}
// The rings the cue works for: the ones that are switched on, and the one of the munition chosen in the tracker while that is on.
const trackRing = () => S.show.track ? (CRUISE[S.mun] ? 'r90' : SUB_OF[S.mun]) : '';
const cueOn = key => S.sb.cue && (S.sb[key] || trackRing() === key);
function launchZones(goals, v) {               // goals: [id, aim, far]; far: how far each bomb gets from here, down to the height of that target
  const now = performance.now(), seen = new Set(), next = new Map();          // next: ring -> the closest target you can launch at now, the one the arcs point at
  if (S.sb.cue) for (const [id, p, far] of goals) for (const [key, km] of RINGS) {
    if (!cueOn(key)) continue;
    const k = id + '|' + key, R = km * 1000; let z = cueZone.get(k); seen.add(k);
    if (!z || Math.hypot(z.x - p.x, z.z - p.z) > 300) cueZone.set(k, z = { said: 0, last: -1e9, since: -1e9 });
    const own = GLIDE.filter(b => SUB_OF[b.key] === key), ticked = own.filter(bombOn), picked = own.filter(b => S.show.track && b.key === S.mun), use = ticked.length ? ticked : picked.length ? picked : own;
    const close = v * Math.cos(p.off * Math.PI / 180);
    if (p.m > R + CUE_LEAD + 1000 || p.m < R - 1000) z.said = 0;                       // well outside: the next approach counts again
    Object.assign(z, { x: p.x, z: p.z, in: p.m <= R + CUE_LEAD && p.m >= R && p.off <= 45, left: (p.m - R) / Math.max(close, 1), ok: !own.length || use.some(b => far[b.key] >= p.m), short: own.length > 0 && !use.some(b => far[b.key] >= Math.min(p.m, R + CUE_LEAD)) });       // short: from this height and speed the bomb would not get there, the arcs turn red
    if (z.in && z.ok && !(next.get(key)?.m <= p.m)) next.set(key, { z, m: p.m });
  }
  for (const k of cueZone.keys()) if (!seen.has(k)) cueZone.delete(k);
  // a new target is called at once, also in the middle of the last call for the one before; repeats wait their turn
  const due = [...next.values()].map(q => q.z).filter(z => z.said < SAY_TIMES && (z.said === 0 || (now - launchZones.last >= SAY_EVERY && z.left >= SAY_LEFT))).sort((a, b) => a.said - b.said || a.left - b.left)[0];
  if (due) { if (!due.said) due.since = now; due.said++; launchZones.last = now; if (S.sb.cueSnd) beep(); }
}
launchZones.last = -1e9;
const NO_REACH = '#ff4d42', tooShort = z => !!z && z.short && performance.now() - flight.at < 3000;
const zoneRows = id => performance.now() - flight.at > 3000 ? [] : RINGS.map(r => [r, cueZone.get(id + '|' + r[0])]).filter(q => q[1] && q[1].in)
  .map(([[, km, name, col], z]) => z.ok ? [tr('LAUNCH TILL {0}', timeText(z.left)), '#5dff6e'] : [tr('{0}: {1} in {2} · out of reach from here', nm(name), tr('{0} km', km), timeText(z.left)), NO_REACH]);
function pulse(age, x, y, d) {                  // green rings run outwards for 5 seconds
  if (age >= 5) return; const f = age % 1; ctx.beginPath(); ctx.arc(x, y, (14 + 30 * f) * d, 0, 7); ctx.strokeStyle = `rgba(80,255,130,${1 - f})`; ctx.lineWidth = 4 * d; ctx.stroke(); lv.dirty = true;
}
function zonePulse(id, x, y, d) {              // green rings run outwards for a few seconds when the cue starts
  for (const [key] of RINGS) {
    const z = cueZone.get(id + '|' + key), age = z && z.in && z.ok ? (performance.now() - z.since) / 1000 : 9; pulse(age, x, y, d);
  }
}
const cruisePick = () => S.show.track ? ['r90', 'gb6a'].indexOf(S.mun) : -1;       // the missile chosen in the munition tracker: only its name and time are shown then; -1: both
const cueHits = q => cruisePick() < 0 ? q.hits : [q.hits[cruisePick()]];
const cueText = q => q.far ? (q.hit === null || cueHits(q).every(t => t === null) ? tr('out of reach') : tr('hits in {0}', cueHits(q).map(t => t === null ? '–' : timeText(t)).join(' / '))) : q.ok ? tr(q.edge ? 'in range (edge) · hits in {0}' : 'IN RANGE · hits in {0}', timeText(q.hit)) : q.wait < 3600 ? tr('in range in {0}', timeText(q.wait)) : tr('out of reach');
const cruiseOn = () => S.sb.r90 || (S.show.track && !!CRUISE[S.mun]), peakRow = cue => cruiseOn() && cue.r90 && cue.r90.peak ? [[tr('Cruise missile: mountain in the way'), NO_REACH]] : [];
const cueRows = (cue = flight.cue) => [...GLIDE.filter(bombOn).map(b => [b.key, b.name, b.col]), ...(cruiseOn() ? [['r90', ['Kh-69', 'GB6A'][cruisePick()] || 'Kh-69/GB6A', '#ffb35c']] : [])].filter(q => cue[q[0]] && !cue[q[0]].turn);       // a bomb needs you to point at the target first
// ---- new versions: only a notice, with a link to the release page. The link is made here, nothing but the number comes from GitHub
const VERSION = '?v=2.0'.slice(3), RELEASE_PAGE = 'https://github.com/MykaVonK/Norm-Map/releases';
const isTag = t => /^v?\d{1,4}(\.\d{1,4}){1,3}$/.test(t);
function newer(tag, own = VERSION) {           // "v0.27" against "0.26" or "0.26-dev"; the finished 0.26 is newer than 0.26-dev
  if (!isTag(tag)) return false;
  const a = tag.replace(/^v/, '').split('.').map(Number), b = own.split('-')[0].split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return own.includes('-');
}
const SHOW_NOTICE = new URLSearchParams(location.search).has('show-update');       // http://localhost:8766/?show-update shows what the notice looks like, with an invented number
const newTag = asked => SHOW_NOTICE ? 'v9.99' : (S.updOn || asked) && newer(S.upd.tag) && S.upd.hide !== S.upd.tag ? S.upd.tag : '';
function updateBox(asked) {                      // asked: you pressed "Check now", so the switch does not matter
  const t = newTag(asked), on = !!t;
  $('update').hidden = !on; if (!on) return;
  $('updateText').textContent = tr('Version {0} is available (you have {1}).', t.replace(/^v/, ''), VERSION.replace('-', ' ')); $('updateLink').href = SHOW_NOTICE ? RELEASE_PAGE : RELEASE_PAGE + '/tag/' + t;
}
async function askUpdate() {                   // true when GitHub answered
  try {
    const q = await (await fetch('/update', { headers: { 'X-Norm-Map': '1' }, cache: 'no-store' })).json();
    if (!q.ok || !isTag(q.tag)) return false;
    S.upd.at = Date.now(); S.upd.tag = q.tag; save(); if (S.updOn) updateBox(); return true;
  } catch { return false; }
}
async function watchUpdates() {                // every time the map is opened; without an answer it tries again in an hour
  if (!HAS_SERVER || (S.updOn && await askUpdate())) return;
  setTimeout(watchUpdates, 3600e3);
}

// ---- munition tracker: the game does not tell where your bomb is, so it is worked out from the moment you press the launch key
const shots = [], shotLog = [];                // shots: bombs and missiles on their way; shotLog: where you were in the last seconds
const MUN = { reachA: 'JSOW', reachB: 'GBU-39', reachC: 'GBU-53', r90: 'Kh-69', gb6a: 'GB6A' };
// The colour of its ring on the map: the icon, its path and text, its window and its button all have it
const MUN_COL = { reachA: GLIDE[0].col, reachB: GLIDE[1].col, reachC: GLIDE[2].col, r90: RINGS[2][3], gb6a: RINGS[2][3] };
const track = { last: null, at: 0, note: '', off: '', wait: false, no: 0 };
// Which targets a press counts for. One press may drop on several targets, so all of them within 45 degrees of the nose are considered
// (for the Kh-69 and GB6A, cruise missiles, all of them in any direction):
//  - the closest one that nothing flies to yet gets its munition at once;
//  - the others get one from the same moment too, but only as a faint ghost (q.wait);
//  - dropped too early or too late: it still counts, and is shown to fall short or to miss;
//  - you turn away from them or dive: the one press was meant for them as well, so they become solid (turnedAway);
//  - you press again instead: the first press was for the closest one only. The ghosts are thrown away and the next target gets its own launch.
const SAME_RUN = 180000;                       // ms: launches further apart than this belong to different runs
const CONE = 45, sameSpot = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 300;
function fireShot(ago) {                       // ago: seconds since the key went down
  const at = performance.now() - ago * 1000, say = (t, ...v) => { track.note = [t, ...v]; trackNote(); };
  if (!S.mun) { say('No munition is chosen, so the launch key does nothing.'); return; }
  if (!lv.shown || !player || performance.now() - flight.at > 3000) { say('Key pressed, but you are not flying.'); return; }
  const from = shotLog.filter(q => q.t <= at).pop() || shotLog[0]; if (!from) return;
  const n = Math.hypot(from.dx, from.dy) || 1, on = Math.max(0, Math.min(2, (at - from.t) / 1000)) * flight.v, me = { x: from.x + from.dx / n * on, z: from.z - from.dy / n * on };
  const nose = Math.atan2(from.dx, -from.dy), p = interest(), all = [];
  for (const [x, z, name, id] of [...targets().filter(i => !siteOff(i)).map(i => [...siteAt(i), siteName(i), i]), ...(p ? [[p.x, p.z, tr('point of interest')]] : [])]) {
    const m = Math.hypot(x - me.x, z - me.z), off = turnTo(Math.atan2(x - me.x, z - me.z) - nose);          // + when the target is to the right
    if (m > 1 && !all.some(q => sameSpot(q, { x, z }))) all.push({ x, z, name, id, m, off, deg: Math.abs(off) * 180 / Math.PI });
  }
  if (!all.length) { say('Key pressed, but no target is chosen.'); return; }
  const cone = CRUISE[S.mun] ? 180 : CONE;
  all.sort((a, b) => a.deg <= cone && b.deg <= cone ? a.m - b.m : a.deg - b.deg);
  dropGhosts();           // pressed again before turning away
  // a target counts as served only by a munition launched since you chose it, and not long ago: one still on its way from an earlier run does not stop a new launch
  const since = id => (typeof id === 'string' ? marks.find(e => e.id === id) : typeof id === 'number' ? lv.sites.find(e => e.map === M.map && e.variant === M.variant && e.name === M.sites[id][0]) : null)?.t || 0;
  const served = (e, g) => !e.done && sameSpot(e, g) && e.at >= since(g.id) && at - e.at < SAME_RUN;
  const sure = g => shots.some(e => served(e, g) && !(e.guess && at - e.at < 60000)), ahead = all.filter(g => g.deg <= cone);
  const g = all.find(q => !sure(q)) || ahead[0];
  if (!g) { say('Key pressed, but every chosen target already has a munition and none is ahead of you.'); return; }
  for (let i = shots.length - 1; i >= 0; i--) if (shots[i].guess && served(shots[i], g)) shots.splice(i, 1)[0].gone = true;          // it was only assumed: this press is the real one
  const main = makeShot(g, me, at); shots.push(main);
  // pressed while already turning away: then the others are looked for around the direction of the first target instead of the nose
  const group = g.deg <= cone ? ahead : all.filter(q => Math.abs(turnTo(q.off - g.off)) <= CONE * Math.PI / 180);
  const more = group.filter(q => q !== g && !shots.some(e => served(e, q))).map(q => makeShot(q, me, at)).filter(q => !q.short || main.short || q.reach * 1.3 >= q.m);      // a bit too early is fine, hopelessly far is not meant
  for (const q of more) { Object.assign(q, { wait: true, nose, climb: climbNow() }); shots.push(q); }
  while (shots.length > 40) shots.shift();
  huntShot([[main, g.id], ...more.map(q => [q, (all.find(e => sameSpot(e, q)) || {}).id])].filter(q => q[1] !== undefined)); alarm.shot = performance.now();
  if (main.short) say(main.late ? '{0} launched at {1}: too late, it will probably miss.' : '{0} launched at {1}: too early, it will probably fall short.', MUN[S.mun], g.name);
  else if (more.length) say('{0} launched at {1}, hits in {2}. If you turn away or dive without pressing again, it also counts for: {3}.', MUN[S.mun], g.name, timeText(main.end), more.map(q => q.name).join(', '));
  else say('{0} launched at {1}, hits in {2}.', MUN[S.mun], g.name, timeText(main.end));
}
function makeShot(g, me, at) {                 // the whole flight, worked out from the moment of the launch
  const h = Math.max(1, flight.h), v = flight.v, path = [], base = ground(g.x, g.z);
  const tooNear = () => { path.push([0, 0, 0]); const x = v * 10 * Math.cos(g.off), y = -v * 10 * Math.sin(g.off); return { s: 10, x, y, miss: Math.max(501, Math.hypot(g.m - x, y)) }; };      // flies on straight for 10 s
  const e = CRUISE[S.mun] ? (g.m < KH69_NEAR ? tooNear() : kh69Fly(g.m, v, g.off, path, { h, land: landFrom(me, g, g.m), w: CRUISE[S.mun] })) : glideFly(GLIDE.find(q => q.key === S.mun), h, v, flight.vy, g.m, g.off, path, base), short = e.miss > 500;
  path.push(short ? [e.s, e.x ?? e.m, e.y] : [e.s, g.m, 0]);
  const ux = (g.x - me.x) / g.m, uz = (g.z - me.z) / g.m;                         // from "towards the target / to the side" to the map
  const pk = CRUISE[S.mun] && peakOf(e);
  return { peak: pk ? { t: pk[0], x: me.x + ux * pk[1] + uz * pk[2], z: me.z + uz * pk[1] - ux * pk[2] } : null, no: ++track.no, mun: S.mun, at, end: e.s, dive: path.dive || 0, path: path.map(([t, a, b]) => [t, me.x + ux * a + uz * b, me.z + uz * a - ux * b]), x: g.x, z: g.z, m: g.m, name: g.name, off: g.off * 180 / Math.PI, short, late: short && ((e.x ?? e.m) > g.m || g.m < 2 * (h - base)), reach: g.m - e.miss, done: 0 };
}
function dropGhosts() { for (let i = shots.length - 1; i >= 0; i--) if (shots[i].wait) shots.splice(i, 1); }
function turnedAway() {                        // with every new position: do the ghosts become solid?
  const now = performance.now(), shown = [];
  if (!player) { if (!shotLog.length || now - shotLog[shotLog.length - 1].t > 3000) dropGhosts(); return; }      // shot down: what you do after the respawn says nothing
  const fresh = now - flight.at < 1500, climb = climbNow();
  if (fresh && flight.at !== heights.at) { heights.at = flight.at; heights.push({ t: flight.at, h: flight.h }); while (heights.length > 40 || now - heights[0].t > 8000) heights.shift(); }
  for (const q of shots) {
    if (!q.wait) continue;
    const off = aimAt(q.x, q.z).off, was = Math.abs(q.off), swing = Math.abs(turnTo(Math.atan2(player.dx, -player.dy) - q.nose)) * 180 / Math.PI;
    // turned: the target is out of the cone, and clearly further off the nose than at the launch.
    // cruise missile targets can be anywhere, so there your own turn counts; if it leads towards the target, you may want to launch at it, so that takes longer
    const turned = CRUISE[q.mun] ? swing > CONE : off > CONE && off >= was + 20, hold = CRUISE[q.mun] && off <= CONE ? 8000 : 900;
    // dived: pointing at the ground much steeper than at the launch, or a lot of height lost within 6 seconds
    const top = Math.max(...heights.filter(e => e.t >= q.at && now - e.t <= 6000).map(e => e.h), 0);
    const dived = fresh && ((climb <= -15 && climb <= q.climb - 15) || (top - flight.h >= 400 && climb <= q.climb - 10));
    q.turn = turned ? q.turn || now : 0; q.dive = dived ? q.dive || now : 0;
    if ((q.turn && now - q.turn > hold) || (q.dive && now - q.dive > 900)) { q.wait = false; q.guess = true; q.solid = now; shown.push(q); }
  }
  if (shown.length) { track.note = [shown[0].turn ? 'You turned away: {0} also counted for {1}.' : 'You dived: {0} also counted for {1}.', MUN[shown[0].mun], shown.map(q => q.name).join(', ')]; trackNote(); }
}
const heights = [], climbNow = () => Math.asin(Math.max(-1, Math.min(1, flight.vy / Math.max(30, flight.v)))) * 180 / Math.PI;      // your last heights; how steeply you climb (+) or go down (-), in degrees
function shotPlace(q, now) {                   // where it is now: seconds in flight, place on the map, direction it flies in, and which part of the path it is on
  const t = Math.max(0, (now - q.at) / 1000); let i = 1; while (i < q.path.length - 1 && q.path[i][0] < t) i++;
  const [t0, x0, z0] = q.path[i - 1], [t1, x1, z1] = q.path[i], k = Math.min(1, Math.max(0, (t - t0) / Math.max(1e-3, t1 - t0)));
  return { t, i, x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k, dx: x1 - x0, dz: z1 - z0 };
}
async function pollKey() {
  let wait = 1000;
  if (HAS_SERVER && S.show.track && S.key && !track.wait) {
    wait = 150;
    try {
      const q = await (await fetch(`/key?vk=${S.key.vk}&after=${track.last ?? 1e9}`, { headers: { 'X-Norm-Map': '1' }, cache: 'no-store' })).json();
      if (q.ok) {
        track.off = '';
        if (track.last === null || q.last < track.last) track.last = q.last;                 // just started: only what comes from now on
        else for (const e of q.presses) { track.last = Math.max(track.last, e.id); if (e.ago < 5) fireShot(e.ago); }
      } else { track.off = q.error === 'windows only' ? 'The launch key works on Windows only.' : 'Close Norm Mapa\'s black window and start it again.'; wait = 3000; }
    } catch { track.off = 'Close Norm Mapa\'s black window and start it again.'; wait = 3000; }
    if (track.off !== track.shown) { track.shown = track.off; trackNote(); }
  } else track.last = null;
  setTimeout(pollKey, wait);
}
function trackNote() {
  $('bKey').textContent = track.wait ? tr('Press a key…') : S.key ? tr(S.key.name) : tr('Not set'); $('bKey').toggleAttribute('data-wait', track.wait);
  $('trackNote').textContent = track.wait ? tr('Press the key you launch with in the game, or a mouse button. Esc: cancel.') : track.off ? tr(track.off)
    : !S.key ? tr('Set the key you launch bombs and missiles with in the game.') : !S.mun ? tr('No munition is chosen, so the launch key does nothing.') : track.note ? tr(track.note[0], ...track.note.slice(1).map(q => nm(tr(q)))) : tr('Choose a target on the map and press the launch key when you launch. Norm Mapa looks at this one key only.');
  $('bShots').hidden = !shots.some(q => !q.wait);
}
const KEY_NAMES = { Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
function takeKey(vk, name) {                   // the next key or mouse button pressed on this page becomes the launch key
  track.wait = false; if (vk) { S.key = { vk, name }; track.last = null; track.note = ''; save(); } trackNote();
}
function keyDown(e) {
  if (!track.wait) return;
  e.preventDefault(); e.stopPropagation(); if (e.repeat) return;
  const c = e.code || '', n = /^Key([A-Z])$/.exec(c) || /^Digit(\d)$/.exec(c), pad = /^Numpad(\d)$/.exec(c), fn = /^F(\d+)$/.exec(c);
  const vk = n ? n[1].charCodeAt(0) : pad ? 96 + +pad[1] : fn ? 111 + +fn[1] : c === 'Space' ? 32 : { ShiftLeft: 160, ShiftRight: 161, ControlLeft: 162, ControlRight: 163, AltLeft: 164, AltRight: 165 }[c] || e.keyCode;
  if (c === 'Escape') takeKey(0); else if (vk >= 1 && vk <= 254) takeKey(vk, n ? n[1] : pad ? 'Num ' + pad[1] : KEY_NAMES[c] || c.replace(/^(Shift|Control|Alt)(Left|Right)$/, '$2 $1').replace(/^Numpad/, 'Num ') || e.key);
}
function mouseDown(e) {                        // left button: cancel, the others can be the launch key
  if (!track.wait) return;
  const vk = [0, 4, 2, 5, 6][e.button]; e.preventDefault(); e.stopPropagation(); track.eat = performance.now(); takeKey(vk || 0, ['', 'Middle mouse', 'Right mouse', 'Mouse 4', 'Mouse 5'][e.button]);
}
// The pictures: every munition seen from above, nose up, about 28 to 37 units long. Their wings fold back and forth, in the honour of all flapping Tomcats.
// Each is a list of shapes: the body and the right-hand side; the left-hand side is mirrored. fold: 0 wings out, 1 wings back.
function swing(px, py, fold, from, shape) {    // a wing that turns around a point on the body; shape: [outwards, backwards]
  const a = (from + (84 - from) * fold) * Math.PI / 180, c = Math.cos(a), k = Math.sin(a);
  return shape.map(([u, w]) => [px + u * c - w * k, py + u * k + w * c]);
}
const BOMB = {
  reachA: f => ({ body: [[0, -18], [0.7, -16.6], [1.4, -15], [1.9, -12.7], [2.1, -9.7], [2.1, 1.6], [1.3, 13], [0.9, 16.2], [0, 18]],      // JSOW, measured on a picture of it from above: pointed nose, slim tail, narrow wings swept back 19 degrees, small tail fins
    side: [swing(1.2, -4, f, 19, [[-1, -1.05], [12.1, -1.05], [12.8, 1.05], [-1, 1.05]]), [[0.8, 13.4], [2.7, 14.3], [2.7, 16.6], [1.4, 17], [0.5, 16.6]]] }),
  reachB: f => {                                                                                                // GBU-39: slim, pointed, "diamond" wings whose tips are joined
    const x = 13.5 - 11 * f, y = -6 + Math.sqrt(Math.max(0, 14.2 ** 2 - (x - 1) ** 2)), r = 7.5 + 4.5 * f;
    return { body: [[0, -14.5], [0.8, -13], [1.6, -10.5], [2, -7.5], [2, 12], [1.6, 14]],
      side: [[[0.8, -7.4], [x, y - 1], [x + 0.6, y + 1], [0.8, -4.6]], [[0.8, r - 1.1], [x, y - 0.8], [x + 0.6, y + 1], [0.8, r + 1.2]], [[1.2, 10.6], [4.6, 12.4], [4.6, 14.4], [1.2, 13.8]]] };
  },
  reachC: f => ({ body: [[0, -16], [0.9, -15.7], [1.5, -14.7], [1.5, -13.1], [1.3, -11.4], [1.3, 14.4], [0.8, 16]],      // GBU-53, measured on a picture of it from above: slim body with a round seeker nose, long straight wings in the middle, small tail fins
    side: [swing(1.1, -1.9, f, 4, [[-1, -1.05], [14.5, -0.95], [14.5, 0.95], [-1, 1.05]]), [[0.8, 14.3], [3.2, 14.6], [3.2, 16.1], [0.8, 15.9]]] }),
  get gb6a() { return this.r90; },              // the GB6A borrows the picture of the Kh-69
  r90: f => ({ body: [[0, -18.3], [0.9, -17.5], [1.8, -16.2], [2.1, -14.8], [2.2, 14], [1.6, 16], [1.6, 18]],       // Kh-69, measured on a picture of it from above: square body with a blunt pointed nose, wings in the middle, clipped tail fins
    side: [swing(1.3, 0.2, f, 5, [[-1, -1.05], [9.4, -1.05], [9.8, 1.05], [-1, 1.05]]), [[1.2, 14.8], [2.4, 15.2], [3.6, 16.4], [3.6, 18.1], [1.2, 18.1]]] }),
};
const FOLDS = 24, bombPics = new Map();
// One picture per munition and wing position, made when it is needed first. Gaps too narrow to see through (a wing close to the body) are closed before
// the black outline goes around the whole silhouette: otherwise the outlines of both sides would meet there as a dark smear.
function bombPic(mun, step, d) {
  const key = `${mun}|${step}|${d}`; if (bombPics.has(key)) return bombPics.get(key);
  const tint = [1, 3, 5].map(i => parseInt(MUN_COL[mun].slice(i, i + 2), 16)), N = 176, U = 4, { body, side } = BOMB[mun](step / FOLDS), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  c.width = c.height = N; g.fillStyle = '#fff';
  const poly = pts => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](N / 2 + x * U, N / 2 + y * U)); g.closePath(); g.fill(); };
  poly([...body, ...body.slice(1).reverse().map(([x, y]) => [-x, y])]);
  for (const p of side) { poly(p); poly(p.map(([x, y]) => [-x, y])); }
  const px = g.getImageData(0, 0, N, N); let m = new Uint8Array(N * N); for (let i = 0; i < m.length; i++) m[i] = px.data[i * 4 + 3] > 127 ? 1 : 0;
  const grow = (src, r, v) => {                // spreads the value v by r pixels
    const out = src.slice(), R = Math.ceil(r);
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x;
      if (src[i] !== v || (src[i - 1] === v && src[i + 1] === v && src[i - N] === v && src[i + N] === v)) continue;                   // only from the edge
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (a * a + b * b <= r * r && y + b >= 0 && y + b < N && x + a >= 0 && x + a < N) out[i + b * N + a] = v; }
    return out;
  };
  m = grow(grow(m, 2.1 * U, 1), 2.1 * U, 0);
  const edge = grow(m, 1.35 * U, 1);
  for (let i = 0; i < m.length; i++) px.data.set(m[i] ? [...tint, 255] : edge[i] ? [0, 0, 0, 255] : [0, 0, 0, 0], i * 4);
  g.putImageData(px, 0, 0);
  const out = document.createElement('canvas'), o = out.getContext('2d'); out.width = out.height = Math.min(N, Math.ceil(N / U * 2 * d)); o.imageSmoothingQuality = 'high'; o.drawImage(c, 0, 0, out.width, out.height);
  if (bombPics.size > 300) bombPics.clear();
  bombPics.set(key, out); return out;
}
const clap = t => { const u = (t * 1.9) % 1, e = q => q * q * (3 - 2 * q); return u < 0.42 ? e(u / 0.42) : u < 0.5 ? 1 : u < 0.92 ? 1 - e((u - 0.5) / 0.42) : 0; };      // back, a short stop, out again
const sky = $('sky'), sctx = sky.getContext('2d');
let skyAt = 0, skyFull = false;
function peakMark(c, x, y, d) {                // a red triangle with "!": here the missile would fly into a mountain
  c.save(); c.translate(x, y); c.beginPath(); c.moveTo(0, -11 * d); c.lineTo(11 * d, 8 * d); c.lineTo(-11 * d, 8 * d); c.closePath(); c.lineJoin = 'round'; c.lineWidth = 5 * d; c.strokeStyle = '#000c'; c.stroke(); c.lineWidth = 2 * d; c.strokeStyle = c.fillStyle = NO_REACH; c.stroke(); c.fill();
  c.fillStyle = '#fff'; c.font = `800 ${13 * d}px Segoe UI, sans-serif`; c.textAlign = 'center'; c.fillText('!', 0, 6 * d); c.restore();
}
const GHOST = 0.35;                            // how solid a munition is that one press may also have launched (q.wait)
// The mountain alarm: a red line from you to the spot, flashing for 5 s, then 15 s of rest, until you launch or no mountain is in the way any more.
const ALARM_ON = 5000, ALARM_REST = 15000, alarm = { at: 0, seen: 0, shot: -1e9, quiet: false };
function peakAhead() {                         // the closest such spot of your chosen targets and the point of interest
  if (!player || performance.now() - flight.at > 3000 || (S.show.track && S.mun && !CRUISE[S.mun])) return null;       // with a bomb selected in the munition tracker there is nothing to warn about
  const all = [flight.cue, ...chosenSites().filter(i => !siteOff(i)).map(i => flight.sites.get(i)), ...chosenMarks().map(i => flight.sites.get(i))].filter(q => q && peakRow(q).length).map(q => q.r90.peak);
  return all.sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0] || null;
}
function alarmLine() {                         // -> [spot, how bright] while it flashes, otherwise null
  const p = peakAhead(), now = performance.now();
  if (p) { if (!alarm.at) alarm.at = now; alarm.seen = now; if (alarm.shot > alarm.at) alarm.quiet = true; } else if (now - alarm.seen > 2000) { alarm.at = 0; alarm.quiet = false; }       // gone for 2 s: the next one warns again
  const t = (now - alarm.at) % (ALARM_ON + ALARM_REST);
  return p && !alarm.quiet && t < ALARM_ON ? [p, 0.5 - 0.5 * Math.cos(t / 1000 * 2 * Math.PI * 1.6)] : null;
}
// A click on the window of a munition: for 1.5 seconds it flashes on the map with its way, and everything else fades
const FLASH = 1500, flash = { q: null, at: 0 };
const flashing = now => { if (flash.q && (now - flash.at > FLASH || !shots.includes(flash.q))) flash.q = null; $('stage').classList.toggle('flash', !!flash.q); return flash.q; };
function drawShots(W, H, d) {                  // on a sheet of its own above the map, so the flapping does not cost a new map picture each time
  const now = performance.now(); if (now - skyAt < 30) return; skyAt = now;
  for (let i = shots.length - 1; i >= 0; i--) if (now - shots[i].at > (shots[i].end + 6) * 1000) { shots.splice(i, 1); trackNote(); }
  const only = flashing(now), beat = 0.6 + 0.4 * Math.cos((now - flash.at) / 1000 * 2 * Math.PI * 2);      // two flashes a second
  const warn = lv.shown && alarmLine(), show = lv.shown && S.show.track && shots.length; if (!show && !warn && !skyFull) return;
  if (sky.width !== W || sky.height !== H) { sky.width = W; sky.height = H; }
  sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.clearRect(0, 0, W, H); skyFull = !!(show || warn);
  if (warn) liveView(() => {
    const [x0, y0] = w2s(player.x, player.z), [x1, y1] = w2s(warn[0].x, warn[0].z); sctx.globalAlpha = warn[1] * (only ? 0.15 : 1); sctx.lineCap = 'round';
    const len = Math.hypot(x1 - x0, y1 - y0), a = Math.min(15 * d, len * 0.25), b = Math.min(17 * d, len * 0.25), at = q => [x0 + (x1 - x0) * q / len, y0 + (y1 - y0) * q / len];     // from the edge of your arrow to the edge of the triangle, both ends fading
    if (len > 1) for (const [c, w] of [['#000000', 7], [NO_REACH, 4]]) {
      const g = sctx.createLinearGradient(...at(a), ...at(len - b)), f = Math.min(0.3, 28 * d / (len - a - b)), full = c === NO_REACH ? 'ff' : 'bb';
      g.addColorStop(0, c + '00'); g.addColorStop(f, c + full); g.addColorStop(1 - f, c + full); g.addColorStop(1, c + '00');
      sctx.beginPath(); sctx.moveTo(...at(a)); sctx.lineTo(...at(len - b)); sctx.strokeStyle = g; sctx.lineWidth = w * d; sctx.stroke();
    }
    sctx.globalAlpha = 1; sctx.lineCap = 'butt';
  });
  if (!show) return;
  const used = []; let big = 1;                 // size of the icons: small on the whole map, larger the closer you zoom in
  liveView(() => { big = Math.max(0.55, Math.min(1, 0.68 * (m2px(1000) / d / 6) ** 0.18)); });
  const text = (t, x, y, col) => { while (used.some(q => Math.abs(q[0] - x) < 110 * d && Math.abs(q[1] - y) < 15 * d)) y += 15 * d; used.push([x, y]); sctx.font = `700 ${12.5 * d}px Segoe UI, sans-serif`; sctx.textAlign = 'left'; sctx.lineJoin = 'round'; sctx.lineWidth = 3.5 * d; sctx.strokeStyle = '#000c'; sctx.strokeText(t, x, y); sctx.fillStyle = col; sctx.fillText(t, x, y); };
  liveView(() => { for (const q of [...shots].sort((a, b) => !!b.wait - !!a.wait)) {      // ghosts first, below the sure ones
    const seen = only ? (q === only ? beat : 0.1) : q.wait ? GHOST : 1; sctx.globalAlpha = seen;
    const p = shotPlace(q, now), [x, y] = w2s(p.x, p.z), name = nm(MUN[q.mun]);
    q.done = p.t >= q.end ? 1 : 0;
    if (q.done) {                              // down: rings and a cross for a few seconds
      const a = p.t - q.end, f = a / 6; sctx.globalAlpha = seen * Math.max(0, 1 - f); sctx.strokeStyle = q.short ? NO_REACH : MUN_COL[q.mun]; sctx.lineWidth = 3 * d;
      for (const e of [0, 0.5]) { const u = (a + e) % 1; sctx.globalAlpha = seen * Math.max(0, (1 - f) * (1 - u)); sctx.beginPath(); sctx.arc(x, y, (6 + 26 * u) * d, 0, 7); sctx.stroke(); }
      sctx.globalAlpha = seen * Math.max(0, 1 - f); text(tr(q.late ? '{0}: missed' : q.short ? '{0}: fell short' : '{0}: impact', name), x + 16 * d, y - 12 * d, MUN_COL[q.mun]); sctx.globalAlpha = 1; continue;
    }
    sctx.beginPath(); sctx.moveTo(x, y);          // the way it still has to go
    for (let i = p.i; i < q.path.length; i = i === q.path.length - 1 ? i + 1 : Math.min(q.path.length - 1, i + 3)) sctx.lineTo(...w2s(q.path[i][1], q.path[i][2]));
    for (const [c, w] of (q === only ? [['#000', 6], [MUN_COL[q.mun], 3]] : [['#0008', 3.4], [MUN_COL[q.mun] + 'cc', 1.5]])) { sctx.setLineDash([3 * d, 7 * d]); sctx.strokeStyle = c; sctx.lineWidth = w * d; sctx.stroke(); }
    sctx.setLineDash([]);
    const past = q.peak && p.t >= q.peak.t; if (q.peak) peakMark(sctx, ...w2s(q.peak.x, q.peak.z), d); if (past) sctx.globalAlpha = Math.min(seen, 0.5);       // it probably hit the mountain: shown fainter, in case it did not
    sctx.save(); sctx.translate(x, y); sctx.rotate(Math.atan2(p.dx, p.dz)); const size = 44 * big * d; sctx.imageSmoothingQuality = 'high'; sctx.drawImage(bombPic(q.mun, Math.round(clap(p.t + q.no * 0.13) * FOLDS), Math.ceil(d * big * 4) / 4), -size / 2, -size / 2, size, size); sctx.restore();
    text(`${name} · ${q.short ? tr(q.late ? 'misses' : 'falls short') : (q.dive && p.t >= q.dive ? tr('dive') + ' · ' : '') + timeText(q.end - p.t)}`, x + (6 + 14 * big) * d, y - (3 + 6 * big) * d, MUN_COL[q.mun]);
    if (q.peak) text(past ? tr('probably hit a mountain') : tr('hits a mountain in {0}', timeText(q.peak.t - p.t)), x + (6 + 14 * big) * d, y + (12 - 6 * big) * d, NO_REACH);
  } sctx.globalAlpha = 1; });
}

// ---- a small window for each munition on its way, at the left edge of the page: always there, wherever the map is looking
// A ghost (q.wait) gets its window when it becomes solid: until then nobody knows whether it was dropped at all.
const dropBox = new Map();
function drawDrops() {
  const now = performance.now(), list = S.show.track ? shots.filter(q => !q.wait) : [];
  for (const [q, el] of dropBox) if (!list.includes(q)) { el.remove(); dropBox.delete(q); }
  const all = $('bDrops'), text = `${S.dropsShut ? '▸' : '▾'} ${tr('Munitions')}: ${list.length}`; all.hidden = !list.length; $('drops').hidden = !!S.dropsShut;
  if (all.textContent !== text) all.textContent = text; all.setAttribute('aria-expanded', !S.dropsShut);
  for (const q of list) {
    let el = dropBox.get(q);
    if (!el) { el = document.createElement('div'); el.innerHTML = '<div class="top"><b></b><span></span><button></button><button>×</button></div><div><span class="to"></span><span class="dim"></span></div><i></i>'; el.style.setProperty('--c', MUN_COL[q.mun]); dropBox.set(q, el); $('drops').append(el);
      const [fold, away] = el.querySelectorAll('button'); fold.onclick = () => { q.min = !q.min; fold.blur(); drawDrops(); }; away.onclick = () => dropAway(q);
      el.onclick = e => { if (e.target.closest('button')) return; flash.q = q; flash.at = performance.now(); skyAt = 0; drawDrops(); };
    }
    const p = shotPlace(q, now), left = q.end - (now - q.at) / 1000, down = left <= 0, past = q.peak && p.t >= q.peak.t, [name, state, to, far] = el.querySelectorAll('b,span');
    const put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
    put(name, nm(MUN[q.mun])); put(to, nm(tr(q.name))); put(far, down ? '' : kmText(Math.hypot(q.x - p.x, q.z - p.z)));
    put(state, down ? tr(q.late ? 'missed' : q.short ? 'fell short' : 'impact') : past ? tr('mountain') : q.short ? tr(q.late ? 'misses' : 'falls short') : (q.dive && p.t >= q.dive ? tr('dive') + ' · ' : '') + timeText(left));
    const [fold, away] = el.querySelectorAll('button'), name1 = (e, t) => { if (e.title !== t) { e.title = t; e.setAttribute('aria-label', t); } };
    put(fold, q.min ? '+' : '–'); name1(fold, tr(q.min ? 'Expand' : 'Collapse')); fold.setAttribute('aria-expanded', !q.min); name1(away, tr('Remove this munition, also from the map'));
    el.className = 'drp' + (q.min ? ' min' : '') + (q === flash.q ? ' lit' : '') + (q.short || past ? ' bad' : '') + (down ? ' end' : ''); el.querySelector('i').style.setProperty('--p', Math.min(100, 100 * (1 - left / q.end)).toFixed(1) + '%');
  }
}
function dropAway(q) {                         // gone from the list, from the map, and not counted as a hit
  q.gone = true; const i = shots.indexOf(q); if (i >= 0) shots.splice(i, 1); track.note = ''; trackNote(); drawDrops(); skyAt = 0; lv.dirty = true;
}
$('bDrops').onclick = () => { S.dropsShut = !S.dropsShut; save(); $('bDrops').blur(); drawDrops(); };
setInterval(drawDrops, 250);
function munButtons() { $('selMun').value = S.mun; $('munBar').hidden = !S.show.track; for (const b of document.querySelectorAll('#munBar button')) { b.setAttribute('aria-pressed', b.dataset.mun === S.mun); b.style.setProperty('--c', MUN_COL[b.dataset.mun]); } }
function setMun(m) { S.mun = m; save(); munButtons(); trackNote(); lv.dirty = true; }

// ---- fuel to get home: fuel left and burned (over up to 20 s, starting again when the use changes) from the game's local data, nearest friendly airfield from its map
const fuel = { log: [], kg: 0, burn: 0, home: null, state: '' };
function readFuel(kg, v) {
  const now = performance.now() / 1000, L = fuel.log;
  if (!Number.isFinite(kg)) { fuel.log = []; fuel.kg = 0; return; }
  if (L.length && (kg > L[L.length - 1][1] + 3 || L[L.length - 1][1] - kg > 5 + 60 * (now - L[L.length - 1][0]) || now - L[L.length - 1][0] > 10)) L.length = 0;         // refuelled, tanks dropped, a new aircraft, or a gap
  L.push([now, kg]); while (now - L[0][0] > 20) L.shift();
  const use = a => {                           // kg per second through these readings, as a straight line
    const n = a.length, mt = a.reduce((q, e) => q + e[0], 0) / n, mk = a.reduce((q, e) => q + e[1], 0) / n;
    const tt = a.reduce((q, e) => q + (e[0] - mt) ** 2, 0), tk = a.reduce((q, e) => q + (e[0] - mt) * (e[1] - mk), 0); return tt > 0 ? Math.max(0, -tk / tt) : 0;
  };
  const near = L.filter(q => now - q[0] <= 2.6);
  if (now - L[0][0] > 4 && near.length > 3) {  // throttle or afterburner changed: forget the readings from before
    const a = use(near), b = use(L.filter(q => now - q[0] > 1.5)); if (Math.abs(a - b) > 0.5 + 0.2 * b) L.splice(0, L.length - near.length);
  }
  const span = now - L[0][0]; fuel.kg = kg;
  if (L.length < 3) fuel.burn = fuel.log.length === 1 ? 0 : fuel.burn;                                    // 0: not known yet
  else if (span >= 2 && (L[0][1] - kg >= 3 || span >= 6)) fuel.burn = use(L);
  let best = null;
  for (const o of game.objs) {
    if (gameKind(o) !== 'airfield' || isEnemy(o) || !realAirfield(o)) continue;
    const g = gameXZ((o.sx + o.ex) / 2, (o.sy + o.ey) / 2), m = Math.hypot(g.x - player.x, g.z - player.z);
    if (!best || m < best.m) best = { x: g.x, z: g.z, m };
  }
  fuel.home = best; fuel.state = '';
  if (best && fuel.burn > 0) { best.s = best.m / v; best.need = fuel.burn * best.s; fuel.state = best.need > kg ? 'short' : best.need * 1.3 > kg ? 'low' : 'ok'; }
}
function fuelBox() {
  const on = S.show.fuel && lv.shown && player && performance.now() - flight.at < 3000 && fuel.kg > 0, box = $('fuel');
  let h = '';
  if (on) {
    const kg = m => tr('{0} kg', Math.round(m).toLocaleString(LANGS[S.lang][1])), b = fuel.home, col = { ok: '#7be08a', low: '#ffd166', short: '#ff6b61' }[fuel.state] || '#dfe5e8';
    h = `<b>${tr('Fuel')}</b> ${kg(fuel.kg)}` + (fuel.burn > 0 ? tr(' · {0} left · {1}', timeText(Math.min(5999, fuel.kg / fuel.burn)), fuel.kg / fuel.burn * flight.v > 999000 ? tr('{0} km', '999+') : kmText(fuel.kg / fuel.burn * flight.v)) : tr(' · measuring use…'));
    if (b) h += `<br><b>${tr('Home')}</b> ${kmText(b.m)}` + (fuel.state ? ` · <span style="color:${col}">${timeText(b.s)}${{ short: tr(' · NOT ENOUGH FUEL'), low: tr(' · TURN HOME') }[fuel.state] || ''}</span>` : '');
    else h += `<br><b>${tr('Home')}</b> ${tr('no friendly airfield on the map')}`;
  }
  if (box.hidden !== !h) box.hidden = !h;
  if (h && box.dataset.h !== h) box.innerHTML = box.dataset.h = h;
}
function drawHome(W, H, d) {                   // the way home, only when the fuel gets short
  if (!S.show.fuel || !S.show.homeLine || !player || !fuel.home || !(fuel.state === 'low' || fuel.state === 'short') || performance.now() - flight.at > 3000) return;
  const [px, py] = w2s(player.x, player.z), [x, y] = w2s(fuel.home.x, fuel.home.z), col = fuel.state === 'short' ? '#ff6b61' : '#ffd166';
  measureLine(px, py, x, y, col, tr('Home {0}', kmText(fuel.home.m)), W, H, d, { dash: [3, 7], alpha: 1, at: 0.7 });
}
// ---- threat heat map: where friendly aircraft were shot down by players in the last minutes
// The battle log says who shot down whom, but not where. The map shows friendly aircraft, but without names. So a friendly
// marker that disappears at the moment of a kill gives the place. Kills by AI units (no "name (vehicle)") do not count.
const heatLife = () => S.heatMin * 60;       // seconds a loss counts; a killer who dies himself often comes back, so his kills stay
const HEAT = { join: 15000, size: [0, 4000, 7000, 10000], before: 3, after: 5 };      // metres between deaths of one spot; radius for 1, 2, 3+ deaths; seconds a marker may vanish before or after the log entry
const heat = { words: null, last: 0, seen: new Set(), first: true, polls: 0, tracks: [], gone: [], kills: [], deaths: [], side: new Map(), cv: document.createElement('canvas'), tile: null, tileP: 0 };
const plain = t => String(t).normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff\t]/g, '').toLowerCase().replace(/["'«»“”„‟‘’「」『』]/g, '').replace(/\s+/g, ' ').trim();
function heatPlayer(t) {                       // "name (vehicle)" -> [name, vehicle]; null for an AI unit
  t = t.trim(); if (!t.endsWith(')') || heat.words.units.has(plain(t))) return null;
  let i = t.length - 1, n = 0; for (; i >= 0; i--) { if (t[i] === ')') n++; else if (t[i] === '(' && !--n) break; }
  const name = t.slice(0, i).trim(), plane = t.slice(i + 1, -1).replace(/^[^\p{L}\p{N}]+/u, '').trim();
  return i > 0 && name && plane ? [name, plane] : null;
}
function heatLine(msg) {                       // a line of the log -> { killer, victim }, each [name, vehicle] or null for an AI unit; null when nothing was shot down
  const t = msg.normalize('NFKC'), low = t.toLowerCase(); if (low.length !== t.length) return null;
  for (const v of heat.words.verbs) {
    const i = low.indexOf(' ' + v + ' '); if (i < 0) continue;
    const victim = heatPlayer(t.slice(i + v.length + 2)); return { killer: heatPlayer(t.slice(0, i)), victim };
  }
  return null;
}
function heatReset() { Object.assign(heat, { last: 0, tracks: [], gone: [], kills: [], deaths: [] }); heat.side.clear(); }
function heatTracks() {                        // called with every new list of map objects: follow the friendly aircraft, note where one vanishes
  const now = performance.now() / 1000;
  if (!S.sb.heat || !game.ok || !game.objs.length) { heat.tracks = []; return; }
  const seen = game.objs.filter(o => { const k = gameKind(o); return (k === 'me' || (k === 'air' && !isEnemy(o))) && hasPos(o); }).map(o => gameXZ(o.x, o.y));
  const pairs = [];
  heat.tracks.forEach((t, i) => seen.forEach((p, j) => { const dt = now - t.t, m = Math.hypot(t.x + t.vx * dt - p.x, t.z + t.vz * dt - p.z); if (m < 400 + 500 * dt) pairs.push([m, i, j]); }));
  const ti = new Set(), pj = new Set();
  for (const [, i, j] of pairs.sort((a, b) => a[0] - b[0])) {
    if (ti.has(i) || pj.has(j)) continue; ti.add(i); pj.add(j);
    const t = heat.tracks[i], p = seen[j], dt = now - t.t; if (dt > 0.05) { t.vx += ((p.x - t.x) / dt - t.vx) * 0.4; t.vz += ((p.z - t.z) / dt - t.vz) * 0.4; }
    Object.assign(t, { x: p.x, z: p.z, t: now });
  }
  const lost = heat.tracks.filter(t => now - t.t > 0.7);
  heat.tracks = heat.tracks.filter(t => now - t.t <= 0.7);
  seen.forEach((p, j) => { if (!pj.has(j)) heat.tracks.push({ x: p.x, z: p.z, vx: 0, vz: 0, t: now, born: now }); });
  if (lost.length <= 4) for (const t of lost) if (t.t - t.born > 2) heat.gone.push({ x: t.x, z: t.z, t: t.t });       // many at once: the list was cut off, nobody died
  heatMatch(now);
}
function heatMatch(now) {                      // pair log entries with vanished markers, the closest in time first
  const pairs = [], known = n => heat.side.get(n) || 0;                                      // > 0: has shot down friendlies, < 0: was a friendly that was shot down
  for (const k of heat.kills) for (const g of heat.gone) {
    const dt = g.t - k.t; if (dt < -HEAT.before || dt > HEAT.after) continue;
    if ((k.killer && known(k.killer[0]) < 0) || (k.victim && known(k.victim[0]) > 0)) continue;                        // that was one of ours shooting down one of theirs
    pairs.push([Math.abs(dt), k, g]);
  }
  for (const [, k, g] of pairs.sort((a, b) => a[0] - b[0])) {
    if (k.used || g.used) continue; k.used = g.used = true;
    if (!k.killer || !k.victim) continue;       // an AI unit did it or died: explains the marker, but is no threat by a player
    heat.deaths.push({ x: g.x, z: g.z, t: g.t, killer: k.killer[0], plane: k.killer[1] });
    heat.side.set(k.killer[0], known(k.killer[0]) + 1); heat.side.set(k.victim[0], known(k.victim[0]) - 1);
  }
  heat.kills = heat.kills.filter(k => !k.used && now - k.t < HEAT.after + 2);
  heat.gone = heat.gone.filter(g => !g.used && now - g.t < HEAT.before + 3);
  heat.deaths = heat.deaths.filter(q => now - q.t < heatLife());
  if (heat.deaths.length) lv.dirty = true;
}
// ---- automatic target management: a target your munition has come down on turns grey, and targets let go by themselves after a launch
// The battle log is no help: it leaves out kills that happen seconds apart. So the munitions of the tracker are used, and one is enough: a salvo of several
// is one press of the launch key in the game, so the tracker cannot know how many there were. That is a guess: one that missed or was shot down counts as well.
// Airfields take far more than one bomb and never turn grey.
const LET_GO = 20000;                          // ms after the launch
const hunt = { list: [], wrecks: [], past: [], free: [] };          // free: launches whose targets are still to be let go
function huntReset() { hunt.list.length = 0; hunt.wrecks.length = 0; hunt.past.length = 0; hunt.free.length = 0; advNote(); }
function countHits() {
  if (!M || !hunt.list.length) return;
  const now = performance.now();
  hunt.list = hunt.list.filter(({ shot, id, key }) => {
    if (shot.gone || shot.short || key !== M.map + M.variant) return false;
    if (now < shot.at + shot.end * 1000) return true;
    if (shot.wait || !S.adv) return false;     // still a ghost: nobody knows whether it was dropped at all
    if (typeof id === 'number') {
      if (siteOff(id) || M.sites[id][2] === S.myTeam) return false;
      off.set.add(offId(id)); offChanged();
    } else {
      if (shot.name === 'Airfield' || shot.name === tr('Airfield') || hunt.wrecks.some(w => w.map === M.map && sameSpot(w, shot))) return false;
      hunt.wrecks.push({ x: shot.x, z: shot.z, map: M.map });
    }
    hunt.past.push(shot.name); if (hunt.past.length > 5) hunt.past.shift(); advNote(); lv.dirty = true; return false;
  });
}
function huntShot(list) {                 // after a launch: remember what was attacked, and let the targets go a little later
  for (const [shot, id] of list) hunt.list.push({ shot, id, key: M.map + M.variant }); if (hunt.list.length > 80) hunt.list.splice(0, hunt.list.length - 80);
  for (const [shot, id] of list) hunt.free.push({ shot, id });
}
setInterval(() => {                            // counts what has come down, and lets targets go: each one LET_GO after a munition is really on its way to it.
  countHits(); if (!hunt.free.length) return;  // A target with only a ghost stays chosen: you may still be flying to its launch point.
  const now = performance.now(), ids = new Set();
  hunt.free = hunt.free.filter(({ shot, id }) => {
    if (shot.gone || (shot.wait && !shots.includes(shot))) return false;          // removed, or thrown away because you pressed again
    if (shot.wait || now < (shot.solid || shot.at) + LET_GO) return true;
    ids.add(id); return false;
  });
  for (const q of hunt.free) if (!q.shot.wait) ids.delete(q.id);                    // a newer one is on its way there: that one counts
  if (!ids.size || !S.letGo || !M) return;
  const names = new Set([...ids].filter(i => typeof i === 'number').map(i => M.sites[i] && M.sites[i][0]));
  lv.sites = lv.sites.filter(q => !(q.map === M.map && q.variant === M.variant && names.has(q.name)));
  for (let i = marks.length - 1; i >= 0; i--) if (ids.has(marks[i].id)) marks.splice(i, 1);
  siteNote(); lv.dirty = true;
}, 500);
function advNote() {
  $('kAdv').checked = S.adv; $('kLetGo').checked = S.letGo;
  $('advNote').textContent = S.adv ? [...hunt.past].reverse().map(name => tr('{0}: impact', nm(tr(name)))).join('\n') : '';
}
function wreckMark(x, y, d) {                  // a grey disc with a cross over a target you destroyed
  ctx.beginPath(); ctx.arc(x, y, 11 * d, 0, 7); ctx.fillStyle = '#5c6468'; ctx.fill(); ctx.lineWidth = 2 * d; ctx.strokeStyle = '#111518'; ctx.stroke();
  ctx.beginPath(); for (const k of [-1, 1]) { ctx.moveTo(x - 5 * d, y - 5 * k * d); ctx.lineTo(x + 5 * d, y + 5 * k * d); } ctx.lineWidth = 2.5 * d; ctx.strokeStyle = '#c9cfd1'; ctx.stroke();
}
async function pollKills() {
  try {
    if (HAS_SERVER && S.sb.heat && game.ok) {
      if (!heat.words) { const w = await getJSON('data/kills.json'); if (w) heat.words = { verbs: w.verbs, units: new Set(w.units) }; }
      const q = heat.words && await getJSON(`/wt/hudmsg?lastEvt=0&lastDmg=${heat.polls++ % 20 ? heat.last : 0}`);        // now and then the whole list, in case the numbering started again
      if (q && Array.isArray(q.damage)) {
        const now = performance.now() / 1000;
        for (const m of q.damage) {
          if (!m || typeof m.msg !== 'string') continue;
          const id = [m.id, m.time, m.msg].join('|'); if (heat.seen.has(id)) continue;
          heat.seen.add(id); if (Number.isFinite(m.id)) heat.last = m.id;
          if (heat.first) continue;             // from before the program was watching
          const k = heatLine(m.msg); if (!k) continue;
          heat.kills.push({ ...k, t: now - 0.5 });
        }
        heat.first = false; if (heat.seen.size > 6000) heat.seen = new Set([...heat.seen].slice(-3000));
      }
    } else if (!S.sb.heat) { heatReset(); heat.first = true; }
  } catch { /* try again */ }
  setTimeout(pollKills, 1000);
}
// The battle log names aircraft in the language of the game. Shown is the name in the language of the map, as the game itself writes it: "Su-35S" / "Су-35С".
// Western aircraft keep Latin letters in the Russian game too.
const jets = {};
async function loadJets() {                    // vehicle names; in English also back from Russian, in case the game itself runs in Russian
  const code = S.lang, tidy = q => q.normalize('NFKC'); if (jets[code]) return;
  const w = await getJSON(code === 'en' || code === 'ru' ? 'data/names_ru.json' : `data/lang/names_${code}.json`); if (!w) return;
  if (code !== 'en') jets[code] = new Map(Object.entries(w).map(([en, x]) => [tidy(en), x])); else jets.en = new Map(Object.entries(w).map(([en, ru]) => [tidy(ru), en]));
  lv.dirty = true;
}
const jet = n => (jets[S.lang] && jets[S.lang].get(n)) || n;
function heatSpots() {                         // deaths close to each other form one spot; newer ones pull its middle and strength
  const now = performance.now() / 1000, out = [];
  for (const d of [...heat.deaths].sort((a, b) => b.t - a.t)) {
    const w = Math.max(0.05, 1 - (now - d.t) / heatLife()); let s = out.filter(q => Math.hypot(q.x - d.x, q.z - d.z) < HEAT.join).sort((a, b) => Math.hypot(a.x - d.x, a.z - d.z) - Math.hypot(b.x - d.x, b.z - d.z))[0];
    if (!s) out.push(s = { x: d.x, z: d.z, w: 0, fresh: w, age: now - d.t, list: [] });
    s.x += (d.x - s.x) * w / (s.w + w); s.z += (d.z - s.z) * w / (s.w + w); s.w += w; s.list.push(d);
  }
  for (const s of out) {
    const n = Math.min(3, s.list.length); s.r = HEAT.size[n]; s.a = [0, 0.55, 0.75, 0.95][n] * (0.3 + 0.7 * s.fresh);
    const by = new Map(); for (const d of s.list) by.has(d.plane) ? by.get(d.plane).add(d.killer) : by.set(d.plane, new Set([d.killer]));
    s.planes = [...by].map(([p, who]) => who.size > 1 ? `${jet(p)} ×${who.size}` : jet(p));               // the latest kill first; ×: different players
  }
  return out;
}
let heatNow = [];
function fillTiles(x, tile, P, x0, y0, W, H) {  // stripes of width P over what is drawn already. They start at the corner x0, y0 of the map, so they stick to the ground while you pan
  const ox = ((x0 % P) + P) % P, oy = ((y0 % P) + P) % P;
  x.globalCompositeOperation = 'source-in'; x.translate(ox, oy); x.fillStyle = x.createPattern(tile, 'repeat'); x.fillRect(-ox, -oy, W, H);
}
function drawHeat(W, H, d) {                   // red stripes, leaning the other way than the green ones of the safe zone
  heatNow = S.sb.heat && !sim() && heat.deaths.length ? heatSpots() : []; if (!heatNow.length) return;
  const c = heat.cv; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const x = c.getContext('2d'), P = Math.round(22 * d); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H);
  for (const s of heatNow) {
    const [u, v] = w2s(s.x, s.z), R = Math.max(m2px(s.r), 14 * d), g = x.createRadialGradient(u, v, 0, u, v, R);
    for (const [q, a] of [[0, 1], [0.55, 0.85], [0.8, 0.4], [1, 0]]) g.addColorStop(q, `rgba(0,0,0,${a * s.a})`);
    x.fillStyle = g; x.beginPath(); x.arc(u, v, R, 0, 7); x.fill();
  }
  if (heat.tileP !== P) {
    const t = document.createElement('canvas'); t.width = t.height = P; const y = t.getContext('2d'); y.fillStyle = '#ff2a1f55'; y.fillRect(0, 0, P, P); y.fillStyle = '#ff2a1f';
    for (const o of [-P, 0, P]) { y.beginPath(); y.moveTo(o, 0); y.lineTo(o + P, P); y.lineTo(o + P * 1.5, P); y.lineTo(o + P * 0.5, 0); y.closePath(); y.fill(); }
    heat.tile = t; heat.tileP = P;
  }
  fillTiles(x, heat.tile, P, ...w2s(REF.minX, REF.maxZ), W, H);
  ctx.save(); ctx.globalAlpha = 0.7; ctx.drawImage(c, 0, 0); ctx.restore();
}
let boxes = [];
function placeBox(rows, u, v, q, W, H, d, spots = []) {        // rows: [text, colour]; beside (u, v) at distance q, where it covers no other text and as few sites as possible
  ctx.font = `700 ${12.5 * d}px Segoe UI, sans-serif`;
  const w = Math.max(...rows.map(t => ctx.measureText(t[0]).width)) + 12 * d, h = rows.length * 15 * d + 6 * d, e = 4 * d; let best = null;
  [[-w / 2, q + e], [-w / 2, -q - e - h], [q + e, -h / 2], [-q - e - w, -h / 2], [q * 0.7 + e, q * 0.7 + e], [-q * 0.7 - e - w, q * 0.7 + e], [q * 0.7 + e, -q * 0.7 - e - h], [-q * 0.7 - e - w, -q * 0.7 - e - h]].forEach(([a, b], i) => {
    const l = u + a, t = v + b, hit = m => m[0] < l + w && m[2] > l && m[1] < t + h && m[3] > t;
    const cost = i + (taken.some(hit) ? 100 : 0) + 5 * Math.min(30, taken.filter(hit).length) + 20 * spots.filter(hit).length + (l < 0 || t < 0 || l + w > W || t + h > H ? 1000 : 0);
    if (!best || cost < best.cost) best = { cost, l, t };
  });
  const l = Math.max(0, Math.min(W - w, best.l)), t = Math.max(0, Math.min(H - h, best.t));
  boxes.push({ l, t, w, h, rows }); taken.push([l, t, l + w, t + h]);
}
const siteBoxes = d => M.sites.filter(siteVisible).map(q => { const [x, y] = w2s(q[3], q[4]); return [x - 40 * d, y - 24 * d, x + 40 * d, y + 8 * d]; });
function placeSiteCues(W, H, d) {              // flight times to the chosen SAM sites
  boxes = [];
  if (!player || performance.now() - flight.at > 3000) return;
  const spots = S.show.lbl ? siteBoxes(d) : [];
  for (const i of targets()) {
    const cue = flight.sites.get(i), list = cue ? cueRows(cue) : [], first = zoneRows(i); if (!list.length && !first.length && !(cue && peakRow(cue).length)) continue;
    const [u, v] = w2s(...siteAt(i)); if (u < 0 || v < 0 || u > W || v > H) continue;
    placeBox([...first, ...list.map(([key, name, col]) => [`${nm(name)} ${cueText(cue[key])}`, col]), ...peakRow(cue)], u, v, siteRadius(i, d) + 8 * d, W, H, d, spots);
  }
}
function placeHeatText(W, H, d) {              // losses, and which aircraft scored them: the type only, at most two
  const spots = heatNow.length && S.show.lbl ? siteBoxes(d) : [];
  for (const s of [...heatNow].sort((a, b) => b.a - a.a)) {
    const [u, v] = w2s(s.x, s.z), R = Math.max(m2px(s.r), 14 * d), far = m2px(1000) < 3 * d, n = s.list.length;
    if (u + R < 0 || v + R < 0 || u - R > W || v - R > H) continue;
    const rows = [[far ? tr('{0} lost', n) : tr('{0} lost · last {1} ago', n, timeText(s.age)), '#ffffff']];
    if (S.sb.heatN) { const k = far ? 1 : 2, more = s.planes.length - k; s.planes.slice(0, k).forEach(p => rows.push([p, '#ff9a90'])); if (more > 0) rows.push([tr('+{0} more', more), '#ff9a90']); }
    placeBox(rows, u, v, Math.min(R, H * 0.3) * 0.8, W, H, d, spots);
  }
}
function drawBoxes(d) {
  for (const { l, t, w, h, rows } of boxes) {
    ctx.save(); ctx.shadowColor = '#0009'; ctx.shadowBlur = 9 * d; ctx.shadowOffsetX = 20000; ctx.fillStyle = '#000';      // only the blurred shadow lands on the map: edges that fade out
    ctx.beginPath(); ctx.roundRect(l - 20000, t, w, h, 6 * d); ctx.fill(); ctx.restore();
    rows.forEach(([txt, col], i) => label(txt, l + w / 2, t + (14 + i * 15) * d, 12.5 * d, col, 700, 'center'));
  }
}
async function pollFlight() {                  // height and speed from the game's own local data
  if (HAS_SERVER && game.ok && player && (timesOn() || S.show.fuel || S.show.track)) {
    const q = await getJSON('/wt/state'), h = q && +q['H, m'], v = q && +q['TAS, km/h'] / 3.6;
    if (q && q.valid !== false && Number.isFinite(h) && Number.isFinite(v) && v > 30) {
      Object.assign(flight, { at: performance.now(), h, v, vy: +q['Vy, m/s'] || 0 }); readAir(h, +q['IAS, km/h'], v * 3.6);
      const p = interest(), H = Math.max(0, h);
      const upTo = (b, far, m) => far.m >= m ? glideFly(b, H, v, flight.vy, m).s : null;          // seconds to a distance, or null when it is too far
      const goals = [...(p ? [{ p, old: flight.cue, cue: {} }] : []), ...targets().map(i => ({ i, p: aimAt(...siteAt(i)), old: flight.sites.get(i), cue: {} }))]; flight.ring = {};
      for (const g of goals) { g.base = ground(g.p.x, g.p.z); g.far = {}; }
      for (const b of GLIDE) {
        const key = SUB_OF[b.key]; flight.reach[b.key] = null; if (!S.sb[key] && !cueOn(key) && !bombOn(b)) continue;
        const far = glideFly(b, H, v, flight.vy);
        for (const g of goals) g.far[b.key] = g.base > 20 ? glideFly(b, H, v, flight.vy, 0, 0, null, g.base).m : far.m;         // a target on a hill is reached from less far away
        if (key !== 'r65' || S.sb[b.key]) (flight.ring[key] ||= []).push([b.name, upTo(b, far, RINGS.find(r => r[0] === key)[1] * 1000)]);          // the SDB ring stands for two bombs: only the ones you ticked
        if (!bombOn(b)) continue;
        flight.reach[b.key] = far.m > REACH_MAX ? { m: REACH_MAX, s: upTo(b, far, REACH_MAX) } : far;
        for (const g of goals) {                                 // with the turn towards a target off your nose
          const lim = Math.min(g.far[b.key], REACH_MAX), fly = g.p.m <= lim ? glideFly(b, H, v, flight.vy, g.p.m, g.p.off * Math.PI / 180, null, g.base) : null, hits = fly && fly.miss <= 500;
          g.cue[b.key] = launchCue(g.old, b.key, g.p, fly && !hits ? Math.max(0, g.p.m - fly.miss) : lim, hits ? fly.s : null, v);
        }
      }
      flight.ring.r90 = [['Kh-69', kh69Time(90000, v, H, KH69)], ['GB6A', kh69Time(90000, v, H, GB6A)]].filter((q, i) => cruisePick() < 0 || i === cruisePick());
      if (cruiseOn()) for (const g of goals) g.cue.r90 = launchCue(g.old, 'r90', g.p, KH69_REACH, [KH69, GB6A].map(w => kh69Fly(g.p.m, v, g.p.side * Math.PI / 180, null, { h: H, land: landFrom(player, g.p, g.p.m), w })), v);
      launchZones(goals.filter(g => g.i === undefined || !siteOff(g.i)).map(g => [g.i === undefined ? 'poi' : g.i, g.p, g.far]), v);
      flight.cue = p ? goals[0].cue : {}; flight.sites = new Map(goals.filter(g => g.i !== undefined).map(g => [g.i, g.cue])); flight.poi = p; readFuel(parseFloat(q['Mfuel, kg']), v);
      lv.dirty = true;
    }
  }
  flightNote(); fuelBox(); setTimeout(pollFlight, 500);
}
function flightNote() {
  const ok = performance.now() - flight.at < 3000;
  const t = !timesOn() ? '' : ok ? tr('Now: {0} m, {1} km/h. ', Math.round(flight.h / 10) * 10, Math.round(flight.v * 3.6 / 10) * 10) + (Math.abs(airWarm(flight.h)) >= 2 ? tr(air.k < 1 ? 'Air {0} °C warmer than standard. ' : 'Air {0} °C colder than standard. ', Math.round(Math.abs(airWarm(flight.h)))) : '') + GLIDE.filter(b => bombOn(b) && flight.reach[b.key]).map(b => tr('{0} ≈ {1} in {2}', b.name, kmText(flight.reach[b.key].m), timeText(flight.reach[b.key].s))).join(', ') : tr('Waiting for your height and speed from the game.');
  if ($('flightNote').textContent !== t) $('flightNote').textContent = t;
}
function drawReach(W, H, d) {                        // an arc ahead of you: a bomb thrown sideways or back gets less far
  if (!player || performance.now() - flight.at > 3000) return;
  const [x, y] = w2s(player.x, player.z), aim = Math.hypot(player.dx, player.dy) > 0 ? Math.atan2(player.dy, player.dx) : null, half = Math.PI / 4;
  GLIDE.forEach((b, i) => {
    const q = flight.reach[b.key], m = q ? q.m : 0; if (!bombOn(b) || !(m > 100)) return;
    const R = m2px(m), a0 = aim === null ? 0 : aim - half, a1 = aim === null ? 2 * Math.PI : aim + half;
    ctx.save(); ctx.setLineDash([12 * d, 5 * d]);
    for (const [c, w] of [['#0009', 5], [b.col, 2.5]]) { ctx.beginPath(); ctx.arc(x, y, R, a0, a1); ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.stroke(); }
    ctx.restore();
    ringLabel([`${b.name} ≈ ${kmText(m)} · ${timeText(q.s)}`], x, y, R, aim === null ? -Math.PI / 2 : aim + [0.22, -0.45, 0.45][i], W, H, d, b.col, 13, aim === null ? 0 : aim, aim === null ? Math.PI : half - 0.05);
  });
}
function drawInterest(d) {                     // your point of interest: the corners of a red square, with distance and times
  const p = interest(); if (!p) return;
  const [x, y] = w2s(p.x, p.z), R = 12 * d, c = 7 * d;
  ctx.save(); ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  for (const [col, w, e] of [['#000', 5, 1], ['#ff2a1f', 3, 0]]) {
    ctx.beginPath();
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.moveTo(x + i * (R - c - e * d), y + j * R); ctx.lineTo(x + i * R, y + j * R); ctx.lineTo(x + i * R, y + j * (R - c - e * d)); }
    ctx.strokeStyle = col; ctx.lineWidth = w * d; ctx.stroke();
  }
  ctx.restore();
  const rows = [[kmText(p.m), '#ffffff'], ...zoneRows('poi')]; zonePulse('poi', x, y, d);
  if (performance.now() - flight.at < 3000) {
    for (const [key, name, col] of cueRows()) {
      const q = flight.cue[key], age = (performance.now() - q.since) / 1000; rows.push([`${nm(name)} ${cueText(q)}`, col]);
      if (q.ok) pulse(age, x, y, d);           // just came into range
    }
    rows.push(...peakRow(flight.cue)); if (peakRow(flight.cue).length) peakMark(ctx, ...w2s(flight.cue.r90.peak.x, flight.cue.r90.peak.z), d);
  }
  rows.forEach(([t, col], i) => label(t, x + R + 7 * d, y + (i * 15 - 2) * d, 13 * d, col, 700, 'left'));
}
const kmText = m => tr('{0} km', m < 9950 ? (m / 1000).toFixed(1).replace('.', (1.5).toLocaleString(LANGS[S.lang][1])[1]) : Math.round(m / 1000));
const maxSpan = () => Math.max(mapSize() * 1.04, ...RINGS.filter(r => S.sb[r[0]] || cueOn(r[0])).map(r => r[1] * 2150));
const minSpan = () => mapSize() / 200;          // the deepest zoom seen in the game (199x)
// The text of a ring goes to the visible part of it that is closest to the middle of the window, so it follows the view,
// but not on top of another ring's text. home: where it sits when all parts are equally close; centre, wide: for an arc, its
// middle and how far it goes to either side. Angles as the canvas counts them: 0 = right, clockwise.
let taken = [];                                 // boxes in use in this picture: x0, y0, x1, y1
function ringLabel(rows, x, y, R, home, W, H, d, col, size = 13, centre = home, wide = Math.PI, ok = null) {
  ctx.font = `700 ${size * d}px Segoe UI, sans-serif`;
  const w = Math.max(...rows.map(t => ctx.measureText(t).width)) / 2 + 4 * d, step = 14 * d, up = (rows.length - 1) * step + size * d + 7 * d;
  const mid = Math.atan2(H / 2 - y, W / 2 - x), fine = 8 * d / R; let best = null;
  const turn = a => Math.atan2(Math.sin(a), Math.cos(a));
  const look = a => {
    const off = Math.abs(turn(a - home)); if (Math.abs(turn(a - centre)) > wide) return;
    const u = x + R * Math.cos(a), v = y + R * Math.sin(a);
    if (u < w + 6 * d || u > W - w - 6 * d || v < up + 6 * d || v > H - 12 * d || (ok && !ok(u, v))) return;
    let q = Math.hypot(u - W / 2, v - H / 2) + 12 * d * off;
    if (taken.some(b => u - w < b[2] && u + w > b[0] && v - up < b[3] && v > b[1])) q += 1e6;      // only if there is no free place
    if (!best || q < best.q) best = { u, v, q };
  };
  for (let i = 0; i < 180; i++) look(i * Math.PI / 90);
  look(home); for (let i = -150; i <= 150; i++) if (Math.abs(i * fine) < Math.PI) look(mid + i * fine);      // finer steps near the middle, for a ring much bigger than the window
  if (!best) return;
  taken.push([best.u - w, best.v - up, best.u + w, best.v]);
  rows.forEach((t, i) => label(t, best.u, best.v - 6 * d - (rows.length - 1 - i) * step, size * d, col, 700, 'center'));
}
function keepClear(W, H, d) {                   // the notes and buttons in the corners, you, and your point of interest
  taken = [[0, 0, 200 * d, 66 * d], [0, H - 55 * d, 205 * d, H], [W - 140 * d, H - 45 * d, W, H]];
  if (!$('fuel').hidden) taken.push([W - ($('fuel').offsetWidth + 16) * d, 0, W, ($('fuel').offsetHeight + 16) * d]);
  if (player) { const [x, y] = w2s(player.x, player.z); taken.push([x - 16 * d, y - 16 * d, x + 16 * d, y + 16 * d]); }
  for (const q of sightLines()) {              // the lines to the chosen targets
    const [x0, y0] = w2s(q.x, q.z), [x1, y1] = w2s(q.tx, q.tz), n = Math.min(200, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (14 * d)));
    for (let k = 1; k < n; k++) { const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n; if (x > 0 && y > 0 && x < W && y < H) taken.push([x - 7 * d, y - 7 * d, x + 7 * d, y + 7 * d]); }
  }
  const p = interest(); if (p) { const [x, y] = w2s(p.x, p.z), n = cueRows().length + zoneRows('poi').length + peakRow(flight.cue).length; taken.push([x - 16 * d, y - 16 * d, x + (n ? 250 : 75) * d, y + (n * 15 + 8) * d]); }
}
// The 90 km ring of the Kh-69 is left out while the yellow arcs of chosen targets are on the map. The green stripes do not hide it.
const zoneShown = () => firstSpaa().length > 0;
// With a target chosen, a ring gives way to two arcs towards it: the ring distance, and CUE_LEAD further out. The outer one stops at
// the target when it gets there, the inner one goes on until it meets it too. Then both turn to the next target further away; after the last one the ring is back.
const ARC_WIDE = 20 * Math.PI / 180;           // how far the arcs go to either side of the target
function nextTarget(R) {                       // the closest chosen target that is still outside this ring and not behind you
  if (!S.sb.cue || !player) return null;
  const p = interest(), all = [...(p ? [['poi', p]] : []), ...targets().filter(i => !siteOff(i)).map(i => [i, aimAt(...siteAt(i))])];
  return all.filter(([, q]) => q.m > R && q.off <= 90).sort((a, b) => a[1].m - b[1].m)[0] || null;
}
const ARC_FADE = 5 * Math.PI / 180;            // the last part at both ends of an arc, where it fades out
function fadeEnds(col, x, y, a, r, wide = ARC_WIDE) {           // the colour of an arc of radius r around x,y that points to angle a: see-through at its ends
  const w = r * Math.sin(wide), ux = -Math.sin(a) * w, uy = Math.cos(a) * w, k = (1 - Math.sin(wide - ARC_FADE) / Math.sin(wide)) / 2;
  const g = ctx.createLinearGradient(x - ux, y - uy, x + ux, y + uy), none = col.length === 5 ? col.slice(0, 4) + '0' : col.slice(0, 7) + '00';
  g.addColorStop(0, none); g.addColorStop(k, col); g.addColorStop(1 - k, col); g.addColorStop(1, none); return g;
}
function drawRangeRings(W, H, d) {
  if (!player) return;
  const arcs = new Map(RINGS.map(([key, km]) => [key, cueOn(key) ? nextTarget(km * 1000) : null]));      // the arcs of the cue do not need the ring itself
  const [x, y] = w2s(player.x, player.z), zone = zoneShown() && trackRing() !== 'r90', plain = key => S.sb[key] && !(key === 'r90' && zoneShown());      // plain: the full ring, for when there is nothing to aim at
  for (const [key, km, , col] of RINGS) {
    const r = m2px(km * 1000), aim = arcs.get(key); if (aim ? key === 'r90' && zone : !plain(key)) continue;
    if (aim) {
      const [id, q] = aim, z = cueZone.get(id + '|' + key), [tx, ty] = w2s(q.x, q.z), a = Math.atan2(ty - y, tx - x), held = q.m <= km * 1000 + CUE_LEAD, far = m2px(Math.min(q.m, km * 1000 + CUE_LEAD));
      const short = tooShort(z), go = short ? NO_REACH : held && z && z.in && z.ok ? '#5dff6e' : col;                               // green: launch now
      for (const [rr, ink, w, dash] of [[far, go, 2.5, held ? [] : [8, 5]], [r, short ? NO_REACH : col, 3, []]]) for (const [c, e] of [['#0009', w + 2.5], [ink, w]]) {
        ctx.beginPath(); ctx.arc(x, y, rr, a - ARC_WIDE, a + ARC_WIDE); ctx.setLineDash(dash.map(n => n * d)); ctx.strokeStyle = fadeEnds(c, x, y, a, rr); ctx.lineWidth = e * d; ctx.stroke(); ctx.setLineDash([]);
      }
      continue;
    }
    for (const [c, w] of [['#0009', 4], [col, 2]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.stroke(); }
  }
  for (const [key, km, name, col, at] of RINGS) {
    if (arcs.get(key) ? key === 'r90' && zone : !plain(key)) continue;
    const times = !targets().length && performance.now() - flight.at < 3000 && flight.ring[key] || [], say = t => t === null ? tr('out of reach now') : timeText(t);      // flight time to the ring; with targets chosen their own times count
    const rows = times.length && key !== 'r60' ? [`${nm(name)} ${tr('{0} km', km)}`, ...times.map(q => `${nm(q[0])}: ${say(q[1])}`)] : [nm(name), tr('{0} km', km) + (times.length ? ` · ${say(times[0][1])}` : '')]      /* two rows: "Kh-69 90 km" reads like one number */;
    const aim = arcs.get(key);
    if (aim) {                                 // beside the line to the target, the outer text on the other side
      const [tx, ty] = w2s(aim[1].x, aim[1].z), a = Math.atan2(ty - y, tx - x), R = km * 1000, ink = tooShort(cueZone.get(aim[0] + '|' + key)) ? NO_REACH : col;
      ringLabel(rows, x, y, m2px(R), a + ARC_WIDE * 0.6, W, H, d, ink, 12, a + ARC_WIDE * 0.5, ARC_WIDE * 0.5);
      if (aim[1].m > R + CUE_LEAD) ringLabel([tr('{0} km', km + CUE_LEAD / 1000)], x, y, m2px(R + CUE_LEAD), a - ARC_WIDE * 0.6, W, H, d, ink, 12, a - ARC_WIDE * 0.5, ARC_WIDE * 0.5);
    } else ringLabel(rows, x, y, m2px(km * 1000), (at - 90) * Math.PI / 180, W, H, d, col, 12);
  }
}
// A line from your aircraft, with a text in the middle of the part that is on screen.
// dash: flat dashes [length, gap]; alpha: how solid the line is; at: where along the visible part the text sits.
function measureLine(x0, y0, x1, y1, col, text, W, H, d, { dash = [], alpha = 1, at = 0.5, fade = false, ring = null, start = '' } = {}) {      // start: the colour it begins with; ring: [x, y, r], a circle the line runs into, drawn in one go with it
  const L = Math.hypot(x1 - x0, y1 - y0), gap = Math.min(13 * d, L * 0.3), soft = Math.min(60 * d, L * 0.5);      // fade: runs out softly and ends just before the target
  ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = 'butt';
  for (const [c, w] of [['#000a', 5], [col, 2.5]]) {
    ctx.setLineDash(dash.map(q => q * d)); let ink = c;
    if (start && c === col && L > 0) { ink = ctx.createLinearGradient(x0, y0, x1, y1); ink.addColorStop(0, start); ink.addColorStop(Math.min(0.3, 16 * d / L), start); ink.addColorStop(Math.min(0.7, 95 * d / L), col); }
    if (fade && L > 0) { ink = ctx.createLinearGradient(x0, y0, x1, y1); const clear = c.slice(0, 7).length === 7 ? c.slice(0, 7) + '00' : '#0000'; ink.addColorStop(0, c); ink.addColorStop(1 - (gap + soft) / L, c); ink.addColorStop(1 - gap / L, clear); ink.addColorStop(1, clear); }
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); if (ring) { ctx.moveTo(ring[0] + ring[2], ring[1]); ctx.arc(...ring, 0, 2 * Math.PI); ctx.closePath(); } ctx.strokeStyle = ink; ctx.lineWidth = w * d; ctx.stroke(); }
  ctx.restore();
  let a = 0, b = 1; const dx = x1 - x0, dy = y1 - y0, pad = 30 * d;
  for (const [p, q] of [[-dx, x0 - pad], [dx, W - pad - x0], [-dy, y0 - pad], [dy, H - pad - y0]]) {
    if (p === 0) { if (q < 0) return; } else if (p < 0) a = Math.max(a, q / p); else b = Math.min(b, q / p);
  }
  if (a < b) label(text, x0 + dx * (a + (b - a) * at), y0 + dy * (a + (b - a) * at) - 7 * d, 14 * d, col, 700, 'center');
}
const siteAt = i => { if (typeof i === 'string') { const q = marks.find(e => e.id === i); return q ? [q.x, q.z] : [0, 0]; } const g = siteSpread(S.era)[i], s = M.sites[i]; return g && g.v.length ? [g.cx, g.cz] : [s[3], s[4]]; };
function siteRadius(i, d) {                    // size of the site's marker on screen
  if (typeof i === 'string') return 9 * d;
  const g = siteSpread(S.era)[i];
  return S.show.veh && g.v.length && m2px(g.r) >= 18 * d ? m2px(g.r) + iconSize(g.gap, d) * 1.6 + 4 * d : 11 * SITE_SCALE * d;
}
// Other targets you can choose: whatever stands still and is drawn on the map (depots, strongholds, storages, their vehicles, SPAA, airfields).
// spots: where they were drawn last, so that a click can find them; marks: the chosen ones, named by a text ("m1") where SAM sites have a number.
let spots = [], markNo = 0;
const marks = [];
const spot = (x, y, wx, wz, name, r = 12) => { spots.push({ x, y, wx, wz, name, r }); };
const chosenMarks = () => marks.filter(q => q.map === M.map && q.variant === M.variant).map(q => q.id);
const targets = () => [...chosenSites(), ...chosenMarks()];
const chosenSites = () => lv.sites.filter(q => q.map === M.map && q.variant === M.variant).map(q => M.sites.findIndex(s => s[0] === q.name)).filter(i => i >= 0);      // in the order they were clicked
// The yellow arcs: SAFE_KM from the SPAA that counts, on your side of it, with a light on the outer, safe side. The SPAA itself gets a small ring.
const YELLOW_WIDE = 30 * Math.PI / 180;        // how far an arc goes to either side
function safeArcs(W, H, d) {
  const R = m2px(SAFE_KM * 1000), glow = Math.min(m2px(SAFE_FADE * mapSize()), 40 * d);
  for (const q of firstSpaa()) {
    const [x, y] = w2s(q.x, q.z), [u, v] = w2s(q.from.x, q.from.z), a = Math.atan2(v - y, u - x), arc = (r, col, w) => { ctx.beginPath(); ctx.arc(x, y, r, a - YELLOW_WIDE, a + YELLOW_WIDE); ctx.strokeStyle = fadeEnds(col, x, y, a, r, YELLOW_WIDE); ctx.lineWidth = w; ctx.stroke(); };
    for (let k = 1; k <= 12; k++) arc(R + glow * k / 24, '#ffe14d09', glow * k / 12);
    arc(R, '#000000aa', 5.5 * d); arc(R, '#ffe14dff', 3 * d);
    if (q.kind) mapSymbol('spaa', x, y, '#fa0C00', d);          // what the ring is about
    for (const [col, w] of [['#000a', 4], ['#ffe14d', 2]]) { ctx.beginPath(); ctx.arc(x, y, (q.kind ? 14 : 9) * d, 0, 7); ctx.strokeStyle = col; ctx.lineWidth = w * d; ctx.stroke(); }
    ringLabel([tr('{0} km', SAFE_KM)], x, y, R, a, W, H, d, '#ffe14d', 13, a, YELLOW_WIDE);
  }
}
const BEST_COL = '#5dff6e';
// The yellow lines: from the launch point each target belongs to, always; from you only with "Line of sight to chosen target"
function sightLines() {                        // -> [{ id, own, x, z, tx, tz }]; own: it starts at you
  const list = launchPoints();
  return targets().map(id => {
    const g = list.find(q => q.ids.includes(id)), at = g && g.p && g.p.m ? g.p : S.sb.line ? player || (g && launcher()) : null, [tx, tz] = siteAt(id);
    return at && { id, own: at === player, x: at.x, z: at.z, tx, tz };
  }).filter(Boolean);
}
function drawSight(W, H, d) {
  const ways = sightLines().map(q => ({ from: w2s(q.x, q.z), to: w2s(q.tx, q.tz), m: Math.hypot(q.tx - q.x, q.tz - q.z), R: siteRadius(q.id, d) + 5 * d, own: q.own }));
  const texts = [...ways.map(q => q.to), ...ways.map(q => q.from)];
  for (const { from: [x0, y0], to: [x1, y1], m, R, own } of ways.sort((a, b) => b.m - a.m)) {          // the shortest one on top
    const L = Math.hypot(x1 - x0, y1 - y0), b = 1 - R / L; if (b <= 0) continue;                 // up to the circle; the diamond is drawn over the start
    const at = [0.62, 0.78, 0.46, 0.9, 0.32].find(q => texts.every(([u, v]) => Math.abs(u - x0 - (x1 - x0) * q) > 62 * d || Math.abs(v - y0 - (y1 - y0) * q) > 18 * d)) || 0.62; texts.push([x0 + (x1 - x0) * at, y0 + (y1 - y0) * at]);      // the texts keep clear of each other
    measureLine(x0, y0, x0 + (x1 - x0) * b, y0 + (y1 - y0) * b, '#ffe14d', kmText(m), W, H, d, { at, start: own ? '' : BEST_COL });
  }
}
function drawBest(W, H, d) {
  const list = launchPoints(), many = list.reduce((n, q) => n + q.ids.length, 0) > 1;
  const title = ids => { if (!many) return ''; const n = new Map(); for (const i of ids) n.set(siteName(i), (n.get(siteName(i)) || 0) + 1); return ` (${[...n].map(([t, k]) => k > 1 ? `${t} ×${k}` : t).join(', ')})`; };
  let row = 0; const box = q => { const [x, y] = w2s(q.x, q.z); return [x - 13 * d, y - 13 * d, x + 13 * d, y + 13 * d]; }, taken = list.filter(q => q.p && q.p.m).map(q => box(q.p)); if (list.length) taken.push(box(list[0].me));
  for (const { ids, p } of list) {
    const me = launcher(); if (!me) return; const [u, v] = w2s(me.x, me.z);
    if (!p || !p.m) {                          // nothing to fly to: said below your aircraft
      const y = v + (24 + 15 * row++) * d; taken.push([u - 90 * d, y - 13 * d, u + 90 * d, y + 5 * d]); label(tr(p ? 'Launch possible from here' : 'No launch point on this map') + title(ids), u, y, 13 * d, p ? '#5dff6e' : NO_REACH, 700, 'center'); continue;
    }
    const [x, y] = w2s(p.x, p.z), m = Math.hypot(p.x - me.x, p.z - me.z), a = Math.atan2(y - v, x - u), gap = 15 * d, time = !lv.off && performance.now() - flight.at < 3000 && flight.v > 30 ? ' · ' + timeText(m / flight.v) : '';
    if (Math.hypot(x - u, y - v) > 3 * gap) for (const [c, w] of [['#000a', 5], [BEST_COL, 2.5]]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(u + gap * Math.cos(a), v + gap * Math.sin(a)); ctx.setLineDash([4 * d, 7 * d]); ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.stroke(); ctx.setLineDash([]); }
    for (const [c, w] of [['#000c', 5.5], [BEST_COL, 2.5]]) {                       // a diamond with a dot, filled, so that the lines end at its edge
      diamond(ctx, x, y, 11 * d); ctx.lineJoin = 'round'; if (c !== BEST_COL) { ctx.fillStyle = '#10241a'; ctx.fill(); } ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, 3 * d, 0, 7); ctx.fillStyle = BEST_COL; ctx.fill();
    const rows = [tr('Launch point') + title(ids), `${kmText(m)} · ${Math.round(bearing(me.x, me.z, p.x, p.z)) % 360}°${time}`]; ctx.font = `700 ${13 * d}px Segoe UI, sans-serif`;
    const w = Math.max(...rows.map(t => ctx.measureText(t).width)), clear = (X, Y) => X - w / 2 > 0 && X + w / 2 < W && Y - 14 * d > 0 && Y + 20 * d < H && taken.every(([a, b, c, e]) => X + w / 2 < a || X - w / 2 > c || Y + 20 * d < b || Y - 14 * d > e);
    const places = [[x, y + 27 * d], [x, y - 34 * d], [x + w / 2 + 17 * d, y - 3 * d], [x - w / 2 - 17 * d, y - 3 * d]], [X, Y] = places.find(q => clear(...q)) || [Math.max(w / 2 + 4 * d, Math.min(W - w / 2 - 4 * d, x)), y > H - 60 * d ? y - 34 * d : y + 27 * d];          // below, above, right or left of it: where nothing else of this kind is
    taken.push([X - w / 2, Y - 14 * d, X + w / 2, Y + 20 * d]); rows.forEach((t, i) => label(t, X, Y + 16 * i * d, 13 * d, BEST_COL, 700, 'center'));
  }
}
// ---------- distance measurement ----------
// The tool behind the button at the bottom left: a click sets a point, a click on a point removes it, dragging a point moves it. The line stays when the tool is switched off.
const ruler = { on: false, map: '', P: [], at: null };                     // P: [x, z] in metres; at: the pointer, in canvas pixels
const rulerPoint = (px, py) => [lv.vx + (px - cv.width / 2) * lv.mpp, lv.vz - (py - cv.height / 2) * lv.mpp];
function rulerAt(px, py) {                     // the number of the point under the pointer, or -1
  let best = -1, bd = 13 * (devicePixelRatio || 1);
  if (M && ruler.map === M.map) ruler.P.forEach(([x, z], i) => { const m = Math.hypot(px - cv.width / 2 - (x - lv.vx) / lv.mpp, py - cv.height / 2 + (z - lv.vz) / lv.mpp); if (m <= bd) { bd = m; best = i; } });
  return best;
}
function rulerShow() { $('bRuler').setAttribute('aria-pressed', ruler.on); $('bRulerX').hidden = !ruler.P.length || !M || ruler.map !== M.map; lv.dirty = true; }
function rulerClick(px, py) {
  if (ruler.map !== M.map) { ruler.P = []; ruler.map = M.map; }
  const i = rulerAt(px, py); if (i >= 0) ruler.P.splice(i, 1); else ruler.P.push(rulerPoint(px, py)); rulerShow();
}
const rulerText = m => tr('{0} km', (m / 1000).toLocaleString(LANGS[S.lang][1], m < 995 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
function drawRuler(W, H, d) {
  const P = ruler.map === M.map ? ruler.P : []; if (!P.length) { if (!$('bRulerX').hidden) rulerShow(); return; }
  const long = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), next = ruler.on && ruler.at && !lv.drag && rulerAt(...ruler.at) < 0 ? rulerPoint(...ruler.at) : null, Q = P.map(q => w2s(...q)), all = P.slice(1).reduce((t, q, i) => t + long(P[i], q), 0);
  ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
  const line = (L, dash) => { for (const [col, w] of [['#000c', 5.5], ['#ffffff', 2.4]]) { ctx.beginPath(); L.forEach((q, i) => i ? ctx.lineTo(...q) : ctx.moveTo(...q)); ctx.setLineDash(dash.map(v => v * d)); ctx.strokeStyle = col; ctx.lineWidth = w * d; ctx.stroke(); } ctx.setLineDash([]); };
  if (Q.length > 1) line(Q, []); if (next) line([Q[Q.length - 1], w2s(...next)], [7, 8]);
  const leg = (a, b) => { const A = w2s(...a), B = w2s(...b), steep = Math.abs(B[1] - A[1]) > 0.3 * Math.abs(B[0] - A[0]), up = (B[1] - A[1]) * (B[0] - A[0]) < 0; if (Math.hypot(B[0] - A[0], B[1] - A[1]) > 70 * d) label(`${rulerText(long(a, b))} · ${String(Math.round(bearing(...a, ...b)) % 360).padStart(3, '0')}°`, (A[0] + B[0]) / 2 + (steep ? 9 * d : 0), (A[1] + B[1]) / 2 + (steep ? up ? 16 * d : -5 * d : -9 * d), 13 * d, '#ffffff', 700, steep ? 'left' : 'center'); };
  P.forEach((q, i) => { if (i) leg(P[i - 1], q); }); if (next) leg(P[P.length - 1], next);
  for (const [x, y] of Q) { ctx.beginPath(); ctx.arc(x, y, 5 * d, 0, 7); ctx.fillStyle = '#e8c547'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2 * d; ctx.stroke(); }
  if (P.length + (next ? 1 : 0) > 2) { const [x, y] = next ? w2s(...next) : Q[Q.length - 1]; label(tr('Total: {0}', rulerText(all + (next ? long(P[P.length - 1], next) : 0))), x, y + 24 * d, 14 * d, '#ffe08a', 700, 'center'); }
  ctx.restore();
}
function drawMeasures(W, H, d) {
  const near = S.sb.near && player ? nearestAir(S.nearN) : [], chosen = targets();
  safeArcs(W, H, d); drawSight(W, H, d); drawBest(W, H, d);
  for (const c of chosen) {                    // a circle around each chosen target
    const [x, y] = w2s(...siteAt(c)), R = siteRadius(c, d) + 5 * d;
    for (const [col, w] of [['#000a', 5], ['#ffe14d', 2.5]]) { ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.strokeStyle = col; ctx.lineWidth = w * d; ctx.stroke(); }
  }
  for (const w of hunt.wrecks) if (w.map === M.map) wreckMark(...w2s(w.x, w.z), d);
  if (performance.now() - flight.at < 3000) for (const c of chosen) { const q = flight.sites.get(c); if (q && peakRow(q).length) peakMark(ctx, ...w2s(q.r90.peak.x, q.r90.peak.z), d); }
  for (const c of chosen) zonePulse(c, ...w2s(...siteAt(c)), d);
  for (const t of nameLater) label(...t);
  for (let i = near.length - 1; i >= 0; i--) {                                // the closest one on top
    const t = near[i], [px, py] = w2s(player.x, player.z), [x, y] = w2s(t.x, t.z);
    measureLine(px, py, x, y, NEAR_COL[S.nearCol], `${kmText(t.m)} · ${Math.round(bearing(player.x, player.z, t.x, t.z)) % 360}°`, W, H, d,
      { fade: true, dash: NEAR_DASH[i], alpha: t.away ? 0.45 : 1, at: [0.5, 0.64, 0.38, 0.76][i] });
  }
  const named = new Set(sightLines().filter(q => q.own).map(q => q.id));        // these have their distance from you on the line
  if (S.sb.dist && player) M.sites.forEach((s, i) => {
    if (s[1] === 'ews' || !siteVisible(s) || siteOff(i) || named.has(i)) return;
    const [sx, sz] = siteAt(i), [x, y] = w2s(sx, sz);
    label(kmText(Math.hypot(sx - player.x, sz - player.z)), x, y + siteRadius(i, d) + 14 * d, 12 * d, '#ffe9a8', 600, 'center');
  });
}
const NEAR_DASH = [[], [14, 6], [10, 13], [6, 20]];                          // 1st solid, then ever sparser dashes
function nearestAir(count) {                   // the closest enemy aircraft the game currently shows, nearest first
  const out = [];
  for (const o of game.objs) {
    if (gameKind(o) !== 'air' || !isEnemy(o) || !hasPos(o)) continue;
    const g = gameXZ(o.x, o.y), ex = g.x - player.x, ez = g.z - player.z, m = Math.hypot(ex, ez);
    // flying away: its nose points away from you (the game's dy runs down the map); side-on does not count
    const n = Math.hypot(o.dx, o.dy) * m, away = n > 0 && (ex * o.dx - ez * o.dy) / n > 0.1;
    out.push({ x: g.x, z: g.z, m, away });
  }
  return out.sort((a, b) => a.m - b.m).slice(0, count);
}
function drawAuras(d) {                        // a soft light behind the nearest targets
  if (!S.sb.near || !player) return;
  for (const t of nearestAir(S.nearN)) {
    const [x, y] = w2s(t.x, t.z), R = 26 * d, col = NEAR_COL[S.nearCol], g = ctx.createRadialGradient(x, y, 0, x, y, R);
    for (const [q, a] of [[0, 0.85], [0.35, 0.6], [0.7, 0.18], [1, 0]]) g.addColorStop(q, col + Math.round(a * 255).toString(16).padStart(2, '0'));
    ctx.fillStyle = g; ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
  }
}
function pickSite(px, py) {                    // site under the pointer or -1
  const d = devicePixelRatio || 1; let best = -1, bd = 1e9;
  liveView(() => M.sites.forEach((s, i) => { if (!siteVisible(s)) return; const [x, y] = w2s(...siteAt(i)), q = Math.hypot(px - x, py - y); if (q < Math.max(16 * d, siteRadius(i, d)) && q < bd) { bd = q; best = i; } }));
  return best;
}
function pickTarget(px, py) {                  // what a click would choose: { site } or { spot } or { mark }, or null
  const d = devicePixelRatio || 1; let best = null, bd = 1e9;
  const near = (q, r, hit) => { if (q < r && q < bd) { bd = q; best = hit; } };
  liveView(() => { for (const id of chosenMarks()) { const [x, y] = w2s(...siteAt(id)); near(Math.hypot(px - x, py - y), 14 * d, { mark: id }); } });
  if (best) return best;
  for (const q of spots) near(Math.hypot(px - q.x, py - q.y), q.r * d, { spot: q });
  const i = pickSite(px, py); if (i >= 0 && best) liveView(() => { const [x, y] = w2s(...siteAt(i)); if (Math.hypot(px - x, py - y) <= bd) best = null; });
  return best || (i >= 0 ? { site: i } : null);
}
function chooseTarget(t) {                     // click to choose, click again to let it go
  if (!t) return;
  if (t.site !== undefined) { chooseSite(t.site); return; }
  if (t.mark) marks.splice(marks.findIndex(q => q.id === t.mark), 1);
  else marks.push({ id: 'm' + ++markNo, x: t.spot.wx, z: t.spot.wz, name: t.spot.name, map: M.map, variant: M.variant, t: performance.now() });      // t: when you chose it
  siteNote(); lv.dirty = true;
}
function liveView(fn) { if (!lv.T) return; const t = T, v = view; T = lv.T; view = lv.view; try { fn(); } finally { T = t; view = v; } }
function arrow(x, y, r, dx, dy) {              // points along dx,dy (screen directions), or up when unknown
  const n = Math.hypot(dx, dy); const a = n > 0 ? dx / n : 0, b = n > 0 ? dy / n : -1;
  ctx.beginPath(); ctx.moveTo(x + a * r * 1.3, y + b * r * 1.3); ctx.lineTo(x - a * r - b * r * 0.8, y - b * r + a * r * 0.8);
  ctx.lineTo(x - a * r * 0.5, y - b * r * 0.5); ctx.lineTo(x - a * r + b * r * 0.8, y - b * r - a * r * 0.8); ctx.closePath();
}
function drawScale(W, H, d) {
  const want = lv.mpp * W / 6, p = 10 ** Math.floor(Math.log10(want)), m = [5, 2, 1].map(q => q * p).find(q => q <= want) || p, w = m / lv.mpp, x = W - w - 20 * d, y = H - 20 * d;
  for (const [c, l] of [['#000b', 5], ['#fff', 2]]) { ctx.beginPath(); ctx.moveTo(x, y - 5 * d); ctx.lineTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y - 5 * d); ctx.strokeStyle = c; ctx.lineWidth = l * d; ctx.stroke(); }
  label(m >= 1000 ? tr('{0} km', m / 1000) : tr('{0} m', m), x + w / 2, y - 9 * d, 12 * d, '#fff', 600, 'center');
}
// The wheel sets where the zoom should go (about 1.2x a notch); the map glides there over a few frames.
let zoomGoal = null;                           // { span, px, py, at }
function liveZoom(f, px, py) {                 // px,py = canvas position that stays put (when not following)
  if (focus.on) { focus.span = Math.max(minSpan(), Math.min(maxSpan(), focus.span * f)); focus.since = performance.now(); glideFrom(180); return; }      // stays on the marker, and the time starts again
  const from = zoomGoal ? zoomGoal.span : Math.min(S.liveSpan, maxSpan());
  zoomGoal = { span: Math.max(minSpan(), Math.min(maxSpan(), from * f)), px, py, at: zoomGoal ? zoomGoal.at : performance.now() };
  lv.dirty = true;
}
function zoomStep(now) {
  const z = zoomGoal, old = Math.min(S.liveSpan, maxSpan()), left = Math.log(z.span / old), done = Math.abs(left) < 0.003;
  const span = done ? z.span : old * Math.exp(left * (1 - Math.exp(-Math.min(60, now - z.at) / 90))), g = span / old;
  z.at = now;
  if (!S.liveFollow) { const ox = (z.px - cv.width / 2) * lv.mpp, oz = -(z.py - cv.height / 2) * lv.mpp; lv.cx += ox * (1 - g); lv.cz += oz * (1 - g); }
  S.liveSpan = span; if (done) { zoomGoal = null; save(); }
  liveButtons();
}
function chooseSite(i) {                       // click sites to measure to them, click one again to let it go
  if (i < 0) return;
  const name = M.sites[i][0], same = q => q.name === name && q.map === M.map && q.variant === M.variant;
  lv.sites = lv.sites.some(same) ? lv.sites.filter(q => !same(q)) : [...lv.sites, { name, map: M.map, variant: M.variant, t: performance.now() }]; siteNote(); lv.dirty = true;
}
function siteNote() {
  if (sim()) loadShow();
  const c = M ? targets() : [];
  $('siteNote').textContent = !c.length ? tr('Click a SAM site or another standing enemy target on the map to choose it, as many as you like.') : tr('Chosen: {0}. Click a target again to clear it.', c.map(siteName).join(', ')); $('bSites').hidden = c.length < 2;
  const n = offList().length;
  $('offNote').textContent = n ? tr(n > 1 ? '{0} SAM sites disabled.' : '{0} SAM site disabled.', n) : tr('Right-click a SAM site on the map to disable it, for example when it is destroyed.'); $('bOff').hidden = !n;
}
const cvPos = e => { const b = cv.getBoundingClientRect(), d = devicePixelRatio || 1; return [(e.clientX - b.left) * d, (e.clientY - b.top) * d]; };
cv.addEventListener('wheel', e => { if (!lv.shown) return; e.preventDefault(); liveZoom(Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * (e.deltaMode ? 33 : 1) / 550))), ...cvPos(e)); }, { passive: false });
cv.addEventListener('contextmenu', e => {        // right click: disable a site, bring it or another grey target back, or remove a ship that is out of sight
  if (!lv.shown) return;
  e.preventDefault(); const at = cvPos(e), i = pickSite(...at);
  if (ruler.on) { if (rulerAt(...at) >= 0) rulerClick(...at); return; }
  const hit = q => { const [x, y] = w2s(q.x, q.z); return Math.hypot(at[0] - x, at[1] - y) < 13 * (devicePixelRatio || 1); };
  let w = -1; liveView(() => { w = hunt.wrecks.findIndex(q => { return q.map === M.map && hit(q); }); });
  if (w >= 0) { hunt.wrecks.splice(w, 1); lv.dirty = true; return; }
  let ship = null; if (unitOn('enemy', 'ship')) liveView(() => { ship = lostShips().find(hit); });
  if (ship) { seenShips.list.splice(seenShips.list.indexOf(ship), 1); lv.dirty = true; return; }
  if (i < 0) return;
  const k = offId(i); if (!off.set.delete(k)) off.set.add(k); offChanged();
});
$('cGrid').oninput = e => { S.gridCol = e.target.value; save(); lv.dirty = true; };
$('rGridA').oninput = e => { S.gridA = +e.target.value; $('vGridA').textContent = S.gridA + '%'; save(); lv.dirty = true; };
$('rGrid').oninput = e => { S.gridW = +e.target.value; $('vGrid').textContent = S.gridW + ' px'; save(); lv.dirty = true; };
$('rHeat').oninput = e => { S.heatMin = +e.target.value; $('vHeat').textContent = tr('{0} min', S.heatMin); save(); lv.dirty = true; };
$('rFocus').oninput = e => { S.focusSec = +e.target.value; $('vFocus').textContent = tr('{0} s', S.focusSec); save(); };
function foldSide() { document.body.classList.toggle('wide', S.wide); const t = tr(S.wide ? 'Show the side panel' : 'Hide the side panel'); $('bSide').textContent = S.wide ? '‹' : '›'; $('bSide').title = t; $('bSide').setAttribute('aria-label', t); $('bSide').setAttribute('aria-expanded', !S.wide); lv.dirty = true; }
$('bSide').onclick = () => { S.wide = !S.wide; save(); foldSide(); dispatchEvent(new Event('resize')); };
$('kAdv').onchange = e => { S.adv = e.target.checked; save(); advNote(); };
$('kLetGo').onchange = e => { S.letGo = e.target.checked; save(); };
function closeHello() {                   // shown once, at the very first start
  if ($('hello').hidden) return;
  $('hello').hidden = true; S.hello = true; save(); advNote();
}
$('helloForm').onsubmit = e => { e.preventDefault(); closeHello(); }; $('bHelloX').onclick = () => closeHello();
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('hello').hidden) closeHello(); });
$('selMun').onchange = e => setMun(e.target.value); for (const b of document.querySelectorAll('#munBar button')) b.onclick = () => { setMun(S.mun === b.dataset.mun ? '' : b.dataset.mun); b.blur(); };          // a click on the chosen one lets go of it
$('bKey').onclick = () => { if (performance.now() - (track.eat || -1e9) < 400) return; track.wait = !track.wait; trackNote(); $('bKey').blur(); };
$('bShots').onclick = () => { for (const q of shots) q.gone = true; shots.length = 0; track.note = ''; trackNote(); };
addEventListener('keydown', keyDown, true); addEventListener('mousedown', mouseDown, true);
for (const t of ['mouseup', 'auxclick', 'contextmenu']) addEventListener(t, e => { if (performance.now() - (track.eat || -1e9) < 600 && e.button !== 0) { e.preventDefault(); e.stopPropagation(); } }, true);
const tryCycle = k => beep('cycle-' + k, cycleVoice(k));
for (const e of document.querySelectorAll('[data-try]')) e.onclick = () => tryCycle(e.dataset.try);
for (const e of document.querySelectorAll('[data-voice]')) e.onchange = () => { S.sim.voice[e.dataset.voice] = e.value; save(); tryCycle(e.dataset.voice); };
$('bBeep').onclick = $('rLoud').onchange = () => beep(); $('rLoud2').onchange = () => tryCycle(S.sim.sayEnd ? 'end' : 'minute');       // hear it when you let go
$('rLoud').oninput = $('rLoud2').oninput = e => { S.loud = +e.target.value; $('vLoud').textContent = $('vLoud2').textContent = S.loud + '%'; if (beep.gain) beep.gain.gain.value = loudness(); save(); };
 $('selBeep').onchange = e => { S.beep = e.target.value; save(); syncButtons(); beep(); }; addEventListener('pointerdown', () => setTimeout(soundNote, 50)); addEventListener('keydown', () => setTimeout(soundNote, 50));
$('bSites').onclick = () => { lv.sites = []; marks.length = 0; siteNote(); lv.dirty = true; };
$('bOff').onclick = () => { off.set.clear(); offChanged(); };
cv.addEventListener('pointerdown', e => { if (lv.shown && e.button === 0) { const [x, y] = cvPos(e); lv.drag = { x, y, cx: lv.vx, cz: lv.vz, on: false, pt: ruler.on ? rulerAt(x, y) : -1 }; cv.setPointerCapture(e.pointerId); } });
cv.addEventListener('pointermove', e => {
  if (!lv.shown) return;
  if (ruler.on) { ruler.at = cvPos(e); lv.dirty = true; if (!lv.drag) { cv.style.cursor = rulerAt(...ruler.at) >= 0 ? 'pointer' : 'crosshair'; return; } }
  if (!lv.drag) { cv.style.cursor = pickTarget(...cvPos(e)) ? 'pointer' : 'grab'; return; }
  const [x, y] = cvPos(e), g = lv.drag;
  if (!g.on && Math.hypot(x - g.x, y - g.y) < 5) return;
  if (g.pt >= 0) { g.on = true; cv.style.cursor = 'grabbing'; if (ruler.P[g.pt]) ruler.P[g.pt] = rulerPoint(x, y); return; }
  if (!g.on) { g.on = true; zoomGoal = null; focus.glide = null; if (focus.on) { lv.back = S.liveSpan; letGo(); } S.liveSpan = lv.mpp * Math.min(cv.width, cv.height); S.liveFollow = false; cv.style.cursor = 'grabbing'; }
  const m = mapSize() / 2; lv.cx = Math.max(-m, Math.min(m, g.cx - (x - g.x) * lv.mpp)); lv.cz = Math.max(-m, Math.min(m, g.cz + (y - g.y) * lv.mpp)); liveButtons();
});
const endDrag = e => { if (lv.drag) { if (lv.drag.on) save(); else if (e.type === 'pointerup' && lv.shown && ruler.on) rulerClick(lv.drag.x, lv.drag.y); else if (e.type === 'pointerup' && lv.shown) chooseTarget(pickTarget(lv.drag.x, lv.drag.y)); lv.drag = null; lv.dirty = true; if (lv.shown) cv.style.cursor = ruler.on ? 'crosshair' : 'grab'; } };
cv.addEventListener('pointerleave', () => { if (ruler.at) { ruler.at = null; lv.dirty = true; } });
const rulerOn = on => { ruler.on = on; ruler.at = null; cv.style.cursor = on ? 'crosshair' : 'grab'; rulerShow(); };
$('bRuler').onclick = () => { rulerOn(!ruler.on); $('bRuler').blur(); }; $('bRulerX').onclick = () => { ruler.P = []; rulerShow(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && ruler.on) rulerOn(false); });
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);

async function detectMap() {
  if (!HAS_SERVER) return setNote('Map detection needs the local server (serve.py).');
  try {
    const img = await loadImg('/wt/map.img?t=' + Date.now()), info = await getJSON('/wt/map_info.json'), best = await identify(img, info) || await identifySim(info, img);
    if (!best) return setNote('The game is not showing a map that Norm Mapa knows right now.');
    liveBest = liveMapId = best.id; await useMap(best);
    setNote("Detected {0} from the game's map.", best.label);
  } catch (e) { setNote('Could not read the map from the game: is a match running? ({0})', e.message); }
}

// ---------- wiring ----------
collectTexts();
// the language menu, in the side panel and in the welcome window: a button with the flag, and a list below it
for (const box of document.querySelectorAll('.langs')) {
  const btn = box.querySelector('button'), list = box.querySelector('ul');
  list.innerHTML = Object.keys(LANGS).map(c => `<li role="option" tabindex="-1" data-lang="${c}" lang="${HTML_LANG[c] || c}">${flagPic(c)}<span>${LANGS[c][0]}</span></li>`).join('');
  const show = (open, back) => { list.hidden = !open; btn.setAttribute('aria-expanded', open); if (open) list.querySelector(`[data-lang=${S.lang}]`).focus(); else if (back) btn.focus(); };
  btn.onclick = () => show(list.hidden);
  list.onclick = e => { const b = e.target.closest('[data-lang]'); if (b) { show(false, true); chooseLang(b.dataset.lang); } };
  box.onkeydown = e => {
    const all = [...list.children], i = all.indexOf(document.activeElement);
    if (e.key === 'Escape' && !list.hidden) { show(false, true); e.stopPropagation(); }
    else if ((e.key === 'Enter' || e.key === ' ') && i >= 0) { e.preventDefault(); all[i].click(); }
    else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) { e.preventDefault(); if (list.hidden) show(true); else all[e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus(); }
  };
  addEventListener('pointerdown', e => { if (!list.hidden && !box.contains(e.target)) show(false); });
}
$('plane').oninput = () => { $('planeFlag').hidden = true; if (!load.D) loadData().then(() => planeList(true)); planeList(true); };
$('plane').onfocus = e => { loadData(); e.target.select(); };
$('plane').onblur = () => { planeList(false); planeShow(); };
$('plane').onkeydown = e => {
  const n = load.list.length;
  if (e.key === 'Escape') planeList(false);
  else if (e.key === 'Enter' && n) { e.preventDefault(); planePick(load.list[Math.max(0, load.at)]); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
    e.preventDefault(); load.at = (load.at + (e.key === 'ArrowDown' ? 1 : load.at < 0 ? 0 : -1) + n) % n;
    [...$('planeList').children].forEach((li, i) => { li.setAttribute('aria-selected', i === load.at); if (i === load.at) { li.scrollIntoView({ block: 'nearest' }); e.target.setAttribute('aria-activedescendant', li.id); } });
  }
};
$('cycle').onclick = () => { cycleClick(); $('cycle').blur(); };
$('bBases').onclick = () => { for (let i = marks.length - 1; i >= 0; i--) if (marks[i].name === 'Base') marks.splice(i, 1); siteNote(); lv.dirty = true; };
for (const e of document.querySelectorAll('[data-gamemode]')) e.onclick = async () => { if (!changeMode(e.dataset.gamemode)) return; syncButtons(); await loadMission(); await loadReference(true); liveButtons(); };
for (const e of document.querySelectorAll('[data-sim]')) e.onchange = () => { const [a, b] = e.dataset.sim.split('.'); if (b) S.sim[a][b] = e.checked; else S.sim[a] = e.checked; save(); if (e.dataset.sim === 'all') loadShow(); if (/^(cycle|say|glow)/.test(e.dataset.sim)) { syncButtons(); soundNote(); if (e.dataset.sim === 'glow') glow(e.checked); } lv.dirty = true; };
$('selMap').onchange = async e => { S.map = e.target.value; save(); await loadMission(); await loadReference(true); };
$('bDetect').onclick = detectMap;
$('kUpd').onchange = e => { S.updOn = e.target.checked; save(); $('updNote').textContent = ''; updateBox(); };
$('bUpdHide').onclick = () => { if (SHOW_NOTICE) $('update').hidden = true; else { S.upd.hide = S.upd.tag; save(); updateBox(); } hud(); };
$('bUpd').onclick = async () => {
  $('bUpd').disabled = true; $('updNote').textContent = tr('Asking GitHub…'); S.upd.hide = '';
  const ok = await askUpdate(); $('bUpd').disabled = false;
  $('updNote').textContent = tr(!ok ? 'GitHub did not answer. Try again later.' : newer(S.upd.tag) ? 'Version {0} is available.' : 'You have the newest version.', S.upd.tag.replace(/^v/, ''));
  updateBox(true);
};
$('kOffline').onchange = e => { S.offline = e.target.checked; save(); syncButtons(); };
$('bSwap').onclick = async () => {        // your own choice wins for the rest of the match; picking what was detected is "auto" again
  S.swapped = !S.swapped; side.manual = !side.team || S.swapped !== (side.team !== S.myTeam); save(); await loadMission();
};
$('bTeam').onclick = () => { side.team = sim() ? 0 : side.team; S.myTeam = S.myTeam === 1 ? 2 : 1; save(); applySide(); };
$('selEra').onchange = e => { S.era = e.target.value; save(); loadShow(); lv.dirty = true; };
$('rIcon').oninput = e => { S.icon = +e.target.value; $('vIcon').textContent = S.icon + '%'; save(); };
for (const e of document.querySelectorAll('[data-sb]')) e.onchange = () => {
  const k = e.dataset.sb, ring = RINGS.find(r => r[0] === k); S.sb[k] = e.checked; zoomGoal = null;
  if (ring && e.checked && REF && S.liveSpan < ring[1] * 2150) S.liveSpan = ring[1] * 2150;       // zoom out far enough to see the new ring
  save(); syncButtons(); if (REF) liveButtons();
};
for (const e of document.querySelectorAll('[data-unit]')) e.onchange = () => { const [who, kind] = e.dataset.unit.split('.'); S.units[who][kind] = e.checked; save(); lv.dirty = true; };
for (const e of document.querySelectorAll('[data-preset]')) e.onclick = () => choosePreset(e.dataset.preset);
for (const e of document.querySelectorAll('[data-side]')) e.onchange = () => { S.unitsOn[e.dataset.side] = e.checked; save(); syncButtons(); };
for (const e of document.querySelectorAll('[data-fold]')) e.ontoggle = () => { S.fold[e.dataset.fold] = !e.open; save(); };
for (const e of document.querySelectorAll('[data-all]')) e.onchange = () => { S.all[e.dataset.all] = e.checked; save(); syncButtons(); loadPlanned(); };
addEventListener('resize', drawKeys);
$('selNear').onchange = e => { S.nearN = +e.target.value; save(); lv.dirty = true; };
$('selNearCol').onchange = e => { S.nearCol = e.target.value; save(); lv.dirty = true; };
$('bFollow').onclick = () => { zoomGoal = null; letGo(); if (lv.back) { S.liveSpan = lv.back; lv.back = 0; } S.liveFollow = true; if (S.liveSpan >= mapSize()) S.liveSpan = Math.max(100000, ...RINGS.filter(r => S.sb[r[0]]).map(r => r[1] * 2150)); save(); liveButtons(); };
$('bWhole').onclick = () => { zoomGoal = null; letGo(); lv.back = 0; S.liveFollow = false; S.liveSpan = mapSize() * 1.04; lv.cx = lv.cz = 0; save(); liveButtons(); };
for (const [k, id] of SHOW_BOXES) $(id).onchange = e => { S.show[k] = e.target.checked; save(); syncButtons(); };
// test hook (used by the automated check)
window.__wtam = { fields, fieldPlaces, simOn, cycle, noteCycle, ruler, load, planeFind, chosenBases, loadShow, bases, baseLeft, fieldOf, fieldTier, changeMode, identifySim, useMap, get M() { return M; }, turns, placeSites, standing, siteSpread, siteAt, sightLines, launchPoints, launchPoint, firstThreat, threats, best, firstSpaa, knownSpaa, plannedSpaa, flips, seenShips, lostShips, enemySams, seenAA, safe, get spots() { return spots; }, off, offId, offChanged, alarmLine, hunt, lv, alarm, offList, FLY, KH69, GB6A, air, ground, hills, jet, heatSpots, heat, newer, VERSION, pickSite, get planned() { return planned; }, bombPic,  glideFly, GLIDE, kh69Fly, kh69Time, shots, marks, track, fireShot, shotPlace, pickTarget, targets, showLang, S, nextTarget, cueZone, beep, zoneRows, focus, get T() { return T; }, get REF() { return REF; }, side, lv, game, flight, glideFly, GLIDE, realAirfield, zoneShown, fuel, off, siteOff, offList, lostPlaces, get vague() { return vague; }, heat, heatLine, heatSpots };

(async () => {
  if (!await needLang(S.lang)) S.lang = 'en';
  showLang();
  if (!HAS_SERVER) setNote('Open this page through serve.py (http://localhost:8766), not as a file.');
  await loadIndex(); await loadMission(); await loadReference();
  showLang(); liveButtons(); drawKeys();
  pollGame(); watchGame(); pollFlight(); pollCycle(); pollKills(); pollKey(); $('hello').hidden = !!S.hello; if (!S.hello) $('bStart').focus(); updateBox(); watchUpdates(); loadJets();
  requestAnimationFrame(loop);
})();
})();
