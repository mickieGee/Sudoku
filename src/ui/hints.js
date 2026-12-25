// Turns solver steps (core/logic.js) into words. A hint says where to look and
// which technique to use. It never says which number to fill in or cross off.

const BOX_NAMES = [
  'top-left', 'top-middle', 'top-right',
  'middle-left', 'centre', 'middle-right',
  'bottom-left', 'bottom-middle', 'bottom-right',
];
const unitName = (k) =>
  k < 9 ? `row ${k + 1}` : k < 18 ? `column ${k - 8}` : `the ${BOX_NAMES[k - 18]} box`;

function regionName(units) {
  if (units.length === 1) return unitName(units[0]);
  const last = units.at(-1);
  if (last < 9) return `rows ${units[0] + 1} to ${last + 1}`;
  if (last < 18) return `columns ${units[0] - 8} to ${last - 8}`;
  return `the ${units.map((k) => BOX_NAMES[k - 18]).join(' and ')} boxes`;
}
const total = (units) => (units.length === 1
  ? `The numbers in ${regionName(units)} add up to 45.`
  : `The numbers in ${regionName(units)} add up to ${units.length} × 45 = ${units.length * 45}.`);

const STRIPED = 'Cross them off in the striped cells.';
const IT = 'Cross it off in the striped cells.';

const pair = (n) => [`Naked ${n === 2 ? 'pair' : 'triple'}`, (s) =>
  `The ${n} outlined cells in ${unitName(s.unit)} can only hold the same ${n} numbers, so those numbers can't go anywhere else in ${unitName(s.unit)}. ${STRIPED}`];
const hiddenSet = (n) => [`Hidden ${n === 2 ? 'pair' : 'triple'}`, (s) =>
  `In ${unitName(s.unit)}, ${n} of the missing numbers only fit in the ${n} striped cells. Every other option in those cells can be crossed off.`];
const fish = (name, n) => [name, (s) => {
  const [a, b] = s.byRow ? ['rows', 'columns'] : ['columns', 'rows'];
  return `Look at the ${n} shaded ${a}. There is one number that only fits in the outlined cells there, and those cells share the same ${n} ${b}. So it can't go anywhere else in those ${b}. ${IT}`;
}];

const TEXT = {
  'last-cell': ['Last empty cell', (s) =>
    `Only the outlined cell is still empty in ${unitName(s.unit)}. Which number is missing?`],
  'hidden-single': ['Hidden single', (s) =>
    `One of the numbers missing from ${unitName(s.unit)} fits in only one place: the outlined cell. Go through the missing numbers and see which one can't go anywhere else.`],
  'naked-single': ['Naked single', (s, killer) =>
    `Only one number still fits in the outlined cell. Cross off everything already used in its row, column and box${killer ? ', and what its cage rules out' : ''}.`],
  pointing: ['Pointing', (s) =>
    `In ${unitName(s.unit)}, one number only fits in the outlined cells, and they all lie in ${unitName(s.unit2)}. So it can't go anywhere else in ${unitName(s.unit2)}. ${IT}`],
  claiming: ['Box and line', (s) =>
    `In ${unitName(s.unit)}, one number only fits in the outlined cells, and they all lie in ${unitName(s.unit2)}. So it can't go anywhere else in that box. ${IT}`],
  'naked-pair': pair(2),
  'naked-triple': pair(3),
  'hidden-pair': hiddenSet(2),
  'hidden-triple': hiddenSet(3),
  'x-wing': fish('X-wing', 2),
  swordfish: fish('Swordfish', 3),
  'cage-last': ['Last cell in a cage', () =>
    'Only the outlined cell is still empty in this cage. Take the numbers already in the cage away from its sum.'],
  'cage-combos': ['Cage combinations', () =>
    `Write down which sets of different numbers can fill the empty cells of this cage and still reach its sum. Some numbers are in none of those sets. ${STRIPED}`],
  'cage-fit': ['Fitting a cage', () =>
    'Try each option of the striped cells in this cage. For some of them, the other cells can no longer reach the sum. Cross those off.'],
  'cage-locked': ['Locked in a cage', (s) =>
    `Every way to fill this cage uses one particular number, and it only fits in the outlined cells. They all lie in ${unitName(s.unit)}, so it can't go anywhere else there. ${IT}`],
  innie: ['Rule of 45', (s) =>
    `${total(s.units)} Take away the numbers already filled in there, and what is left of each cage whose empty cells are all inside. What remains is the outlined cell.`],
  outie: ['Rule of 45', (s) =>
    `${total(s.units)} Add up the numbers already filled in there and what is left of every cage with an empty cell inside. The outlined cell is the only one that sticks out, so it is the difference with the total.`],
  'innie-group': ['Rule of 45', (s) =>
    `${total(s.units)} Take away the numbers already filled in there, and what is left of each cage whose empty cells are all inside. That tells you what the ${s.cells.length} striped cells add up to. Cross off the options that can't reach it.`],
};

export function describe(step, killer) {
  const [title, text] = TEXT[step.tech];
  return { title, text: text(step, killer) };
}
