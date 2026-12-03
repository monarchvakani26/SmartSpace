import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateRooms } from './roomGenerator';
import { EvaluationResult, SEARCH_ITERATIONS, Strategy, resultsToCsv, runGeneratedEvaluation, strategies } from './evaluationRunner';
import { mulberry32 } from './roomGenerator';

type NumericKey = Exclude<keyof EvaluationResult, 'room_id' | 'strategy' | 'final_collision_free'>;

const argument = (name: string, fallback: string) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] || fallback : fallback;
};
const number = (name: string, fallback: number) => Number(argument(name, String(fallback)));

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const standardDeviation = (values: number[]) => {
  const average = mean(values);
  return Math.sqrt(mean(values.map((value) => (value - average) ** 2)));
};
const formatted = (value: number) => value.toFixed(2);


const joinLines = (lines: string[]) => lines.join(String.fromCharCode(10));
const rowsFor =(results: EvaluationResult[], strategy: Strategy) => results.filter((row) => row.strategy === strategy);
const values = (rows: EvaluationResult[], key: NumericKey) => rows.map((row) => Number(row[key]));

/** Paired bootstrap 95% CI of mean(a - b) over rooms; fixed RNG so the report is reproducible. */
function pairedCi(a: number[], b: number[]): [number, number, number] {
  const diffs = a.map((value, i) => value - b[i]);
  const random = mulberry32(12345);
  const means = Array.from({ length: 2000 }, () => mean(diffs.map(() => diffs[Math.floor(random() * diffs.length)]))).sort((x, y) => x - y);
  return [mean(diffs), means[Math.floor(0.025 * means.length)], means[Math.floor(0.975 * means.length)]];
}

const tableKeys: NumericKey[] = ['final_collision_count', 'final_door_clearance_violations', 'final_walkability_percent', 'final_score', 'final_layout_cost', 'final_tight_gap_cost', 'final_wall_cost', 'optimizer_runtime_ms'];

function strategyTable(results: EvaluationResult[]): string {
  const lines = ['| Strategy | Collisions (mean) | Collision-free rooms | Door violations | Walkable % | Score | Objective cost | Tight-gap cost | Wall cost | Runtime ms |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
  for (const strategy of strategies) {
    const rows = rowsFor(results, strategy);
    const m = (key: NumericKey) => formatted(mean(values(rows, key)));
    lines.push(`| ${strategy} | ${m('final_collision_count')} | ${formatted(rows.filter((r) => r.final_collision_free).length / rows.length * 100)}% | ${m('final_door_clearance_violations')} | ${m('final_walkability_percent')} | ${m('final_score')} | ${m('final_layout_cost')} | ${m('final_tight_gap_cost')} | ${m('final_wall_cost')} | ${m('optimizer_runtime_ms')} |`);
  }
  return joinLines(lines);
}

function pairedTable(results: EvaluationResult[]): string {
  const lines = ['| Comparison (A vs B) | Metric | Mean(A - B) | 95% CI | A strictly better in |', '| --- | --- | ---: | ---: | ---: |'];
  const comparisons: Array<[Strategy, Strategy]> = [['annealing', 'greedy'], ['annealing', 'random-search'], ['greedy', 'unoptimized']];
  const metrics: Array<[NumericKey, 'lower' | 'higher']> = [['final_collision_count', 'lower'], ['final_score', 'higher'], ['final_layout_cost', 'lower']];
  for (const [a, b] of comparisons) for (const [key, direction] of metrics) {
    const av = values(rowsFor(results, a), key), bv = values(rowsFor(results, b), key);
    const [diff, low, high] = pairedCi(av, bv);
    const wins = av.filter((v, i) => direction === 'lower' ? v < bv[i] : v > bv[i]).length;
    lines.push(`| ${a} vs ${b} | ${key} (${direction} is better) | ${formatted(diff)} | [${formatted(low)}, ${formatted(high)}] | ${formatted(wins / av.length * 100)}% of rooms |`);
  }
  return joinLines(lines);
}

function seedComparison(seeds: number[], count: number): string {
  const lines = ['| Seed | Strategy | Mean collisions | Collision-free | Mean score | Mean objective cost |', '| ---: | --- | ---: | ---: | ---: | ---: |'];
  for (const seed of seeds) {
    const results = runGeneratedEvaluation(generateRooms(seed, count));
    for (const strategy of strategies) {
      const rows = rowsFor(results, strategy);
      lines.push(`| ${seed} | ${strategy} | ${formatted(mean(values(rows, 'final_collision_count')))} | ${formatted(rows.filter((r) => r.final_collision_free).length / rows.length * 100)}% | ${formatted(mean(values(rows, 'final_score')))} | ${formatted(mean(values(rows, 'final_layout_cost')))} |`);
    }
  }
  return joinLines(lines);
}

const seed = number('--seed', 42);
const count = number('--count', 200);
const output = resolve(argument('--output', '../docs/evaluation'));
const results = runGeneratedEvaluation(generateRooms(seed, count));
mkdirSync(output, { recursive: true });
writeFileSync(resolve(output, 'results.csv'), resultsToCsv(results), 'utf8');

const summary = `# Reproducible layout evaluation

Configuration: **seed ${seed}**, **${count} synthetic rooms** (10-20 ft sides, 3-10 furniture items, 1-2 doors, 0-2 windows), ${SEARCH_ITERATIONS} objective evaluations for each search method. Every room is run through all four strategies (rows in \`results.csv\`).

## Strategies

| Strategy | What it does |
| --- | --- |
| unoptimized | The randomly generated layout, untouched. |
| greedy | Legacy fixed-order 4-pass separator (\`layoutOptimizer.ts\`). No objective, no rotation. |
| random-search | Equal-budget baseline: best of ${SEARCH_ITERATIONS} uniformly random full layouts under the same objective. |
| annealing | Simulated annealing over position + 0/90 degree rotation (\`layoutAnnealer.ts\`), same objective, same budget. |

**Objective cost** (lower is better) = overlap area and pair penalties + door approach-zone intrusion + tall furniture blocking windows + aisles narrower than 1.5 ft + distance of beds/wardrobes/sofas/TV units from a wall. Exact weights are \`DEFAULT_WEIGHTS\` in \`layoutAnnealer.ts\`. Collisions, door violations, walkability and score are measured by the separate \`analyzeLayout\` code, but collisions and door intrusion are also penalized by the objective, so they are correlated with it and are not an unbiased external check. Walkability and the 0-100 score are not optimized directly.

## Results (seed ${seed})

${strategyTable(results)}

## Paired comparisons (same rooms, bootstrap 95% CI over rooms)

${pairedTable(results)}

## Robustness across seeds 1-5 (${count} rooms each)

${seedComparison([1, 2, 3, 4, 5], count)}

## Limits

- Synthetic rooms, not real client plans; furniture is axis-aligned or rotated 90 degrees only.
- The objective weights are hand-chosen design heuristics, not fitted to human preference. No user study was run.
- Some random rooms are physically infeasible (too much furniture for the floor area), so a collision-free rate below 100% is expected for every method.
- Walkability is measured on a 1 ft sample grid and ignores overlap double-counting, so it can rise when items collide. Search methods lower it because they spread items out rather than stacking them; it is not in the objective.
- "A strictly better in" counts rooms where A wins outright. Rooms where both reach the same value (for example 0 collisions) are ties and are not counted.
`;
writeFileSync(resolve(output, 'summary.md'), summary, 'utf8');
console.log(`Wrote ${results.length} rows to ${resolve(output, 'results.csv')}`);
console.log(`Wrote summary to ${resolve(output, 'summary.md')}`);
