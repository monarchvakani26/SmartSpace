# Reproducible layout evaluation

Configuration: **seed 42**, **200 synthetic rooms** (10-20 ft sides, 3-10 furniture items, 1-2 doors, 0-2 windows), 4000 objective evaluations for each search method. Every room is run through all four strategies (rows in `results.csv`).

## Strategies

| Strategy | What it does |
| --- | --- |
| unoptimized | The randomly generated layout, untouched. |
| greedy | Legacy fixed-order 4-pass separator (`layoutOptimizer.ts`). No objective, no rotation. |
| random-search | Equal-budget baseline: best of 4000 uniformly random full layouts under the same objective. |
| annealing | Simulated annealing over position + 0/90 degree rotation (`layoutAnnealer.ts`), same objective, same budget. |

**Objective cost** (lower is better) = overlap area and pair penalties + door approach-zone intrusion + tall furniture blocking windows + aisles narrower than 1.5 ft + distance of beds/wardrobes/sofas/TV units from a wall. Exact weights are `DEFAULT_WEIGHTS` in `layoutAnnealer.ts`. Collisions, door violations, walkability and score are measured by the separate `analyzeLayout` code, but collisions and door intrusion are also penalized by the objective, so they are correlated with it and are not an unbiased external check. Walkability and the 0-100 score are not optimized directly.

## Results (seed 42)

| Strategy | Collisions (mean) | Collision-free rooms | Door violations | Walkable % | Score | Objective cost | Tight-gap cost | Wall cost | Runtime ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| unoptimized | 5.77 | 10.00% | 4.25 | 66.67 | 13.65 | 1203.35 | 9.18 | 4.87 | 0.00 |
| greedy | 5.50 | 33.00% | 3.46 | 68.23 | 25.56 | 1344.10 | 9.82 | 3.09 | 0.20 |
| random-search | 1.68 | 55.00% | 1.81 | 56.93 | 49.27 | 276.35 | 8.82 | 1.08 | 112.11 |
| annealing | 0.57 | 77.00% | 1.21 | 54.96 | 61.96 | 157.60 | 9.45 | 0.24 | 67.92 |

## Paired comparisons (same rooms, bootstrap 95% CI over rooms)

| Comparison (A vs B) | Metric | Mean(A - B) | 95% CI | A strictly better in |
| --- | --- | ---: | ---: | ---: |
| annealing vs greedy | final_collision_count (lower is better) | -4.92 | [-5.81, -4.04] | 67.00% of rooms |
| annealing vs greedy | final_score (higher is better) | 36.40 | [31.16, 41.66] | 68.00% of rooms |
| annealing vs greedy | final_layout_cost (lower is better) | -1186.50 | [-1377.73, -1003.41] | 99.50% of rooms |
| annealing vs random-search | final_collision_count (lower is better) | -1.10 | [-1.35, -0.89] | 42.50% of rooms |
| annealing vs random-search | final_score (higher is better) | 12.69 | [8.54, 16.89] | 40.00% of rooms |
| annealing vs random-search | final_layout_cost (lower is better) | -118.75 | [-141.78, -97.40] | 74.50% of rooms |
| greedy vs unoptimized | final_collision_count (lower is better) | -0.27 | [-0.71, 0.23] | 54.50% of rooms |
| greedy vs unoptimized | final_score (higher is better) | 11.91 | [8.81, 15.32] | 29.00% of rooms |
| greedy vs unoptimized | final_layout_cost (lower is better) | 140.75 | [22.57, 269.76] | 49.50% of rooms |

## Robustness across seeds 1-5 (200 rooms each)

| Seed | Strategy | Mean collisions | Collision-free | Mean score | Mean objective cost |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | unoptimized | 5.18 | 11.00% | 13.14 | 1190.01 |
| 1 | greedy | 4.51 | 26.50% | 22.39 | 1247.52 |
| 1 | random-search | 1.56 | 52.00% | 50.47 | 293.34 |
| 1 | annealing | 0.60 | 77.00% | 66.69 | 186.63 |
| 2 | unoptimized | 5.55 | 10.50% | 13.40 | 1163.90 |
| 2 | greedy | 5.04 | 32.50% | 24.01 | 1275.31 |
| 2 | random-search | 1.67 | 53.50% | 49.40 | 266.82 |
| 2 | annealing | 0.61 | 75.00% | 63.30 | 154.57 |
| 3 | unoptimized | 5.25 | 11.50% | 15.38 | 1164.37 |
| 3 | greedy | 4.61 | 31.00% | 25.31 | 1177.99 |
| 3 | random-search | 1.36 | 57.50% | 52.45 | 247.80 |
| 3 | annealing | 0.42 | 81.00% | 65.28 | 148.52 |
| 4 | unoptimized | 4.99 | 11.00% | 14.50 | 1168.52 |
| 4 | greedy | 4.03 | 34.00% | 25.50 | 1167.16 |
| 4 | random-search | 1.46 | 54.50% | 49.74 | 265.91 |
| 4 | annealing | 0.49 | 84.00% | 67.14 | 166.02 |
| 5 | unoptimized | 5.09 | 11.50% | 16.54 | 1086.98 |
| 5 | greedy | 4.25 | 32.50% | 26.73 | 1161.33 |
| 5 | random-search | 1.38 | 55.00% | 49.05 | 240.42 |
| 5 | annealing | 0.48 | 78.50% | 63.77 | 139.84 |

## Limits

- Synthetic rooms, not real client plans; furniture is axis-aligned or rotated 90 degrees only.
- The objective weights are hand-chosen design heuristics, not fitted to human preference. No user study was run.
- Some random rooms are physically infeasible (too much furniture for the floor area), so a collision-free rate below 100% is expected for every method.
- Walkability is measured on a 1 ft sample grid and ignores overlap double-counting, so it can rise when items collide. Search methods lower it because they spread items out rather than stacking them; it is not in the objective.
- "A strictly better in" counts rooms where A wins outright. Rooms where both reach the same value (for example 0 collisions) are ties and are not counted.
