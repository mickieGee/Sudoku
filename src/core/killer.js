// Killer sudoku: classic rules plus cages. Digits in a cage don't repeat and
// add up to the cage's sum. The generator builds random cages over a random
// solution, then adds givens until it can be solved with the techniques that
// belong to the level (see logic.js).
import { CELLS, ALL, PEERS, UNITS, bitOf, bitCount } from './board.js';
import { randomSolution, mulberry32 } from './generator.js';
import { shuffle } from './solver.js';
import { grade } from './logic.js';

// tries = how many puzzles to compare; the one with the fewest givens wins
export const KILLER_DIFFICULTIES = {
  easy:   { label: 'Easy',   minLevel: 1, maxLevel: 1, sizes: [2, 2, 2, 3, 3],    extraGivens: 4, tries: 3 },
  medium: { label: 'Medium', minLevel: 2, maxLevel: 2, sizes: [2, 2, 3, 3, 3, 4], extraGivens: 0, tries: 3 },
  hard:   { label: 'Hard',   minLevel: 3, maxLevel: 3, sizes: [2, 3, 3, 4, 4, 5], extraGivens: 0, tries: 3 },
  expert: { label: 'Expert', minLevel: 4, maxLevel: 4, sizes: [3, 3, 4, 4, 5, 5], extraGivens: 0, tries: 1 },
};

// combos[k][s] = masks of k distinct digits (1..9) summing to s
const COMBOS = Array.from({ length: 10 }, () => Array.from({ length: 46 }, () => []));
for (let m = 1; m <= ALL; m++) {
  let s = 0;
  for (let d = 1; d <= 9; d++) if (m & bitOf(d)) s += d;
  COMBOS[bitCount(m)][s].push(m);
}

const FULL_COMBOS = (size, sum) => (sum >= 0 && sum <= 45 ? COMBOS[size][sum] : []);

/**
 * Count solutions (up to limit) with constraint propagation: peer elimination,
 * cage-combination pruning and hidden singles, then branch on the cell with
 * the fewest candidates. Collects the first two solutions in `out`.
 * Independent of logic.js; the tests use it to double-check uniqueness.
 */
export function countKillerSolutions(grid, cages, limit = 2, out = [], budget = Infinity) {
  let nodes = 0;
  const cageOf = new Int16Array(CELLS).fill(-1);
  cages.forEach((c, k) => c.cells.forEach((i) => { cageOf[i] = k; }));
  const combos = cages.map((c) => FULL_COMBOS(c.cells.length, c.sum));
  let count = 0;

  function propagate(g, cand) {
    let changed = true;
    while (changed) {
      changed = false;
      // cages: a digit is allowed if some full combination containing the
      // placed digits can still be completed by the open cells
      for (let k = 0; k < cages.length; k++) {
        const cells = cages[k].cells;
        let placed = 0, openUnion = 0;
        for (const i of cells) { if (g[i]) placed |= bitOf(g[i]); else openUnion |= cand[i]; }
        let allowed = 0;
        for (const m of combos[k]) {
          if ((m & placed) !== placed) continue;
          const rest = m & ~placed;
          let ok = true;
          for (const i of cells) if (!g[i] && !(cand[i] & rest)) { ok = false; break; }
          if (ok && (rest & openUnion) === rest) allowed |= rest;
        }
        for (const i of cells) {
          if (g[i]) continue;
          const m = cand[i] & allowed;
          if (m !== cand[i]) { cand[i] = m; changed = true; }
        }
      }
      // naked singles
      for (let i = 0; i < CELLS; i++) {
        if (g[i]) continue;
        const m = cand[i];
        if (!m) return false;
        if (!(m & (m - 1))) {
          const d = 32 - Math.clz32(m);
          g[i] = d; cand[i] = 0; changed = true;
          for (const p of PEERS[i]) {
            if (g[p] === d) return false;
            cand[p] &= ~m;
          }
        }
      }
      // hidden singles
      for (const u of UNITS) {
        let seen = 0, twice = 0, placed = 0;
        for (const i of u) {
          if (g[i]) { placed |= bitOf(g[i]); continue; }
          twice |= seen & cand[i];
          seen |= cand[i];
        }
        if (((seen | placed) & ALL) !== ALL) return false;
        const once = seen & ~twice & ~placed;
        if (!once) continue;
        for (const i of u) {
          if (!g[i] && cand[i] & once) {
            const m = cand[i] & once;
            if (m & (m - 1)) return false; // two digits forced into one cell
            if (cand[i] !== m) { cand[i] = m; changed = true; }
          }
        }
      }
    }
    return true;
  }

  function search(g, cand) {
    if (++nodes > budget) { count = -1; return true; }
    if (!propagate(g, cand)) return false;
    let best = -1, bestN = 10;
    for (let i = 0; i < CELLS; i++) {
      if (g[i]) continue;
      const n = bitCount(cand[i]);
      if (n < bestN) { bestN = n; best = i; if (n === 2) break; }
    }
    if (best < 0) {
      count++;
      if (out.length < 2) out.push(Int8Array.from(g));
      return count >= limit;
    }
    for (let d = 1; d <= 9; d++) {
      if (!(cand[best] & bitOf(d))) continue;
      const g2 = Int8Array.from(g), c2 = Uint16Array.from(cand);
      c2[best] = bitOf(d);
      if (search(g2, c2)) return true;
    }
    return false;
  }

  const g = Int8Array.from(grid);
  const cand = new Uint16Array(CELLS);
  for (let i = 0; i < CELLS; i++) {
    if (g[i]) continue;
    let m = ALL;
    for (const p of PEERS[i]) if (g[p]) m &= ~bitOf(g[p]);
    cand[i] = m;
  }
  search(g, cand);
  return count;
}

const NEIGHBOURS = Array.from({ length: CELLS }, (_, i) => {
  const r = (i / 9) | 0, c = i % 9, n = [];
  if (r > 0) n.push(i - 9);
  if (r < 8) n.push(i + 9);
  if (c > 0) n.push(i - 1);
  if (c < 8) n.push(i + 1);
  return n;
});

/** Split the grid into cages of connected cells with no repeated digit. */
export function makeCages(solution, sizes, rng) {
  const cageOf = new Int16Array(CELLS).fill(-1);
  const cages = [];
  for (const start of shuffle(Array.from({ length: CELLS }, (_, i) => i), rng)) {
    if (cageOf[start] >= 0) continue;
    const target = sizes[Math.floor(rng() * sizes.length)];
    const cells = [start];
    let digits = bitOf(solution[start]);
    cageOf[start] = cages.length;
    while (cells.length < target) {
      const options = [];
      for (const c of cells) for (const n of NEIGHBOURS[c]) {
        if (cageOf[n] < 0 && !(digits & bitOf(solution[n]))) options.push(n);
      }
      if (!options.length) break;
      const pick = options[Math.floor(rng() * options.length)];
      cells.push(pick);
      cageOf[pick] = cages.length;
      digits |= bitOf(solution[pick]);
    }
    cages.push(cells);
  }
  // Merge single cells into a neighbouring cage where the digit fits.
  for (let k = 0; k < cages.length; k++) {
    if (cages[k].length !== 1) continue;
    const i = cages[k][0];
    for (const n of shuffle(NEIGHBOURS[i].slice(), rng)) {
      const other = cageOf[n];
      const cells = cages[other];
      if (cells.length >= 6 || cells.some((c) => solution[c] === solution[i])) continue;
      cells.push(i);
      cageOf[i] = other;
      cages[k] = [];
      break;
    }
  }
  return cages
    .filter((c) => c.length)
    .map((cells) => {
      cells.sort((a, b) => a - b);
      return { cells, sum: cells.reduce((s, i) => s + solution[i], 0) };
    });
}

/** The givens needed to solve these cages with techniques up to maxLevel. */
function addGivens(solution, cages, maxLevel, rng) {
  const puzzle = new Int8Array(CELLS);
  const givens = [];
  for (;;) {
    const r = grade(puzzle, maxLevel, cages);
    if (r.solved) break;
    // stuck: give away one of the cells that couldn't be worked out
    const open = [];
    for (let i = 0; i < CELLS; i++) if (!r.grid[i]) open.push(i);
    const i = open[Math.floor(rng() * open.length)];
    puzzle[i] = solution[i];
    givens.push(i);
  }
  // later givens can make earlier ones unnecessary
  for (const i of givens) {
    puzzle[i] = 0;
    if (!grade(puzzle, maxLevel, cages).solved) puzzle[i] = solution[i];
  }
  return puzzle;
}

export function generateKiller(difficulty = 'medium', seed = (Math.random() * 2 ** 32) >>> 0) {
  const diff = KILLER_DIFFICULTIES[difficulty] || KILLER_DIFFICULTIES.medium;
  const rng = mulberry32(seed);
  let best = null;
  for (let found = 0; found < diff.tries;) {
    const solution = randomSolution(rng);
    const cages = makeCages(solution, diff.sizes, rng);
    const puzzle = addGivens(solution, cages, diff.maxLevel, rng);
    if (grade(puzzle, diff.maxLevel, cages).level < diff.minLevel) continue;
    found++;
    const givens = puzzle.filter((v) => v).length;
    if (!best || givens < best.givens) best = { solution, cages, puzzle, givens };
  }
  const { solution, cages, puzzle } = best;
  // Easy gets a few extra numbers to start from.
  const empty = shuffle(Array.from({ length: CELLS }, (_, i) => i).filter((i) => !puzzle[i]), rng);
  for (const i of empty.slice(0, diff.extraGivens)) puzzle[i] = solution[i];

  return {
    variant: 'killer',
    puzzle: Array.from(puzzle),
    solution: Array.from(solution),
    cages,
    difficulty,
    seed,
  };
}
