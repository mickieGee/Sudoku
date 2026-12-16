// Random puzzle generator with a guaranteed unique solution.
// Difficulty is controlled by the logic techniques a player needs (see grade()).
import { CELLS } from './board.js';
import { countSolutions, grade, shuffle } from './solver.js';

export const DIFFICULTIES = {
  easy:   { label: 'Easy',   maxLevel: 1, minLevel: 1, minClues: 36, needsBeyond: false },
  medium: { label: 'Medium', maxLevel: 1, minLevel: 1, minClues: 28, needsBeyond: false },
  hard:   { label: 'Hard',   maxLevel: 3, minLevel: 2, minClues: 22, needsBeyond: false },
  expert: { label: 'Expert', maxLevel: 4, minLevel: 4, minClues: 17, needsBeyond: true },
};

// Small seedable RNG so a puzzle can be reproduced from its seed.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSolution(rng) {
  const out = new Int8Array(CELLS);
  countSolutions(new Int8Array(CELLS), 1, { rng, out });
  return out;
}

/**
 * Remove clues (in 180-degree symmetric pairs) while the puzzle keeps a unique
 * solution and stays within the allowed technique level.
 */
function dig(solution, diff, rng) {
  const puzzle = Int8Array.from(solution);
  const order = shuffle(Array.from({ length: 41 }, (_, i) => i), rng); // 0..40 covers pairs incl. centre
  let clues = CELLS;
  for (const i of order) {
    const j = CELLS - 1 - i;
    const n = i === j ? 1 : 2;
    if (clues - n < diff.minClues) continue;
    const a = puzzle[i], b = puzzle[j];
    puzzle[i] = 0; puzzle[j] = 0;
    let ok = countSolutions(puzzle, 2) === 1;
    if (ok && !diff.needsBeyond) ok = grade(puzzle, diff.maxLevel).solved;
    if (ok) clues -= n;
    else { puzzle[i] = a; puzzle[j] = b; }
  }
  return puzzle;
}

function fits(puzzle, diff) {
  if (diff.needsBeyond) {
    // Expert: not solvable with pairs/triples; needs fish or harder.
    const r = grade(puzzle, 3);
    return !r.solved;
  }
  const r = grade(puzzle, diff.maxLevel);
  return r.solved && r.level >= diff.minLevel;
}

/**
 * Generate a puzzle. Returns { puzzle, solution, difficulty, seed }.
 * Tries several times to hit the exact difficulty band; falls back to the
 * last candidate (still unique) if it runs out of attempts.
 */
export function generate(difficulty = 'medium', seed = (Math.random() * 2 ** 32) >>> 0) {
  const diff = DIFFICULTIES[difficulty] || DIFFICULTIES.medium;
  const rng = mulberry32(seed);
  let last = null;
  const deadline = Date.now() + 4000;
  for (let attempt = 0; attempt < 60; attempt++) {
    const solution = randomSolution(rng);
    const puzzle = dig(solution, diff, rng);
    last = { puzzle, solution };
    if (fits(puzzle, diff)) break;
    if (Date.now() > deadline) break;
  }
  return {
    puzzle: Array.from(last.puzzle),
    solution: Array.from(last.solution),
    difficulty,
    seed,
  };
}
