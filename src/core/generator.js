// Random puzzle generator with a guaranteed unique solution.
// Difficulty is the hardest logic technique a player needs (see logic.js), so
// every puzzle can be finished without guessing.
import { CELLS } from './board.js';
import { countSolutions, shuffle, solve } from './solver.js';
import { EXPERT_BANK } from './expert-bank.js';
import { grade } from './logic.js';

export const DIFFICULTIES = {
  easy:   { label: 'Easy',   minLevel: 1, maxLevel: 1, minClues: 36 },
  medium: { label: 'Medium', minLevel: 1, maxLevel: 1, minClues: 28 },
  hard:   { label: 'Hard',   minLevel: 2, maxLevel: 3, minClues: 22 },
  expert: { label: 'Expert', minLevel: 4, maxLevel: 4, minClues: 17 },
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
 * Remove clues (in 180-degree symmetric pairs) while the puzzle can still be
 * solved with techniques up to diff.maxLevel, which also keeps it unique.
 */
export function dig(full, diff, rng) {
  const puzzle = Int8Array.from(full);
  let clues = puzzle.reduce((n, v) => n + (v ? 1 : 0), 0);
  for (const i of shuffle(Array.from({ length: 41 }, (_, k) => k), rng)) { // 0..40 covers pairs incl. centre
    if (!puzzle[i]) continue;
    const j = CELLS - 1 - i;
    const n = i === j ? 1 : 2;
    if (clues - n < diff.minClues) continue;
    const a = puzzle[i], b = puzzle[j];
    puzzle[i] = 0; puzzle[j] = 0;
    if (grade(puzzle, diff.maxLevel).solved) clues -= n;
    else { puzzle[i] = a; puzzle[j] = b; }
  }
  return puzzle;
}

/**
 * Shuffle a puzzle into a different-looking one that is exactly as hard:
 * renumber the digits, reorder rows and columns within and between their
 * bands, and maybe mirror it over the diagonal.
 */
export function scramble(puzzle, rng) {
  const digits = [0, ...shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng)];
  const lines = () => shuffle([0, 1, 2], rng).flatMap((b) => shuffle([0, 1, 2], rng).map((k) => b * 3 + k));
  const rows = lines(), cols = lines(), flip = rng() < 0.5;
  return Int8Array.from({ length: CELLS }, (_, i) => {
    const r = rows[(i / 9) | 0], c = cols[i % 9];
    return digits[puzzle[flip ? c * 9 + r : r * 9 + c]];
  });
}

/** Generate a puzzle. Returns { puzzle, solution, difficulty, seed }. */
export function generate(difficulty = 'medium', seed = (Math.random() * 2 ** 32) >>> 0) {
  const diff = DIFFICULTIES[difficulty] || DIFFICULTIES.medium;
  const rng = mulberry32(seed);
  let puzzle, solution;
  if (diff === DIFFICULTIES.expert) {
    // Fewer than 1 in 100 random puzzles need an X-wing or swordfish and
    // nothing harder. That search is too slow on a phone, so start from one
    // that was found beforehand (tools/make-expert-bank.mjs) and scramble it.
    puzzle = scramble([...EXPERT_BANK[Math.floor(rng() * EXPERT_BANK.length)]].map(Number), rng);
    solution = solve(puzzle);
  } else {
    do {
      solution = randomSolution(rng);
      puzzle = dig(solution, diff, rng);
    } while (grade(puzzle, diff.maxLevel).level < diff.minLevel);
  }
  return { puzzle: Array.from(puzzle), solution: Array.from(solution), difficulty, seed };
}
