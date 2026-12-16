// Web UI. All game rules live in ../core; this file only draws and handles input.
import { Game } from '../core/game.js';
import { generate, DIFFICULTIES } from '../core/generator.js';
import { PEERS, bitOf } from '../core/board.js';
import { load, save } from './storage.js';

const $ = (id) => document.getElementById(id);

const DEFAULT_SETTINGS = {
  mistakes: false,      // mistake checking (off by default, as requested)
  highlightSame: true,  // highlight cells with the same number
  highlightPeers: true, // shade row, column and box of the selected cell
  autoNotes: true,      // remove a note from the row/col/box when that number is placed
  showTimer: true,
};
const SETTING_INFO = [
  ['mistakes', 'Mistake checking', 'Show wrong numbers in red'],
  ['highlightSame', 'Highlight same numbers', 'Shade every cell with the selected number'],
  ['highlightPeers', 'Highlight row, column and box', 'Shade the area around the selected cell'],
  ['autoNotes', 'Auto-remove notes', 'Placing a number clears it from notes in its row, column and box'],
  ['showTimer', 'Show timer', ''],
];

const settings = { ...DEFAULT_SETTINGS, ...load('settings', {}) };
let game = null;
let selected = new Set();
let cursor = 40;
let notesMode = false;
let selectMode = false;

// ---------- build DOM ----------
const boardEl = $('board');
const cells = [];
for (let i = 0; i < 81; i++) {
  const c = document.createElement('div');
  c.className = 'cell';
  c.dataset.i = i;
  c.setAttribute('role', 'gridcell');
  c.innerHTML = '<span class="val"></span><div class="notes">' +
    Array.from({ length: 9 }, () => '<span></span>').join('') + '</div>';
  boardEl.appendChild(c);
  cells.push({ el: c, val: c.firstChild, notes: [...c.lastChild.children] });
}

const padEl = $('pad');
padEl.innerHTML = Array.from({ length: 9 }, (_, k) =>
  `<button type="button" class="num" data-d="${k + 1}" aria-label="${k + 1}"><span>${k + 1}</span></button>`
).join('');
const padBtns = [...padEl.children];

$('diff-list').innerHTML = Object.entries(DIFFICULTIES).map(([key, d]) =>
  `<button type="button" data-diff="${key}">${d.label} <small>${DIFF_HINT(key)}</small></button>`
).join('');
function DIFF_HINT(k) {
  return { easy: 'Relaxed', medium: 'A bit more thinking', hard: 'Needs pairs and pointing', expert: 'Advanced techniques' }[k];
}

function renderSettings() {
  $('settings-list').innerHTML = SETTING_INFO.map(([key, label, hint]) => `
    <label class="setting">
      <div><span>${label}</span>${hint ? `<small>${hint}</small>` : ''}</div>
      <input type="checkbox" class="switch" data-key="${key}" ${settings[key] ? 'checked' : ''}>
    </label>`).join('');
}

// ---------- rendering ----------
function render() {
  syncAutoNotes();
  const g = game;
  const single = selected.size === 1 ? [...selected][0] : -1;
  const focusVal = single >= 0 ? g.values[single] : 0;
  const peerSet = single >= 0 && settings.highlightPeers ? new Set(PEERS[single]) : null;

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
      (settings.mistakes && !g.isGiven(i) && g.isWrong(i) ? ' wrong' : '');
  }

  for (const b of padBtns) {
    const d = +b.dataset.d;
    b.classList.toggle('done', g.countOf(d) >= 9);
  }
  padEl.classList.toggle('notes-mode', notesMode);

  $('btn-undo').disabled = !g.canUndo;
  $('btn-redo').disabled = !g.canRedo;
  setToggle($('btn-notes'), notesMode, notesMode ? 'On' : 'Off');
  setToggle($('btn-select'), selectMode, selectMode ? String(selected.size) : 'Off');
  $('lbl-diff').textContent = DIFFICULTIES[g.difficulty]?.label || '';
  $('lbl-time').hidden = !settings.showTimer;
  renderTime();
}

function setToggle(btn, on, text) {
  btn.setAttribute('aria-pressed', String(on));
  btn.querySelector('.pill').textContent = text;
}

function renderTime() {
  const s = game.elapsed;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  $('lbl-time').textContent = (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0');
}

// ---------- game flow ----------
function persist() { save('game', game.toJSON()); }

function startNew(difficulty) {
  $('lbl-diff').textContent = 'Generating…';
  // let the label paint before the (short) generation work
  setTimeout(() => {
    game = new Game(generate(difficulty));
    selected = new Set([40]);
    cursor = 40;
    notesMode = false;
    selectMode = false;
    save('lastDifficulty', difficulty);
    persist();
    render();
  }, 20);
}

function afterEdit(changed) {
  if (!changed) return;
  persist();
  render();
  if (game.isFull()) {
    if (game.isSolved()) {
      if (!game.solvedAt) { game.solvedAt = Date.now(); persist(); }
      $('won-text').textContent = `${DIFFICULTIES[game.difficulty].label} puzzle in ${$('lbl-time').textContent}.`;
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
    drag = { add: true, last: i, single: true };
  }
  render();
});

window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const i = cellAt(e.clientX, e.clientY);
  if (i < 0 || i === drag.last) return;
  drag.last = i;
  if (drag.single) {
    // dragging from a single cell turns into a multi-select
    drag.single = false;
  }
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
$('btn-new').addEventListener('click', () => openSheet('sheet-new'));
$('btn-settings').addEventListener('click', () => { renderSettings(); openSheet('sheet-settings'); });
$('btn-won-new').addEventListener('click', () => { closeSheets(); openSheet('sheet-new'); });

$('diff-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-diff]');
  if (!b) return;
  closeSheets();
  startNew(b.dataset.diff);
});

$('settings-list').addEventListener('change', (e) => {
  const key = e.target.dataset.key;
  if (!key) return;
  settings[key] = e.target.checked;
  save('settings', settings);
  render();
});

for (const s of document.querySelectorAll('.sheet')) {
  s.addEventListener('click', (e) => {
    if (e.target === s || e.target.closest('[data-close]')) closeSheets();
  });
}

function openSheet(id) { closeSheets(); $(id).hidden = false; }
function closeSheets() { for (const s of document.querySelectorAll('.sheet')) s.hidden = true; }
const sheetOpen = () => [...document.querySelectorAll('.sheet')].some((s) => !s.hidden);

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

// ---------- keyboard (desktop) ----------
window.addEventListener('keydown', (e) => {
  if (sheetOpen()) { if (e.key === 'Escape') closeSheets(); return; }
  const k = e.key;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
  if (mod) return;
  if (/^[1-9]$/.test(k)) { inputDigit(+k); return; }
  if (k === 'Backspace' || k === 'Delete' || k === '0') { erase(); return; }
  if (k === 'n' || k === 'N') { toggleNotes(); return; }
  if (k === 's' || k === 'S') { toggleSelect(); return; }
  if (k === 'Escape') { selectMode = false; selected = new Set([cursor]); render(); return; }
  const moves = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
  if (k in moves) {
    e.preventDefault();
    const r = Math.floor(cursor / 9), c = cursor % 9;
    let nr = r, nc = c;
    if (k === 'ArrowUp') nr = (r + 8) % 9;
    if (k === 'ArrowDown') nr = (r + 1) % 9;
    if (k === 'ArrowLeft') nc = (c + 8) % 9;
    if (k === 'ArrowRight') nc = (c + 1) % 9;
    cursor = nr * 9 + nc;
    if (selectMode || e.shiftKey) selected.add(cursor); else selected = new Set([cursor]);
    render();
  }
});

// ---------- timer ----------
setInterval(() => {
  if (!game || document.hidden || game.solvedAt || sheetOpen()) return;
  game.elapsed++;
  renderTime();
  if (game.elapsed % 5 === 0) persist();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden && game) persist(); });

// ---------- boot ----------
const saved = load('game', null);
if (saved && saved.v === 1 && Array.isArray(saved.puzzle)) {
  try { game = Game.fromJSON(saved); } catch { game = null; }
}
if (game) {
  selected = new Set([cursor]);
  render();
} else {
  game = new Game(generate(load('lastDifficulty', 'medium')));
  selected = new Set([cursor]);
  persist();
  render();
}

// ---------- offline / install support ----------
// Ignored where service workers aren't allowed (e.g. inside the Claude preview).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
