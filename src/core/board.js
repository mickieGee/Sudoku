// Board geometry for a classic 9x9 sudoku.
// A "variant" is described by its list of units (groups of cells whose digits
// must all differ). Killer sudoku later adds cages on top of these units, so
// solver/generator code works off units and peers instead of hard-coding rows.

export const SIZE = 9;
export const CELLS = 81;
export const ALL = 0x1ff; // bitmask of candidates 1..9 (bit d-1)

export const row = (i) => (i / 9) | 0;
export const col = (i) => i % 9;
export const box = (i) => (((i / 27) | 0) * 3) + (((i % 9) / 3) | 0);

export function classicUnits() {
  const units = [];
  for (let r = 0; r < 9; r++) units.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
  for (let c = 0; c < 9; c++) units.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
  for (let b = 0; b < 9; b++) {
    const r0 = ((b / 3) | 0) * 3, c0 = (b % 3) * 3;
    const u = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) u.push((r0 + r) * 9 + c0 + c);
    units.push(u);
  }
  return units; // 0-8 rows, 9-17 cols, 18-26 boxes
}

export function buildPeers(units) {
  const peers = Array.from({ length: CELLS }, () => new Set());
  for (const u of units) for (const a of u) for (const b of u) if (a !== b) peers[a].add(b);
  return peers.map((s) => Int16Array.from(s));
}

export const UNITS = classicUnits();
export const PEERS = buildPeers(UNITS);
// unitsOf[i] = indices into UNITS that contain cell i
export const UNITS_OF = Array.from({ length: CELLS }, (_, i) =>
  UNITS.map((u, k) => (u.includes(i) ? k : -1)).filter((k) => k >= 0)
);

export const bitCount = (m) => {
  let n = 0;
  while (m) { m &= m - 1; n++; }
  return n;
};
export const bitOf = (d) => 1 << (d - 1);
export const digitsOf = (m) => {
  const out = [];
  for (let d = 1; d <= 9; d++) if (m & (1 << (d - 1))) out.push(d);
  return out;
};
