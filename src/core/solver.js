// Backtracking solver: counts solutions (for uniqueness) and builds random grids.
// The technique-based solver that grades puzzles and finds hints is in logic.js.
import { CELLS, ALL, PEERS, bitCount, bitOf } from './board.js';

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

