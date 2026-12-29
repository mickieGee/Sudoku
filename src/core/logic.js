// "Human" solver. Solves with named techniques only, never by guessing.
// Two users: grade() decides how hard a puzzle is, findHint() explains the
// next step. Because both run the same techniques, any puzzle that was graded
// as solvable can also be explained step by step.
//
// Technique levels:
//   1 = singles; killer: last cell of a cage, cage combinations
//   2 = locked candidates; killer: rule of 45 on one row, column or box
//   3 = naked & hidden pairs/triples; killer: cage placement, locked cage
//       numbers, rule of 45 with two or three cells left
//   4 = X-wing / swordfish; killer: rule of 45 across several units
import { CELLS, ALL, PEERS, UNITS, UNITS_OF, bitCount, bitOf } from './board.js';

export const MAX_LEVEL = 4;

const EMPTY = [];
const digitOf = (m) => 32 - Math.clz32(m);
const single = (m) => m !== 0 && (m & (m - 1)) === 0;

const sumOf = new Uint8Array(512);
for (let m = 1; m < 512; m++) sumOf[m] = sumOf[m & (m - 1)] + digitOf(m & -m);

function combos(arr, k, fn, start = 0, acc = []) {
  if (acc.length === k) { fn(acc); return; }
  for (let i = start; i <= arr.length - (k - acc.length); i++) {
    acc.push(arr[i]);
    combos(arr, k, fn, i + 1, acc);
    acc.pop();
  }
}

// ---------- state ----------

class State {
  constructor(grid, cages) {
    this.g = new Int8Array(CELLS);
    this.cand = new Uint16Array(CELLS).fill(ALL);
    this.cages = cages || EMPTY;
    this.cageOf = new Int16Array(CELLS).fill(-1);
    this.cages.forEach((c, k) => c.cells.forEach((i) => { this.cageOf[i] = k; }));
    this.empty = CELLS;
    this.broken = false;
    this.by = new Array(CELLS * 9); // which step ruled out digit d in cell i
    for (let i = 0; i < CELLS; i++) if (grid[i]) this.place(i, grid[i]);
  }

  place(i, d) {
    const b = bitOf(d);
    if (this.g[i] || !(this.cand[i] & b)) { this.broken = true; return; }
    this.g[i] = d;
    this.cand[i] = 0;
    this.empty--;
    for (const p of PEERS[i]) this.cand[p] &= ~b;
    const k = this.cageOf[i];
    if (k >= 0) for (const p of this.cages[k].cells) this.cand[p] &= ~b;
  }

  /** Apply a step. Returns true if it changed anything. */
  apply(step) {
    if (step.place) {
      const [i, d] = step.place;
      if (this.g[i] === d) return false;
      this.place(i, d);
      return true;
    }
    let changed = false;
    for (const [i, mask] of step.elims) {
      const hit = this.cand[i] & mask;
      if (!hit) continue;
      this.cand[i] &= ~hit;
      if (!this.cand[i]) this.broken = true;
      for (let d = 1; d <= 9; d++) if (hit & bitOf(d)) this.by[i * 9 + d - 1] = step;
      changed = true;
    }
    return changed;
  }

  /** Open cells of a cage, what they still add up to, and their candidates. */
  openCage(k) {
    const cells = [];
    let sum = this.cages[k].sum;
    for (const i of this.cages[k].cells) { if (this.g[i]) sum -= this.g[i]; else cells.push(i); }
    return { cells, sum };
  }
}

// ---------- techniques ----------
// Each one reads the state and emits every step it can find. A step has:
//   tech    name (see TECHNIQUES)
//   cells   the cells the pattern is made of
//   area    cells around it that give context (a row, a cage, ...)
//   unit    index into UNITS, where one is involved
//   place   [cell, digit], or
//   elims   [[cell, mask], ...] candidates that can be crossed off
//   needs   [[cell, mask], ...] candidates that had to be gone already

function elimsFrom(st, cells, mask, except) {
  let out = null;
  for (const i of cells) {
    if (st.cand[i] & mask && !except.includes(i)) (out ||= []).push([i, st.cand[i] & mask]);
  }
  return out;
}
const absent = (st, cells) => cells.map((i) => [i, ALL & ~st.cand[i]]);

function hiddenSingles(st, emit) {
  // boxes first: they are the easiest to spot
  for (let k = 26; k >= 0; k--) {
    const u = UNITS[k];
    let seen = 0, twice = 0, open = 0;
    for (const i of u) { twice |= seen & st.cand[i]; seen |= st.cand[i]; if (!st.g[i]) open++; }
    const once = seen & ~twice;
    if (!once) continue;
    for (const i of u) {
      const m = st.cand[i] & once;
      if (!m) continue;
      if (!single(m)) { st.broken = true; return; }
      emit({
        tech: open === 1 ? 'last-cell' : 'hidden-single', unit: k, cells: [i], area: u,
        place: [i, digitOf(m)], needs: open === 1 ? EMPTY : u.filter((j) => j !== i && !st.g[j]).map((j) => [j, m]),
      });
    }
  }
}

function nakedSingles(st, emit) {
  for (let i = 0; i < CELLS; i++) {
    const m = st.cand[i];
    if (single(m)) {
      emit({ tech: 'naked-single', cells: [i], area: PEERS[i], place: [i, digitOf(m)], needs: [[i, ALL & ~m]] });
    }
  }
}

function lockedCandidates(st, emit) {
  // two directions: box -> line (pointing) and line -> box (claiming)
  for (let k = 0; k < 27; k++) {
    const u = UNITS[k];
    for (let d = 1; d <= 9; d++) {
      const b = bitOf(d);
      const at = u.filter((i) => st.cand[i] & b);
      if (at.length < 2 || at.length > 3) continue;
      for (const k2 of UNITS_OF[at[0]]) {
        if (k2 === k || (k < 18) !== (k2 >= 18)) continue;
        const v = UNITS[k2];
        if (!at.every((i) => v.includes(i))) continue;
        const elims = elimsFrom(st, v, b, at);
        if (elims) {
          emit({ tech: k >= 18 ? 'pointing' : 'claiming', unit: k, unit2: k2, cells: at, area: u, elims,
            needs: u.filter((i) => !st.g[i] && !at.includes(i)).map((i) => [i, b]) });
        }
      }
    }
  }
}

const nakedSubsets = (size) => (st, emit) => {
  for (let k = 0; k < 27; k++) {
    const u = UNITS[k];
    const small = u.filter((i) => !st.g[i] && bitCount(st.cand[i]) <= size);
    combos(small, size, (set) => {
      let m = 0;
      for (const i of set) m |= st.cand[i];
      if (bitCount(m) !== size) return;
      const elims = elimsFrom(st, u, m, set);
      if (elims) emit({ tech: size === 2 ? 'naked-pair' : 'naked-triple', unit: k, cells: set.slice(), area: u, elims, needs: set.map((i) => [i, ALL & ~m]) });
    });
  }
};

const hiddenSubsets = (size) => (st, emit) => {
  for (let k = 0; k < 27; k++) {
    const u = UNITS[k];
    const digits = [];
    for (let d = 1; d <= 9; d++) {
      let n = 0;
      for (const i of u) if (st.cand[i] & bitOf(d)) n++;
      if (n >= 1 && n <= size) digits.push(d);
    }
    combos(digits, size, (ds) => {
      let m = 0;
      for (const d of ds) m |= bitOf(d);
      const at = u.filter((i) => st.cand[i] & m);
      if (at.length !== size) return;
      const elims = elimsFrom(st, at, ALL & ~m, EMPTY);
      if (elims) {
        emit({ tech: size === 2 ? 'hidden-pair' : 'hidden-triple', unit: k, cells: at, area: u, elims,
          needs: u.filter((i) => !st.g[i] && !at.includes(i)).map((i) => [i, m]) });
      }
    });
  }
};

const fish = (size) => (st, emit) => {
  for (const base of [0, 9]) { // rows, then columns
    const cross = 9 - base;
    for (let d = 1; d <= 9; d++) {
      const b = bitOf(d);
      const lines = [];
      for (let k = 0; k < 9; k++) {
        let mask = 0;
        UNITS[base + k].forEach((i, j) => { if (st.cand[i] & b) mask |= 1 << j; });
        const n = bitCount(mask);
        if (n >= 2 && n <= size) lines.push({ k, mask });
      }
      combos(lines, size, (set) => {
        let cover = 0;
        for (const l of set) cover |= l.mask;
        if (bitCount(cover) !== size) return;
        const area = set.flatMap((l) => UNITS[base + l.k]);
        const cells = area.filter((i) => st.cand[i] & b);
        const covered = [];
        for (let j = 0; j < 9; j++) if (cover & (1 << j)) covered.push(...UNITS[cross + j]);
        const elims = elimsFrom(st, covered, b, area);
        if (elims) {
          emit({ tech: size === 2 ? 'x-wing' : 'swordfish', byRow: base === 0, cells, area, elims,
            needs: area.filter((i) => !st.g[i] && !cells.includes(i)).map((i) => [i, b]) });
        }
      });
    }
  }
};

// ----- killer only -----

function lastInCage(st, emit) {
  for (let k = 0; k < st.cages.length; k++) {
    const { cells, sum } = st.openCage(k);
    if (cells.length !== 1) continue;
    if (sum < 1 || sum > 9) { st.broken = true; return; }
    emit({ tech: 'cage-last', cells, area: st.cages[k].cells, place: [cells[0], sum], needs: EMPTY });
  }
}

/** Digits left out of every combination that reaches the cage's sum. */
function cageCombinations(st, emit) {
  for (let k = 0; k < st.cages.length; k++) {
    const { cells, sum } = st.openCage(k);
    if (cells.length < 2) continue;
    let union = 0, allowed = 0;
    for (const i of cells) union |= st.cand[i];
    for (let m = union; m; m = (m - 1) & union) {
      if (sumOf[m] === sum && bitCount(m) === cells.length && cells.every((i) => st.cand[i] & m)) allowed |= m;
    }
    const elims = elimsFrom(st, cells, ALL & ~allowed, EMPTY);
    if (elims) emit({ tech: 'cage-combos', cells, area: st.cages[k].cells, elims, needs: absent(st, cells) });
  }
}

/**
 * Every way to fill `cells` with different digits adding up to `sum`.
 * Returns the digits still possible per cell and the digits used every time.
 */
function fillings(st, cells, sum) {
  const possible = cells.map(() => 0);
  const pick = [];
  let always = ALL;
  const go = (n, used, left) => {
    if (n === cells.length) {
      if (left) return;
      pick.forEach((b, j) => { possible[j] |= b; });
      always &= used;
      return;
    }
    for (let m = st.cand[cells[n]] & ~used; m; m &= m - 1) {
      const b = m & -m, d = digitOf(b);
      if (d > left) break;
      pick[n] = b;
      go(n + 1, used | b, left - d);
    }
  };
  go(0, 0, sum);
  return { possible, always };
}

function cagePlacement(st, emit) {
  for (let k = 0; k < st.cages.length; k++) {
    const { cells, sum } = st.openCage(k);
    if (cells.length < 2) continue;
    const area = st.cages[k].cells;
    const { possible, always } = fillings(st, cells, sum);
    const elims = cells.map((i, j) => [i, st.cand[i] & ~possible[j]]).filter(([, m]) => m);
    if (elims.length) { emit({ tech: 'cage-fit', cells, area, elims, needs: absent(st, cells) }); continue; }
    // a digit the cage must contain, with all its spots in one row/column/box
    for (let d = 1; d <= 9; d++) {
      const b = bitOf(d);
      if (!(always & b)) continue;
      const at = cells.filter((i) => st.cand[i] & b);
      for (const u of UNITS_OF[at[0]]) {
        if (!at.every((i) => UNITS[u].includes(i))) continue;
        const out = elimsFrom(st, UNITS[u], b, at);
        if (out) emit({ tech: 'cage-locked', unit: u, cells: at, area, elims: out, needs: absent(st, cells) });
      }
    }
  }
}

// Regions for the rule of 45: n whole units that don't overlap.
const region = (units) => ({ units, n: units.length, cells: units.flatMap((k) => UNITS[k]) });
const ONE_UNIT = UNITS.map((_, k) => region([k]));
const MORE_UNITS = [];
for (const base of [0, 9]) {
  for (const n of [2, 3, 4]) for (let k = 0; k + n <= 9; k++) MORE_UNITS.push(region(Array.from({ length: n }, (_, j) => base + k + j)));
}
for (let a = 18; a < 27; a++) {
  if (a % 3 < 2) MORE_UNITS.push(region([a, a + 1]));
  if (a < 24) MORE_UNITS.push(region([a, a + 3]));
}

/** Compare a region's total (45 per unit) with the cages in it. */
function compare45(st, reg) {
  const inside = new Uint8Array(CELLS);
  let total = 45 * reg.n;
  const cageIds = new Set();
  for (const i of reg.cells) {
    inside[i] = 1;
    if (st.g[i]) total -= st.g[i]; else cageIds.add(st.cageOf[i]);
  }
  const innies = [], outies = [];
  let innieSum = total, outieSum = -total;
  for (const k of cageIds) {
    const { cells, sum } = st.openCage(k);
    const inn = cells.filter((i) => inside[i]);
    outieSum += sum;
    if (inn.length === cells.length) innieSum -= sum;
    else {
      innies.push(...inn);
      outies.push(...cells.filter((i) => !inside[i]));
    }
  }
  return { innies, innieSum, outies, outieSum };
}

const rule45 = (regions) => (st, emit) => {
  if (!st.cages.length) return;
  for (const reg of regions) {
    const r = compare45(st, reg);
    for (const [cells, sum, tech] of [[r.innies, r.innieSum, 'innie'], [r.outies, r.outieSum, 'outie']]) {
      if (cells.length !== 1) continue;
      if (sum < 1 || sum > 9) { st.broken = true; return; }
      emit({ tech, units: reg.units, cells, area: reg.cells, place: [cells[0], sum], needs: EMPTY });
    }
  }
};

function innieGroups(st, emit) {
  if (!st.cages.length) return;
  for (const reg of ONE_UNIT) {
    const { innies, innieSum } = compare45(st, reg);
    if (innies.length < 2 || innies.length > 3) continue;
    const { possible } = fillings(st, innies, innieSum);
    const elims = innies.map((i, j) => [i, st.cand[i] & ~possible[j]]).filter(([, m]) => m);
    if (elims.length) emit({ tech: 'innie-group', units: reg.units, cells: innies, area: reg.cells, elims, needs: absent(st, innies) });
  }
}

// In the order a player would try them.
const TECHNIQUES = [
  [1, lastInCage], [1, hiddenSingles], [1, nakedSingles], [1, cageCombinations],
  [2, rule45(ONE_UNIT)], [2, lockedCandidates],
  [3, nakedSubsets(2)], [3, hiddenSubsets(2)], [3, cagePlacement], [3, innieGroups],
  [3, nakedSubsets(3)], [3, hiddenSubsets(3)],
  [4, rule45(MORE_UNITS)], [4, fish(2)], [4, fish(3)],
];

// ---------- grading ----------

/**
 * Solve with techniques up to maxLevel.
 * Returns { solved, level, grid }: level is the hardest technique needed and
 * grid is how far it got. solved also proves the solution is unique.
 */
export function grade(puzzle, maxLevel = MAX_LEVEL, cages = null) {
  const st = new State(puzzle, cages);
  let level = 0;
  while (st.empty > 0 && !st.broken) {
    let progress = false;
    for (const [lv, find] of TECHNIQUES) {
      if (lv > maxLevel) break;
      const steps = [];
      find(st, (s) => steps.push(s));
      for (const s of steps) if (st.apply(s)) progress = true;
      if (progress) { level = Math.max(level, lv); break; }
      if (st.broken) break;
    }
    if (!progress) break;
  }
  const solved = st.empty === 0 && !st.broken;
  return { solved, level: st.broken ? Infinity : level, grid: st.g };
}

// ---------- hints ----------

/** The crossing-off steps a step depends on, in order, ending with itself. */
function chainOf(st, last, order) {
  const used = new Set([last]);
  const queue = [last];
  while (queue.length) {
    for (const [i, mask] of queue.pop().needs) {
      for (let d = 1; d <= 9; d++) {
        const s = mask & bitOf(d) && st.by[i * 9 + d - 1];
        if (s && !used.has(s)) { used.add(s); queue.push(s); }
      }
    }
  }
  return [...used].sort((a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity));
}

/**
 * Find the next number that can be worked out from the filled-in grid.
 * Returns the steps leading to it (the last one places it), or null when no
 * known technique gets there. Assumes the filled-in numbers are right.
 */
export function findHint(values, cages = null) {
  const st = new State(values, cages);
  const order = new Map();
  while (st.empty > 0 && !st.broken) {
    let progress = false;
    for (const [, find] of TECHNIQUES) {
      const steps = [];
      find(st, (s) => steps.push(s));
      const placing = steps.filter((s) => s.place);
      if (placing.length) {
        const chains = placing.map((s) => chainOf(st, s, order));
        return chains.reduce((a, b) => (b.length < a.length ? b : a));
      }
      for (const s of steps) if (st.apply(s)) { order.set(s, order.size); progress = true; }
      if (progress || st.broken) break;
    }
    if (!progress) break;
  }
  return null;
}

/** Open cell with the fewest options, for when no technique applies. */
export function tightestCell(values, cages = null) {
  const st = new State(values, cages);
  let best = -1;
  for (let i = 0; i < CELLS; i++) {
    if (!st.g[i] && (best < 0 || bitCount(st.cand[i]) < bitCount(st.cand[best]))) best = i;
  }
  return best;
}

