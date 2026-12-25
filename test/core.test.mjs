import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, DIFFICULTIES } from '../src/core/generator.js';
import { countSolutions } from '../src/core/solver.js';
import { grade, findHint } from '../src/core/logic.js';
import { describe } from '../src/ui/hints.js';
import { Game } from '../src/core/game.js';
import { PEERS, bitOf } from '../src/core/board.js';

const validSolution = (s) => {
  for (let i = 0; i < 81; i++) for (const p of PEERS[i]) if (s[i] === s[p]) return false;
  return s.every((v) => v >= 1 && v <= 9);
};

for (const d of Object.keys(DIFFICULTIES)) {
  test(`${d}: unique, consistent puzzles in the right band`, () => {
    for (let k = 0; k < 5; k++) {
      const g = generate(d, 500 + k);
      assert.ok(validSolution(g.solution));
      assert.equal(countSolutions(g.puzzle, 2), 1);
      g.puzzle.forEach((v, i) => v && assert.equal(v, g.solution[i]));
      const r = grade(g.puzzle);
      assert.ok(r.solved, 'solvable without guessing');
      assert.deepEqual(r.grid, Int8Array.from(g.solution));
      assert.ok(r.level >= DIFFICULTIES[d].minLevel && r.level <= DIFFICULTIES[d].maxLevel);
    }
  });
}

test('same seed gives same puzzle', () => {
  assert.deepEqual(generate('hard', 42).puzzle, generate('hard', 42).puzzle);
});

test('values, notes, undo and redo', () => {
  const p = generate('medium', 7);
  const g = new Game(p);
  const empties = p.puzzle.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  const [a, b] = empties;
  assert.ok(g.toggleNote([a, b], 5));
  assert.ok(g.notes[a] & bitOf(5) && g.notes[b] & bitOf(5));
  assert.ok(g.toggleNote([a, b], 5)); // both had it -> removed
  assert.equal(g.notes[a], 0);
  g.undo();
  assert.ok(g.notes[a] & bitOf(5));
  g.redo();
  assert.equal(g.notes[a], 0);
  // given cells are never edited
  const given = p.puzzle.findIndex((v) => v);
  assert.equal(g.setValue([given], 1), false);
  // auto-clear notes in peers
  const peer = [...PEERS[a]].find((i) => !p.puzzle[i]);
  g.toggleNote([peer], 3);
  g.setValue([a], 3);
  assert.equal(g.notes[peer] & bitOf(3), 0);
  g.undo();
  assert.ok(g.notes[peer] & bitOf(3));
  assert.equal(g.values[a], 0);
  // new edit clears redo
  g.setValue([a], 4);
  assert.equal(g.canRedo, false);
  // round-trip
  const h = Game.fromJSON(JSON.parse(JSON.stringify(g.toJSON())));
  assert.deepEqual(Array.from(h.values), Array.from(g.values));
  assert.ok(h.undo());
});

test('solving the puzzle is detected', () => {
  const p = generate('easy', 3);
  const g = new Game(p);
  for (let i = 0; i < 81; i++) if (!p.puzzle[i]) g.setValue([i], p.solution[i]);
  assert.ok(g.isSolved());
});

import { generateKiller, countKillerSolutions, KILLER_DIFFICULTIES } from '../src/core/killer.js';

for (const d of Object.keys(KILLER_DIFFICULTIES)) {
  test(`killer ${d}: cages cover the grid, sums match, unique solution`, () => {
    for (let k = 0; k < 3; k++) {
      const g = generateKiller(d, 900 + k);
      assert.ok(validSolution(g.solution));
      const seen = new Set();
      for (const c of g.cages) {
        const digits = c.cells.map((i) => g.solution[i]);
        assert.equal(new Set(digits).size, digits.length, 'no repeats in a cage');
        assert.equal(digits.reduce((a, b) => a + b, 0), c.sum);
        c.cells.forEach((i) => seen.add(i));
      }
      assert.equal(seen.size, 81);
      assert.equal(countKillerSolutions(g.puzzle, g.cages, 2), 1);
      const r = grade(g.puzzle, undefined, g.cages);
      assert.ok(r.solved, 'solvable without guessing');
      assert.ok(r.level >= KILLER_DIFFICULTIES[d].minLevel && r.level <= KILLER_DIFFICULTIES[d].maxLevel);
    }
  });
}

test('killer game round-trips with its cages', () => {
  const g = new Game(generateKiller('easy', 5));
  const h = Game.fromJSON(JSON.parse(JSON.stringify(g.toJSON())));
  assert.equal(h.variant, 'killer');
  assert.deepEqual(h.cages, g.cages);
});

// Play whole games on hints alone, starting from the givens plus a few correct
// numbers in random places (players don't fill the grid in the solver's order).
for (const [name, make] of [['classic', generate], ['killer', generateKiller]]) {
  for (const d of ['easy', 'medium', 'hard', 'expert']) {
    test(`hints finish a ${name} ${d} game and never give a number away`, () => {
      for (let seed = 0; seed < 4; seed++) {
        const { puzzle, solution, cages } = make(d, 70 + seed);
        const values = Int8Array.from(puzzle);
        for (let i = seed; seed && i < 81; i += 17) values[i] = solution[i];
        while (values.includes(0)) {
          const steps = findHint(values, cages);
          assert.ok(steps, 'there is always a next step');
          steps.forEach((s, k) => {
            const { title, text } = describe(s, !!cages);
            assert.ok(title && !/undefined|NaN/.test(text));
            // the only digits in a text are row/column numbers, counts and 45s
            const rest = text.replace(/(rows?|columns?) \d( to \d)?|\d × 45 = \d+|\b45\b|[23] (outlined|striped|shaded|numbers|of the|columns|rows)/g, '');
            assert.ok(!/\d/.test(rest), text);
            if (k < steps.length - 1) {
              for (const [i, mask] of s.elims) assert.equal(mask & bitOf(solution[i]), 0, `${s.tech} crossed off the answer`);
            } else {
              assert.equal(s.place[1], solution[s.place[0]], s.tech);
            }
          });
          const [i, digit] = steps.at(-1).place;
          values[i] = digit;
        }
      }
    });
  }
}
