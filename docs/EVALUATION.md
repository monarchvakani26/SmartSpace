# Layout optimizer evaluation

## Purpose

Reproducible evidence for how well SmartSpace's layout optimizer works, compared against honest baselines.

## Method

1. Generate N synthetic rooms from a seed (`frontend/src/evaluation/roomGenerator.ts`): 10-20 ft sides, 3-10 catalog furniture items, 1-2 doors, 0-2 windows, random placement (overlaps likely).
2. Run each room through four strategies (`evaluationRunner.ts`):
   - **unoptimized**: the generated layout.
   - **greedy**: the legacy 4-pass separator (`layoutOptimizer.ts`).
   - **random-search**: best of 4000 random full layouts under the same objective (equal-budget baseline).
   - **annealing**: simulated annealing over position and 0/90 degree rotation (`layoutAnnealer.ts`), 4000 steps.
3. Measure with `analyzeLayout` (collisions, door clearance, walkability, score) and with the optimization objective (`layoutCostBreakdown`).
4. Report paired differences with bootstrap 95% confidence intervals, and repeat for seeds 1-5.

## How to run

```bash
cd frontend
npm run evaluate     # writes docs/evaluation/results.csv and summary.md
```

The in-app **Evidence -> Evaluation** page runs the annealer on a small fixed suite of named rooms.

## Objective

Lower is better. Weights live in `DEFAULT_WEIGHTS` (`layoutAnnealer.ts`):
overlap area and per-pair penalty, intrusion into a door's 1 ft approach zone, tall (over 4 ft) furniture covering a window zone, aisles narrower than 1.5 ft, and distance of beds, wardrobes, sofas and TV units from a wall.

## Limits (state these in the report)

- Synthetic rooms, not real client plans. No user study.
- Objective weights are hand-chosen design heuristics, not learned from preference data.
- Collisions and door intrusion are both measured and optimized, so they are not an unbiased external check. Walkability and the 0-100 score are not optimized directly.
- Not a global optimum: simulated annealing is a stochastic heuristic. An exact ILP/CP-SAT baseline on small rooms would strengthen the claim.
- Do not quote an "AI accuracy %" from this; quote the tables in `docs/evaluation/summary.md`.

## Cite

`layoutAnnealer.ts` · `layoutOptimizer.ts` · `layout3d.ts` · `evaluation/` · `docs/evaluation/summary.md`
