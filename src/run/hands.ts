import { HANDS, type HandId } from './data';

// Finds the best hand type among the dice a player selected.
// Coins never count toward hand types (with two faces they would pair on every flip).

export interface DieFace {
  /** Die size (index into LADDER). Used for the Matched set. */
  size: number;
  face: number;
}

export interface HandFound {
  id: HandId;
  /** Indexes (into the list passed in) of the dice that score. */
  scoring: number[];
  /** Pairs among the scoring dice: faces showing at least twice. */
  pairs: number;
}

/** Longest run of consecutive faces, as one index per face. */
function longestRun(dice: DieFace[]): number[] {
  const byFace = new Map<number, number>();
  dice.forEach((d, i) => {
    if (!byFace.has(d.face)) byFace.set(d.face, i);
  });
  const faces = [...byFace.keys()].sort((a, b) => a - b);
  let best: number[] = [];
  let run: number[] = [];
  faces.forEach((f, k) => {
    run = k > 0 && f === faces[k - 1] + 1 ? [...run, f] : [f];
    if (run.length > best.length) best = run;
  });
  return best.map((f) => byFace.get(f)!);
}

export function findHand(dice: DieFace[]): HandFound | null {
  if (dice.length === 0) return null;
  const groups = new Map<number, number[]>();
  dice.forEach((d, i) => groups.set(d.face, [...(groups.get(d.face) ?? []), i]));
  // Biggest group first; ties go to the higher face.
  const sets = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || b[0] - a[0]).map(([, idx]) => idx);
  const run = longestRun(dice);
  const all = dice.map((_, i) => i);
  const sameSize = dice.length === 5 && dice.every((d) => d.size === dice[0].size);
  const pairsIn = (idx: number[]) => {
    const c = new Map<number, number>();
    for (const i of idx) c.set(dice[i].face, (c.get(dice[i].face) ?? 0) + 1);
    return [...c.values()].filter((n) => n >= 2).length;
  };
  const make = (id: HandId, scoring: number[]): HandFound => ({ id, scoring: [...scoring].sort((a, b) => a - b), pairs: pairsIn(scoring) });

  const top = sets[0];
  const second = sets[1] ?? [];
  const checks: Record<HandId, () => HandFound | null> = {
    five: () => (top.length >= 5 ? make('five', top.slice(0, 5)) : null),
    four: () => (top.length >= 4 ? make('four', top.slice(0, 4)) : null),
    longStraight: () => (run.length >= 5 ? make('longStraight', run.slice(-5)) : null),
    fullHouse: () => (top.length >= 3 && second.length >= 2 ? make('fullHouse', [...top.slice(0, 3), ...second.slice(0, 2)]) : null),
    matched: () => (sameSize ? make('matched', all) : null),
    straight: () => (run.length >= 4 ? make('straight', run.slice(-4)) : null),
    triple: () => (top.length >= 3 ? make('triple', top.slice(0, 3)) : null),
    twoPair: () => (top.length >= 2 && second.length >= 2 ? make('twoPair', [...top.slice(0, 2), ...second.slice(0, 2)]) : null),
    pair: () => (top.length >= 2 ? make('pair', top.slice(0, 2)) : null),
    high: () => {
      let best = 0;
      dice.forEach((d, i) => {
        if (d.face > dice[best].face) best = i;
      });
      return make('high', [best]);
    },
  };
  for (const h of HANDS) {
    const found = checks[h.id]();
    if (found) return found;
  }
  return null;
}
