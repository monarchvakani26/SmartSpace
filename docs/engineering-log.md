# Engineering log

## Bugs found and fixed

### Node evaluation could not start

- **Symptom:** `npm run evaluate` failed before generating results because `aiService.ts` accessed `import.meta.env`, which is supplied by Vite but is undefined in Node.
- **Root cause:** The pure local optimizer was colocated with browser-only AI-service configuration, so the Node runner had to import browser-specific code.
- **Fix:** Moved the unchanged deterministic optimizer into the pure `frontend/src/utils/layoutOptimizer.ts` module and re-exported it from `aiService.ts`, preserving existing browser imports.
- **Files changed:** `frontend/src/utils/layoutOptimizer.ts`, `frontend/src/services/aiService.ts`, `frontend/src/evaluation/evaluationRunner.ts`.

### Node evaluation script was excluded from Node typings

- **Symptom:** the frontend TypeScript build reported unresolved `node:fs`, `node:path`, and `process` names after the evaluator was added.
- **Root cause:** `tsconfig.app.json` did not expose the already-installed Node types to source files.
- **Fix:** Added `"types": ["node"]`; browser DOM libraries remain explicitly listed and the application build still passes.
- **Files changed:** `frontend/tsconfig.app.json`.

### Fallback-indicator manual test note

1. Start the frontend while the backend is stopped, then open a Design Studio project.
2. Trigger any API-backed studio request, such as catalog loading or **Save**.
3. Confirm the banner reads: “Local fallback mode — data is stored in this browser and is not saved to the server.”
4. Start the backend and make a successful API request; the shared Axios response interceptor clears fallback mode and the banner disappears.

## Design decisions

### Greedy optimizer vs ILP

`localOptimize` in `frontend/src/utils/layoutOptimizer.ts` is a fixed-order, four-pass separation heuristic. It is cheap, explainable, and deterministic for the studio, but its output is not a global optimum; evaluation documents it as a baseline heuristic rather than an ILP/MILP solution.

### Deterministic grid vs learned models

`analyzeLayout` in `frontend/src/utils/layout3d.ts` computes walkability by sampling furniture footprints on a deterministic grid; its default remains 1 ft. This directly exposes what is measured and supports repeatable tests, unlike a learned model whose training data and error profile would need separate evidence.

### localStorage fallback behavior

`frontend/src/services/api.ts` already falls back to browser-local mock data when API calls fail. `useDataModeStore` now consumes the same Axios failure decision and `DesignStudioPage.tsx` displays the state, so a user can distinguish local demo data from server persistence.

### Scoring weights

`analyzeLayout` keeps the existing weights: 28 points per collision pair, 20 per boundary violation, 18 per door obstruction, and 0.7 points for each percentage point of walkability below 45%. The evaluation changes no weights; it reports outcomes under these existing rules.

## Optimizer upgrade (simulated annealing)

- **Problem:** the earlier evaluation showed the greedy separator barely reduced collisions (mean 5.77 to 5.50, worst case 27 to 36) and its "random" baseline was just the untouched input.
- **Change:** added `frontend/src/utils/layoutAnnealer.ts` (simulated annealing over position and 0/90 degree rotation against an explicit objective) and an equal-budget random-search baseline. The evaluation now runs four strategies with paired bootstrap confidence intervals over seeds 1-5.
- **Result (seed 42, 200 rooms):** mean collisions 5.77 (unoptimized), 5.50 (greedy), 1.68 (random search), 0.57 (annealing); collision-free rooms 10%, 33%, 55%, 77%. See `docs/evaluation/summary.md`.
- **Wiring:** `aiService.optimize` now runs the annealer in the browser; the Python `/optimize-layout` endpoint is no longer on the studio path and still uses the greedy method.
- **Known issue:** `npm test` (vitest 4.1.12 with vite 8.2.1) fails for every test file, including a two-line test, with "Cannot read properties of undefined (reading 'config')". It is an install/tooling problem, not a test failure. The annealer assertions in `layoutAnnealer.test.ts` were checked with a temporary tsx script instead.
