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
- **Wiring:** `aiService.optimize` now runs the annealer in the browser; the Python `/optimize-layout` endpoint (greedy) was dead code and has been removed; the greedy method remains in `layoutOptimizer.ts` only as an evaluation baseline.
- **Test runner note:** vitest fails with "Cannot read properties of undefined (reading 'config')" when it is started from a path whose drive letter is lowercase (for example `cd /c/Users/...` in Git Bash). Starting from `C:/Users/...` (PowerShell, VS Code terminal, or `cd "C:/..."`) works: 14/14 frontend and 11/11 backend tests pass.

## Collision handling in the studio

- **Drag:** `resolvePlacement` (`layout3d.ts`) refuses a furniture move that would run into a new obstacle (other furniture, a door's 1 ft approach zone, or a window behind furniture taller than 3 ft). The item slides along one axis or stays put. Obstacles it already overlaps do not block it, so a bad layout can always be dragged clear. Doors and windows only clamp to the room.
- **Score:** `analyzeLayout` now also counts tall furniture blocking a window (10 points each). This changes the 0-100 score slightly (annealing mean 61.96 to 61.86 on seed 42); collision counts are unchanged. Earlier scoring weights are otherwise the same.
- **Checked** with a temporary tsx script (vitest does not run in this install), not in the browser.

## Security hardening (backend + login)

- **JWT secret:** removed the `'secret'` fallback. `config.ts` refuses a missing or publicly known secret (including the old compose placeholder) when `NODE_ENV=production`; in development it uses a random per-process secret and warns.
- **CORS:** an explicit allowlist from `CORS_ORIGINS` (default: local dev origins). Wildcards are ignored.
- **Authorization:** designers can only list, read, edit or delete projects, rooms, layouts, layout items and quotations of their own projects; other roles keep cross-project access. Unauthorized access answers 404 so IDs cannot be probed. Clients, leads, orders and inventory are still shared by all staff.
- **Validation:** Zod schemas on login, project create/update, room create and layout save. Login is limited to 10 attempts per minute per IP (in memory, single server).
- **Login bug fixed:** the frontend swallowed every login error and then signed in as admin with a fake token, including for a wrong password. It now falls back only when the server is unreachable and only in development builds.
- **Demo credentials:** the login form is prefilled only in development builds.
- **Bundle:** pages are lazy-loaded; the entry script is about 300 KB instead of a single 2.2 MB file.
- **Tests:** `backend/src/security.test.ts` covers secret handling, CORS list, ownership rules, validation and the rate limiter. There is still no HTTP-level integration test against a database.
