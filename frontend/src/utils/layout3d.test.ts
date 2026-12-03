import { describe, expect, it } from 'vitest';
import { analyzeLayout, checkCollision, collisionIds, doorClearanceViolations } from './layout3d';
import { localOptimize } from '../services/aiService';
import { generateRooms } from '../evaluation/roomGenerator';
import { LayoutItem } from '../types';

const item = (id: string, name: string, category: string, x: number, y: number, widthFt: number, heightFt: number): LayoutItem => ({
  id, furnitureItemId: id, name, category, x, y, widthFt, heightFt, rotation: 0, verticalHeightFt: 2,
});

describe('layout geometry and scoring', () => {
  it('detects positive-area overlap but not edge touching', () => {
    // A is [0,2]×[0,2]; B overlaps it by 1×2 ft, while C starts exactly at A's right edge x=2.
    const a = item('a', 'A', 'Tables', 0, 0, 2, 2);
    const b = item('b', 'B', 'Tables', 1, 0, 2, 2);
    const c = item('c', 'C', 'Tables', 2, 0, 2, 2);
    expect(checkCollision(a, b)).toBe(true);
    expect(checkCollision(a, c)).toBe(false); // Edge contact has zero overlap area and is not a collision.
  });

  it('counts a furniture footprint outside the room boundary', () => {
    // A 2×2 ft item starting at x=9 in a 10 ft room ends at x=11, so it crosses the right wall.
    const analysis = analyzeLayout([item('outside', 'Desk', 'Tables', 9, 2, 2, 2)], 10, 10);
    expect(analysis.boundaryItemIds).toEqual(['outside']);
  });

  it('counts furniture in the one-foot expanded door clearance zone', () => {
    // Door [0,3]×[4,4.5] expands to [-1,4]×[3,5.5]; desk at [3.5,4.5]×[5.5,6.5] intersects it.
    const door = item('door', 'Standard Door', 'Doors', 0, 4, 3, 0.5);
    const desk = item('desk', 'Study Desk', 'Tables', 3.5, 4.5, 2, 2);
    expect(doorClearanceViolations([door, desk])).toHaveLength(1);
  });

  it('excludes doors and windows from furniture collision checks', () => {
    // All three footprints overlap, but only one non-opening item remains after opening filtering, so no pair exists.
    const bed = item('bed', 'King Size Bed', 'Beds', 1, 1, 4, 4);
    const door = item('door', 'Standard Door', 'Doors', 1, 1, 3, 0.5);
    const window = item('window', 'Room Window', 'Windows', 1, 1, 4, 0.5);
    expect(collisionIds([bed, door, window]).size).toBe(0);
    expect(analyzeLayout([bed, door, window], 10, 10).collisionPairs).toHaveLength(0);
  });

  it('calculates the known 10×10 walkability and score', () => {
    // Grid centers are 0.5…9.5 in both axes: 100 samples. A 2×2 item at (0,0) blocks 4 centers,
    // so walkability=(100-4)/100×100=96%. There are no penalties, therefore score=100.
    const analysis = analyzeLayout([item('desk', 'Desk', 'Tables', 0, 0, 2, 2)], 10, 10);
    expect(analysis.walkablePercent).toBe(96);
    expect(analysis.score).toBe(100);
  });
});

describe('deterministic optimizer and generator', () => {
  it('keeps every optimized item within the room walls', () => {
    // Both inputs overflow the right/bottom walls; postcondition is x>=0, y>=0, x+w<=room length, y+h<=room width.
    const input = [item('a', 'Desk A', 'Tables', 9, 9, 3, 2), item('b', 'Desk B', 'Tables', -2, -1, 2, 2)];
    const output = localOptimize(input, 10, 10).optimized_layout;
    for (const value of output) {
      expect(value.x).toBeGreaterThanOrEqual(0);
      expect(value.y).toBeGreaterThanOrEqual(0);
      expect(value.x + value.widthFt).toBeLessThanOrEqual(10);
      expect(value.y + value.heightFt).toBeLessThanOrEqual(10);
    }
  });

  it('returns identical results for identical optimizer input', () => {
    // The four-pass pair order is fixed and the optimizer uses no random source.
    const input = [item('a', 'Desk A', 'Tables', 1, 1, 4, 2), item('b', 'Desk B', 'Tables', 2, 1, 4, 2)];
    expect(localOptimize(input, 10, 10)).toEqual(localOptimize(input, 10, 10));
  });

  it('generates deeply equal rooms from the same seed', () => {
    // mulberry32 receives the same seed and every selection/position consumes it in a fixed order.
    expect(generateRooms(42, 5)).toEqual(generateRooms(42, 5));
  });
});
