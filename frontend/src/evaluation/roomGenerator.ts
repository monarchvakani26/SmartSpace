import { LayoutItem } from '../types';

/** Dimensions copied verbatim from the existing fallback furniture catalog in services/api.ts. */
export const evaluationCatalog = [
  ['item-bed-king', 'King Size Bed', 'Beds', 6, 6.5, 1.5],
  ['item-bed-queen', 'Queen Size Bed', 'Beds', 5, 6.5, 1.5],
  ['item-bed-single', 'Single Bed', 'Beds', 3.5, 6.5, 1.5],
  ['item-wardrobe-3d', '3 Door Wardrobe', 'Wardrobes', 6, 2, 7],
  ['item-wardrobe-2d', '2 Door Wardrobe', 'Wardrobes', 4, 2, 7],
  ['item-wardrobe-sliding', 'Sliding Wardrobe', 'Wardrobes', 5, 2, 7],
  ['item-sofa-3s', '3 Seater Sofa', 'Sofas', 6.5, 3, 3],
  ['item-sofa-2s', '2 Seater Sofa', 'Sofas', 4.5, 2.8, 3],
  ['item-sofa-l', 'L-Shape Sofa', 'Sofas', 8, 5, 3],
  ['item-sidetable', 'Bed Side Table', 'Tables', 1.5, 1.5, 2],
  ['item-tvunit', 'TV Unit with Storage', 'Tables', 6, 1.5, 2],
  ['item-coffeetable', 'Coffee Table', 'Tables', 3.5, 2, 1.5],
  ['item-studytable', 'Study Desk', 'Tables', 4, 2, 2.5],
  ['item-decor-plant', 'Potted Plant', 'Decor', 1.2, 1.2, 3],
  ['item-decor-rug', 'Accent Floor Rug', 'Decor', 6, 4, 0.1],
  ['item-lamp', 'Floor Lamp', 'Decor', 1.2, 1.2, 5],
] as const;

const door = ['item-door-single', 'Standard Door', 'Doors', 3, 0.5, 7] as const;
const windowItem = ['item-window-std', 'Room Window', 'Windows', 4, 0.5, 4] as const;

export interface GeneratedRoom {
  id: string;
  seed: number;
  lengthFt: number;
  widthFt: number;
  heightFt: 9;
  items: LayoutItem[];
}

/** Deterministic mulberry32 pseudo-random generator. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const integer = (random: () => number, min: number, max: number) => min + Math.floor(random() * (max - min + 1));
const pick = <T,>(random: () => number, values: readonly T[]) => values[Math.floor(random() * values.length)];

function positionedItem(
  id: string,
  source: readonly [string, string, string, number, number, number],
  lengthFt: number,
  widthFt: number,
  random: () => number
): LayoutItem {
  const [furnitureItemId, name, category, itemWidth, itemHeight, verticalHeightFt] = source;
  return {
    id,
    furnitureItemId,
    name,
    category,
    // Generated placements are inside the walls; overlaps are intentionally possible.
    x: Number((random() * Math.max(0, lengthFt - itemWidth)).toFixed(2)),
    y: Number((random() * Math.max(0, widthFt - itemHeight)).toFixed(2)),
    rotation: 0,
    widthFt: itemWidth,
    heightFt: itemHeight,
    verticalHeightFt,
  };
}

/** Creates reproducible random rooms using existing catalog dimensions only. */
export function generateRooms(seed: number, count: number): GeneratedRoom[] {
  const random = mulberry32(seed);
  return Array.from({ length: count }, (_, roomIndex) => {
    const lengthFt = integer(random, 10, 20);
    const widthFt = integer(random, 10, 20);
    const furnitureCount = integer(random, 3, 10);
    const items: LayoutItem[] = [];

    for (let index = 0; index < furnitureCount; index++) {
      items.push(positionedItem(`r${roomIndex + 1}-f${index + 1}`, pick(random, evaluationCatalog), lengthFt, widthFt, random));
    }
    const doorCount = integer(random, 1, 2);
    for (let index = 0; index < doorCount; index++) {
      items.push(positionedItem(`r${roomIndex + 1}-d${index + 1}`, door, lengthFt, widthFt, random));
    }
    const windowCount = integer(random, 0, 2);
    for (let index = 0; index < windowCount; index++) {
      items.push(positionedItem(`r${roomIndex + 1}-w${index + 1}`, windowItem, lengthFt, widthFt, random));
    }
    return { id: `room-${roomIndex + 1}`, seed, lengthFt, widthFt, heightFt: 9, items };
  });
}
