// All balance numbers live here so tuning never needs logic changes.
// Values follow docs/design/idle-die-design-doc.md (sections 5, 9, 15, 16).

export interface DieDef {
  id: string;
  name: string;
  /** Face values. The coin is Tails = 0, Heads = 1. */
  faces: number[];
  /** Tier multiplier T: makes a merged die worth about 1.5x what went into it. */
  tierMult: number;
  /** Seconds for one roll before speed upgrades. */
  rollTime: number;
  /** Price of this die as your new hand die (the step up the ladder). */
  handPrice: number;
  /** Price of the first extra die of this type for the pile. */
  basePrice: number;
  /** Top-grade dice needed to merge into one die of the next type. */
  mergeNeed: number;
  /** Optional per-type price growth (defaults to BAL.priceGrowth). */
  priceGrowth?: number;
  /** Optional per-type grades, used for the pile only. Coins use denominations. */
  grades?: GradeDef[];
}

/** Prototype (M0) covers the first three steps of the ladder. */
export const DICE: DieDef[] = [
  {
    id: 'coin',
    name: 'Coin',
    faces: [0, 1],
    tierMult: 1,
    rollTime: 1.0,
    handPrice: 0,
    basePrice: 2,
    priceGrowth: 1.3,
    mergeNeed: 2,
    // Bought coins are small change. Merge them up into higher denominations;
    // a Gold coin pays the same as your main coin.
    grades: [
      { name: 'Copper', mult: 0.1 },
      { name: 'Silver', mult: 0.3 },
      { name: 'Gold', mult: 1 },
    ],
  },
  { id: 'd4', name: 'd4', faces: [1, 2, 3, 4], tierMult: 1, rollTime: 1.2, handPrice: 150, basePrice: 600, priceGrowth: 1.8, mergeNeed: 2 },
  { id: 'd6', name: 'd6', faces: [1, 2, 3, 4, 5, 6], tierMult: 20, rollTime: 1.5, handPrice: 200000, basePrice: 150000, priceGrowth: 1.8, mergeNeed: 2 },
];

export interface GradeDef {
  name: string;
  mult: number;
}

/** Quality grades: 2 Rough -> 1 Polished, 2 Polished -> 1 Flawless. */
export const GRADES: GradeDef[] = [
  { name: 'Rough', mult: 1 },
  { name: 'Polished', mult: 3 },
  { name: 'Flawless', mult: 9 },
];

export const BAL = {
  /** Each extra die of a type bought directly costs this much more. */
  priceGrowth: 1.35,
  /** Manual rolls pay this much more on the hand die. */
  manualBonus: 1.25,
  /** Dice of the same grade needed for one die of the next grade. */
  gradeMergeNeed: 2,
  /** Each speed level multiplies that die type's roll time by this. */
  speedStep: 0.9,
  speedMaxLevel: 15,
  speedBaseCost: [12, 350, 10000],
  speedCostGrowth: 2,
  /** Each multiplier level adds this much to the global payout multiplier. */
  multStep: 0.25,
  multBaseCost: 35,
  multCostGrowth: 3,
  /** Cost to hire the helper who rolls a retired die on the shelf. */
  shelfHelperCost: [500, 8000, 250000],
  /** Cost to hire the helper who rolls the table (hand die and pile). */
  tableRollerCost: 3000,
  /** Offline earnings stop accumulating after this many hours. */
  offlineCapHours: 8,
  /** Offline time shorter than this is ignored. */
  offlineMinSeconds: 30,
  /** Rolls with more dice than this use the expected value instead of rolling each die. */
  maxSimulatedDice: 5000,
  /** How many pile dice are drawn in 3D. To be set from the stress test. */
  maxVisiblePileDice: 40,
};

/** Grades for a die type in the pile: its own list if it has one, else the shared grades. */
export function gradesFor(tier: number): GradeDef[] {
  return DICE[tier].grades ?? GRADES;
}

/** Grade multiplier. Grade -1 is the hand or shelf die, which always pays full value. */
export function gradeMult(tier: number, grade: number): number {
  return grade < 0 ? 1 : gradesFor(tier)[grade].mult;
}

export function gradeName(tier: number, grade: number): string {
  return gradesFor(tier)[grade].name;
}

export function averageFace(tier: number): number {
  const f = DICE[tier].faces;
  return f.reduce((a, b) => a + b, 0) / f.length;
}
