// Finds classic puzzles that need an X-wing or swordfish and nothing harder.
// Prints one puzzle per line. Usage: node tools/make-expert-bank.mjs COUNT SEED
// Put the output in src/core/expert-bank.js.
import { DIFFICULTIES, dig, mulberry32, randomSolution } from '../src/core/generator.js';
import { grade } from '../src/core/logic.js';
import { shuffle } from '../src/core/solver.js';

const [count, seed] = process.argv.slice(2).map(Number);
const diff = DIFFICULTIES.expert;
const rng = mulberry32(seed);
const cells = Array.from({ length: 81 }, (_, i) => i);

for (let found = 0; found < count;) {
  const solution = randomSolution(rng);
  let puzzle = dig(solution, diff, rng);
  let level = grade(puzzle).level;
  // put a few numbers back, remove others, and keep what got harder
  for (let k = 0; k < 30 && level < diff.minLevel; k++) {
    const next = Int8Array.from(puzzle);
    for (const i of shuffle(cells.filter((i) => !next[i]), rng).slice(0, 4)) {
      next[i] = solution[i];
      next[80 - i] = solution[80 - i];
    }
    const dug = dig(next, diff, rng);
    const l = grade(dug).level;
    if (l >= level) { puzzle = dug; level = l; }
  }
  if (level === diff.minLevel) { console.log(puzzle.join('')); found++; }
}
