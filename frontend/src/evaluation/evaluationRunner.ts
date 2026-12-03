import { analyzeLayout } from '../utils/layout3d';
import { localOptimize } from '../utils/layoutOptimizer';
import { annealLayout, layoutCostBreakdown, randomSearchLayout } from '../utils/layoutAnnealer';
import { GeneratedRoom, mulberry32 } from './roomGenerator';

/** unoptimized = input as generated; greedy = legacy 4-pass separator; random-search = equal-budget baseline; annealing = SA. */
export type Strategy = 'unoptimized' | 'greedy' | 'random-search' | 'annealing';
export const strategies: Strategy[] = ['unoptimized', 'greedy', 'random-search', 'annealing'];
export const SEARCH_ITERATIONS = 4000;

export interface EvaluationResult {
  room_id: string; seed: number; strategy: Strategy; length_ft: number; width_ft: number; height_ft: number;
  initial_collision_count: number; final_collision_count: number;
  initial_boundary_violations: number; final_boundary_violations: number;
  initial_door_clearance_violations: number; final_door_clearance_violations: number;
  initial_walkability_percent: number; final_walkability_percent: number;
  initial_score: number; final_score: number; optimizer_runtime_ms: number; optimizer_passes: number;
  initial_layout_cost: number; final_layout_cost: number; final_tight_gap_cost: number; final_wall_cost: number;
  final_collision_free: boolean;
}

function optimize(room: GeneratedRoom, strategy: Strategy) {
  const random = mulberry32(room.seed * 100003 + Number(room.id.replace(/\D/g, '')));
  switch (strategy) {
    case 'greedy': { const r = localOptimize(room.items, room.lengthFt, room.widthFt); return { items: r.optimized_layout, passes: r.passes }; }
    case 'random-search': return { items: randomSearchLayout(room.items, room.lengthFt, room.widthFt, { iterations: SEARCH_ITERATIONS, random }).optimized_layout, passes: SEARCH_ITERATIONS };
    case 'annealing': return { items: annealLayout(room.items, room.lengthFt, room.widthFt, { iterations: SEARCH_ITERATIONS, random }).optimized_layout, passes: SEARCH_ITERATIONS };
    default: return { items: room.items, passes: 0 };
  }
}

function resultFor(room: GeneratedRoom, strategy: Strategy, gridSizeFt = 1): EvaluationResult {
  const initial = analyzeLayout(room.items, room.lengthFt, room.widthFt, gridSizeFt);
  const started = performance.now();
  const optimized = optimize(room, strategy);
  const runtime = strategy === 'unoptimized' ? 0 : performance.now() - started;
  const final = analyzeLayout(optimized.items, room.lengthFt, room.widthFt, gridSizeFt);
  const initialCost = layoutCostBreakdown(room.items, room.lengthFt, room.widthFt);
  const finalCost = layoutCostBreakdown(optimized.items, room.lengthFt, room.widthFt);
  return {
    room_id: room.id, seed: room.seed, strategy, length_ft: room.lengthFt, width_ft: room.widthFt, height_ft: room.heightFt,
    initial_collision_count: initial.collisionPairs.length, final_collision_count: final.collisionPairs.length,
    initial_boundary_violations: initial.boundaryItemIds.length, final_boundary_violations: final.boundaryItemIds.length,
    initial_door_clearance_violations: initial.doorObstructions.length, final_door_clearance_violations: final.doorObstructions.length,
    initial_walkability_percent: initial.walkablePercent, final_walkability_percent: final.walkablePercent,
    initial_score: initial.score, final_score: final.score,
    optimizer_runtime_ms: runtime, optimizer_passes: optimized.passes,
    initial_layout_cost: initialCost.total, final_layout_cost: finalCost.total, final_tight_gap_cost: finalCost.gap, final_wall_cost: finalCost.wall,
    final_collision_free: final.collisionPairs.length === 0,
  };
}

export function runGeneratedEvaluation(rooms: GeneratedRoom[], gridSizeFt = 1): EvaluationResult[] {
  return rooms.flatMap((room) => strategies.map((strategy) => resultFor(room, strategy, gridSizeFt)));
}

export const csvColumns: Array<keyof EvaluationResult> = [
  'room_id', 'seed', 'strategy', 'length_ft', 'width_ft', 'height_ft', 'initial_collision_count', 'final_collision_count',
  'initial_boundary_violations', 'final_boundary_violations', 'initial_door_clearance_violations', 'final_door_clearance_violations',
  'initial_walkability_percent', 'final_walkability_percent', 'initial_score', 'final_score', 'optimizer_runtime_ms', 'optimizer_passes',
  'initial_layout_cost', 'final_layout_cost', 'final_tight_gap_cost', 'final_wall_cost', 'final_collision_free',
];

export function resultsToCsv(results: EvaluationResult[]): string {
  const row = (result: EvaluationResult) => csvColumns.map((column) => String(result[column])).join(',');
  return [csvColumns.join(','), ...results.map(row)].join('\n') + '\n';
}
