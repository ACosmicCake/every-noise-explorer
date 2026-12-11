"use strict";
/* Five ways a genre can fail to fit in. Each is a 0-100 percentile (100 = weirdest).

   alone   far from its nearest neighbours in the five sound scores
   offmap  far from anything the 300 most popular genres sound like
   clash   scores that rarely go together, even if each one is ordinary
   misfit  sounds unlike the rest of its own family (null without a family tag)
   name    even the most common word in its name is rare, so it names no known style */
(function (root) {
const SOUND = ["electric", "bouncy", "energy", "dynamics", "instrumental"], D = SOUND.length;
const HITS = 300, NEAR = 8, NEAR_HITS = 5;

function percentile(v) { // ties share their average position
  const n = v.length, idx = [...v.keys()].sort((a, b) => v[a] - v[b]), out = new Array(n);
  for (let i = 0; i < n;) {
    let j = i; while (j < n && v[idx[j]] === v[idx[i]]) j++;
    const p = n > 1 ? (i + j - 1) / 2 / (n - 1) * 100 : 50;
    for (; i < j; i++) out[idx[i]] = p;
  }
  return out;
}
function normInv(p) { // Acklam's approximation to the normal quantile
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
    b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
    c = [-.007784894002430293, -.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
    d = [.007784695709041462, .3224671290700398, 2.445134137142996, 3.754408661907416];
  if (p < .02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  if (p > 1 - .02425) return -normInv(1 - p);
  const q = p - .5, r = q * q;
  return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
}
function invert(M) {
  const n = M.length, A = M.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    const f = A[i][i]; A[i] = A[i].map(v => v / f);
    for (let r = 0; r < n; r++) if (r !== i) { const m = A[r][i]; A[r] = A[r].map((v, j) => v - m * A[i][j]); }
  }
  return A.map(r => r.slice(n));
}
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

// A k-d tree over n points with `dims` scores each (at(j, c) is point j's score c), for finding each point's nearest
// without comparing every pair. visit(i, add, far): add(j) is called with every point that could be among i's nearest
// (never i itself), near side first; far(d2) says whether a part of the space at least d2 (squared) away can still hold one.
function kdTree(n, dims, at) {
  const ids = Int32Array.from({ length: n }, (_, j) => j), lo = new Int32Array(n), hi = new Int32Array(n), ax = new Uint8Array(n);
  const build = (a, b, depth) => { // ids[a..b) into a subtree; its root is ids[m]
    if (a >= b) return -1;
    const m = (a + b) >> 1, c = depth % dims;
    ids.subarray(a, b).sort((x, y) => at(x, c) - at(y, c) || x - y);
    ax[m] = c; lo[m] = build(a, m, depth + 1); hi[m] = build(m + 1, b, depth + 1);
    return m;
  };
  const root = build(0, n, 0);
  const off = new Float64Array(dims); // how far i is outside the current box on each score: their squares add up to rd
  return function visit(i, add, far) {
    const go = (m, rd) => {
      if (m < 0) return;
      const j = ids[m], c = ax[m], t = at(i, c) - at(j, c);
      if (j !== i) add(j);
      const was = off[c], rd2 = rd - was * was + t * t;
      if (t < 0) go(lo[m], rd); else go(hi[m], rd);
      if (!far(rd2 * (1 - 1e-9))) return; // a hair under, so rounding never leaves out a tie
      off[c] = t;
      if (t < 0) go(hi[m], rd2); else go(lo[m], rd2);
      off[c] = was;
    };
    off.fill(0);
    go(root, 0);
  };
}

function nearestMean(Z, n, count, take, skipSelf) { // mean distance to the `take` nearest of the first `count`
  const out = new Array(n), best = new Float64Array(take);
  const add = (i, j) => {
    let d = 0;
    for (let c = 0; c < D; c++) { const t = Z[i * D + c] - Z[j * D + c]; d += t * t; }
    if (d >= best[take - 1]) return;
    let k = take - 1; while (k > 0 && best[k - 1] > d) { best[k] = best[k - 1]; k--; }
    best[k] = d;
  };
  // against all of them, through a k-d tree: the same answer as comparing every pair, which took seconds on a phone
  const visit = count === n ? kdTree(n, D, (j, c) => Z[j * D + c]) : null;
  for (let i = 0; i < n; i++) {
    best.fill(Infinity);
    if (visit) { visit(i, j => add(i, j), t2 => t2 < best[take - 1]); if (!skipSelf) add(i, i); }
    else for (let j = 0; j < count; j++) { if (skipSelf && i === j) continue; add(i, j); }
    let s = 0; for (const d of best) s += Math.sqrt(d);
    out[i] = s / take;
  }
  return out;
}

function nameRarity(names) {
  const words = names.map(n => [...new Set(n.split(/[\s&]+/).filter(Boolean))]);
  const df = new Map();
  for (const ws of words) for (const w of ws) df.set(w, (df.get(w) || 0) + 1);
  const stems = [...df].filter(([w, c]) => c >= 12 && w.length >= 3).map(([w]) => w);
  const freq = new Map();
  for (const [w, c] of df) { // "indietronica" counts as containing the common word "indie"
    let m = c;
    for (const s of stems) if (w.length > s.length && (w.startsWith(s) || w.endsWith(s))) m = Math.max(m, df.get(s));
    freq.set(w, m);
  }
  return words.map(ws => { const f = ws.map(w => Math.log(freq.get(w))); return -Math.max(...f) - .15 * mean(f); });
}

function compute(G) {
  const n = G.length, cols = SOUND.map(k => G.map(g => g[k]));
  const Z = new Float64Array(n * D);
  cols.forEach((c, j) => { const m = mean(c), s = sd(c); for (let i = 0; i < n; i++) Z[i * D + j] = (c[i] - m) / s; });

  const alone = percentile(nearestMean(Z, n, n, NEAR, true));
  const offmap = percentile(nearestMean(Z, n, Math.min(HITS, n), NEAR_HITS, true)); // G is in popularity order

  // clash: how surprising the joint scores are beyond how surprising each is alone
  const Q = cols.map(c => percentile(c).map(p => normInv(Math.min(.9992, Math.max(.0008, p / 100)))));
  const R = Q.map(a => Q.map(b => mean(a.map((v, i) => v * b[i])) / (sd(a) * sd(b)))), inv = invert(R);
  const clash = percentile(G.map((_, i) => {
    let s = 0;
    for (let a = 0; a < D; a++) for (let b = 0; b < D; b++) s += Q[a][i] * (inv[a][b] - (a === b ? 1 : 0)) * Q[b][i];
    return s;
  }));

  // misfit: must be an outlier in every family it carries, so keep the lowest
  const fam = new Map();
  G.forEach((g, i) => g.families.forEach(f => (fam.get(f) || fam.set(f, []).get(f)).push(i)));
  const low = new Array(n).fill(null);
  for (const ids of fam.values()) {
    const mid = [], spread = [];
    for (let c = 0; c < D; c++) { const v = ids.map(i => Z[i * D + c]); mid.push(median(v)); spread.push(Math.max(.25, sd(v))); }
    const p = percentile(ids.map(i => { let s = 0; for (let c = 0; c < D; c++) s += ((Z[i * D + c] - mid[c]) / spread[c]) ** 2; return s; }));
    ids.forEach((i, k) => { low[i] = low[i] === null ? p[k] : Math.min(low[i], p[k]); });
  }
  const tagged = [...G.keys()].filter(i => low[i] !== null), mp = percentile(tagged.map(i => low[i])), misfit = new Array(n).fill(null);
  tagged.forEach((i, k) => { misfit[i] = mp[k]; });

  const name = percentile(nameRarity(G.map(g => g.genre)));
  return { Z, D, SOUND, Q, R, of: G.map((_, i) => ({ alone: alone[i], offmap: offmap[i], clash: clash[i], misfit: misfit[i], name: name[i] })) };
}
root.WeirdMetrics = { compute, percentile };
})(globalThis);
