// Game state with undo/redo. No DOM here, so it can be reused by any UI
// (web page now, Android wrapper later) and by tests.
import { CELLS, PEERS, bitOf } from './board.js';

export class Game {
  constructor({ puzzle, solution, difficulty = 'medium', seed = 0, variant = 'classic', cages = null }) {
    this.variant = variant; // 'classic' | 'killer'
    this.cages = cages;     // killer only: [{ cells: [...], sum }]
    this.puzzle = Int8Array.from(puzzle);
    this.solution = Int8Array.from(solution);
    this.difficulty = difficulty;
    this.seed = seed;
    this.values = Int8Array.from(puzzle);
    this.notes = new Uint16Array(CELLS); // bit d-1 set = note d shown
    this.undoStack = [];
    this.redoStack = [];
    this.elapsed = 0; // seconds
    this.solvedAt = null;
  }

  isGiven(i) { return this.puzzle[i] !== 0; }
  isWrong(i) { return this.values[i] !== 0 && this.values[i] !== this.solution[i]; }
  isFull() { return this.values.every((v) => v !== 0); }
  isSolved() { return this.values.every((v, i) => v === this.solution[i]); }
  countOf(d) { let n = 0; for (const v of this.values) if (v === d) n++; return n; }

  // ---- edits (each returns true if something changed) ----

  /** Place digit d in every editable cell; if they all already hold d, clear them instead. */
  setValue(cells, d, { autoClearNotes = true } = {}) {
    const editable = cells.filter((i) => !this.isGiven(i));
    if (!editable.length) return false;
    const allHave = editable.every((i) => this.values[i] === d);
    const target = allHave ? 0 : d;
    const changes = new Map();
    const touch = (i) => { if (!changes.has(i)) changes.set(i, this.#snap(i)); };
    for (const i of editable) {
      touch(i);
      this.values[i] = target;
      if (target) this.notes[i] = 0;
    }
    if (target && autoClearNotes) {
      const b = bitOf(target);
      for (const i of editable) {
        for (const p of PEERS[i]) {
          if (this.notes[p] & b) { touch(p); this.notes[p] &= ~b; }
        }
      }
    }
    return this.#commit(changes);
  }

  /** Toggle note d on the cells. If every empty cell already has it, remove it; otherwise add it. */
  toggleNote(cells, d) {
    const empty = cells.filter((i) => !this.isGiven(i) && this.values[i] === 0);
    if (!empty.length) return false;
    const b = bitOf(d);
    const allHave = empty.every((i) => this.notes[i] & b);
    const changes = new Map();
    for (const i of empty) {
      changes.set(i, this.#snap(i));
      if (allHave) this.notes[i] &= ~b; else this.notes[i] |= b;
    }
    return this.#commit(changes);
  }

  /** Erase value, or the notes if there is no value. */
  erase(cells) {
    const changes = new Map();
    for (const i of cells) {
      if (this.isGiven(i)) continue;
      if (this.values[i] === 0 && this.notes[i] === 0) continue;
      changes.set(i, this.#snap(i));
      if (this.values[i]) this.values[i] = 0; else this.notes[i] = 0;
    }
    return this.#commit(changes);
  }

  undo() { return this.#travel(this.undoStack, this.redoStack, 'before'); }
  redo() { return this.#travel(this.redoStack, this.undoStack, 'after'); }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  // ---- internals ----

  #snap(i) { return { i, v: this.values[i], n: this.notes[i] }; }

  #commit(changes) {
    const entry = [];
    for (const [i, before] of changes) {
      const after = this.#snap(i);
      if (after.v !== before.v || after.n !== before.n) entry.push({ i, before, after });
    }
    if (!entry.length) return false;
    this.undoStack.push(entry);
    this.redoStack.length = 0;
    return true;
  }

  #travel(from, to, side) {
    const entry = from.pop();
    if (!entry) return false;
    for (const c of entry) {
      this.values[c.i] = c[side].v;
      this.notes[c.i] = c[side].n;
    }
    to.push(entry);
    return entry.map((c) => c.i);
  }

  // ---- persistence ----

  toJSON() {
    return {
      v: 1,
      puzzle: Array.from(this.puzzle),
      solution: Array.from(this.solution),
      values: Array.from(this.values),
      notes: Array.from(this.notes),
      undo: this.undoStack,
      redo: this.redoStack,
      variant: this.variant,
      cages: this.cages,
      difficulty: this.difficulty,
      seed: this.seed,
      elapsed: this.elapsed,
      solvedAt: this.solvedAt,
    };
  }

  static fromJSON(o) {
    const g = new Game(o);
    g.values = Int8Array.from(o.values);
    g.notes = Uint16Array.from(o.notes);
    g.undoStack = o.undo || [];
    g.redoStack = o.redo || [];
    g.elapsed = o.elapsed || 0;
    g.solvedAt = o.solvedAt || null;
    return g;
  }
}
