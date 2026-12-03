import { LayoutItem } from '../types';

export interface LocalOptimizeResult {
  status: string;
  conflicts_resolved: number;
  issues_found: string[];
  optimized_layout: LayoutItem[];
  source: 'local';
  passes: number;
}

/** Pure, deterministic four-pass optimizer shared by the browser and Node evaluation runner. */
export function localOptimize(items: LayoutItem[], lengthFt: number, widthFt: number): LocalOptimizeResult {
  const issues: string[] = [];
  const next = items.map((item) => ({ ...item }));

  for (const item of next) {
    if (item.x + item.widthFt > lengthFt) {
      issues.push(`${item.name} exceeds right wall`);
      item.x = Math.max(0, lengthFt - item.widthFt - 0.4);
    }
    if (item.y + item.heightFt > widthFt) {
      issues.push(`${item.name} exceeds bottom wall`);
      item.y = Math.max(0, widthFt - item.heightFt - 0.4);
    }
    item.x = Math.max(0, item.x);
    item.y = Math.max(0, item.y);
  }

  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < next.length; i++) {
      for (let j = i + 1; j < next.length; j++) {
        const a = next[i];
        const b = next[j];
        const aDoor = /door|window/i.test(`${a.category} ${a.name}`);
        const bDoor = /door|window/i.test(`${b.category} ${b.name}`);
        if (aDoor || bDoor) continue;
        const overlapX = a.x < b.x + b.widthFt && a.x + a.widthFt > b.x;
        const overlapY = a.y < b.y + b.heightFt && a.y + a.heightFt > b.y;
        if (!overlapX || !overlapY) continue;
        issues.push(`${a.name} overlaps ${b.name}`);
        const shiftRight = b.x + b.widthFt + 0.5;
        const shiftDown = b.y + b.heightFt + 0.5;
        if (shiftRight + a.widthFt <= lengthFt) a.x = Number(shiftRight.toFixed(2));
        else if (shiftDown + a.heightFt <= widthFt) a.y = Number(shiftDown.toFixed(2));
        else {
          a.x = Number(Math.max(0, lengthFt - a.widthFt - 0.3).toFixed(2));
          a.y = Number(Math.max(0, widthFt - a.heightFt - 0.3).toFixed(2));
        }
      }
    }
  }
  return { status: 'optimized', conflicts_resolved: issues.length, issues_found: [...new Set(issues)], optimized_layout: next, source: 'local', passes: 4 };
}
