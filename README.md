# Sudoku (ad-free)

Plain HTML/CSS/JS, no build step, no dependencies.

## Layout
- `src/core/` – game logic, no DOM. Reusable for the Android build and tests.
  - `board.js` – geometry as a list of *units* (rows, cols, boxes). Variants (killer cages etc.) add units/constraints here.
  - `solver.js` – uniqueness counter + logic grader (singles → locked candidates → pairs/triples → X-wing/swordfish).
  - `generator.js` – random unique puzzles; difficulty = techniques needed (Easy/Medium: singles, Hard: locked candidates or subsets, Expert: beyond pairs/triples).
  - `game.js` – values, notes (bitmask per cell), undo/redo history, save/load.
- `src/ui/` – the web UI (`app.js`) and storage wrapper (`storage.js`).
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
