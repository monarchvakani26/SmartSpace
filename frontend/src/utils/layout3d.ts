import { LayoutItem } from '../types';

/**
 * The persisted plan unit is feet (the existing Prisma schema uses feet).
 * Three.js uses the same scale: one world unit is one foot.  Conversion helpers
 * keep the UI/API boundary explicit when a site measurement is supplied in mm.
 */
export const MM_PER_FOOT = 304.8;
export const mmToFeet = (mm: number) => mm / MM_PER_FOOT;
export const feetToMm = (feet: number) => feet * MM_PER_FOOT;
export const feetToWorld = (feet: number) => feet;
export const worldToFeet = (world: number) => world;
export const layout2DTo3D = (item: LayoutItem) => ({ x: feetToWorld(item.x + item.widthFt / 2), y: feetToWorld((item.verticalHeightFt || 2.5) / 2), z: feetToWorld(item.y + item.heightFt / 2) });
export const layout3DTo2D = (worldX: number, worldZ: number, item: LayoutItem) => ({ x: worldToFeet(worldX - item.widthFt / 2), y: worldToFeet(worldZ - item.heightFt / 2) });
export const SNAP_DISTANCE_FT = 0.35; // approximately 100 mm

export function clampAndSnap(item: LayoutItem, x: number, y: number, lengthFt: number, widthFt: number) {
  const maxX = Math.max(0, lengthFt - item.widthFt), maxY = Math.max(0, widthFt - item.heightFt);
  let nextX = Math.max(0, Math.min(maxX, x)), nextY = Math.max(0, Math.min(maxY, y));
  if (nextX < SNAP_DISTANCE_FT) nextX = 0; if (maxX - nextX < SNAP_DISTANCE_FT) nextX = maxX;
  if (nextY < SNAP_DISTANCE_FT) nextY = 0; if (maxY - nextY < SNAP_DISTANCE_FT) nextY = maxY;
  return { x: Number(nextX.toFixed(2)), y: Number(nextY.toFixed(2)) };
}

// MVP collision is an axis-aligned footprint test. Rotated items use their conservative AABB.
export function footprint(item: LayoutItem) {
  const r = item.rotation * Math.PI / 180, w = Math.abs(item.widthFt * Math.cos(r)) + Math.abs(item.heightFt * Math.sin(r)), d = Math.abs(item.widthFt * Math.sin(r)) + Math.abs(item.heightFt * Math.cos(r));
  const x = item.x + item.widthFt / 2, y = item.y + item.heightFt / 2;
  return { left: x - w / 2, right: x + w / 2, top: y - d / 2, bottom: y + d / 2 };
}
export function checkCollision(a: LayoutItem, b: LayoutItem) { const A = footprint(a), B = footprint(b); return A.left < B.right && A.right > B.left && A.top < B.bottom && A.bottom > B.top; }
export function collisionIds(items: LayoutItem[]) { const invalid = new Set<string>(); const furniture = items.filter(item => !/door|window/.test(`${item.category || ''} ${item.name}`.toLowerCase())); for (let i = 0; i < furniture.length; i++) for (let j = i + 1; j < furniture.length; j++) if (checkCollision(furniture[i], furniture[j])) { invalid.add(furniture[i].id); invalid.add(furniture[j].id); } return invalid; }

const isOpening = (item: LayoutItem) => /door|window/.test(`${item.category || ''} ${item.name}`.toLowerCase());
const isWindow = (item: LayoutItem) => /window/.test(`${item.category || ''} ${item.name}`.toLowerCase());
const isDoor = (item: LayoutItem) => /door/.test(`${item.category || ''} ${item.name}`.toLowerCase());
const intersects = (a: ReturnType<typeof footprint>, b: ReturnType<typeof footprint>) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** Keeps doors/windows as room fixtures, rather than treating them as furniture collisions. */
export function furnitureItems(items: LayoutItem[]) { return items.filter(item => !isOpening(item)); }
export function doorClearanceViolations(items: LayoutItem[]) {
  const doors = items.filter(isDoor), furniture = furnitureItems(items);
  const blocked: Array<{ door: LayoutItem; item: LayoutItem }> = [];
  for (const door of doors) for (const item of furniture) {
    const doorBox = footprint(door);
    // A one-foot expansion represents the swing / approach zone for the plan-level door symbol.
    const clearance = { left: doorBox.left - 1, right: doorBox.right + 1, top: doorBox.top - 1, bottom: doorBox.bottom + 1 };
    if (intersects(clearance, footprint(item))) blocked.push({ door, item });
  }
  return blocked;
}

/** Tall (over 3 ft) furniture covering a window's footprint blocks daylight and access to it. */
export function windowObstructions(items: LayoutItem[]) {
  const windows = items.filter(isWindow), furniture = furnitureItems(items);
  const blocked: Array<{ window: LayoutItem; item: LayoutItem }> = [];
  for (const window of windows) for (const item of furniture) {
    if ((item.verticalHeightFt || 0) <= 3) continue;
    const box = footprint(window);
    if (intersects({ left: box.left - 0.5, right: box.right + 0.5, top: box.top - 0.5, bottom: box.bottom + 0.5 }, footprint(item))) blocked.push({ window, item });
  }
  return blocked;
}

export interface DesignAnalysis {
  roomAreaSqFt: number; occupiedAreaSqFt: number; freeAreaSqFt: number;
  utilizationPercent: number; walkablePercent: number; collisionPairs: Array<[LayoutItem, LayoutItem]>;
  boundaryItemIds: string[]; doorObstructions: Array<{ door: LayoutItem; item: LayoutItem }>; windowObstructions: Array<{ window: LayoutItem; item: LayoutItem }>; score: number; recommendation: string;
}

/** A 1 ft grid is intentionally conservative and derived entirely from the live layout. */
export function analyzeLayout(items: LayoutItem[], lengthFt: number, widthFt: number, gridSizeFt = 1): DesignAnalysis {
  const furniture = furnitureItems(items);
  const roomAreaSqFt = lengthFt * widthFt;
  const collisionPairs: Array<[LayoutItem, LayoutItem]> = [];
  const boundaryItemIds = items.filter(item => {
    const box = footprint(item);
    return box.left < 0 || box.top < 0 || box.right > lengthFt || box.bottom > widthFt;
  }).map(item => item.id);
  for (let i = 0; i < furniture.length; i++) for (let j = i + 1; j < furniture.length; j++) if (checkCollision(furniture[i], furniture[j])) collisionPairs.push([furniture[i], furniture[j]]);
  const occupiedAreaSqFt = furniture.reduce((sum, item) => sum + item.widthFt * item.heightFt, 0);
  let total = 0, blocked = 0;
  for (let x = gridSizeFt / 2; x < lengthFt; x += gridSizeFt) for (let y = gridSizeFt / 2; y < widthFt; y += gridSizeFt) {
    total++;
    if (furniture.some(item => { const box = footprint(item); return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom; })) blocked++;
  }
  const walkablePercent = total ? ((total - blocked) / total) * 100 : 0;
  const utilizationPercent = roomAreaSqFt ? (occupiedAreaSqFt / roomAreaSqFt) * 100 : 0;
  const doorObstructions = doorClearanceViolations(items);
  const windowBlocked = windowObstructions(items);
  const score = Math.max(0, Math.min(100, Math.round(100 - collisionPairs.length * 28 - boundaryItemIds.length * 20 - doorObstructions.length * 18 - windowBlocked.length * 10 - Math.max(0, 45 - walkablePercent) * .7)));
  const pair = collisionPairs[0];
  const recommendation = pair ? `Move ${pair[1].name} away from ${pair[0].name}; the current footprints overlap.`
    : boundaryItemIds.length ? `Move ${items.find(item => item.id === boundaryItemIds[0])?.name} fully inside the room boundary.`
    : doorObstructions.length ? `Move ${doorObstructions[0].item.name} away from the ${doorObstructions[0].door.name} clearance zone.`
    : windowBlocked.length ? `${windowBlocked[0].item.name} is blocking the ${windowBlocked[0].window.name}; move it or use lower furniture there.`
    : walkablePercent < 45 ? 'Reduce or reposition furniture to restore a clear walking route.'
    : 'Layout is spatially valid. Keep wall-aligned storage to preserve the central walking area.';
  return { roomAreaSqFt, occupiedAreaSqFt, freeAreaSqFt: Math.max(0, roomAreaSqFt - occupiedAreaSqFt), utilizationPercent, walkablePercent, collisionPairs, boundaryItemIds, doorObstructions, windowObstructions: windowBlocked, score, recommendation };
}

/**
 * Doors sit on the bottom wall and windows on the top wall, in the first free slot along it, so
 * click-to-add never drops an opening in the middle of the floor. Returns null for non-openings.
 */
export function wallPlacement(category: string, name: string, widthFt: number, heightFt: number, existing: LayoutItem[], lengthFt: number, widthRoomFt: number) {
  const label = `${category} ${name}`.toLowerCase();
  const isWindowLike = /window/.test(label), isDoorLike = /door/.test(label) && !/wardrobe|cabinet/.test(label);
  if (!isWindowLike && !isDoorLike) return null;
  const y = isWindowLike ? 0 : Math.max(0, widthRoomFt - heightFt);
  const sameWall = existing.filter((item) => Math.abs(item.y - y) < 0.01 && /door|window/i.test(`${item.category} ${item.name}`));
  const maxX = Math.max(0, lengthFt - widthFt);
  for (let x = maxX / 2; x <= maxX + 0.01; x += widthFt + 0.5) {
    for (const candidate of [x, maxX - x]) {
      if (!sameWall.some((item) => candidate < item.x + item.widthFt + 0.5 && candidate + widthFt + 0.5 > item.x)) return { x: Number(candidate.toFixed(2)), y: Number(y.toFixed(2)) };
    }
  }
  return { x: Number((maxX / 2).toFixed(2)), y: Number(y.toFixed(2)) };
}

/** Ids of fixtures/furniture an item at this box would collide with (doors count via their 1 ft approach zone). */
function blockersAt(candidate: LayoutItem, others: LayoutItem[]): Set<string> {
  const mine = footprint(candidate), blockers = new Set<string>();
  for (const other of others) {
    if (other.id === candidate.id) continue;
    if (isDoor(other)) { const b = footprint(other); if (intersects({ left: b.left - 1, right: b.right + 1, top: b.top - 1, bottom: b.bottom + 1 }, mine)) blockers.add(other.id); }
    else if (isWindow(other)) { if ((candidate.verticalHeightFt || 0) > 3 && intersects(footprint(other), mine)) blockers.add(other.id); }
    else if (intersects(footprint(other), mine)) blockers.add(other.id);
  }
  return blockers;
}

/**
 * Collision-aware drag. A furniture move is refused if it would run into a NEW obstacle (furniture, a door's
 * approach zone, or a window behind tall furniture); the item then slides along one axis or stays put.
 * Obstacles the item already overlaps do not block it, so a bad layout can always be dragged clear.
 * Doors and windows themselves only clamp to the room.
 */
export function resolvePlacement(items: LayoutItem[], moving: LayoutItem, x: number, y: number, lengthFt: number, widthFt: number) {
  const wanted = clampAndSnap(moving, x, y, lengthFt, widthFt);
  if (isOpening(moving)) return wanted;
  const already = blockersAt(moving, items);
  const allowed = (pos: { x: number; y: number }) => [...blockersAt({ ...moving, ...pos }, items)].every((id) => already.has(id));
  if (allowed(wanted)) return wanted;
  const slideX = { x: wanted.x, y: moving.y }, slideY = { x: moving.x, y: wanted.y };
  const options = Math.abs(wanted.x - moving.x) >= Math.abs(wanted.y - moving.y) ? [slideX, slideY] : [slideY, slideX];
  return options.find(allowed) ?? { x: moving.x, y: moving.y };
}

/** 1 ft blocked cells for walkability heat overlay (normalized 0–1 room coords). */
export function walkabilityCells(items: LayoutItem[], lengthFt: number, widthFt: number, gridSizeFt = 1) {
  const furniture = furnitureItems(items);
  const cells: Array<{ x: number; y: number; blocked: boolean }> = [];
  for (let x = gridSizeFt / 2; x < lengthFt; x += gridSizeFt) {
    for (let y = gridSizeFt / 2; y < widthFt; y += gridSizeFt) {
      const blocked = furniture.some((item) => {
        const box = footprint(item);
        return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      });
      cells.push({ x, y, blocked });
    }
  }
  return cells;
}
