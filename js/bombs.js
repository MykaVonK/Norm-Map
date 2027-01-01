// Norm Mapa - bomb load calculator for Simulator Battles. Pure arithmetic: nothing here touches the page.
// data/bombs.json holds, from the game's files: B, the bombs [name, kg, kg of TNT, damage to a base, picture, flags: 1 guided, 2 incendiary, 4 with an IR or TV seeker, 8 with GNSS, 16 retarded (parachute, Snakeye ...), the damage the game counts for the reward]
// and P, the aircraft (f: 1 for fighters).
// Damage to a base = what the game's splash table gives for the bomb's TNT equivalent, and a tenth more from the fire it leaves. That agrees with the table of bombs per base on the
// old War Thunder wiki (23 of the 25 bombs compared). Incendiary bombs: the game's own number (char files, wpcost), which fits what players report for bases of 25900.
//
// The score for bombing = multiplier x damage done to the bases. The multiplier falls with the bombs you take off with (char files, warpoints, BombingRewardMultipliers): full up to
// 18000 of damage; from there to 97500 every further point of damage counts only 0.226 times, so that 97500 pays twice what 18000 pays. How the numbers belong together is worked out
// from five multipliers that players read in the game (10, 9.3, 7.7, 6.3, 6.2): all five come out right.
'use strict';
window.NORM_BOMBS = (() => {
  const HEALTH = [[4, 4000], [8, 6000], [12, 10000], [17, 16000], [21, 22000], [99, 25900]];           // below this rank: health of a base (mission files, bdt_bases_destroy_template)
  const SPARE = 1.01;                          // one per cent to spare, so that rounding cannot leave a base standing
  const health = rank => HEALTH.find(q => rank < q[0])[1];
  const perBase = (D, hp) => Math.ceil(hp * SPARE / D);
  // How many bases these bombs destroy, and which go where: counts [[bomb, number], ...] -> [[[bomb, number], ...] for each base]
  function share(counts, hp, B, most) {
    const left = counts.map(q => [...q]).sort((a, b) => B[b[0]][3] - B[a[0]][3]), out = [];
    while (out.length < most) {
      if (left.length === 2) {                 // two kinds: as many of the first as needed so that the least is wasted
        const [p, q] = left, D = B[p[0]][3], E = B[q[0]][3]; let best = null;
        for (let a = Math.min(p[1], perBase(D, hp)); a >= 0; a--) { const b = Math.max(0, Math.ceil((hp * SPARE - a * D) / E - 1e-9)); if (b <= q[1]) { const waste = a * D + b * E; if (!best || waste < best[2] - 1) best = [a, b, waste]; } }
        if (!best) break; p[1] -= best[0]; q[1] -= best[1]; out.push([[p[0], best[0]], [q[0], best[1]]].filter(z => z[1]));
      } else {
        let need = hp * SPARE; const use = [];
        for (const q of left) { const n = Math.min(q[1], Math.ceil(need / B[q[0]][3] - 1e-9)); if (n > 0) { use.push([q[0], n]); need -= n * B[q[0]][3]; } if (need <= 0) break; }
        if (need > 0) break; for (const [b, n] of use) left.find(q => q[0] === b)[1] -= n; out.push(use);
      }
    }
    return out;
  }
  const kindOf = f => f & 2 ? 'fire' : f & 1 ? 'guided' : 'plain';
  const seeks = (l, B) => l.some(([b]) => B[b][5] & 4);                // has a bomb with an IR or TV seeker: such loads come last
  const sum = (o, l, k = 1) => { for (const [b, n] of l) o[b] = (o[b] || 0) + n * k; return o; };
  // Hardpoints that mirror each other are filled alike, so the aircraft stays balanced.
  function units(p) {
    const S = p.S.filter(s => s[2].some(e => e[2])), all = p.S.map(s => s[1]), mid = (Math.min(...all) + Math.max(...all)) / 2, done = new Set(), out = [];
    const key = e => JSON.stringify(e[2]);
    for (const s of S) {
      if (done.has(s)) continue; done.add(s);
      const twin = S.find(q => !done.has(q) && Math.abs(q[1] - (2 * mid - s[1])) < 0.01), opts = [];
      if (twin && s[1] !== mid) {
        done.add(twin);
        for (const e of s[2]) { if (!e[2]) continue; const f = twin[2].find(q => q[2] && key(q) === key(e) && q[0] === e[0]) || twin[2].find(q => q[2] && key(q) === key(e)); if (f) opts.push({ on: [[s, e], [twin, f]], l: e[2].map(([b, n]) => [b, 2 * n]), m: e[3] + f[3] }); }
      } else for (const e of s[2]) if (e[2]) opts.push({ on: [[s, e]], l: e[2], m: e[3] });
      if (opts.length) out.push(opts);
    }
    return { out, mid };
  }
  function allowed(p, mid, on) {               // the limits of the aircraft; -> what has to come along (a targeting pod), or null when it is not possible
    let all = 0, side = [0, 0]; for (const [s, e] of on) { all += e[3]; if (s[1] !== mid) side[s[1] < mid ? 0 : 1] += e[3]; }
    const [M, A, Z, gap] = p.M; if (all > M || side[0] > Math.min(A, Z) + 1 || side[1] > Math.min(A, Z) + 1 || Math.abs(side[0] - side[1]) > gap) return null;
    const has = (slot, name) => on.some(([s, e]) => s[0] === slot && e[1] === name), more = [];
    for (const [s, e] of on) {
      for (const [slot, name] of e[5] || []) if (has(slot, name)) return null;
      const by = new Map(); for (const [slot, name] of e[4] || []) by.set(slot, [...(by.get(slot) || []), name]);
      let met = !by.size; for (const [slot, names] of by) {
        if (names.some(n => has(slot, n) || more.some(q => q[0][0] === slot && q[1][1] === n))) { met = true; break; }
        if (on.some(q => q[0][0] === slot)) continue; const at = p.S.find(q => q[0] === slot), e2 = at && at[2].find(q => names.includes(q[1]) && !q[2]); if (e2) { more.push([at, e2]); met = true; break; }
      }
      if (!met) return null;
    }
    return more;
  }
  const LOW = 18000, HIGH = 97500, FAR = [[HIGH, 2 * LOW / HIGH], [2e5, 0.3], [1.2e6, 0.17], [5e7, 0.017]], FIGHTER = 0.8;
  function rate(w) {                           // share of the full reward when the bombs on board are worth w
    if (w <= LOW) return 1; if (w <= HIGH) return (LOW + (w - LOW) * LOW / (HIGH - LOW)) / w;
    for (let i = 1; i < FAR.length; i++) if (w <= FAR[i][0]) { const [a, p] = FAR[i - 1], [b, q] = FAR[i]; return p + (q - p) * (w - a) / (b - a); } return FAR[3][1];
  }
  const worth = (l, B) => l.reduce((t, [b, n]) => t + n * B[b][6], 0), damage = (l, B) => l.reduce((t, [b, n]) => t + n * B[b][3], 0);
  // The load of these kinds of bombs that destroys so many bases with the least to spare: that pays best. Of equal ones the lightest. limit: only when it is worth less than this.
  // most: instead the load with the fewest bombs, at most so many.
  function search(p, U, mid, types, want, hp, B, limit = Infinity, most = 0) {
    const set = new Set(types), need = want * hp * SPARE, gain = Math.max(...types.map(b => B[b][3] / B[b][6]));
    const G = U.map(o => o.filter(q => q.l.every(([b]) => set.has(b))).map(q => ({ ...q, w: worth(q.l, B), d: damage(q.l, B) })).sort((a, b) => a.w - b.w || a.m - b.m)).filter(o => o.length); let best = null, steps = 0;
    const room = new Array(G.length + 1).fill(0); for (let i = G.length - 1; i >= 0; i--) room[i] = room[i + 1] + Math.max(...G[i].map(q => q.d));
    const number = o => Object.values(o).reduce((t, n) => t + n, 0), big = Math.max(...types.map(b => B[b][3]));
    const go = (i, on, c, m, d, w) => {
      if (most) { const k = number(c) + Math.ceil(Math.max(0, need - d) / big - 1e-9), top = best ? best.k : most; if (k > top || (best && k === best.k && (w > best.w + 0.5 || (w > best.w - 0.5 && m >= best.m))) || w >= limit || ++steps > 40000 || d + room[i] < need) return; } else {
      const least = w + Math.max(0, need - d) / gain; if (least >= limit || (best && (least > best.w + 0.5 || (least > best.w - 0.5 && m >= best.m))) || ++steps > 40000 || d + room[i] < need) return; }
      if (d >= need) { const counts = Object.entries(c).map(([b, n]) => [+b, n]), bases = share(counts, hp, B, want); if (bases.length >= want) { const more = allowed(p, mid, on); if (more) { best = { m, w, k: number(c), on: [...on, ...more], counts, bases }; return; } } }
      if (i === G.length) return;
      for (const q of G[i]) go(i + 1, [...on, ...q.on], sum({ ...c }, q.l), m + q.m, d + q.d, w + q.w);
      go(i + 1, on, c, m, d, w);
    };
    go(0, [], {}, 0, 0, 0); return best;
  }
  // The first choice. Never with IR or TV seekers or retarded bombs. As many bases as possible; then the best multiplier, but GNSS bombs when theirs is at most 10 per cent lower; and of
  // all that are within 5 per cent of that one, the load with the fewest bombs. Two kinds together only when that saves bombs.
  const count = l => l.reduce((t, q) => t + q[1], 0), OUT = 4 | 16, GNSS = 8;
  const worthAt = k => { let a = LOW, b = FAR[3][0]; for (let i = 0; i < 60; i++) { const c = (a + b) / 2; if (rate(c) >= k) a = c; else b = c; } return a; };        // the most that bombs may be worth for this multiplier
  function first(p, want, hp, B, all) {
    const fine = all.filter(r => r.counts.every(([b]) => !(B[b][5] & OUT))), isG = r => r.counts.every(([b]) => B[b][5] & GNSS), most = l => Math.max(0, ...l.map(r => r.bases.length));
    const less = (a, b) => !b || a.w < b.w - 0.5 || (a.w < b.w + 0.5 && a.m < b.m) ? a : b, few = (a, b) => !b || count(a.counts) < count(b.counts) || (count(a.counts) === count(b.counts) && less(a, b) === a) ? a : b;
    const U = p.S && units(p), types = U ? [...new Set(U.out.flat().flatMap(q => q.l.map(z => z[0])))].filter(b => !(B[b][5] & OUT)) : [];
    const pairs = l => ['plain', 'guided', 'fire'].flatMap(k => { const T = l.filter(b => kindOf(B[b][5]) === k).sort((a, b) => B[b][3] - B[a][3] || B[a][1] - B[b][1]).filter((b, i, q) => !i || B[b][3] !== B[q[i - 1]][3]).slice(0, 8); return T.flatMap((a, i) => T.slice(i + 1).map(b => [a, b])); });
    const mixed = (l, n, limit, k) => { let r = null; for (const t of pairs(l)) { const q = search(p, U.out, U.mid, t, n, hp, B, k ? limit : Math.min(limit, r ? r.w : Infinity), k); if (q && q.counts.length > 1) r = k ? few(q, r) : less(q, r); } return r; };
    for (let n = want; n > 0; n--) {
      const here = fine.filter(r => r.bases.length >= n), G = here.filter(isG), gt = types.filter(b => B[b][5] & GNSS);
      let best = here.reduce((t, r) => less(r, t), null), bestG = G.reduce((t, r) => less(r, t), null);
      const mix = U && mixed(types, n, best ? best.w * 0.95 : Infinity); if (mix) { here.push(mix); best = less(mix, best); }
      const mixG = U && mixed(gt, n, bestG ? bestG.w * 0.95 : Infinity); if (mixG) { G.push(mixG); bestG = less(mixG, bestG); }
      if (!best) continue;
      const g = bestG && rate(bestG.w) >= 0.9 * rate(best.w) - 1e-9, from = g ? bestG : best, limit = Math.min(worthAt(0.95 * rate(from.w)), g ? worthAt(0.9 * rate(best.w)) : Infinity) + 0.5;
      let pick = (g ? G : here).filter(r => r.w <= limit).reduce((t, r) => few(r, t), null) || from;
      if (U && count(pick.counts) > 1) { const q = mixed(g ? gt : types, n, limit, count(pick.counts) - 1); if (q) pick = few(q, pick); }
      return pick;
    }
    return null;
  }
  // -> every sensible load, the first choice, then those with the best reward, those with IR or TV bombs after all others: { kind, n (bases it destroys), m (kg), w, mult (0..10, as the game shows it), pay, on: [[slot, entry], ...] or null, counts, bases }
  function plan(p, want, hp, B) {
    const out = [], same = new Set(), put = r => { const k = JSON.stringify([r.counts, r.on && r.on.length]); if (!same.has(k)) { same.add(k); out.push(r); } };
    const kindsOf = l => { const k = new Set(l.map(([b]) => kindOf(B[b][5]))); return k.size > 1 ? 'mixed' : [...k][0]; };
    if (p.F) for (const [counts, m] of p.F) { const bases = share(counts, hp, B, want); if (bases.length) put({ m, w: worth(counts, B), on: null, counts, bases }); }
    if (p.S) {
      const { out: U, mid } = units(p), types = [...new Set(U.flat().flatMap(q => q.l.map(z => z[0])))]; let top = null, topAll = null;
      const better = (r, t) => !t || r.bases.length > t.bases.length || (r.bases.length === t.bases.length && r.w < t.w);
      for (const b of types) for (let n = want; n > 0; n--) { const r = search(p, U, mid, [b], n, hp, B); if (r) { put(r); if (better(r, topAll)) topAll = r; if (!(B[b][5] & 4) && better(r, top)) top = r; break; } }
      // Two kinds together only when that destroys more bases or is worth at least 5 per cent less: one kind is easier to drop. Of bombs with the same damage the lightest is enough.
      for (const [kind, seek] of [['plain', 0], ['guided', 0], ['guided', 4], ['fire', 0]]) {
        const ref = seek ? topAll : top, T = types.filter(b => kindOf(B[b][5]) === kind && (seek || !(B[b][5] & 4))).sort((a, b) => B[b][3] - B[a][3] || B[a][1] - B[b][1]).filter((b, i, l) => !i || B[b][3] !== B[l[i - 1]][3]).slice(0, 8); let mix = null;
        for (let n = want; n > 0 && !mix && n >= (ref ? ref.bases.length : 1); n--) { const lim = ref && ref.bases.length === n ? ref.w * 0.95 : Infinity; for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { if (seek && !((B[T[i]][5] | B[T[j]][5]) & 4)) continue; const r = search(p, U, mid, [T[i], T[j]], n, hp, B, Math.min(lim, mix ? mix.w : Infinity)); if (r) mix = r; } }
        if (mix) put(mix);
      }
    }
    const top1 = first(p, want, hp, B, out); if (top1) put(top1);
    for (const r of out) { r.kind = kindsOf(r.counts); r.seeks = seeks(r.counts, B); r.n = r.bases.length; const k = rate(r.w) * (p.f ? FIGHTER : 1); r.mult = 10 * k; r.pay = k * r.n * hp; }
    const lead = top1 && JSON.stringify(top1.counts), isTop = r => r === top1 || (!out.includes(top1) && JSON.stringify(r.counts) === lead);
    return out.sort((a, b) => isTop(b) - isTop(a) || a.seeks - b.seeks || b.n - a.n || (Math.abs(b.pay - a.pay) > 1 ? b.pay - a.pay : a.m - b.m));
  }
  return { health, perBase, plan, share, rate };
})();
if (typeof module !== 'undefined') module.exports = window.NORM_BOMBS;
