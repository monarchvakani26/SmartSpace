import { LayoutItem } from '../types';
import {
  DesignAnalysis,
  SNAP_DISTANCE_FT,
  checkCollision,
  doorClearanceViolations,
  footprint,
  furnitureItems,
  windowObstructions,
} from './layout3d';

/**
 * Pure helpers for the mobile editor. They only compose the existing layout-analysis functions in layout3d.ts;
 * nothing here changes how the desktop studio behaves.
 */

/** Width/depth of the item's axis-aligned bounding box once rotated (what the analysis code measures). */
function rotatedExtent(item: LayoutItem) {
  const box = footprint({ ...item, x: 0, y: 0 });
  return { w: box.right - box.left, d: box.bottom - box.top };
}

/**
 * Keeps the item's *rotated* footprint fully inside the room and snaps it to a wall when it is within ~100 mm.
 * Unlike clampAndSnap (which ignores rotation), this never leaves a 90-degree item poking through a wall.
 * `x`/`y` are the item's un-rotated top-left, like everywhere else in the app.
 */
export function clampInsideRoom(item: LayoutItem, x: number, y: number, lengthFt: number, widthFt: number) {
  const { w, d } = rotatedExtent(item);
  const clampAxis = (center: number, extent: number, room: number) => {
    if (extent >= room) return room / 2;
    let c = Math.max(extent / 2, Math.min(room - extent / 2, center));
    if (c - extent / 2 < SNAP_DISTANCE_FT) c = extent / 2;
    if (room - (c + extent / 2) < SNAP_DISTANCE_FT) c = room - extent / 2;
    return c;
  };
  const cx = clampAxis(x + item.widthFt / 2, w, lengthFt);
  const cy = clampAxis(y + item.heightFt / 2, d, widthFt);
  return { x: Number((cx - item.widthFt / 2).toFixed(2)), y: Number((cy - item.heightFt / 2).toFixed(2)) };
}

/** Normalises degrees into [0, 360). */
export const normalizeDegrees = (deg: number) => ((deg % 360) + 360) % 360;

export interface PlacementIssues {
  /** Every item that is part of a collision, boundary, door or window problem. */
  invalidIds: Set<string>;
  /** Human-readable problems, keyed by item id. */
  byItem: Map<string, string[]>;
}

/** Turns a DesignAnalysis into per-item invalid flags and readable messages. */
export function placementIssues(analysis: DesignAnalysis, items: LayoutItem[]): PlacementIssues {
  const byItem = new Map<string, string[]>();
  const add = (id: string, message: string) => byItem.set(id, [...(byItem.get(id) || []), message]);
  for (const [a, b] of analysis.collisionPairs) {
    add(a.id, `Overlaps ${b.name}`);
    add(b.id, `Overlaps ${a.name}`);
  }
  for (const id of analysis.boundaryItemIds) add(id, 'Sticks out of the room');
  for (const { door, item } of analysis.doorObstructions) {
    add(item.id, `Blocks the ${door.name} clearance`);
    add(door.id, `${item.name} blocks this opening`);
  }
  for (const { window, item } of analysis.windowObstructions) add(item.id, `Tall piece blocks the ${window.name}`);
  const known = new Set(items.map((i) => i.id));
  for (const id of [...byItem.keys()]) if (!known.has(id)) byItem.delete(id);
  return { invalidIds: new Set(byItem.keys()), byItem };
}

/**
 * Nearest position (to where the item is now) that is inside the room, overlaps nothing and keeps doors/windows
 * clear. Returns null when the room has no such spot, or when the item is itself a door/window.
 */
export function findFreeSpot(items: LayoutItem[], target: LayoutItem, lengthFt: number, widthFt: number, step = 0.5) {
  if (!furnitureItems([target]).length) return null;
  const others = items.filter((i) => i.id !== target.id);
  const furniture = furnitureItems(others);
  const cx0 = target.x + target.widthFt / 2, cy0 = target.y + target.heightFt / 2;
  const candidates: Array<{ x: number; y: number; dist: number }> = [];
  for (let px = 0; px <= lengthFt; px += step) {
    for (let py = 0; py <= widthFt; py += step) {
      const pos = clampInsideRoom(target, px - target.widthFt / 2, py - target.heightFt / 2, lengthFt, widthFt);
      candidates.push({ ...pos, dist: Math.hypot(pos.x + target.widthFt / 2 - cx0, pos.y + target.heightFt / 2 - cy0) });
    }
  }
  candidates.sort((a, b) => a.dist - b.dist);
  for (const pos of candidates) {
    const candidate = { ...target, x: pos.x, y: pos.y };
    if (furniture.some((other) => checkCollision(candidate, other))) continue;
    const next = [...others, candidate];
    if (doorClearanceViolations(next).some((v) => v.item.id === target.id)) continue;
    if (windowObstructions(next).some((v) => v.item.id === target.id)) continue;
    return { x: pos.x, y: pos.y };
  }
  return null;
}
