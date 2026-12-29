// Web UI. All game rules live in ../core; this file only draws and handles input.
import { Game } from '../core/game.js';
import { generate, DIFFICULTIES } from '../core/generator.js';
import { generateKiller, KILLER_DIFFICULTIES } from '../core/killer.js';
import { PEERS, bitOf } from '../core/board.js';
import { findHint, tightestCell } from '../core/logic.js';
import { describe } from './hints.js';
import { load, save } from './storage.js';

const $ = (id) => document.getElementById(id);

// ---------- modes ----------
const MODES = {
  classic: {
    label: 'Classic',
    levels: DIFFICULTIES,
    about: { easy: 'Relaxed', medium: 'Fewer numbers to start with', hard: 'Needs pairs and pointing', expert: 'Needs an X-wing or swordfish' },
    make: (d) => generate(d),
  },
  killer: {
    label: 'Killer',
    levels: KILLER_DIFFICULTIES,
    about: { easy: 'Small cages, simple sums', medium: 'Needs the rule of 45 or pointing', hard: 'Needs pairs and cage logic', expert: 'Big cages, advanced techniques' },
    make: (d) => generateKiller(d),
  },
};

// ---------- settings ----------
const DEFAULT_SETTINGS = {
  theme: 'system',      // 'system' | 'light' | 'dark'
  padLayout: 'line',    // 'line' | 'grid'
  mistakes: false,      // mistake checking (off by default, as requested)
  highlightSame: true,
  highlightPeers: true,
  autoNotes: true,
  showTimer: true,
};
const CHOICES = [
  ['theme', 'Theme', [['system', 'Device'], ['light', 'Light'], ['dark', 'Dark']]],
  ['padLayout', 'Number pad', [['line', 'One line'], ['grid', '3 × 3 grid']]],
];
const TOGGLES = [
  ['mistakes', 'Mistake checking', 'Show wrong numbers in red'],
  ['highlightSame', 'Highlight same numbers', 'Shade every cell with the selected number'],
  ['highlightPeers', 'Highlight row, column and box', 'Shade the area around the selected cell'],
  ['autoNotes', 'Auto-remove notes', 'Placing a number clears it from notes in its row, column and box'],
  ['showTimer', 'Show timer', ''],
];

const settings = { ...DEFAULT_SETTINGS, ...load('settings', {}) };

// ---------- state ----------
let mode = 'classic';
let game = null;
let selected = new Set();
let cursor = 40;
let notesMode = false;
let selectMode = false;
let hint = null; // open hint, see showHint()
let pendingMode = 'classic'; // mode chosen in the new-game sheet

// one saved game per mode; older versions saved a single classic game
{
  const old = load('game', null);
  if (old && !load('game.classic', null)) save('game.classic', old);
}
const loadGame = (m) => {
  const o = load('game.' + m, null);
  if (!o || o.v !== 1 || !Array.isArray(o.puzzle)) return null;
  try { return Game.fromJSON(o); } catch { return null; }
};

// ---------- build DOM ----------
const boardEl = $('board');
const cagesEl = $('cages');
const cells = [];
for (let i = 0; i < 81; i++) {
  const c = document.createElement('div');
  c.className = 'cell';
  c.dataset.i = i;
  c.setAttribute('role', 'gridcell');
  c.innerHTML = '<span class="val"></span><div class="notes">' +
    Array.from({ length: 9 }, () => '<span></span>').join('') + '</div><span class="sum" hidden></span>';
  boardEl.appendChild(c);
  cells.push({ el: c, val: c.children[0], notes: [...c.children[1].children], sum: c.children[2] });
}

const padEl = $('pad');
padEl.innerHTML = Array.from({ length: 9 }, (_, k) =>
  `<button type="button" class="num" data-d="${k + 1}" aria-label="${k + 1}"><span>${k + 1}</span></button>`
).join('');
const padBtns = [...padEl.children];

// ---------- theme ----------
const darkQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
function applyTheme() {
  const root = document.documentElement;
  if (settings.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && darkQuery?.matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111318' : '#ffffff');
}
darkQuery?.addEventListener?.('change', applyTheme);

// ---------- settings sheet ----------
function renderSettings() {
  $('settings-list').innerHTML =
    CHOICES.map(([key, label, opts]) => `
      <div class="seg-row"><span>${label}</span>
        <div class="seg" role="group" aria-label="${label}">
          ${opts.map(([v, t]) => `<button type="button" data-key="${key}" data-val="${v}" aria-pressed="${settings[key] === v}">${t}</button>`).join('')}
        </div>
      </div>`).join('') +
    TOGGLES.map(([key, label, hint]) => `
      <label class="setting">
        <div><span>${label}</span>${hint ? `<small>${hint}</small>` : ''}</div>
        <input type="checkbox" class="switch" data-key="${key}" ${settings[key] ? 'checked' : ''}>
      </label>`).join('');
}
function changeSetting(key, value) {
  settings[key] = value;
  save('settings', settings);
  applyTheme();
  if (game) render();
}

// ---------- killer cage outlines ----------
// Dashed lines drawn just inside each cage's border. Units are cells (0..9).
function drawCages() {
  if (!game || game.variant !== 'killer' || !game.cages) {
    cagesEl.innerHTML = '';
    for (const c of cells) c.sum.hidden = true;
    return;
  }
  const cageOf = new Int16Array(81).fill(-1);
  game.cages.forEach((cg, k) => cg.cells.forEach((i) => { cageOf[i] = k; }));
  const same = (r, c, k) => r >= 0 && r < 9 && c >= 0 && c < 9 && cageOf[r * 9 + c] === k;
  const e = 0.09;
  let d = '';
  for (let i = 0; i < 81; i++) {
    const r = (i / 9) | 0, c = i % 9, k = cageOf[i];
    // end point along a side: inset if the neighbour is outside the cage,
    // reaching into the neighbour on an inner corner, else the cell edge
    const end = (nr, nc, dr, dc, inner, edge) =>
      !same(nr, nc, k) ? inner : same(nr + dr, nc + dc, k) ? edge + (edge > inner ? e : -e) : edge;
    if (!same(r - 1, c, k)) { // top
      const y = r + e;
      d += `M${end(r, c - 1, -1, 0, c + e, c)} ${y}H${end(r, c + 1, -1, 0, c + 1 - e, c + 1)}`;
    }
    if (!same(r + 1, c, k)) { // bottom
      const y = r + 1 - e;
      d += `M${end(r, c - 1, 1, 0, c + e, c)} ${y}H${end(r, c + 1, 1, 0, c + 1 - e, c + 1)}`;
    }
    if (!same(r, c - 1, k)) { // left
      const x = c + e;
      d += `M${x} ${end(r - 1, c, 0, -1, r + e, r)}V${end(r + 1, c, 0, -1, r + 1 - e, r + 1)}`;
    }
    if (!same(r, c + 1, k)) { // right
      const x = c + 1 - e;
      d += `M${x} ${end(r - 1, c, 0, 1, r + e, r)}V${end(r + 1, c, 0, 1, r + 1 - e, r + 1)}`;
    }
  }
  cagesEl.innerHTML = `<path d="${d}"/>`;
  for (const c of cells) c.sum.hidden = true;
  for (const cg of game.cages) {
    const s = cells[cg.cells[0]].sum; // cells are sorted, so this is the top-left cell
    s.textContent = cg.sum;
    s.hidden = false;
  }
}

// ---------- rendering ----------
function render() {
  syncAutoNotes();
  const g = game;
  const single = selected.size === 1 ? [...selected][0] : -1;
  const focusVal = single >= 0 ? g.values[single] : 0;
  const peerSet = single >= 0 && settings.highlightPeers && !hint ? new Set(PEERS[single]) : null;

  for (let i = 0; i < 81; i++) {
    const { el, val, notes } = cells[i];
    const v = g.values[i];
    val.textContent = v || '';
    const n = v ? 0 : g.notes[i];
    for (let d = 1; d <= 9; d++) {
      const span = notes[d - 1];
      const on = (n & bitOf(d)) !== 0;
      span.textContent = on ? d : '';
      span.classList.toggle('hit', on && settings.highlightSame && d === focusVal);
    }
    el.className = 'cell' +
      (g.isGiven(i) ? ' given' : '') +
      (selected.has(i) ? (selected.size > 1 || selectMode ? ' multi' : ' sel') : '') +
      (!selected.has(i) && focusVal && settings.highlightSame && v === focusVal ? ' same' : '') +
      (!selected.has(i) && peerSet && peerSet.has(i) ? ' peer' : '') +
      (settings.mistakes && !g.isGiven(i) && g.isWrong(i) ? ' wrong' : '') +
      hintClass(i);
  }

  for (const b of padBtns) b.classList.toggle('done', g.countOf(+b.dataset.d) >= 9);
  padEl.classList.toggle('notes-mode', notesMode);
  padEl.classList.toggle('grid3', settings.padLayout === 'grid' && !hint); // a hint needs the room
  boardEl.classList.toggle('killer', g.variant === 'killer');

  $('btn-undo').disabled = !g.canUndo;
  $('btn-redo').disabled = !g.canRedo;
  $('btn-hint').disabled = g.isSolved();
  $('btn-hint').setAttribute('aria-pressed', String(!!hint));
  renderHint();
  setToggle($('btn-notes'), notesMode, notesMode ? 'On' : 'Off');
  setToggle($('btn-select'), selectMode, selectMode ? String(selected.size) : 'Off');
  $('lbl-mode').textContent = MODES[g.variant]?.label || '';
  $('lbl-diff').textContent = MODES[g.variant]?.levels[g.difficulty]?.label || '';
  $('lbl-time').hidden = !settings.showTimer;
  renderTime();
}

function setToggle(btn, on, text) {
  btn.setAttribute('aria-pressed', String(on));
  btn.querySelector('.pill').textContent = text;
}

const fmtTime = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0');
};
function renderTime() { $('lbl-time').textContent = fmtTime(game.elapsed); }

// ---------- screens ----------
function showHome() {
  if (game) persist();
  hint = null;
  closeSheets();
  $('game').hidden = true;
  $('home').hidden = false;
  renderHome();
}

function showGame() {
  $('home').hidden = true;
  $('game').hidden = false;
  drawCages();
  render();
}

function renderHome() {
  $('continue-list').innerHTML = Object.keys(MODES).map((m) => {
    const g = m === mode && game ? game : loadGame(m);
    if (!g || g.solvedAt) return '';
    const lvl = MODES[m].levels[g.difficulty]?.label || '';
    return `<button type="button" class="cont" data-continue="${m}">
      <span><b>Continue ${MODES[m].label}</b><small>${lvl} · ${fmtTime(g.elapsed)}</small></span>
      <span class="go" aria-hidden="true">▶</span></button>`;
  }).join('');
}

// Android back button / browser back: #play is the game, no hash is home.
function goGame() { if (location.hash !== '#play') location.hash = 'play'; else showGame(); }
function goHome() { if (location.hash === '#play') history.back(); else showHome(); }
window.addEventListener('hashchange', () => {
  if (location.hash === '#play' && game) showGame(); else showHome();
});

// ---------- game flow ----------
function persist() { if (game) save('game.' + game.variant, game.toJSON()); }

function openGame(m, g) {
  if (game && game !== g) persist();
  mode = m;
  game = g;
  selected = new Set([40]);
  cursor = 40;
  notesMode = false;
  selectMode = false;
  hint = null;
  autoNotes.active = false;
  save('lastMode', m);
  goGame();
}

function startNew(m, difficulty) {
  closeSheets();
  toast('Making a new puzzle…');
  // let the message paint before the generation work
  setTimeout(() => {
    const g = new Game(MODES[m].make(difficulty));
    save('lastDifficulty.' + m, difficulty);
    openGame(m, g);
    save('game.' + m, g.toJSON());
    hideToast();
  }, 30);
}

function openNewSheet(m) {
  pendingMode = m;
  const md = MODES[m];
  $('new-title').textContent = `New ${md.label} game`;
  $('diff-list').innerHTML = Object.entries(md.levels).map(([key, d]) =>
    `<button type="button" data-diff="${key}">${d.label} <small>${md.about[key]}</small></button>`
  ).join('');
  openSheet('sheet-new');
}

function afterEdit(changed) {
  if (!changed) return;
  // notes can be edited while a hint is open; a new number makes it outdated
  if (hint && hint.values !== game.values.join('')) hint = null;
  persist();
  render();
  if (game.isFull()) {
    if (game.isSolved()) {
      if (!game.solvedAt) { game.solvedAt = Date.now(); persist(); }
      $('won-text').textContent = `${MODES[game.variant].label} · ${MODES[game.variant].levels[game.difficulty].label} in ${fmtTime(game.elapsed)}.`;
      openSheet('sheet-won');
    } else {
      toast('The grid is full, but something is not right yet.');
    }
  }
}

function inputDigit(d) {
  const target = [...selected];
  if (!target.length) return;
  afterEdit(notesMode ? game.toggleNote(target, d) : game.setValue(target, d, { autoClearNotes: settings.autoNotes }));
}

function erase() { afterEdit(game.erase([...selected])); }
function undo() { afterEdit(game.undo()); }
function redo() { afterEdit(game.redo()); }

function toggleNotes() { notesMode = !notesMode; render(); }
function toggleSelect() {
  selectMode = !selectMode;
  if (!selectMode) selected = new Set([cursor]);
  render();
}

// Selecting more than one cell (swipe, Select button, Ctrl/Shift-click) switches
// Notes on by itself. You can still switch Notes off to place numbers. When the
// selection goes back to one cell, Notes returns to how it was before.
const autoNotes = { active: false, before: false };
function syncAutoNotes() {
  if (selected.size > 1 && !autoNotes.active) {
    autoNotes.active = true;
    autoNotes.before = notesMode;
    notesMode = true;
  } else if (selected.size <= 1 && autoNotes.active) {
    autoNotes.active = false;
    notesMode = autoNotes.before;
  }
}

// ---------- hints ----------
// A hint walks through the steps that lead to the next number, one at a time.
// It shows where to look and names the technique, but never gives the number.
function showHint() {
  const g = game;
  const values = g.values.join('');
  const wrong = [];
  for (let i = 0; i < 81; i++) if (!g.isGiven(i) && g.isWrong(i)) wrong.push(i);
  if (wrong.length) {
    hint = { values, wrong, reveal: false };
  } else {
    const steps = findHint(g.values, g.cages);
    if (steps) {
      // start after the steps you already worked into your notes
      const done = (s) => s.elims?.every(([i, m]) => g.notes[i] && !(g.notes[i] & m));
      let at = 0;
      while (done(steps[at])) at++;
      hint = { values, steps, at };
    } else {
      hint = { values, stuck: tightestCell(g.values, g.cages) };
    }
  }
  render();
  $('hint').scrollIntoView({ block: 'nearest' });
}
function closeHint() { hint = null; render(); }

function hintClass(i) {
  if (!hint) return '';
  if (hint.wrong) return hint.reveal && hint.wrong.includes(i) ? ' hint-cell' : '';
  if (!hint.steps) return i === hint.stuck ? ' hint-cell' : '';
  const s = hint.steps[hint.at];
  if (s.elims?.some(([c]) => c === i)) return ' hint-elim';
  if (s.cells.includes(i)) return ' hint-cell';
  return s.area.includes(i) ? ' hint-area' : '';
}

function renderHint() {
  $('hint').hidden = !hint;
  if (!hint) return;
  const { steps, at, wrong } = hint;
  let title, text, count = '', next = '';
  if (wrong) {
    const one = wrong.length === 1;
    title = 'Something is not right yet';
    text = hint.reveal
      ? `The outlined ${one ? 'cell is' : 'cells are'} wrong. Fix ${one ? 'it' : 'them'} first, then ask for a hint again.`
      : `${one ? 'One number' : wrong.length + ' numbers'} you filled in ${one ? 'is' : 'are'} wrong, so a hint would lead you astray.`;
    if (!hint.reveal) next = 'Show where';
  } else if (steps) {
    ({ title, text } = describe(steps[at], game.variant === 'killer'));
    if (steps.length > 1) count = `Step ${at + 1} of ${steps.length}`;
    if (at < steps.length - 1) next = 'Next step';
  } else {
    title = 'No logical step from here';
    text = 'This puzzle needs something harder than an X-wing or swordfish. New puzzles no longer do. The outlined cell has the fewest options, so it is the best place to try one.';
  }
  $('hint-title').textContent = title;
  $('hint-count').textContent = count;
  $('hint-text').textContent = text;
  $('hint-back').hidden = !steps || at === 0;
  $('hint-next').hidden = !next;
  $('hint-next').textContent = next;
}

$('btn-hint').addEventListener('click', () => (hint ? closeHint() : showHint()));
$('hint-close').addEventListener('click', closeHint);
$('hint-back').addEventListener('click', () => { hint.at--; render(); });
$('hint-next').addEventListener('click', () => {
  if (hint.wrong) hint.reveal = true; else hint.at++;
  render();
});

// ---------- board input (tap, multi-select, drag) ----------
let drag = null; // { add: boolean, last: index }

function cellAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest?.('.cell');
  return el && boardEl.contains(el) ? +el.dataset.i : -1;
}

boardEl.addEventListener('pointerdown', (e) => {
  const i = cellAt(e.clientX, e.clientY);
  if (i < 0) return;
  e.preventDefault();
  const multi = selectMode || e.ctrlKey || e.metaKey || e.shiftKey;
  cursor = i;
  if (multi) {
    const add = !selected.has(i) || selected.size === 0;
    if (add) selected.add(i); else selected.delete(i);
    drag = { add, last: i };
  } else {
    selected = new Set([i]);
    drag = { add: true, last: i };
  }
  render();
});

window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const i = cellAt(e.clientX, e.clientY);
  if (i < 0 || i === drag.last) return;
  drag.last = i;
  cursor = i;
  if (drag.add) selected.add(i); else selected.delete(i);
  render();
});
window.addEventListener('pointerup', () => { drag = null; });
window.addEventListener('pointercancel', () => { drag = null; });

// ---------- buttons ----------
padEl.addEventListener('click', (e) => {
  const b = e.target.closest('.num');
  if (b) inputDigit(+b.dataset.d);
});
$('btn-undo').addEventListener('click', undo);
$('btn-redo').addEventListener('click', redo);
$('btn-erase').addEventListener('click', erase);
$('btn-notes').addEventListener('click', toggleNotes);
$('btn-select').addEventListener('click', toggleSelect);
$('btn-home').addEventListener('click', goHome);
$('btn-new').addEventListener('click', () => openNewSheet(mode));
const openSettings = () => { renderSettings(); openSheet('sheet-settings'); };
$('btn-settings').addEventListener('click', openSettings);
$('home-settings').addEventListener('click', openSettings);
$('btn-won-new').addEventListener('click', () => openNewSheet(mode));
$('btn-won-home').addEventListener('click', () => { closeSheets(); goHome(); });

document.querySelector('.modes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mode]');
  if (b) openNewSheet(b.dataset.mode);
});
$('continue-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-continue]');
  if (!b) return;
  const m = b.dataset.continue;
  openGame(m, m === mode && game ? game : loadGame(m));
});

$('diff-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-diff]');
  if (b) startNew(pendingMode, b.dataset.diff);
});

$('settings-list').addEventListener('change', (e) => {
  const key = e.target.dataset.key;
  if (key) changeSetting(key, e.target.checked);
});
$('settings-list').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-val]');
  if (!b) return;
  changeSetting(b.dataset.key, b.dataset.val);
  for (const x of b.parentElement.children) x.setAttribute('aria-pressed', String(x === b));
});

for (const s of document.querySelectorAll('.sheet')) {
  s.addEventListener('click', (e) => {
    if (e.target === s || e.target.closest('[data-close]')) closeSheets();
  });
}

function openSheet(id) { closeSheets(); $(id).hidden = false; }
function closeSheets() { for (const s of document.querySelectorAll('.sheet')) s.hidden = true; }
const sheetOpen = () => [...document.querySelectorAll('.sheet')].some((s) => !s.hidden);
const inGame = () => !$('game').hidden;

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 2600);
}
function hideToast() { $('toast').hidden = true; }

// ---------- keyboard (desktop) ----------
window.addEventListener('keydown', (e) => {
  if (sheetOpen()) { if (e.key === 'Escape') closeSheets(); return; }
  if (!inGame()) return;
  const k = e.key;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
  if (mod) return;
  if (/^[1-9]$/.test(k)) { inputDigit(+k); return; }
  if (k === 'Backspace' || k === 'Delete' || k === '0') { erase(); return; }
  if (k === 'n' || k === 'N') { toggleNotes(); return; }
  if (k === 's' || k === 'S') { toggleSelect(); return; }
  if (k === 'h' || k === 'H') { if (hint) closeHint(); else if (!game.isSolved()) showHint(); return; }
  if (k === 'Escape' && hint) { closeHint(); return; }
  if (k === 'Escape') { selectMode = false; selected = new Set([cursor]); render(); return; }
  const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  if (k in moves) {
    e.preventDefault();
    const [dr, dc] = moves[k];
    const r = (Math.floor(cursor / 9) + dr + 9) % 9, c = (cursor % 9 + dc + 9) % 9;
    cursor = r * 9 + c;
    if (selectMode || e.shiftKey) selected.add(cursor); else selected = new Set([cursor]);
    render();
  }
});

// ---------- timer ----------
setInterval(() => {
  if (!game || !inGame() || document.hidden || game.solvedAt || sheetOpen()) return;
  game.elapsed++;
  renderTime();
  if (game.elapsed % 5 === 0) persist();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });

// ---------- boot ----------
applyTheme();
mode = load('lastMode', 'classic');
if (!MODES[mode]) mode = 'classic';
game = loadGame(mode);
selected = new Set([cursor]);
if (location.hash === '#play' && game) showGame(); else showHome();

// ---------- offline / install support ----------
// Ignored where service workers aren't allowed (e.g. inside the Claude preview).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
