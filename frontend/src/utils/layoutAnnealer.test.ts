import { describe, expect, it } from 'vitest';
import { annealLayout, layoutCost, layoutCostBreakdown, randomSearchLayout } from './layoutAnnealer';
import { analyzeLayout } from './layout3d';
import { mulberry32 } from '../evaluation/roomGenerator';
import { LayoutItem } from '../types';

const item = (id: string, name: string, category: string, x: number, y: number, widthFt: number, heightFt: number, verticalHeightFt = 2): LayoutItem => ({
  id, furnitureItemId: id, name, category, x, y, widthFt, heightFt, rotation: 0, verticalHeightFt,
});

const crowded = () => [
  item('bed', 'King Size Bed', 'Beds', 5, 5, 6, 6.5, 1.5),
  item('ward', '3 Door Wardrobe', 'Wardrobes', 6, 6, 6, 2, 7),
  item('side', 'Bed Side Table', 'Tables', 5.5, 5.5, 1.5, 1.5),
  item('door', 'Standard Door', 'Doors', 0, 5, 3, 0.5, 7),
];

describe('layoutCost', () => {
  it('is zero-collision and cheaper for a separated layout than an overlapping one', () => {
    const overlapping = layoutCostBreakdown([item('a', 'A', 'Tables', 2, 2, 3, 3), item('b', 'B', 'Tables', 3, 3, 3, 3)], 20, 20);
    const apart = layoutCostBreakdown([item('a', 'A', 'Tables', 2, 2, 3, 3), item('b', 'B', 'Tables', 12, 12, 3, 3)], 20, 20);
    expect(overlapping.collisions).toBe(1);
    expect(apart.collisions).toBe(0);
    expect(apart.total).toBeLessThan(overlapping.total);
  });

  it('penalizes furniture inside a door approach zone', () => {
    const door = item('d', 'Standard Door', 'Doors', 0, 5, 3, 0.5, 7);
    const blocked = layoutCostBreakdown([door, item('t', 'Table', 'Tables', 1, 5.5, 2, 2)], 20, 20);
    const clear = layoutCostBreakdown([door, item('t', 'Table', 'Tables', 10, 10, 2, 2)], 20, 20);
    expect(blocked.door).toBeGreaterThan(0);
    expect(clear.door).toBe(0);
  });
});

describe('annealLayout', () => {
  it('never returns a layout costlier than its input and is deterministic for a seed', () => {
    const run = () => annealLayout(crowded(), 14, 12, { random: mulberry32(7), iterations: 1500 });
    const first = run();
    expect(first.final_cost).toBeLessThanOrEqual(first.initial_cost);
    expect(run().optimized_layout).toEqual(first.optimized_layout);
  });

  it('resolves collisions and keeps everything inside the room in a feasible case', () => {
    const result = annealLayout(crowded(), 14, 12, { random: mulberry32(3), iterations: 3000 });
    const analysis = analyzeLayout(result.optimized_layout, 14, 12);
    expect(analysis.collisionPairs).toHaveLength(0);
    expect(analysis.boundaryItemIds).toHaveLength(0);
  });

  it('never moves doors or windows', () => {
    const result = annealLayout(crowded(), 14, 12, { random: mulberry32(1), iterations: 800 });
    const door = result.optimized_layout.find((i) => i.id === 'door');
    expect(door).toMatchObject({ x: 0, y: 5, rotation: 0 });
  });

  it('beats an equal-budget random search on the same objective', () => {
    const budget = 2000;
    const annealed = annealLayout(crowded(), 14, 12, { random: mulberry32(11), iterations: budget });
    const random = randomSearchLayout(crowded(), 14, 12, { random: mulberry32(11), iterations: budget });
    expect(layoutCost(annealed.optimized_layout, 14, 12)).toBeLessThanOrEqual(layoutCost(random.optimized_layout, 14, 12));
  });
});
