# Sudoku (ad-free)

Plain HTML/CSS/JS, no build step, no dependencies.

## Layout
- `src/core/` – game logic, no DOM. Reusable for the Android build and tests.
  - `board.js` – geometry as a list of *units* (rows, cols, boxes). Variants (killer cages etc.) add units/constraints here.
  - `solver.js` – backtracking solution counter.
  - `logic.js` – solves with named techniques only (singles → locked candidates → pairs/triples → X-wing/swordfish, plus cage and rule-of-45 techniques for Killer). Grades puzzles and finds hints, so every generated puzzle can be explained without guessing.
  - `generator.js` – random unique puzzles; difficulty = hardest technique needed (Easy/Medium: singles, Hard: locked candidates or subsets, Expert: X-wing or swordfish). Expert scrambles a puzzle from `expert-bank.js`, made with `tools/make-expert-bank.mjs`.
  - `killer.js` – cages and Killer puzzles, graded the same way.
  - `game.js` – values, notes (bitmask per cell), undo/redo history, save/load.
- `src/ui/` – the web UI (`app.js`), hint texts (`hints.js`) and storage wrapper (`storage.js`).
- `index.html`, `styles.css`, `manifest.webmanifest`, `icon.svg`.

## Run
- Tests: `npm test`
- Local: `npm run serve` then open http://localhost:8080

## Hosting / install (current)
Pushing to `main` runs `.github/workflows/pages.yml`: tests, then deploy to GitHub Pages.
On the phone: open the Pages URL in Chrome → menu → *Install app* (or *Add to Home screen*).
`sw.js` caches the files for offline play and fetches network-first, so new versions arrive on next open.
When adding new source files, also add them to `FILES` in `sw.js` and the copy step in the workflow.

## Later: real APK
Wrap with Capacitor (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`), point `webDir` at the site files, `npx cap add android`, build in Android Studio or a GitHub Action.
