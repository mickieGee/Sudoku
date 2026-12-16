// Solvers: a fast backtracking counter (for uniqueness) and a "human" logic
// solver that grades how hard a puzzle is by the techniques it needs.
import { CELLS, ALL, PEERS, UNITS, bitCount, bitOf } from './board.js';

// ---------- Backtracking ----------

function initCandidates(grid) {
  const cand = new Uint16Array(CELLS).fill(ALL);
  for (let i = 0; i < CELLS; i++) {
    const v = grid[i];
    if (!v) continue;
    const b = bitOf(v);
    if (!(cand[i] & b)) return null; // contradiction
    cand[i] = b;
    for (const p of PEERS[i]) {
      if (grid[p] === v) return null;
      cand[p] &= ~b;
    }
  }
  return cand;
}

/**
 * Count solutions up to `limit`. Optionally collect the first solution and
 * shuffle digit order with `rng` (used to build random full grids).
 */
export function countSolutions(grid, limit = 2, opts = {}) {
  const g = Int8Array.from(grid);
  const cand = initCandidates(g);
  if (!cand) return 0;
  let count = 0;
  const rng = opts.rng;

  function search() {
    // pick the empty cell with the fewest candidates (MRV)
    let best = -1, bestN = 10;
    for (let i = 0; i < CELLS; i++) {
      if (g[i]) continue;
      let m = ALL;
      for (const p of PEERS[i]) if (g[p]) m &= ~bitOf(g[p]);
      const n = bitCount(m);
      if (n < bestN) { bestN = n; best = i; if (n <= 1) break; }
      cand[i] = m;
    }
    if (best < 0) {
      count++;
      if (count === 1 && opts.out) opts.out.set(g);
      return count >= limit;
    }
    if (bestN === 0) return false;
    let m = 0;
    { let mm = ALL; for (const p of PEERS[best]) if (g[p]) mm &= ~bitOf(g[p]); m = mm; }
    const digits = [];
    for (let d = 1; d <= 9; d++) if (m & bitOf(d)) digits.push(d);
    if (rng) shuffle(digits, rng);
    for (const d of digits) {
      g[best] = d;
      if (search()) return true;
    }
    g[best] = 0;
    return false;
  }
  search();
  return count;
}

export function solve(grid) {
  const out = new Int8Array(CELLS);
  return countSolutions(grid, 1, { out }) ? out : null;
}

export function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- Logic grader ----------
// Technique levels:
//   1 = naked & hidden singles
//   2 = locked candidates (pointing / claiming)
//   3 = naked & hidden pairs/triples
//   4 = X-wing / swordfish
// Returns { solved, level } where level is the hardest technique needed.
// solved=false means the puzzle needs more than these techniques.

export const MAX_LEVEL = 4;

export function grade(grid, maxLevel = MAX_LEVEL) {
  const g = Int8Array.from(grid);
  const cand = initCandidates(g);
  if (!cand) return { solved: false, level: Infinity };
  for (let i = 0; i < CELLS; i++) if (g[i]) cand[i] = 0;
  let level = 0;
  let empty = 0;
  for (let i = 0; i < CELLS; i++) if (!g[i]) empty++;

  const place = (i, d) => {
    g[i] = d; cand[i] = 0; empty--;
    const b = bitOf(d);
    for (const p of PEERS[i]) cand[p] &= ~b;
  };

  const singles = () => {
    let progress = false;
    for (let i = 0; i < CELLS; i++) {
      if (g[i]) continue;
      const m = cand[i];
      if (m === 0) return -1;
      if ((m & (m - 1)) === 0) { place(i, 31 - Math.clz32(m) + 1); progress = true; }
    }
    for (const u of UNITS) {
      for (let d = 1; d <= 9; d++) {
        const b = bitOf(d);
        let where = -1, n = 0, done = false;
        for (const i of u) {
          if (g[i] === d) { done = true; break; }
          if (cand[i] & b) { n++; where = i; }
        }
        if (done) continue;
        if (n === 0) return -1;
        if (n === 1) { place(where, d); progress = true; }
      }
    }
    return progress ? 1 : 0;
  };

  const lockedCandidates = () => {
    let progress = false;
    // box (18..26) against row (0..8) and col (9..17)
    for (let bx = 18; bx < 27; bx++) {
      const bu = UNITS[bx];
      for (let d = 1; d <= 9; d++) {
        const b = bitOf(d);
        const cells = bu.filter((i) => cand[i] & b);
        if (cells.length < 2) continue;
        const r = (cells[0] / 9) | 0, c = cells[0] % 9;
        const sameRow = cells.every((i) => ((i / 9) | 0) === r);
        const sameCol = cells.every((i) => i % 9 === c);
        const line = sameRow ? UNITS[r] : sameCol ? UNITS[9 + c] : null;
        if (!line) continue;
        for (const i of line) {
          if (!bu.includes(i) && cand[i] & b) { cand[i] &= ~b; progress = true; }
        }
      }
    }
    // claiming: line digit confined to one box
    for (let li = 0; li < 18; li++) {
      const lu = UNITS[li];
      for (let d = 1; d <= 9; d++) {
        const b = bitOf(d);
        const cells = lu.filter((i) => cand[i] & b);
        if (cells.length < 2) continue;
        const bxOf = (i) => (((i / 27) | 0) * 3) + (((i % 9) / 3) | 0);
        const bxi = bxOf(cells[0]);
        if (!cells.every((i) => bxOf(i) === bxi)) continue;
        for (const i of UNITS[18 + bxi]) {
          if (!lu.includes(i) && cand[i] & b) { cand[i] &= ~b; progress = true; }
        }
      }
    }
    return progress;
  };

  const subsets = () => {
    let progress = false;
    for (const u of UNITS) {
      const open = u.filter((i) => !g[i]);
      // naked pairs & triples
      for (const size of [2, 3]) {
        combos(open, size, (set) => {
          let m = 0;
          for (const i of set) m |= cand[i];
          if (bitCount(m) !== size) return;
          for (const i of open) {
            if (set.includes(i)) continue;
            if (cand[i] & m) { cand[i] &= ~m; progress = true; }
          }
        });
      }
      // hidden pairs & triples
      const digits = [];
      for (let d = 1; d <= 9; d++) if (open.some((i) => cand[i] & bitOf(d))) digits.push(d);
      for (const size of [2, 3]) {
        combos(digits, size, (ds) => {
          let dm = 0;
          for (const d of ds) dm |= bitOf(d);
          const cells = open.filter((i) => cand[i] & dm);
          if (cells.length !== size) return;
          for (const i of cells) {
            if (cand[i] & ~dm) { cand[i] &= dm; progress = true; }
          }
        });
      }
    }
    return progress;
  };

  const fish = () => {
    let progress = false;
    for (const size of [2, 3]) {
      for (const byRow of [true, false]) {
        for (let d = 1; d <= 9; d++) {
          const b = bitOf(d);
          const lines = [];
          for (let k = 0; k < 9; k++) {
            let mask = 0;
            for (let j = 0; j < 9; j++) {
              const i = byRow ? k * 9 + j : j * 9 + k;
              if (cand[i] & b) mask |= 1 << j;
            }
            const n = bitCount(mask);
            if (n >= 2 && n <= size) lines.push({ k, mask });
          }
          combos(lines, size, (set) => {
            let cover = 0;
            for (const l of set) cover |= l.mask;
            if (bitCount(cover) !== size) return;
            const ks = set.map((l) => l.k);
            for (let j = 0; j < 9; j++) {
              if (!(cover & (1 << j))) continue;
              for (let k = 0; k < 9; k++) {
                if (ks.includes(k)) continue;
                const i = byRow ? k * 9 + j : j * 9 + k;
                if (cand[i] & b) { cand[i] &= ~b; progress = true; }
              }
            }
          });
        }
      }
    }
    return progress;
  };

  const techniques = [null, singles, lockedCandidates, subsets, fish];
  while (empty > 0) {
    const s = singles();
    if (s < 0) return { solved: false, level: Infinity };
    if (s > 0) { level = Math.max(level, 1); continue; }
    let advanced = false;
    for (let t = 2; t <= maxLevel; t++) {
      if (techniques[t]()) { level = Math.max(level, t); advanced = true; break; }
    }
    if (!advanced) return { solved: false, level };
  }
  return { solved: true, level };
}

function combos(arr, k, fn, start = 0, acc = []) {
  if (acc.length === k) { fn(acc.slice()); return; }
  for (let i = start; i <= arr.length - (k - acc.length); i++) {
    acc.push(arr[i]);
    combos(arr, k, fn, i + 1, acc);
    acc.pop();
  }
}
