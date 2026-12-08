// All balance numbers live here so tuning never needs logic changes.
// Values follow docs/design/idle-die-design-doc.md (sections 5, 9, 15, 16).

export interface DieDef {
  id: string;
  name: string;
  /** Face values. The coin is Tails = 1, Heads = 2. */
  faces: number[];
  /** Tier multiplier T: makes a merged die worth about 1.5x what went into it. */
  tierMult: number;
  /** Seconds for one roll before speed upgrades. */
  rollTime: number;
  /** Price of the first Rough die bought directly. */
  basePrice: number;
  /** Flawless dice needed to merge into one Rough die of the next type. */
  mergeNeed: number;
}

/** Prototype (M0) covers the first three steps of the ladder. */
export const DICE: DieDef[] = [
  { id: 'coin', name: 'Coin', faces: [1, 2], tierMult: 1, rollTime: 1.0, basePrice: 10, mergeNeed: 2 },
  { id: 'd4', name: 'd4', faces: [1, 2, 3, 4], tierMult: 16, rollTime: 1.2, basePrice: 300, mergeNeed: 2 },
  { id: 'd6', name: 'd6', faces: [1, 2, 3, 4, 5, 6], tierMult: 310, rollTime: 1.5, basePrice: 20000, mergeNeed: 2 },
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
  priceGrowth: 1.12,
  /** Manual rolls pay this much more on the hand die. */
  manualBonus: 1.25,
  /** Dice of the same grade needed for one die of the next grade. */
  gradeMergeNeed: 2,
  /** Each speed level multiplies that die type's roll time by this. */
  speedStep: 0.9,
  speedMaxLevel: 15,
  speedBaseCost: [25, 400, 8000],
  speedCostGrowth: 1.6,
  /** Each multiplier level adds this much to the global payout multiplier. */
  multStep: 0.25,
  multBaseCost: 50,
  multCostGrowth: 1.7,
  /** Cost to hire the helper who rolls a retired die on the shelf. */
  shelfHelperCost: [100, 2500, 60000],
  /** Cost to hire the helper who rolls the table (hand die and pile). */
  tableRollerCost: 1500,
  /** Offline earnings stop accumulating after this many hours. */
  offlineCapHours: 8,
  /** Offline time shorter than this is ignored. */
  offlineMinSeconds: 30,
  /** Rolls with more dice than this use the expected value instead of rolling each die. */
  maxSimulatedDice: 5000,
  /** How many pile dice are drawn in 3D. To be set from the stress test. */
  maxVisiblePileDice: 40,
};

export function averageFace(tier: number): number {
  const f = DICE[tier].faces;
  return f.reduce((a, b) => a + b, 0) / f.length;
}
