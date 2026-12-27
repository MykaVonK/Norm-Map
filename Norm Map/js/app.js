// Norm Map - page logic.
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
const S = Object.assign({
  map: 'kamchatka', swapped: false, myTeam: 1, era: 'rank-31-33',
  show: { lr: true, sr: true, ews: true, aa: true, aaRng: false, fr: false, veh: true, rng: false, det: false, lbl: true, me: true },
  liveFollow: true, liveSpan: 100000
}, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
if (!(S.icon >= 50 && S.icon <= 250)) S.icon = 100;
delete S.refMode;                              // the map picture is always chosen by itself
// what to show from the game, and the measuring tools
const KINDS = ['air', 'ship', 'ad', 'airfield', 'ground'];
if (!S.units) {                                 // ally and enemy units have switches of their own; older settings carry over
  const old = S.sb || {}, all = on => Object.fromEntries(KINDS.map(k => [k, on && old[k] !== false]));
  S.units = { ally: all(old.friend !== false), enemy: all(true) };
  for (const k of [...KINDS, 'spawn', 'point', 'friend']) delete old[k];
}
S.sb = Object.assign({ dist: false, line: true, zone: true, z101: true, r60: false, r65: false, r90: false, near: false, reachA: false, reachB: false, reachC: false }, S.sb || {});
const SUB_OF = { zone: 'r90', z101: 'r90', reachA: 'r60', reachB: 'r65', reachC: 'r65' };     // options that work only with their ring
if (!S.reachSub) { if (S.sb.reachA) S.sb.r60 = true; if (S.sb.reachB || S.sb.reachC) S.sb.r65 = true; S.reachSub = true; }     // the live reach used to have its own section
if (S.show.safe) S.sb.r90 = true;     // the 101 km zone used to have its own switch
delete S.show.safe;
S.nearN = Math.max(1, Math.min(4, Math.round(+S.nearN) || 1));       // how many of the nearest air targets to show
if (!S.unitsOn) {                               // one switch for each whole side; a side with everything off becomes "side off"
  S.unitsOn = { ally: true, enemy: true };
  for (const who of ['ally', 'enemy']) if (!KINDS.some(k => S.units[who][k])) { S.unitsOn[who] = false; for (const k of KINDS) S.units[who][k] = true; }
}
S.fold = Object.assign({ ally: false, enemy: false }, S.fold || {});       // folded parts of the panel
const unitOn = (who, kind) => S.unitsOn[who] && S.units[who][kind];
S.all = Object.assign({ on: false, strong: true, depot: true, spaa: true, ship: true, launch: true }, S.all || {});      // units from the mission files
if (S.show.poi === undefined) S.show.poi = true;
const NEAR_COL = { white: '#ffffff', green: '#5dff6e', yellow: '#ffe14d', red: '#ff4a3d', purple: '#c77dff', cyan: '#4de8ff', orange: '#ff9d3c' };
if (!Object.hasOwn(NEAR_COL, S.nearCol)) S.nearCol = 'white';       // colour of the nearest air targets' line and light
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

// ---------- state ----------
let INDEX = [], M = null;            // mission data for current map/variant
let REF = null;                      // {w,h,minX,maxX,minZ,maxZ,grid:{zx,zz,sx,sz,exact}}
let T = null;                         // how map picture pixels land on the canvas
let player = null;                   // {x,z} world
let view = { k: 1, ox: 0, oy: 0 };

// ---------- data ----------
const SITE_NAME = n => {
  const num = +(n.match(/(\d+)$/) || [0, 0])[1];
  if (n.includes('long_sam')) return 'Long-range SAM ' + num;
  if (n.includes('short_sam')) return 'Short-range SAM ' + num;
  return 'EWS radar ' + num;
};
const AA_COL = '#c58bff';
const AA_NAME = (a, i) => {
  const num = +(a[0].match(/(\d+)$/) || [0, 0])[1];
  if (a[1] === 'af_main') return 'Main airfield AA';
  if (a[1] === 'af') return 'Airfield ' + num + ' AA';
  if (a[1] === 'samcov') { const g = M.guard && M.guard[i]; return g >= 0 ? 'AA cover of ' + SITE_NAME(M.sites[g][0]) : 'SAM cover AA ' + num; }
  return 'AA cover ' + num;
};
// short names for the labels on the map
const AA_SHORT = [[/M163/, 'M163'], [/Shilka-M4/, 'Shilka-M4'], [/Shilka/, 'Shilka'], [/Osa/, 'Osa'], [/Strela-10/, 'Strela-10'], [/Tunguska/, 'Tunguska'], [/Pantsir/, 'Pantsir'], [/Roland/, 'Roland'], [/Gepard/, 'Gepard'], [/HQ-?11/, 'HQ-11'], [/SPYDER/, 'SPYDER'], [/Ilmatorjunta/, 'ItO 90M']];
const SAM_SHORT = [[/I-HAWK/i, 'I-HAWK'], [/HAWK/i, 'HAWK'], [/Patriot/i, 'Patriot'], [/S-300/, 'S-300'], [/S-75/, 'S-75'], [/BUK-M3/i, 'Buk-M3'], [/BUK-M1/i, 'Buk-M1'], [/BUK/i, 'Buk'], [/SAMP\/T/, 'SAMP/T'], [/Chu-SAM/i, 'Type 03'], [/Nebo/, 'EWS Nebo'], [/TPS-59/, 'EWS TPS-59']];
const short = (list, n) => { const h = list.find(([re]) => re.test(n)); return h ? h[1] : n.replace(/"/g, ''); };
const aaShort = n => short(AA_SHORT, n);
function systemName(vehicles, site) {   // one name for the whole site
  for (const [re, name] of SAM_SHORT) if (vehicles.some(v => re.test(v[1]))) return name;
  return SITE_NAME(site[0]);
}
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
function aaIcon(x, y, r) {             // small hexagon for air-defence vehicles
  ctx.beginPath();
  for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + Math.PI / 6; ctx[k ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a)); }
  ctx.closePath();
}
const TYPE_COL = { lr_sam: '#ff4d8d', sr_sam: '#ffd166', ews: '#5ee0c8' };
const br = r => (1 + r / 3).toFixed(1);
const eraLabel = e => { const [a, b] = e.slice(5).split('-').map(Number); return a === 0 ? `Up to BR ${br(b)}` : a === b ? `BR ${br(a)}` : b >= 50 ? `BR ${br(a)}+` : `BR ${br(a)} – ${br(b)}`; };

async function loadIndex() {
  INDEX = await (await fetch('data/index.json')).json();
  const maps = [...new Map(INDEX.map(i => [i.id, i.label])).entries()];
  $('selMap').innerHTML = maps.map(([id, l]) => `<option value="${id}">${l}</option>`).join('');
  $('selMap').value = S.map;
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
function resetSide() { side.votes.clear(); side.team = 0; side.manual = false; lv.site = null; syncButtons(); }     // new match or other map
function sideFromGame() {
  if (!M || !M.aa || performance.now() - side.at < 1000) return;
  side.at = performance.now();
  for (const o of game.objs) {
    if (o.type !== 'airfield' || ![o.sx, o.sy, o.ex, o.ey].every(Number.isFinite)) continue;
    const c = parseInt(gameColour(o).slice(1), 16), r = c >> 16, b = c & 255, col = isEnemy(o) ? 'red' : b > 130 && b > r * 1.7 ? 'blue' : null;
    const p = gameXZ((o.sx + o.ex) / 2, (o.sy + o.ey) / 2);
    const a = M.aa.filter(q => q[1] === 'af' || q[1] === 'af_main').map(q => [Math.hypot(q[3] - p.x, q[4] - p.z), q]).sort((u, v) => u[0] - v[0])[0];
    if (a && a[0] < 4000) side.votes.add(Math.round(a[1][3] / 1000) + ',' + Math.round(a[1][4] / 1000), M.variant === 'mirrored' ? 3 - a[1][2] : a[1][2], col);
  }
  const own = side.votes.result();
  if (own && own !== side.team) { side.team = own; applySide(); }
}
function applySide() {
  if (!side.team) return syncButtons();
  const swapped = side.team !== S.myTeam;
  if (swapped === S.swapped) side.manual = false;
  if (side.manual) return syncButtons();
  if (swapped !== S.swapped) { S.swapped = swapped; save(); loadMission(); } else syncButtons();
}
async function loadMission() {
  if (side.map !== S.map) { side.map = S.map; resetSide(); }
  const ent = INDEX.find(i => i.id === S.map && i.variant === (S.swapped ? 'mirrored' : 'standard'));
  M = await (await fetch(ent.file)).json();
  $('selEra').innerHTML = M.eras.map(e => `<option value="${e}">${eraLabel(e)} (rank ${e.slice(5)})</option>`).join('');
  if (!M.eras.includes(S.era)) S.era = M.eras[3];
  $('selEra').value = S.era;
  syncButtons();
  loadPlanned();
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
      const bi = await loadImg(ent.image + '?v=0.10');
      if (bi.width >= img.width) {
        const v = sameVersion(img, bi);
        if (v.tiles > 50 && v.share < 0.004) { if (img.close) img.close(); img = bi; src = 'original map picture (checked against the game)'; }
        else { bi.close(); src += ' · differs from the original, which was not used'; }
      } else bi.close();
    } catch {}
  }
  if (!img) { img = await loadImg(ent.image + '?v=0.10'); info = null; src = 'original map picture'; }
  src += ` · ${img.width} px`;
  const key = src + img.width + 'x' + img.height + S.map + JSON.stringify(infoBounds(info));
  if (!force && key === refKey && REF) return;
  refKey = key;
  const bounds = infoBounds(info) || { minX: -H, maxX: H, minZ: -H, maxZ: H };
  const grid = infoGrid(info) || { zx: -H, zz: H, sx: M.grid, sz: M.grid, exact: false };
  REF = Object.assign({ w: img.width, h: img.height, src, grid, img }, bounds);
  if (mapPic && mapPic !== img && mapPic.close) mapPic.close();
  mapPic = REF.img; REF.img = null; lv.dirty = true;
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
let liveMapId = null, liveGen = null, liveBest = null;
const thumbCache = {};
function thumb(b) { const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d'); x.drawImage(b, 0, 0, 48, 48); return x.getImageData(0, 0, 48, 48).data; }
const spanFits = (info, half) => { const b = infoBounds(info); return !!b && Math.abs((b.maxX - b.minX) / (2 * half) - 1) < 0.05; };
async function identify(liveImg, info) {       // null when the game shows some other map
  const L = thumb(liveImg);
  let best = null;
  for (const id of [...new Set(INDEX.map(i => i.id))]) {
    const e = INDEX.find(i => i.id === id);
    if (!spanFits(info, e.half)) continue;
    if (!thumbCache[id]) thumbCache[id] = thumb(await loadImg(e.image + '?v=0.10'));
    const D = thumbCache[id];
    let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0;
    for (let i = 0; i < D.length; i++) if (i % 4 !== 3) { const p = D[i], q = L[i]; n++; a += p; b += q; aa += p * p; bb += q * q; ab += p * q; }
    const score = (ab - a * b / n) / Math.sqrt(Math.max(1, (aa - a * a / n) * (bb - b * b / n)));
    if (score > 0.7 && (!best || score > best.score)) best = { id, score, label: e.label };
  }
  return best;
}
async function watchGame() {
  if (HAS_SERVER) {
    const info = await getJSON('/wt/map_info.json');
    if (info && info.valid !== false) {
      const gen = info.map_generation !== undefined ? info.map_generation : JSON.stringify([info.map_min, info.map_max]);
      if (gen !== liveGen) {                      // a new match (or the first one we see)
        try {
          const best = await identify(await loadImg('/wt/map.img?t=' + Date.now()), info);
          if (liveGen !== null) resetSide();
          liveGen = gen; liveBest = liveMapId = best && best.id;
          if (best) {
          if (S.map !== best.id) { S.map = best.id; save(); $('selMap').value = S.map; await loadMission(); }
          await loadReference(true);
          setNote(`Match detected: ${best.label}. Using the game's own map picture.`); }
        } catch (e) { /* game server busy: try again next time */ }
      } else liveMapId = liveBest;
    } else if (info === null || info.valid === false) { liveMapId = null; }
  }
  setTimeout(watchGame, 4000);
}
let mapPic = null;                     // the map picture
function setNote(t) { $('srcInfo').textContent = t; }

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
  if (liveReady()) { showLive(true); drawLive(W, H, d); }
  else { showLive(false); view = { k: 1, ox: 0, oy: 0, d }; waiting(W, H); }
  hud();
}
function waiting(W, H) {
  const d = view.d;
  ctx.fillStyle = '#0b0f11'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.fillStyle = '#93a09a';
  ctx.font = `600 ${22 * d}px Segoe UI, sans-serif`; ctx.fillText('Waiting for a match', W / 2, H / 2 - 6 * d);
  ctx.font = `${14 * d}px Segoe UI, sans-serif`; ctx.fillText('The map appears here when a Nuclear Escalation match runs', W / 2, H / 2 + 20 * d);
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
const SPREAD = {};
function siteSpread(era) {          // per site: vehicle list and radius (m) around the site centre
  if (SPREAD[M.map + M.variant + era]) return SPREAD[M.map + M.variant + era];
  const out = M.sites.map(() => ({ v: [], r: 0 }));
  for (const v of M.V[era]) out[v[0]].v.push(v);
  out.forEach((o, i) => { const s = M.sites[i]; o.name = systemName(o.v, s); o.gap = nearestGap(o.v.map(v => [v[3], v[4]])); o.cx = o.v.length ? o.v.reduce((a, v) => a + v[3], 0) / o.v.length : s[3]; o.cz = o.v.length ? o.v.reduce((a, v) => a + v[4], 0) / o.v.length : s[4]; o.r = Math.max(60, ...o.v.map(v => Math.hypot(v[3] - o.cx, v[4] - o.cz))); });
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
// ---- the zone out of reach: everywhere at least SAFE_KM from every enemy SAM site, as green diagonal stripes
const SAFE_KM = 101, SAFE_FADE = 0.03;         // the stripes fade in inside the zone, over this share of the map's width
const safe = { key: '', mask: null, area: 0, tile: null, tileP: 0, cv: document.createElement('canvas'), drawn: '' };
function safeMask() {                          // a small picture of the whole map: how solid the zone is at each place
  const key = [M.map, M.variant, S.era, S.myTeam, REF.minX, REF.maxX, REF.minZ, REF.maxZ].join();
  if (safe.key === key) return safe.mask;
  const N = 512, SP = siteSpread(S.era), c = document.createElement('canvas'); c.width = c.height = N;
  const P = M.sites.map((s, i) => s[1] !== 'ews' && s[2] !== S.myTeam && SP[i].v.length ? [SP[i].cx, SP[i].cz] : null).filter(Boolean);
  const x = c.getContext('2d'), im = x.createImageData(N, N), fade = SAFE_FADE * mapSize() / 1000; let area = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const wx = REF.minX + (i + 0.5) / N * (REF.maxX - REF.minX), wz = REF.maxZ - (j + 0.5) / N * (REF.maxZ - REF.minZ); let m = Infinity;
    for (const [a, b] of P) m = Math.min(m, Math.hypot(wx - a, wz - b));
    let t = P.length ? Math.max(0, Math.min(1, (m / 1000 - SAFE_KM) / fade)) : 0; if (t > 0) area++;
    im.data[4 * (j * N + i) + 3] = 255 * t * t * (3 - 2 * t);
  }
  x.putImageData(im, 0, 0);
  return Object.assign(safe, { key, mask: c, area: area / N / N, drawn: '' }).mask;
}
function stripeTile(P) {                       // one stripe green, one empty, both equally wide
  const c = document.createElement('canvas'); c.width = c.height = P; const x = c.getContext('2d'); x.fillStyle = '#35e06a';
  for (const o of [-P, 0, P]) { x.beginPath(); x.moveTo(o, P); x.lineTo(o + P, 0); x.lineTo(o + P * 1.5, 0); x.lineTo(o + P * 0.5, P); x.closePath(); x.fill(); }
  return c;
}
function drawSafeZone(d) {
  if (!S.sb.r90 || !S.sb.zone || !REF) return;
  const mask = safeMask(); if (!safe.area) return;
  const W = cv.width, H = cv.height, [x0, y0] = w2s(REF.minX, REF.maxZ), [x1, y1] = w2s(REF.maxX, REF.minZ), P = Math.round(22 * d);
  const key = [W, H, x0, y0, x1, y1, P].join();
  if (safe.drawn !== key) {
    const c = safe.cv; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const x = c.getContext('2d'); x.globalCompositeOperation = 'source-over'; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H);
    // only the part of the map that is on screen, so the deepest zoom stays exact
    const N = mask.width, q = (x1 - x0) / N, a = Math.max(0, Math.floor(-x0 / q) - 1), b = Math.max(0, Math.floor(-y0 / q) - 1);
    const w = Math.min(N, Math.ceil((W - x0) / q) + 1) - a, h = Math.min(N, Math.ceil((H - y0) / q) + 1) - b;
    if (w > 0 && h > 0) {
      x.imageSmoothingEnabled = true; x.drawImage(mask, a, b, w, h, x0 + a * q, y0 + b * q, w * q, h * q);
      if (safe.tileP !== P) { safe.tile = stripeTile(P); safe.tileP = P; }
      const ox = ((x0 % P) + P) % P, oy = ((y0 % P) + P) % P;                 // the stripes stick to the ground while you pan
      x.globalCompositeOperation = 'source-in'; x.translate(ox, oy); x.fillStyle = x.createPattern(safe.tile, 'repeat'); x.fillRect(-ox, -oy, W, H);
    }
    safe.drawn = key;
  }
  ctx.save(); ctx.globalAlpha = 0.42; ctx.drawImage(safe.cv, 0, 0); ctx.restore();
}
function drawOverlay() {
  const d = view.d, era = S.era;
  ctx.save();
  ctx.beginPath(); ctx.rect(view.ox, view.oy, cv.width - 2 * view.ox, cv.height - 2 * view.oy); ctx.clip();
  drawSafeZone(d);
  const ranges = M.R[era];
  const pxKm = m2px(1000);
  // rings first
  M.sites.forEach((s, i) => {
    if (!siteVisible(s)) return;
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
      const spread = m2px(g.r) >= 18 * d || g.v.length === 1;
      const ir = iconSize(g.gap, d);
      const isAf = a[1] === 'af' || a[1] === 'af_main';
      if (spread) {
        const each = pxKm > 60 * d;                          // zoomed in enough to name every vehicle
        for (const v of g.v) {
          const [vx, vy] = w2s(v[2], v[3]);
          aaIcon(vx, vy, ir); ctx.fillStyle = AA_COL; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = Math.max(2 * d, ir * 0.18); ctx.stroke();
          if (S.show.lbl && each) label(aaShort(v[1]), vx, vy + ir + 13 * d, 12 * d, '#e6d4ff', 600, 'center');
        }
        if (each && !isAf) return;
      } else { aaIcon(x, y, 6 * d); ctx.fillStyle = AA_COL; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2.5 * d; ctx.stroke(); }
      if (S.show.lbl && pxKm > (isAf ? 25 : 60) * d) label(isAf ? AA_NAME(a, i) : [...new Set(g.v.map(v => aaShort(v[1])))].join(', '), x + 9 * d, y + 15 * d, 11 * d, '#e6d4ff');
    });
  }
  const SP = siteSpread(era);
  const expanded = M.sites.map((s, i) => S.show.veh && SP[i].v.length && m2px(SP[i].r) >= 18 * d);
  M.sites.forEach((s, i) => {
    if (!siteVisible(s)) return;
    const enemy = s[2] !== S.myTeam, side = enemy ? '#ff5248' : '#4da3ff';
    let [x, y] = w2s(s[3], s[4]), top = 9 * d;
    if (expanded[i]) {
      const vr = iconSize(SP[i].gap, d);
      for (const v of SP[i].v) {
        const [vx, vy] = w2s(v[3], v[4]);
        shape(v[2], vx, vy, vr); ctx.fillStyle = side; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.2 * d, vr * 0.12); ctx.stroke();
      }
      [x, y] = w2s(SP[i].cx, SP[i].cz); top = m2px(SP[i].r) + vr * 1.6 + 4 * d;
      ctx.beginPath(); ctx.arc(x, y, top, 0, 7); ctx.setLineDash([4 * d, 4 * d]); ctx.strokeStyle = TYPE_COL[s[1]]; ctx.lineWidth = 1.5 * d; ctx.stroke(); ctx.setLineDash([]);
    } else { ctx.beginPath(); ctx.arc(x, y, 6 * d, 0, 7); ctx.fillStyle = TYPE_COL[s[1]]; ctx.fill(); ctx.lineWidth = 3 * d; ctx.strokeStyle = side; ctx.stroke(); }
    if (S.show.lbl) label(SP[i].name, x, y - top - 6 * d, (expanded[i] ? 15 : 12) * d, '#fff', 700, 'center');   // the whole system, above the circle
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
function hud() {
  const t = lv.shown ? (S.liveFollow ? (lv.last ? 'Following you' : 'Waiting for you to spawn') : 'Free view') : 'Waiting for a match';
  const h = `<b>${t}</b><br><span class="dim">${M ? M.label + (S.swapped ? ' (mirrored)' : '') : ''} · ${eraLabel(S.era)}</span>`;
  if (h !== hudText) $('hud').innerHTML = hudText = h;
}
function syncButtons() {
  $('bSwap').textContent = 'Sides: ' + (S.swapped ? 'mirrored' : 'standard') + (side.manual ? ' (manual)' : side.team ? ' (auto)' : ''); $('bSwap').setAttribute('aria-pressed', S.swapped);
  $('bTeam').textContent = S.myTeam === 1 ? 'Redfor' : 'Bluefor'; $('bTeam').className = S.myTeam === 1 ? 'red' : 'blue';       // team 1 owns the S-300, team 2 the NATO SAMs
  for (const [k, id] of [['lr', 'kLr'], ['sr', 'kSr'], ['ews', 'kEws'], ['aa', 'kAa'], ['aaRng', 'kAaRng'], ['fr', 'kFr'], ['veh', 'kVeh'], ['rng', 'kRng'], ['det', 'kDet'], ['lbl', 'kLbl'], ['me', 'kMe'], ['poi', 'kPoi']]) $(id).checked = S.show[k];
  $('rIcon').value = S.icon; $('vIcon').textContent = S.icon + '%';
  for (const e of document.querySelectorAll('[data-sb]')) { e.checked = S.sb[e.dataset.sb]; if (SUB_OF[e.dataset.sb]) e.disabled = !S.sb[SUB_OF[e.dataset.sb]]; }
  for (const e of document.querySelectorAll('[data-all]')) { e.checked = S.all[e.dataset.all]; if (e.dataset.all !== 'on') e.disabled = !S.all.on; }
  for (const e of document.querySelectorAll('[data-unit]')) { const [who, kind] = e.dataset.unit.split('.'); e.checked = S.units[who][kind]; e.disabled = !S.unitsOn[who]; }
  for (const e of document.querySelectorAll('[data-side]')) e.checked = S.unitsOn[e.dataset.side];
  for (const e of document.querySelectorAll('[data-fold]')) e.open = !S.fold[e.dataset.fold];
  $('selNear').value = S.nearN; $('selNearCol').value = S.nearCol;
  siteNote(); lv.dirty = true;
}
const game = { t: 0, objs: [], ok: false, info: null, infoAt: 0 };      // what the game's own local map page shows
async function pollGame() {
  if (HAS_SERVER && M) {
    try {
      const now = performance.now();
      if (!game.info || now - game.infoAt > 4000) { game.info = await getJSON('/wt/map_info.json'); game.infoAt = now; }
      const info = game.info, objs = info && info.valid !== false && info.map_min ? await getJSON('/wt/map_obj.json') : null;
      game.ok = Array.isArray(objs) && spanFits(info, M.half || INDEX.find(i => i.id === S.map).half) && liveMapId === S.map;
      game.objs = game.ok ? objs : [];
      if (Array.isArray(objs)) game.t = performance.now();
      if (info && info.valid === false) lv.last = null;         // match over
      const me = game.objs.find(o => o.icon === 'Player');
      player = me ? Object.assign(gameXZ(me.x, me.y), { dx: me.dx, dy: me.dy }) : null;
      if (player) lv.last = player;
      sideFromGame();
    } catch { player = null; game.ok = false; game.info = null; }
  } else { player = null; game.ok = false; }
  setTimeout(pollGame, game.ok ? 250 : 1000);
}
const gameXZ = (x, y) => { const a = game.info.map_min, b = game.info.map_max; return { x: a[0] + x * (b[0] - a[0]), z: b[1] - y * (b[1] - a[1]) }; };

// ---------- the map ----------
const lv = { cx: 0, cz: 0, last: null, map: null, at: 0, dirty: true, shown: false, W: 0, H: 0, drag: null, site: null };
const liveReady = () => game.ok && performance.now() - game.t < 4000 && mapPic && M && REF && M.map === S.map;
const mapSize = () => REF.maxX - REF.minX;
function showLive(on) {
  if (lv.shown === on) return;
  lv.shown = on; lv.dirty = true; lv.drag = null; $('liveBar').hidden = !on; cv.style.cursor = on ? 'grab' : '';
}
function liveButtons() { $('bFollow').setAttribute('aria-pressed', S.liveFollow); $('bWhole').setAttribute('aria-pressed', !S.liveFollow && S.liveSpan >= mapSize()); lv.dirty = true; }
// The background, drawn the way the game draws it: plain linear blending when zoomed in, averaged when zoomed out.
// Only the visible part is handed over, so the deepest zoom stays exact and cheap.
function drawMapPic(W, H, k) {
  const w = mapPic.width, h = mapPic.height, q = k * REF.w / w;               // canvas px per picture px
  const x0 = Math.max(0, Math.floor(-T.tx / q) - 2), y0 = Math.max(0, Math.floor(-T.ty / q) - 2);
  const x1 = Math.min(w, Math.ceil((W - T.tx) / q) + 2), y1 = Math.min(h, Math.ceil((H - T.ty) / q) + 2);
  if (x1 <= x0 || y1 <= y0) return;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = q > 1 ? 'low' : 'high';
  ctx.drawImage(mapPic, x0, y0, x1 - x0, y1 - y0, T.tx + x0 * q, T.ty + y0 * q, (x1 - x0) * q, (y1 - y0) * q);
}
function drawLive(W, H, d) {
  const now = performance.now();
  if (lv.map !== S.map) { lv.map = S.map; lv.last = player; lv.cx = lv.cz = 0; }
  if (zoomGoal) zoomStep(now);
  if (!lv.dirty && now - lv.at < 100 && lv.W === W && lv.H === H) return;       // ten pictures a second are plenty
  Object.assign(lv, { at: now, dirty: false, W, H });
  const follow = S.liveFollow && lv.last;
  if (follow) { lv.cx = lv.last.x; lv.cz = lv.last.z; }
  const span = S.liveFollow && !lv.last ? mapSize() * 1.04 : Math.min(S.liveSpan, maxSpan());     // not spawned yet: whole map
  const cx = S.liveFollow && !lv.last ? 0 : lv.cx, cz = S.liveFollow && !lv.last ? 0 : lv.cz;
  const k = Math.min(W, H) / (span / mapSize() * REF.w);                     // canvas px per map picture px
  lv.mpp = span / Math.min(W, H); lv.vx = cx; lv.vz = cz;
  const [u, v] = w2r(cx, cz), keepT = T, keepV = view;
  T = lv.T = { s: k, tx: W / 2 - k * u, ty: H / 2 - k * v }; view = lv.view = { k: 1, ox: 0, oy: 0, d };
  ctx.fillStyle = '#0b0f11'; ctx.fillRect(0, 0, W, H);
  drawMapPic(W, H, k);
  drawPlanned(d);
  drawAuras(d);
  drawGameObjects(d);
  keepClear(W, H, d); drawRangeRings(W, H, d);
  drawOverlay();
  drawReach(W, H, d);
  drawInterest(d);
  drawMeasures(W, H, d);
  drawMe(d);                                   // again, so the lines do not cover your aircraft
  drawScale(W, H, d);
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
const gameColour = o => typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#cccccc';
function isEnemy(o) { const c = parseInt(gameColour(o).slice(1), 16), r = c >> 16, g = c >> 8 & 255, b = c & 255; return r > 130 && r > g * 1.7 && r > b * 1.7; }    // the game draws enemies red
// The in-game map's own symbols, measured from screenshots of it (game pixels around the middle of the symbol).
const MAP_SYMBOL = {
  building: [[-6.2, -3.7], [6.2, -3.7], [6.2, 3.7], [3, 3.7], [3, 0.8], [-3, 0.8], [-3, 3.7], [-6.2, 3.7]],
  truck: [[-6.7, -2.4], [6.7, -2.4], [6.7, 2.4], [-6.7, 2.4]],
  spaa: [[-6.5, 4.7], [-6.5, 0.7], [-4.4, 0.7], [-4.4, -4.7], [-2.1, -4.7], [-2.1, 0.7], [2.1, 0.7], [2.1, -4.7], [4.4, -4.7], [4.4, 0.7], [6.5, 0.7], [6.5, 4.7]],
  light: 2.9,                                  // a dot: its radius
  medium: [[-3.7, -3.7], [3.7, -3.7], [3.7, 3.7], [-3.7, 3.7]],
  storage: [[-6, -6], [6, -6], [6, 6], [-6, 6]],         // depots, ammo and fuel storage: a larger square than the medium tank
  spg: [[-6.3, 5], [-6.3, 0.2], [-1.3, -5], [3.4, -5], [-1.9, 0.7], [6.2, 0.7], [6.2, 5]],
  ship: [[[-5, -5], [5, -5], [0, 0.8]], [[-5, 2], [5, 2], [5, 5], [-5, 5]]]             // two parts
};
const SYMBOL_OF = { structure: 'building', wheeled: 'truck', spaa: 'spaa', airdefence: 'spaa', lighttank: 'light', mediumtank: 'medium', tankdestroyer: 'spg' };
function mapSymbol(name, x, y, col, d) {
  const q = MAP_SYMBOL[name]; ctx.beginPath();
  if (typeof q === 'number') ctx.arc(x, y, q * d, 0, 7);
  else for (const part of Array.isArray(q[0][0]) ? q : [q]) { part.forEach(([a, b], i) => i ? ctx.lineTo(x + a * d, y + b * d) : ctx.moveTo(x + a * d, y + b * d)); ctx.closePath(); }
  ctx.save(); ctx.lineJoin = 'miter'; ctx.miterLimit = name === 'ship' ? 2 : 10; ctx.strokeStyle = '#000'; ctx.lineWidth = 3 * d; ctx.stroke(); ctx.fillStyle = col; ctx.fill(); ctx.restore();
}
function unitIcon(x, y, kind, icon, col, d) {
  const n = icon.toLowerCase(), sym = SYMBOL_OF[n] || (kind === 'ad' ? 'spaa' : kind === 'ship' ? 'ship' : '');
  if (sym) return mapSymbol(sym, x, y, col, d);
  const P = (...q) => { ctx.beginPath(); q.forEach(([a, b], i) => i ? ctx.lineTo(x + a * d, y + b * d) : ctx.moveTo(x + a * d, y + b * d)); ctx.closePath(); ctx.fill(); ctx.stroke(); };
  const O = (a, b, r, fill) => { ctx.beginPath(); ctx.arc(x + a * d, y + b * d, r * d, 0, 7); if (fill) { ctx.fillStyle = fill; ctx.fill(); } ctx.stroke(); };
  const letter = t => { ctx.font = `800 ${8 * d}px Segoe UI, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(t, x, y + 0.5 * d); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; };
  ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2 * d;
  if (n === 'tracked') { ctx.beginPath(); ctx.roundRect(x - 7 * d, y - 4 * d, 14 * d, 8 * d, 4 * d); ctx.fill(); ctx.stroke(); return; }                       // track
  if (/^(light|medium|heavy)tank$/.test(n)) { P([-8, 0], [-4, -6], [4, -6], [8, 0], [4, 6], [-4, 6]); return letter(icon[0].toUpperCase()); }
  if (n === 'artillery') { O(0, 1, 5, col); ctx.lineWidth = 3 * d; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 7 * d, y - 7 * d); ctx.stroke(); return; }
  if (n === 'pillbox') return P([-7, 5], [-4, -5], [4, -5], [7, 5]);
  P([-4, -4], [4, -4], [4, 4], [-4, 4]);
}
// ---- every unit the mission places, spotted or not (data/<map>_<sides>_units.json)
// These are the positions written in the mission files, the same for every match. Nothing here says where a unit is
// at this moment: that is only known for the units the game itself lists, and those take the place of the planned ones.
let planned = null, plannedKey = '';
async function loadPlanned() {
  if (!S.all.on || !M) return;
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
const PLACE = { strong: 'Stronghold', depot: 'Depot', ammo: 'Ammo storage', fuel: 'Fuel storage' };
function drawPlanned(d) {
  if (!S.all.on || !planned || planned.key !== M.map + '_' + M.variant) return;
  const who = t => t === S.myTeam ? 'ally' : 'enemy', colour = t => t === S.myTeam ? '#174DFF' : '#fa0C00', pxKm = m2px(1000), W = cv.width, H = cv.height;
  const on = (t, kind) => unitOn(who(t), kind), seen = (x, y, m) => x > -m && y > -m && x < W + m && y < H + m;
  // what the game lists right now
  const live = game.objs.filter(o => Number.isFinite(o.x) && Number.isFinite(o.y)).map(o => ({ ...gameXZ(o.x, o.y), kind: gameKind(o), who: isEnemy(o) ? 'enemy' : 'ally' }));
  const listed = (x, z, t, kind, m) => live.some(l => l.kind === kind && l.who === who(t) && Math.hypot(l.x - x, l.z - z) < m);
  const sailing = (q, t) => live.some(l => l.kind === 'ship' && l.who === who(t) && q.some((_, i) => {        // a listed ship within 2 km of this route
    if (i % 2) return false;
    const ax = q[i], az = q[i + 1], bx = q[(i + 2) % q.length], bz = q[(i + 3) % q.length], n = (bx - ax) ** 2 + (bz - az) ** 2;
    const k = n ? Math.max(0, Math.min(1, ((l.x - ax) * (bx - ax) + (l.z - az) * (bz - az)) / n)) : 0;
    return Math.hypot(l.x - ax - k * (bx - ax), l.z - az - k * (bz - az)) < 2000;
  }));
  const text = (t, x, y, size = 11) => { if (S.show.lbl) { ctx.globalAlpha = 0.9; label(t, x, y, size * d, '#dfe5e0', 600, 'center'); ctx.globalAlpha = 0.65; } };
  const V = planned.V[S.era] || [];
  ctx.save(); ctx.lineJoin = 'round'; ctx.globalAlpha = 0.65;                 // fainter than units the game shows
  if (S.all.ship) for (const [t, names, q] of planned.S) {
    const name = names[M.eras.indexOf(S.era)]; if (!name || !on(t, 'ship')) continue;
    const p = []; for (let i = 0; i < q.length; i += 2) p.push(w2s(q[i], q[i + 1]));
    ctx.beginPath(); p.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
    ctx.setLineDash([5 * d, 5 * d]); ctx.lineWidth = 1.3 * d; ctx.strokeStyle = colour(t); ctx.stroke(); ctx.setLineDash([]);
    const [x, y] = p[0]; if (!seen(x, y, 40 * d) || sailing(q, t)) continue;        // the game shows the ship itself: the route is enough
    mapSymbol('ship', x, y, colour(t), d); if (pxKm > 12 * d) text(name + ' (route)', x, y + 18 * d);
  }
  if (S.all.launch) for (const [t, wx, wz, name] of planned.G[S.era] || []) {
    const [x, y] = w2s(wx, wz); if (!on(t, 'ground') || !seen(x, y, 40 * d)) continue;
    mapSymbol('spg', x, y, colour(t), d); if (pxKm > 12 * d) text('≈ ' + name, x, y + 18 * d);
  }
  planned.P.forEach((p, i) => {
    const [kind, t, wx, wz] = p, strong = kind === 'strong', col = colour(t), [x, y] = w2s(wx, wz), R = m2px(p.r);
    const main = on(t, 'ground') && (strong ? S.all.strong : S.all.depot), aa = on(t, 'ad') && (strong ? S.all.strong : S.all.spaa);
    if ((!main && !aa) || !seen(x, y, R + 60 * d)) return;
    if (R < 26 * d) {                          // too small on screen for single units: one symbol for the place
      if (main && strong) unitIcon(x, y, 'ground', 'Pillbox', col, d); else mapSymbol(main ? 'storage' : 'spaa', x, y, col, d);
      if (pxKm > 12 * d) text(main ? PLACE[kind] : PLACE[kind] + ' AA', x, y + 18 * d);
      return;
    }
    const names = pxKm > 420 * d;
    if (main) for (const b of planned.B) {
      if (b[0] !== i || listed(b[2], b[3], t, 'ground', 60)) continue;
      const [u, v] = w2s(b[2], b[3]); mapSymbol('storage', u, v, col, d); if (names) text(b[1], u, v + 17 * d);
    }
    for (const q of V) {
      const air = q[2] === 'a'; if (q[0] !== i || !(air ? aa : main) || listed(q[3], q[4], t, air ? 'ad' : 'ground', 60)) continue;
      const [u, v] = w2s(q[3], q[4]); mapSymbol(air ? 'spaa' : q[2] === 'l' ? 'light' : 'medium', u, v, col, d); if (names) text(q[1], u, v + 17 * d);
    }
    text(PLACE[kind], x, y - R - 14 * d, 13);
  });
  ctx.restore();
}
function runway(x0, y0, x1, y1, col, d) {
  for (const [c, w] of [['#000a', 7], [col, 4]]) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.stroke(); }
}
function unitSymbol(kind, x, y, icon, dx, dy, col, d) {
  ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2 * d;
  if (kind === 'air') { arrow(x, y, (/bomber/i.test(icon) ? 10.5 : 8) * d, dx, dy); ctx.fill(); ctx.stroke(); }
  else unitIcon(x, y, kind, icon, col, d);
}
// The same symbols beside the switches in the panel, drawn by the same code as on the map.
function drawKeys() {
  const d = Math.max(1, devicePixelRatio || 1), keep = ctx, W = 22, H = 22;
  for (const c of document.querySelectorAll('canvas[data-key]')) {
    const [who, kind] = c.dataset.key.split('.'), col = who === 'enemy' ? '#fa0C00' : '#174DFF';
    const icons = kind === 'ground' ? ['Structure', 'Wheeled', 'LightTank', 'MediumTank', 'TankDestroyer'] : [{ ad: 'SPAA', ship: 'Ship' }[kind] || ''];
    c.width = Math.round(W * icons.length * d); c.height = Math.round(H * d); c.style.width = W * icons.length + 'px'; c.style.height = H + 'px';
    ctx = c.getContext('2d'); ctx.lineJoin = 'round';
    icons.forEach((icon, i) => {
      const x = (i + 0.5) * W * d, y = H / 2 * d;
      if (kind === 'airfield') runway(x - 7 * d, y + 4 * d, x + 7 * d, y - 4 * d, col, d);
      else unitSymbol(kind, x, y, icon, 1, 0, col, d);
    });
  }
  ctx = keep;
  for (const c of document.querySelectorAll('canvas[data-zone]')) {          // the Kh-69 options: the stripes and the ring of the map
    c.width = Math.round(W * d); c.height = Math.round(H * d); c.style.width = W + 'px'; c.style.height = H + 'px';
    const x = c.getContext('2d');
    if (c.dataset.zone === 'stripes') { x.beginPath(); x.roundRect(2 * d, 4 * d, 18 * d, 14 * d, 3 * d); x.clip(); x.fillStyle = x.createPattern(stripeTile(Math.round(8 * d)), 'repeat'); x.fillRect(0, 0, c.width, c.height); }
    else { x.beginPath(); x.arc(11 * d, 11 * d, 7 * d, 0, 2 * Math.PI); x.strokeStyle = '#ffe14d'; x.lineWidth = 2 * d; x.stroke(); }
  }
}
function drawGameObjects(d) {
  ctx.save(); ctx.lineJoin = 'round';
  const shown = M.sites.map((q, i) => q[1] !== 'ews' && siteVisible(q) && siteSpread(S.era)[i]).filter(g => g && g.v.length);
  for (const o of game.objs) {
    const kind = gameKind(o), col = gameColour(o);
    if (kind === 'me' || !unitOn(isEnemy(o) ? 'enemy' : 'ally', kind)) continue;
    if (kind === 'airfield') {
      if (![o.sx, o.sy, o.ex, o.ey].every(Number.isFinite)) continue;
      const a = gameXZ(o.sx, o.sy), b = gameXZ(o.ex, o.ey), p = w2s(a.x, a.z), q = w2s(b.x, b.z);
      runway(p[0], p[1], q[0], q[1], col, d);
      continue;
    }
    if (!Number.isFinite(o.x) || !Number.isFinite(o.y)) continue;
    const g = gameXZ(o.x, o.y), [x, y] = w2s(g.x, g.z);
    // a SAM site keeps its own symbols: nothing is drawn over the ones already there
    if ((kind === 'ad' || kind === 'ground') && shown.some(q => Math.hypot(g.x - q.cx, g.z - q.cz) < q.r + 30)) continue;
    unitSymbol(kind, x, y, String(o.icon || ''), o.dx, o.dy, col, d);
  }
  ctx.restore();
}
// ---- measuring from your aircraft
const RINGS = [['r60', 60, 'JSOW', '#6fe3ff', -40], ['r65', 65, 'SDB', '#9dff8a', 40], ['r90', 90, 'Kh-69', '#ffb35c', 0]];     // key, km, name, colour, label bearing
// ---- live reach of glide bombs, from your height and speed (a small flight simulation: an estimate)
// Mass, size, drag factor, wing factor, fin and load limits and the 5 degree glide attitude come from the game's weapon files.
// The drag curve was fitted to the drop-speed tables in the GBU-39 and AGM-154C1 files (0.5 to 10 km).
// Lift is the weak spot: these bombs' files leave out CyK. 2.2 is the default the user was told, not confirmed. The wing area
// is length x caliber x wingAreaMult x 0.3 (told by a player; it also fits the ranges players reported).
const GLIDE = [
  { key: 'reachA', name: 'JSOW', col: '#6fe3ff', m: 483, d: 0.3302, l: 4.2672, cx: 1.075, w: 3.5, aoa: 0.246, load: 2.75, life: 750, dive: 70 },
  { key: 'reachB', name: 'GBU-39', col: '#9dff8a', m: 121.563, d: 0.1905, l: 1.798, cx: 1.275, w: 3.5, aoa: 0.3, load: 10, life: 700, dive: 65 },
  { key: 'reachC', name: 'GBU-53', col: '#d3a6ff', m: 92.533, d: 0.1778, l: 1.778, cx: 1.55, w: 3.75, aoa: 0.3, load: 4, life: 800, dive: 65 }];
const GLIDE_CYK = 2.2, G0 = 9.81;
// Without a goal: glides until it is down at sea level. With a goal (metres ahead): glides until the target is steeply
// below (70 or 65 degrees, from the weapon file), then dives at it. Returns metres over the ground and seconds.
function glideFly(b, h, v, vy, goal = 0) {
  const S0 = Math.PI * b.d * b.d / 4, hold = 5 * Math.PI / 180, steep = Math.tan(b.dive * Math.PI / 180), dt = 0.1;
  let x = 0, t = 0, al = 0, V = Math.max(30, v), gm = Math.asin(Math.max(-0.95, Math.min(0.95, vy / V)));
  for (; h > 0 && t < b.life; t += dt) {
    const left = goal - x, dive = goal > 0 && (left <= 0 || h / left > steep);
    if (goal > 0 && left < 60 && h < 60) break;
    const T = h < 11000 ? 288.15 - 0.0065 * h : 216.65, p = h < 11000 ? (T / 288.15) ** 5.2559 : 0.22336 * Math.exp((11000 - h) / 6341.6);
    const Q = 0.5 * 1.225 * p * 288.15 / T * V * V, M = V / Math.sqrt(401.87 * T), lift = Q * b.d * b.l * b.w * 0.3 * GLIDE_CYK / b.m;
    const lim = Math.min(b.aoa, b.load * G0 / Math.max(lift, 1e-6)), aim = dive ? -Math.atan2(h, Math.max(left, 1)) - gm + G0 * Math.cos(gm) / Math.max(lift, 1e-6) : hold - gm;
    const want = t < 2.5 ? 0 : Math.max(-lim, Math.min(lim, aim));             // the wings start working after 2.5 s
    al += (want - al) * dt / 0.6;
    const drag = Q * S0 * (b.w * b.cx * 0.09560 * (1 + 0.9288 / (1 + Math.exp((1.0059 - M) / 0.0040))) + 9 * al * al) / b.m;
    V = Math.max(5, V - (drag + G0 * Math.sin(gm)) * dt); gm += (lift * al - G0 * Math.cos(gm)) / V * dt;
    x += V * Math.cos(gm) * dt; h += V * Math.sin(gm) * dt;
  }
  return { m: x, s: t };
}
const flight = { at: 0, h: 0, v: 0, vy: 0, reach: {}, ring: {}, poi: null };         // reach: metres and seconds for each bomb; poi: times to your point of interest
const timeText = s => Math.floor(Math.round(s) / 60) + ':' + String(Math.round(s) % 60).padStart(2, '0');
function interest() {                          // the point of interest the game lists, with its distance and how far it is off the nose
  if (!S.show.poi || !player || !game.ok) return null;
  const o = game.objs.find(q => gameKind(q) === 'poi' && Number.isFinite(q.x) && Number.isFinite(q.y)); if (!o) return null;
  const g = gameXZ(o.x, o.y), ex = g.x - player.x, ez = g.z - player.z, m = Math.hypot(ex, ez), n = Math.hypot(player.dx, player.dy) * m;
  return { x: g.x, z: g.z, m, off: n > 0 ? Math.acos(Math.max(-1, Math.min(1, (ex * player.dx - ez * player.dy) / n))) * 180 / Math.PI : 0 };
}
const REACH_MAX = 90000;                       // the live reach arcs never go further out than this
const KH69 = { v: 280, lag: 25 };              // cruise speed from the Kh-69 file (it also lists 290 km in 1050 s = 276 m/s); seconds it takes to settle from the launch speed
const bombOn = b => S.sb[SUB_OF[b.key]] && S.sb[b.key], reachOn = () => GLIDE.some(bombOn), timesOn = () => RINGS.some(r => S.sb[r[0]]);
function kh69Time(m, v) { let t = m / KH69.v; for (let i = 0; i < 20; i++) t = (m - (v - KH69.v) * KH69.lag * (1 - Math.exp(-t / KH69.lag))) / KH69.v; return t; }
async function pollFlight() {                  // height and speed from the game's own local data
  if (HAS_SERVER && game.ok && player && timesOn()) {
    const q = await getJSON('/wt/state'), h = q && +q['H, m'], v = q && +q['TAS, km/h'] / 3.6;
    if (q && q.valid !== false && Number.isFinite(h) && Number.isFinite(v) && v > 30) {
      Object.assign(flight, { at: performance.now(), h, v, vy: +q['Vy, m/s'] || 0 });
      const p = interest(), H = Math.max(0, h);
      const upTo = (b, far, m) => far.m >= m ? glideFly(b, H, v, flight.vy, m).s : null;          // seconds to a distance, or null when it is too far
      flight.ring = {}; flight.poi = p && { bombs: {} };
      for (const b of GLIDE) {
        const key = SUB_OF[b.key]; flight.reach[b.key] = null; if (!S.sb[key]) continue;
        const far = glideFly(b, H, v, flight.vy);
        (flight.ring[key] ||= []).push([b.name, upTo(b, far, RINGS.find(r => r[0] === key)[1] * 1000)]);
        if (!S.sb[b.key]) continue;
        flight.reach[b.key] = far.m > REACH_MAX ? { m: REACH_MAX, s: upTo(b, far, REACH_MAX) } : far;
        if (p) flight.poi.bombs[b.key] = p.m <= REACH_MAX ? upTo(b, far, p.m) : null;
      }
      flight.ring.r90 = [['Kh-69', kh69Time(90000, v)]];
      lv.dirty = true;
    }
  }
  flightNote(); setTimeout(pollFlight, 700);
}
function flightNote() {
  const ok = performance.now() - flight.at < 3000;
  const t = !timesOn() ? '' : ok ? `Now: ${Math.round(flight.h / 10) * 10} m, ${Math.round(flight.v * 3.6 / 10) * 10} km/h. ` + GLIDE.filter(b => bombOn(b) && flight.reach[b.key]).map(b => `${b.name} ≈ ${kmText(flight.reach[b.key].m)} in ${timeText(flight.reach[b.key].s)}`).join(', ') : 'Waiting for your height and speed from the game.';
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
  const rows = [[kmText(p.m), '#ffffff']];
  if (flight.poi && performance.now() - flight.at < 3000) {
    for (const b of GLIDE) if (bombOn(b) && b.key in flight.poi.bombs) { const t = flight.poi.bombs[b.key]; rows.push([`${b.name} ${p.off > 45 ? 'turn towards it' : t === null ? 'out of reach' : '≈ ' + timeText(t)}`, b.col]); }
  }
  rows.forEach(([t, col], i) => label(t, x + R + 7 * d, y + (i * 15 - 2) * d, 13 * d, col, 700, 'left'));
}
const kmText = m => (m < 9950 ? (m / 1000).toFixed(1) : Math.round(m / 1000)) + ' km';
const maxSpan = () => Math.max(mapSize() * 1.04, S.sb.r90 && S.sb.z101 && M && chosenSite() >= 0 ? SAFE_KM * 2150 : 0, ...RINGS.filter(r => S.sb[r[0]]).map(r => r[1] * 2150));
const minSpan = () => mapSize() / 200;          // the deepest zoom seen in the game (199x)
// The text of a ring goes to the visible part of it that is closest to the middle of the window, so it follows the view,
// but not on top of another ring's text. home: where it sits when all parts are equally close; centre, wide: for an arc, its
// middle and how far it goes to either side. Angles as the canvas counts them: 0 = right, clockwise.
let taken = [];                                 // boxes in use in this picture: x0, y0, x1, y1
function ringLabel(rows, x, y, R, home, W, H, d, col, size = 13, centre = home, wide = Math.PI) {
  ctx.font = `700 ${size * d}px Segoe UI, sans-serif`;
  const w = Math.max(...rows.map(t => ctx.measureText(t).width)) / 2 + 4 * d, step = 14 * d, up = (rows.length - 1) * step + size * d + 7 * d;
  const mid = Math.atan2(H / 2 - y, W / 2 - x), fine = 8 * d / R; let best = null;
  const turn = a => Math.atan2(Math.sin(a), Math.cos(a));
  const look = a => {
    const off = Math.abs(turn(a - home)); if (Math.abs(turn(a - centre)) > wide) return;
    const u = x + R * Math.cos(a), v = y + R * Math.sin(a);
    if (u < w + 6 * d || u > W - w - 6 * d || v < up + 6 * d || v > H - 12 * d) return;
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
  if (player) { const [x, y] = w2s(player.x, player.z); taken.push([x - 16 * d, y - 16 * d, x + 16 * d, y + 16 * d]); }
  const p = interest(); if (p) { const [x, y] = w2s(p.x, p.z), n = GLIDE.filter(bombOn).length; taken.push([x - 16 * d, y - 16 * d, x + (n ? 150 : 75) * d, y + (n * 15 + 8) * d]); }
}
function drawRangeRings(W, H, d) {
  if (!player) return;
  const [x, y] = w2s(player.x, player.z);
  for (const [key, km, , col] of RINGS) {
    if (!S.sb[key]) continue;
    const r = m2px(km * 1000);
    for (const [c, w] of [['#0009', 4], [col, 2]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.stroke(); }
  }
  for (const [key, km, name, col, at] of RINGS) {
    if (!S.sb[key]) continue;
    const times = performance.now() - flight.at < 3000 && flight.ring[key] || [], say = t => t === null ? 'out of reach now' : timeText(t);      // flight time to the ring
    const rows = times.length > 1 ? [`${name} ${km} km`, ...times.map(q => `${q[0]}: ${say(q[1])}`)] : [`${name} ${km} km` + (times.length ? ` · ${say(times[0][1])}` : '')];
    ringLabel(rows, x, y, m2px(km * 1000), (at - 90) * Math.PI / 180, W, H, d, col, 12);
  }
}
// A line from your aircraft, with a text in the middle of the part that is on screen.
// dash: flat dashes [length, gap]; alpha: how solid the line is; at: where along the visible part the text sits.
function measureLine(x0, y0, x1, y1, col, text, W, H, d, { dash = [], alpha = 1, at = 0.5 } = {}) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = 'butt';
  for (const [c, w] of [['#000a', 5], [col, 2.5]]) {
    ctx.setLineDash(dash.map(q => q * d)); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.stroke(); }
  ctx.restore();
  let a = 0, b = 1; const dx = x1 - x0, dy = y1 - y0, pad = 30 * d;
  for (const [p, q] of [[-dx, x0 - pad], [dx, W - pad - x0], [-dy, y0 - pad], [dy, H - pad - y0]]) {
    if (p === 0) { if (q < 0) return; } else if (p < 0) a = Math.max(a, q / p); else b = Math.min(b, q / p);
  }
  if (a < b) label(text, x0 + dx * (a + (b - a) * at), y0 + dy * (a + (b - a) * at) - 7 * d, 14 * d, col, 700, 'center');
}
const siteAt = i => { const g = siteSpread(S.era)[i], s = M.sites[i]; return g && g.v.length ? [g.cx, g.cz] : [s[3], s[4]]; };
function siteRadius(i, d) {                    // size of the site's marker on screen
  const g = siteSpread(S.era)[i];
  return S.show.veh && g.v.length && m2px(g.r) >= 18 * d ? m2px(g.r) + iconSize(g.gap, d) * 1.6 + 4 * d : 9 * d;
}
const chosenSite = () => lv.site && lv.site.map === M.map && lv.site.variant === M.variant ? M.sites.findIndex(s => s[0] === lv.site.name) : -1;
// Where the 101 km zone of the chosen site begins: a ring, with a light that fades outwards, into the zone.
function siteZone(x, y, W, H, d) {
  const R = m2px(SAFE_KM * 1000), out = R + m2px(SAFE_FADE * mapSize()), g = ctx.createRadialGradient(x, y, R, x, y, out);
  g.addColorStop(0, '#ffe14d66'); g.addColorStop(0.5, '#ffe14d22'); g.addColorStop(1, '#ffe14d00');
  ctx.beginPath(); ctx.arc(x, y, out, 0, 2 * Math.PI); ctx.closePath(); ctx.moveTo(x + R, y); ctx.arc(x, y, R, 0, 2 * Math.PI); ctx.closePath(); ctx.fillStyle = g; ctx.fill('evenodd');
  for (const [c, w] of [['#0009', 4], ['#ffe14d', 2]]) { ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.strokeStyle = c; ctx.lineWidth = w * d; ctx.stroke(); }
  ringLabel([`${SAFE_KM} km`], x, y, R, -Math.PI / 2, W, H, d, '#ffe14d');
}
function drawMeasures(W, H, d) {
  const near = S.sb.near && player ? nearestAir(S.nearN) : [], c = chosenSite();
  if (c >= 0) {
    const [sx, sz] = siteAt(c), [x, y] = w2s(sx, sz);
    if (S.sb.r90 && S.sb.z101) siteZone(x, y, W, H, d);
    ctx.beginPath(); ctx.arc(x, y, siteRadius(c, d) + 5 * d, 0, 7); ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2.5 * d; ctx.stroke();
    if (S.sb.line && player) {
      const [px, py] = w2s(player.x, player.z), m = Math.hypot(sx - player.x, sz - player.z);
      measureLine(px, py, x, y, '#ffe14d', kmText(m), W, H, d);
    }
  }
  for (let i = near.length - 1; i >= 0; i--) {                                // the closest one on top
    const t = near[i], [px, py] = w2s(player.x, player.z), [x, y] = w2s(t.x, t.z);
    measureLine(px, py, x, y, NEAR_COL[S.nearCol], `${kmText(t.m)} · ${Math.round(bearing(player.x, player.z, t.x, t.z)) % 360}°`, W, H, d,
      { dash: NEAR_DASH[i], alpha: t.away ? 0.45 : 1, at: [0.5, 0.64, 0.38, 0.76][i] });
  }
  if (S.sb.dist && player) M.sites.forEach((s, i) => {
    if (s[1] === 'ews' || !siteVisible(s) || (i === c && S.sb.line)) return;       // the chosen one has its distance on the line
    const [sx, sz] = siteAt(i), [x, y] = w2s(sx, sz);
    label(kmText(Math.hypot(sx - player.x, sz - player.z)), x, y + siteRadius(i, d) + 14 * d, 12 * d, '#ffe9a8', 600, 'center');
  });
}
const NEAR_DASH = [[], [14, 6], [10, 13], [6, 20]];                          // 1st solid, then ever sparser dashes
function nearestAir(count) {                   // the closest enemy aircraft the game currently shows, nearest first
  const out = [];
  for (const o of game.objs) {
    if (gameKind(o) !== 'air' || !isEnemy(o) || !Number.isFinite(o.x) || !Number.isFinite(o.y)) continue;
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
function liveView(fn) { if (!lv.T) return; const t = T, v = view; T = lv.T; view = lv.view; try { fn(); } finally { T = t; view = v; } }
function arrow(x, y, r, dx, dy) {              // points along dx,dy (screen directions), or up when unknown
  const n = Math.hypot(dx, dy); const a = n > 0 ? dx / n : 0, b = n > 0 ? dy / n : -1;
  ctx.beginPath(); ctx.moveTo(x + a * r * 1.3, y + b * r * 1.3); ctx.lineTo(x - a * r - b * r * 0.8, y - b * r + a * r * 0.8);
  ctx.lineTo(x - a * r * 0.5, y - b * r * 0.5); ctx.lineTo(x - a * r + b * r * 0.8, y - b * r - a * r * 0.8); ctx.closePath();
}
function drawScale(W, H, d) {
  const want = lv.mpp * W / 6, p = 10 ** Math.floor(Math.log10(want)), m = [5, 2, 1].map(q => q * p).find(q => q <= want) || p, w = m / lv.mpp, x = W - w - 20 * d, y = H - 20 * d;
  for (const [c, l] of [['#000b', 5], ['#fff', 2]]) { ctx.beginPath(); ctx.moveTo(x, y - 5 * d); ctx.lineTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y - 5 * d); ctx.strokeStyle = c; ctx.lineWidth = l * d; ctx.stroke(); }
  label(m >= 1000 ? m / 1000 + ' km' : m + ' m', x + w / 2, y - 9 * d, 12 * d, '#fff', 600, 'center');
}
// The wheel sets where the zoom should go (about 1.2x a notch); the map glides there over a few frames.
let zoomGoal = null;                           // { span, px, py, at }
function liveZoom(f, px, py) {                 // px,py = canvas position that stays put (when not following)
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
function chooseSite(i) {                       // click a site to measure to it, click it again to let go
  if (i < 0) return;
  lv.site = i === chosenSite() ? null : { name: M.sites[i][0], map: M.map, variant: M.variant }; siteNote(); lv.dirty = true;
}
function siteNote() {
  const i = M ? chosenSite() : -1;
  $('siteNote').textContent = i < 0 ? 'Click a SAM site on the map to choose it.' : `Chosen: ${siteSpread(S.era)[i].name}. Click it again to clear.`;
}
const cvPos = e => { const b = cv.getBoundingClientRect(), d = devicePixelRatio || 1; return [(e.clientX - b.left) * d, (e.clientY - b.top) * d]; };
cv.addEventListener('wheel', e => { if (!lv.shown) return; e.preventDefault(); liveZoom(Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * (e.deltaMode ? 33 : 1) / 550))), ...cvPos(e)); }, { passive: false });
cv.addEventListener('pointerdown', e => { if (lv.shown && e.button === 0) { const [x, y] = cvPos(e); lv.drag = { x, y, cx: lv.vx, cz: lv.vz, on: false }; cv.setPointerCapture(e.pointerId); } });
cv.addEventListener('pointermove', e => {
  if (!lv.shown) return;
  if (!lv.drag) { cv.style.cursor = pickSite(...cvPos(e)) >= 0 ? 'pointer' : 'grab'; return; }
  const [x, y] = cvPos(e), g = lv.drag;
  if (!g.on && Math.hypot(x - g.x, y - g.y) < 5) return;
  if (!g.on) { g.on = true; zoomGoal = null; S.liveSpan = lv.mpp * Math.min(cv.width, cv.height); S.liveFollow = false; cv.style.cursor = 'grabbing'; }
  const m = mapSize() / 2; lv.cx = Math.max(-m, Math.min(m, g.cx - (x - g.x) * lv.mpp)); lv.cz = Math.max(-m, Math.min(m, g.cz + (y - g.y) * lv.mpp)); liveButtons();
});
const endDrag = e => { if (lv.drag) { if (lv.drag.on) save(); else if (e.type === 'pointerup' && lv.shown) chooseSite(pickSite(lv.drag.x, lv.drag.y)); lv.drag = null; if (lv.shown) cv.style.cursor = 'grab'; } };
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);

async function detectMap() {
  if (!HAS_SERVER) return setNote('Map detection needs the local server (serve.py).');
  try {
    const best = await identify(await loadImg('/wt/map.img?t=' + Date.now()), await getJSON('/wt/map_info.json'));
    if (!best) return setNote('The game is not showing one of the four Nuclear Escalation maps right now.');
    liveMapId = best.id; S.map = best.id; save(); $('selMap').value = S.map; await loadMission(); await loadReference(true);
    setNote(`Detected ${best.label} from the game's map.`);
  } catch (e) { setNote('Could not read the map from the game: is a match running? (' + e.message + ')'); }
}

// ---------- wiring ----------
$('selMap').onchange = async e => { S.map = e.target.value; save(); await loadMission(); await loadReference(true); };
$('bDetect').onclick = detectMap;
$('bSwap').onclick = async () => {        // your own choice wins for the rest of the match; picking what was detected is "auto" again
  S.swapped = !S.swapped; side.manual = !side.team || S.swapped !== (side.team !== S.myTeam); save(); await loadMission();
};
$('bTeam').onclick = () => { S.myTeam = S.myTeam === 1 ? 2 : 1; save(); applySide(); };
$('selEra').onchange = e => { S.era = e.target.value; save(); };
$('rIcon').oninput = e => { S.icon = +e.target.value; $('vIcon').textContent = S.icon + '%'; save(); };
for (const e of document.querySelectorAll('[data-sb]')) e.onchange = () => {
  const k = e.dataset.sb, ring = RINGS.find(r => r[0] === k); S.sb[k] = e.checked; zoomGoal = null;
  if (ring && e.checked && REF && S.liveSpan < ring[1] * 2150) S.liveSpan = ring[1] * 2150;       // zoom out far enough to see the new ring
  save(); syncButtons(); if (REF) liveButtons();
};
for (const e of document.querySelectorAll('[data-unit]')) e.onchange = () => { const [who, kind] = e.dataset.unit.split('.'); S.units[who][kind] = e.checked; save(); lv.dirty = true; };
for (const e of document.querySelectorAll('[data-side]')) e.onchange = () => { S.unitsOn[e.dataset.side] = e.checked; save(); syncButtons(); };
for (const e of document.querySelectorAll('[data-fold]')) e.ontoggle = () => { S.fold[e.dataset.fold] = !e.open; save(); };
for (const e of document.querySelectorAll('[data-all]')) e.onchange = () => { S.all[e.dataset.all] = e.checked; save(); syncButtons(); loadPlanned(); };
addEventListener('resize', drawKeys);
$('selNear').onchange = e => { S.nearN = +e.target.value; save(); lv.dirty = true; };
$('selNearCol').onchange = e => { S.nearCol = e.target.value; save(); lv.dirty = true; };
$('bFollow').onclick = () => { zoomGoal = null; S.liveFollow = true; if (S.liveSpan >= mapSize()) S.liveSpan = Math.max(100000, ...RINGS.filter(r => S.sb[r[0]]).map(r => r[1] * 2150)); save(); liveButtons(); };
$('bWhole').onclick = () => { zoomGoal = null; S.liveFollow = false; S.liveSpan = mapSize() * 1.04; lv.cx = lv.cz = 0; save(); liveButtons(); };
for (const [k, id] of [['lr', 'kLr'], ['sr', 'kSr'], ['ews', 'kEws'], ['aa', 'kAa'], ['aaRng', 'kAaRng'], ['fr', 'kFr'], ['veh', 'kVeh'], ['rng', 'kRng'], ['det', 'kDet'], ['lbl', 'kLbl'], ['me', 'kMe'], ['poi', 'kPoi']]) $(id).onchange = e => { S.show[k] = e.target.checked; save(); };
// test hook (used by the automated check)
window.__wtam = { S, get T() { return T; }, get REF() { return REF; }, side, lv, game, flight, glideFly, GLIDE };

(async () => {
  if (!HAS_SERVER) setNote('Open this page through serve.py (http://localhost:8766), not as a file.');
  await loadIndex(); await loadMission(); await loadReference();
  syncButtons(); hud(); liveButtons(); drawKeys();
  pollGame(); watchGame(); pollFlight();
  requestAnimationFrame(loop);
})();
})();
