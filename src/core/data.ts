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
  /** Price of an extra die of this type for the pile, when this type has just reached your hand. */
  basePrice: number;
  /** Top-grade dice needed to merge into one die of the next type. */
  mergeNeed: number;
  /** While this type is in your hand, each die's worth of buying makes the whole shop this much dearer. */
  priceGrowth?: number;
  /** Optional per-type grades, used for the pile only. Coins use denominations. */
  grades?: GradeDef[];
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

/** The grade a fresh hand coin starts at: the Dwarf nugget, heads pays 1. */
export const COIN_START_GRADE = 2;

/** The coin is the only die with its own rules (denominations, a coin shop, no combos, no goal pay). Everything coin-specific asks this. */
export const isCoin = (tier: number): boolean => tier === 0;

/** The grade a fresh hand die starts at: the coin is the Dwarf nugget, every other die is Rough. */
export const startGrade = (tier: number): number => (isCoin(tier) ? COIN_START_GRADE : 0);

/** The whole ladder, coin to d100. */
export const DICE: DieDef[] = [
  {
    id: 'coin',
    name: 'Coin',
    faces: [0, 1],
    tierMult: 1,
    rollTime: 1.0,
    handPrice: 0,
    basePrice: 23,
    priceGrowth: 1.08,
    mergeNeed: 2,
    // Bought coins are small change. Merge them up into higher denominations.
    // Fantasy coins: Goblin groat 0.1, Pixie penny 0.3 up to the Dwarf nugget (1); your first coin is the Dwarf nugget,
    // and every merge pays out more. The Wizard moon and the Dragon scale are steps above it,
    // and two Dragon scales are worth about as much as a d4.
    grades: [
      { name: 'Goblin groat', mult: 0.1 },
      { name: 'Pixie penny', mult: 0.3 },
      { name: 'Dwarf nugget', mult: 1 },
      { name: 'Wizard moon', mult: 3 },
      { name: 'Dragon scale', mult: 9 },
    ],
  },
  { id: 'd4', name: 'd4', faces: [1, 2, 3, 4], tierMult: 6, rollTime: 1.2, handPrice: 1500, basePrice: 3500, priceGrowth: 1.27, mergeNeed: 2 },
  { id: 'd6', name: 'd6', faces: [1, 2, 3, 4, 5, 6], tierMult: 116, rollTime: 1.5, handPrice: 3.5e6, basePrice: 2.6e5, priceGrowth: 1.3, mergeNeed: 2 },
  { id: 'd8', name: 'd8', faces: range(1, 8), tierMult: 2500, rollTime: 1.8, handPrice: 5.6e8, basePrice: 8.7e7, priceGrowth: 1.34, mergeNeed: 3 },
  // The d10 is numbered 0 to 9, like a percentile die.
  { id: 'd10', name: 'd10', faces: range(0, 9), tierMult: 110e3, rollTime: 2.0, handPrice: 1.2e10, basePrice: 2.4e11, priceGrowth: 1.39, mergeNeed: 3 },
  { id: 'd12', name: 'd12', faces: range(1, 12), tierMult: 3.1e6, rollTime: 2.2, handPrice: 4.5e13, basePrice: 1.2e14, priceGrowth: 1.36, mergeNeed: 3 },
  { id: 'd16', name: 'd16', faces: range(1, 16), tierMult: 95e6, rollTime: 2.5, handPrice: 3e16, basePrice: 5e16, priceGrowth: 1.32, mergeNeed: 3 },
  { id: 'd20', name: 'd20', faces: range(1, 20), tierMult: 3.1e9, rollTime: 2.8, handPrice: 3.4e19, basePrice: 1.3e19, priceGrowth: 1.25, mergeNeed: 4 },
  { id: 'd24', name: 'd24', faces: range(1, 24), tierMult: 140e9, rollTime: 2.9, handPrice: 8.5e21, basePrice: 2.7e21, priceGrowth: 1.25, mergeNeed: 4 },
  { id: 'd30', name: 'd30', faces: range(1, 30), tierMult: 6.1e12, rollTime: 3.1, handPrice: 1.8e24, basePrice: 6.3e23, priceGrowth: 1.3, mergeNeed: 4 },
  { id: 'd60', name: 'd60', faces: range(1, 60), tierMult: 170e12, rollTime: 3.3, handPrice: 4.1e26, basePrice: 8.1e25, priceGrowth: 1.31, mergeNeed: 5 },
  { id: 'd100', name: 'd100', faces: range(1, 100), tierMult: 7e15, rollTime: 3.5, handPrice: 8.8e28, basePrice: 5e28, priceGrowth: 1.31, mergeNeed: 5 },
];

/**
 * How many of the lowest-grade dice of a type merge into one Rough die of the next type.
 * `refund` is the Smith's chance to hand one die back from a merge, which makes every merge a little cheaper.
 */
export function perNext(tier: number, refund = 0): number {
  return (BAL.gradeMergeNeed - refund) ** (gradesFor(tier).length - 1) * (DICE[tier].mergeNeed - refund);
}

/** How many dice of `tier` merge into one Rough die of the `hand` type. The shop prices smaller dice by this share. */
export function shareOf(tier: number, hand: number, refund = 0): number {
  let n = 1;
  for (let t = tier; t < hand; t++) n *= perNext(t, refund);
  return n;
}

/** Tier of a die by its id (so code does not depend on the ladder's order). */
export const tierOf = (id: string): number => DICE.findIndex((d) => d.id === id);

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

/** Dollar bills. They are not rolled: they pay interest every second while you play, and only a share of it while you are away. */
export const BILLS = [1, 5, 10, 20, 50, 100] as const;

export const BAL = {
  /** Helper quirks, per level. Pip: chance coins land heads. Marlo: bill interest. Tobble: token coin heads chance on a combo. Old Marrow: share of a table roll paid per merge. */
  pipHeads: 0.03,
  /** Pip: all payouts, per level after the first. */
  pipPayout: 0.3,
  bankerInterest: 0.25,
  spotterHeads: 0.1,
  smithMergeBonus: 0.02,
  /** What the token coin pays on every flip, by the face it lands on. The number is printed on the face. */
  tokenFaceHeads: 2,
  tokenFaceTails: 1,
  /** Bill price per dollar for the first bill of a kind; bigger bills are a little cheaper per dollar. */
  billPricePerDollar: 100,
  billPriceGrowth: 1.1,
  billBulkDiscount: [1, 0.96, 0.92, 0.88, 0.84, 0.8],
  /** Credit per second paid per dollar held, before the hand die's size and payout upgrades scale it. */
  billRate: 0.025,
  /** Share of bill interest that still pays while the game is closed. Logging off used to pay bills in full, so buying bills and walking away was the whole game. */
  billOfflineShare: 0.5,
  /** The first coins bought cost this share of the shop price (the first Goblin groat is 12 instead of 23), rising back to the full price by the coin after `openingCoins`. */
  openingPriceShare: 1 / 2,
  openingCoins: 6,
  /** A goal pays this share of the Credit earned while you worked on it, between the two limits below (seconds of income). */
  goalShare: 0.05,
  goalMinSeconds: 2,
  goalMaxSeconds: 20,
  /** Each extra die of a type bought directly costs this much more. */
  priceGrowth: 1.12,
  /** Rolls you make yourself pay this much more on the hand die (Firm grip adds to it). */
  manualBonus: 1,
  /** Dice of the same grade needed for one die of the next grade. */
  gradeMergeNeed: 2,
  /** Offline earnings stop accumulating after this many hours (Banker and perks add to it). */
  offlineCapHours: 8,
  /** Offline time shorter than this is ignored. */
  offlineMinSeconds: 30,
  /** Rolls with more dice than this use the expected value instead of rolling each die. */
  maxSimulatedDice: 5000,
  /** How many pile dice are drawn in 3D. To be set from the stress test. */
  maxVisiblePileDice: 40,
  /** A lucky roll pays this many times its face. */
  luckyMult: 3,
  /** However many speed boosts stack up, a roll never takes less than this share of the die's base roll time. */
  minRollShare: 0.5,
  /** The shop stocks the hand die's type and this many types below it. */
  shopDepth: 3,
  /** The Smith's chance, per level, that a merge hands one die back. */
  smithRefund: 0.05,
  /** The table must reach this die (the d8) in a run before a Recast is possible. */
  recastTier: 7,
};

/** Pip upgrades. Cost = base x growth^level. */
export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  text: string;
  base: number;
  growth: number;
  max: number;
  /** Shown once the hand die reaches this tier. */
  unlockTier: number;
}
export type UpgradeId = 'speed' | 'mult' | 'grip' | 'lucky' | 'haggle' | 'polish';

export const UPGRADES: UpgradeDef[] = [
  { id: 'speed', name: 'Quicker table', text: 'The table rolls 5% faster', base: 5e6, growth: 4, max: 12, unlockTier: 4 },
  { id: 'mult', name: 'Better payouts', text: 'Every die pays ×1.2', base: 20, growth: 3.5, max: 200, unlockTier: 0 },
  { id: 'grip', name: 'Firm grip', text: 'Rolls you make yourself pay +50% more', base: 60, growth: 3, max: 20, unlockTier: 0 },
  { id: 'lucky', name: 'Lucky streak', text: '+2% chance a die pays ×3', base: 1500, growth: 4, max: 15, unlockTier: 1 },
  { id: 'polish', name: 'Polishing cloth', text: 'Polished and Flawless dice pay +25% more', base: 20e3, growth: 5, max: 20, unlockTier: 2 },
  { id: 'haggle', name: 'Haggling', text: 'Dice in the shop cost 8% less', base: 50e3, growth: 6, max: 10, unlockTier: 2 },
];

/** Helpers are characters you hire. Each role arrives with the system it serves. */
export type HelperId = 'roller' | 'banker' | 'charmer' | 'spotter' | 'smith';
export interface HelperDef {
  id: HelperId;
  name: string;
  role: string;
  flavor: string;
  /** What one level does. */
  text: string;
  hire: number;
  growth: number;
  max: number;
  unlockTier: number;
  /** Portrait colours: skin, outfit, hat or hair, accent. */
  look: { skin: string; outfit: string; hat: string; accent: string; prop: 'dice' | 'bag' | 'clover' | 'glass' | 'hammer' };
}

export const HELPERS: HelperDef[] = [
  {
    id: 'roller', name: 'Pip', role: 'Roller', flavor: 'Insists heads is luckier. Never stops rolling.',
    text: 'Rolls the table for you. Each level after the first: all payouts +30%. Insists heads is luckier: +3% chance every coin and the token coin land heads',
    hire: 2500, growth: 4, max: 10, unlockTier: 0,
    look: { skin: '#f1c9a5', outfit: '#c8553d', hat: '#3b2a20', accent: '#f6e7c8', prop: 'dice' },
  },
  {
    id: 'banker', name: 'Marlo', role: 'Banker', flavor: 'Counts every pip twice, just to be sure.',
    text: 'Opens the Bank, where you buy dollar bills. +2 hours of offline earnings per level. Counts twice: bills pay +25% interest per level',
    hire: 8000, growth: 6, max: 10, unlockTier: 2,
    look: { skin: '#c68b62', outfit: '#2f5d50', hat: '#1d1d1d', accent: '#e2b23c', prop: 'bag' },
  },
  {
    id: 'charmer', name: 'Wren', role: 'Luck-charmer', flavor: 'Hums to the dice. They seem to like it.',
    text: 'Per level: 4% chance to reroll a face below average',
    hire: 40e3, growth: 5, max: 15, unlockTier: 2,
    look: { skin: '#f3d6c1', outfit: '#6b4a9a', hat: '#d9a441', accent: '#8fd18a', prop: 'clover' },
  },
  {
    id: 'spotter', name: 'Tobble', role: 'Combo-spotter', flavor: 'Sees patterns in everything, even the soup.',
    text: 'Tokens +25% per level. Sees patterns: when a roll makes a combo, the token coin is +10% likelier to land heads',
    hire: 400e3, growth: 6, max: 10, unlockTier: 3,
    look: { skin: '#e0b48f', outfit: '#3d6fa0', hat: '#8a5a33', accent: '#f0e0a0', prop: 'glass' },
  },
  {
    id: 'smith', name: 'Old Marrow', role: 'Smith', flavor: 'Only trusts bone dice. Merges anything.',
    text: 'Unlocks auto-merge. Per level: 5% chance a merge refunds one die. Every merge also pays 2% of a table roll',
    hire: 20e6, growth: 6, max: 10, unlockTier: 4,
    look: { skin: '#d9a07a', outfit: '#5a4a3a', hat: '#b9b9b9', accent: '#e07a3a', prop: 'hammer' },
  },
];

/** Token upgrades: Tokens come from combos. */
export type TokenUpgradeId = 'eyes' | 'bias' | 'pity';
export const TOKEN_UPGRADES: { id: TokenUpgradeId; name: string; text: string; base: number; growth: number; max: number }[] = [
  { id: 'eyes', name: 'Sharp eyes', text: 'Combo bonuses +10%', base: 10, growth: 2.5, max: 20 },
  { id: 'bias', name: 'Loaded table', text: '+4% chance a die rolls twice and keeps the higher', base: 25, growth: 3, max: 12 },
  { id: 'pity', name: 'Pity', text: 'After 3 low hand rolls in a row, the next one lands on the top face', base: 150, growth: 1, max: 1 },
];

/** Ember perks: bought with Embers from a Recast, kept forever. */
export type PerkId = 'kindling' | 'friends' | 'start' | 'coals' | 'nimble';
export const PERKS: { id: PerkId; name: string; text: string; base: number; growth: number; max: number }[] = [
  { id: 'kindling', name: 'Kindling', text: 'Every die pays ×1.5', base: 2, growth: 2, max: 40 },
  { id: 'friends', name: 'Old friends', text: 'Start each run with Pip the Roller hired', base: 5, growth: 1, max: 1 },
  { id: 'start', name: 'Head start', text: 'Start each run with a better die in hand', base: 10, growth: 5, max: 3 },
  { id: 'coals', name: 'Warm coals', text: '+4 hours of offline earnings', base: 3, growth: 2, max: 4 },
  { id: 'nimble', name: 'Nimble fingers', text: 'The table rolls 8% faster (rolls never get quicker than half the die\'s base time)', base: 4, growth: 2.5, max: 5 },
];


/** Grades for a die type in the pile: its own list if it has one, else the shared grades. */
export function gradesFor(tier: number): GradeDef[] {
  return DICE[tier].grades ?? GRADES;
}

/** Grade multiplier. Grade -1 means full value (Rough, or the Dwarf nugget for coins). */
export function gradeMult(tier: number, grade: number): number {
  return grade < 0 ? 1 : gradesFor(tier)[grade].mult;
}

/** The one name for a die in a given grade: a coin is named for its grade, every other die as grade plus type. */
export function dieLabel(tier: number, grade: number): string {
  return isCoin(tier) ? `${gradeName(0, grade)} coin` : `${gradeName(tier, grade)} ${DICE[tier].name}`;
}

export function gradeName(tier: number, grade: number): string {
  return gradesFor(tier)[grade].name;
}

export function averageFace(tier: number): number {
  const f = DICE[tier].faces;
  return f.reduce((a, b) => a + b, 0) / f.length;
}
