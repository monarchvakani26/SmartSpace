import { LayoutItem } from '../types';
import { footprint } from './layout3d';

/**
 * Simulated-annealing layout optimizer.
 *
 * Unlike the greedy separator in layoutOptimizer.ts, this searches over positions AND 0/90 degree
 * rotations of every movable item against an explicit, documented objective (`layoutCost`).
 * Doors and windows are fixed room features and are never moved.
 *
 * Pure and deterministic given a `random` source, so Node evaluation runs are reproducible.
 */

export interface CostWeights {
  overlapArea: number;      // per sq ft of furniture/furniture overlap
  overlapPair: number;      // per colliding pair (keeps cost discontinuous at "any collision")
  doorZone: number;         // per sq ft of furniture inside a door's 1 ft approach zone
  windowBlock: number;      // per sq ft of tall (>4 ft) furniture covering a window's 1 ft zone
  tightGap: number;         // per ft that two items are closer than `minGapFt` (walking aisle)
  wallAffinity: number;     // per ft a wall-anchored item (bed, wardrobe, sofa, TV unit) sits off a wall
}

export const DEFAULT_WEIGHTS: CostWeights = {
  overlapArea: 12, overlapPair: 40, doorZone: 25, windowBlock: 6, tightGap: 4, wallAffinity: 0.8,
};

export const MIN_GAP_FT = 1.5;

type Box = ReturnType<typeof footprint>;
const isOpening = (item: LayoutItem) => /door|window/i.test(`${item.category || ''} ${item.name}`);
const isDoor = (item: LayoutItem) => /door/i.test(`${item.category || ''} ${item.name}`);
const isWindow = (item: LayoutItem) => /window/i.test(`${item.category || ''} ${item.name}`);
const wallAnchored = (item: LayoutItem) => /bed|wardrobe|sofa|tv unit/i.test(`${item.category || ''} ${item.name}`);

const overlapArea = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const expand = (b: Box, d: number): Box => ({ left: b.left - d, right: b.right + d, top: b.top - d, bottom: b.bottom + d });
/** Edge-to-edge distance between two boxes (0 when they touch or overlap). */
const gapBetween = (a: Box, b: Box) =>
  Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom));

export interface CostBreakdown { total: number; overlap: number; door: number; window: number; gap: number; wall: number; collisions: number }

export function layoutCostBreakdown(items: LayoutItem[], lengthFt: number, widthFt: number, w: CostWeights = DEFAULT_WEIGHTS): CostBreakdown {
  const furniture = items.filter((i) => !isOpening(i));
  const boxes = furniture.map(footprint);
  let overlap = 0, gap = 0, wall = 0, collisions = 0;
  for (let i = 0; i < furniture.length; i++) {
    for (let j = i + 1; j < furniture.length; j++) {
      const area = overlapArea(boxes[i], boxes[j]);
      if (area > 0) { overlap += area * w.overlapArea + w.overlapPair; collisions++; }
      else { const g = gapBetween(boxes[i], boxes[j]); if (g < MIN_GAP_FT) gap += (MIN_GAP_FT - g) * w.tightGap; }
    }
    if (wallAnchored(furniture[i])) {
      const b = boxes[i];
      wall += Math.min(b.left, b.top, lengthFt - b.right, widthFt - b.bottom) * w.wallAffinity;
    }
  }
  let door = 0, window = 0;
  for (const fixed of items.filter(isOpening)) {
    const zone = expand(footprint(fixed), 1);
    furniture.forEach((item, idx) => {
      const area = overlapArea(zone, boxes[idx]);
      if (area <= 0) return;
      if (isDoor(fixed)) door += area * w.doorZone;
      else if (isWindow(fixed) && (item.verticalHeightFt || 0) > 4) window += area * w.windowBlock;
    });
  }
  return { total: overlap + door + window + gap + wall, overlap, door, window, gap, wall, collisions };
}

export const layoutCost = (items: LayoutItem[], l: number, wd: number, w?: CostWeights) => layoutCostBreakdown(items, l, wd, w).total;

/** Places an item so its (rotated) bounding box is centred at (cx, cy) and fully inside the room. */
function place(item: LayoutItem, cx: number, cy: number, rotation: number, lengthFt: number, widthFt: number): LayoutItem {
  const turned = rotation % 180 !== 0;
  const bw = turned ? item.heightFt : item.widthFt, bh = turned ? item.widthFt : item.heightFt;
  const px = Math.min(Math.max(cx, bw / 2), Math.max(bw / 2, lengthFt - bw / 2));
  const py = Math.min(Math.max(cy, bh / 2), Math.max(bh / 2, widthFt - bh / 2));
  return { ...item, rotation, x: Number((px - item.widthFt / 2).toFixed(2)), y: Number((py - item.heightFt / 2).toFixed(2)) };
}
const center = (item: LayoutItem) => ({ cx: item.x + item.widthFt / 2, cy: item.y + item.heightFt / 2 });

export interface OptimizeOptions {
  iterations?: number;
  startTemp?: number;
  endTemp?: number;
  random?: () => number;
  weights?: CostWeights;
}

export interface AnnealResult {
  status: 'optimized';
  optimized_layout: LayoutItem[];
  initial_cost: number;
  final_cost: number;
  iterations: number;
  accepted: number;
  source: 'simulated-annealing';
}

export function annealLayout(items: LayoutItem[], lengthFt: number, widthFt: number, opts: OptimizeOptions = {}): AnnealResult {
  const { iterations = 4000, startTemp = 8, endTemp = 0.05, random = Math.random, weights = DEFAULT_WEIGHTS } = opts;
  const movable = items.map((item, index) => ({ item, index })).filter(({ item }) => !isOpening(item)).map(({ index }) => index);
  let current = items.map((item) => ({ ...item }));
  // Pull everything inside the walls first so boundary violations are never part of the search.
  for (const index of movable) { const { cx, cy } = center(current[index]); current[index] = place(current[index], cx, cy, current[index].rotation || 0, lengthFt, widthFt); }
  let currentCost = layoutCost(current, lengthFt, widthFt, weights);
  const initialCost = currentCost;
  let best = current, bestCost = currentCost, accepted = 0;
  if (!movable.length) return { status: 'optimized', optimized_layout: current, initial_cost: initialCost, final_cost: currentCost, iterations: 0, accepted: 0, source: 'simulated-annealing' };

  for (let step = 0; step < iterations; step++) {
    const progress = step / iterations;
    const temp = startTemp * Math.pow(endTemp / startTemp, progress);
    const index = movable[Math.floor(random() * movable.length)];
    const old = current[index];
    const { cx, cy } = center(old);
    const move = random();
    let candidate: LayoutItem;
    if (move < 0.08) candidate = place(old, random() * lengthFt, random() * widthFt, old.rotation || 0, lengthFt, widthFt);          // teleport
    else if (move < 0.18) candidate = place(old, cx, cy, ((old.rotation || 0) + 90) % 180, lengthFt, widthFt);                      // rotate
    else {
      const sigma = Math.max(0.15, 3 * (1 - progress));                                                                                // shrinking step
      const gauss = () => (random() + random() + random() - 1.5) * 2;
      candidate = place(old, cx + gauss() * sigma, cy + gauss() * sigma, old.rotation || 0, lengthFt, widthFt);
    }
    const next = current.slice(); next[index] = candidate;
    const nextCost = layoutCost(next, lengthFt, widthFt, weights);
    if (nextCost <= currentCost || random() < Math.exp((currentCost - nextCost) / temp)) {
      current = next; currentCost = nextCost; accepted++;
      if (currentCost < bestCost) { best = current; bestCost = currentCost; }
    }
  }
  return { status: 'optimized', optimized_layout: best, initial_cost: initialCost, final_cost: bestCost, iterations, accepted, source: 'simulated-annealing' };
}

/**
 * Equal-budget baseline: evaluate `iterations` uniformly random full layouts (plus the input layout)
 * with the same objective and keep the best. Any method that cannot beat this is not searching intelligently.
 */
export function randomSearchLayout(items: LayoutItem[], lengthFt: number, widthFt: number, opts: OptimizeOptions = {}) {
  const { iterations = 4000, random = Math.random, weights = DEFAULT_WEIGHTS } = opts;
  let best = items.map((i) => ({ ...i })), bestCost = layoutCost(best, lengthFt, widthFt, weights);
  for (let step = 0; step < iterations; step++) {
    const trial = items.map((item) => isOpening(item) ? { ...item } : place(item, random() * lengthFt, random() * widthFt, random() < 0.5 ? 0 : 90, lengthFt, widthFt));
    const cost = layoutCost(trial, lengthFt, widthFt, weights);
    if (cost < bestCost) { best = trial; bestCost = cost; }
  }
  return { optimized_layout: best, final_cost: bestCost, iterations };
}
