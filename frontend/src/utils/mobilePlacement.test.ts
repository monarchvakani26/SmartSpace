import { describe, expect, it } from 'vitest';
import { LayoutItem } from '../types';
import { analyzeLayout, footprint } from './layout3d';
import { clampInsideRoom, findFreeSpot, normalizeDegrees, placementIssues } from './mobilePlacement';

const item = (over: Partial<LayoutItem>): LayoutItem => ({
  id: 'a', furnitureItemId: 'f', name: 'Coffee Table', category: 'Tables',
  x: 0, y: 0, rotation: 0, widthFt: 4, heightFt: 2, verticalHeightFt: 1.5, ...over,
});

describe('clampInsideRoom', () => {
  it('keeps an un-rotated item inside the room', () => {
    expect(clampInsideRoom(item({}), -5, 99, 12, 10)).toEqual({ x: 0, y: 8 });
  });

  it('keeps a 90 degree item inside using its rotated footprint', () => {
    const bed = item({ widthFt: 6, heightFt: 2, rotation: 90 });
    const pos = clampInsideRoom(bed, 50, 50, 12, 10);
    const box = footprint({ ...bed, ...pos });
    expect(box.left).toBeGreaterThanOrEqual(-1e-6);
    expect(box.top).toBeGreaterThanOrEqual(-1e-6);
    expect(box.right).toBeLessThanOrEqual(12 + 1e-6);
    expect(box.bottom).toBeLessThanOrEqual(10 + 1e-6);
  });

  it('centres an item that is larger than the room instead of returning NaN', () => {
    const pos = clampInsideRoom(item({ widthFt: 20 }), 3, 3, 12, 10);
    expect(Number.isFinite(pos.x)).toBe(true);
  });
});

describe('normalizeDegrees', () => {
  it('wraps into 0-359', () => {
    expect(normalizeDegrees(-90)).toBe(270);
    expect(normalizeDegrees(450)).toBe(90);
  });
});

describe('placementIssues', () => {
  it('flags both items of an overlapping pair and names the other one', () => {
    const a = item({ id: 'a', name: 'Study Desk', x: 1, y: 1 });
    const b = item({ id: 'b', name: 'Coffee Table', x: 2, y: 1.5 });
    const issues = placementIssues(analyzeLayout([a, b], 12, 10), [a, b]);
    expect(issues.invalidIds).toEqual(new Set(['a', 'b']));
    expect(issues.byItem.get('a')).toContain('Overlaps Coffee Table');
  });

  it('reports nothing for a valid layout', () => {
    const a = item({ id: 'a', x: 1, y: 1 });
    const b = item({ id: 'b', x: 7, y: 6 });
    expect(placementIssues(analyzeLayout([a, b], 12, 10), [a, b]).invalidIds.size).toBe(0);
  });

  it('flags an item that sticks out of the room', () => {
    const a = item({ id: 'a', x: 10, y: 1 });
    expect(placementIssues(analyzeLayout([a], 12, 10), [a]).byItem.get('a')).toContain('Sticks out of the room');
  });
});

describe('findFreeSpot', () => {
  it('moves an overlapping item to the nearest clear position', () => {
    const a = item({ id: 'a', x: 4, y: 4 });
    const b = item({ id: 'b', x: 4.5, y: 4.2 });
    const spot = findFreeSpot([a, b], b, 12, 10);
    expect(spot).not.toBeNull();
    const moved = [a, { ...b, ...spot! }];
    expect(analyzeLayout(moved, 12, 10).collisionPairs).toHaveLength(0);
  });

  it('returns null when the room is full', () => {
    const wall = item({ id: 'wall', x: 0, y: 0, widthFt: 12, heightFt: 10 });
    const small = item({ id: 'b', x: 1, y: 1 });
    expect(findFreeSpot([wall, small], small, 12, 10)).toBeNull();
  });

  it('does not try to relocate doors and windows', () => {
    const door = item({ id: 'd', name: 'Standard Door', category: 'Doors', widthFt: 3, heightFt: 0.5 });
    expect(findFreeSpot([door], door, 12, 10)).toBeNull();
  });
});
