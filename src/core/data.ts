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

/** The grade a fresh hand coin starts at: Gold, heads pays 1. */
export const COIN_START_GRADE = 2;

/** The whole ladder, coin to d100. */
export const DICE: DieDef[] = [
  {
    id: 'coin',
    name: 'Coin',
    faces: [0, 1],
    tierMult: 1,
    rollTime: 1.0,
    handPrice: 0,
    basePrice: 15,
    priceGrowth: 1.08,
    mergeNeed: 2,
    // Bought coins are small change. Merge them up into higher denominations.
    // Small change runs Copper 0.1, Silver 0.3 up to Gold (1); your first coin is Gold, and every merge pays out more.
    // Platinum and Crown coins are steps above it,
    // and two Crowns are worth about as much as a d4.
    grades: [
      { name: 'Copper', mult: 0.1 },
      { name: 'Silver', mult: 0.3 },
      { name: 'Gold', mult: 1 },
      { name: 'Platinum', mult: 3 },
      { name: 'Crown', mult: 9 },
    ],
  },
  { id: 'd4', name: 'd4', faces: [1, 2, 3, 4], tierMult: 6, rollTime: 1.2, handPrice: 1500, basePrice: 1000, priceGrowth: 1.27, mergeNeed: 2 },
  { id: 'd6', name: 'd6', faces: [1, 2, 3, 4, 5, 6], tierMult: 116, rollTime: 1.5, handPrice: 1e6, basePrice: 7e4, priceGrowth: 1.3, mergeNeed: 2 },
  { id: 'd8', name: 'd8', faces: range(1, 8), tierMult: 2500, rollTime: 1.8, handPrice: 1.5e8, basePrice: 6.7e7, priceGrowth: 1.34, mergeNeed: 3 },
  // The d10 is numbered 0 to 9, like a percentile die.
  { id: 'd10', name: 'd10', faces: range(0, 9), tierMult: 110e3, rollTime: 2.0, handPrice: 9.5e9, basePrice: 1.1e11, priceGrowth: 1.39, mergeNeed: 3 },
  { id: 'd12', name: 'd12', faces: range(1, 12), tierMult: 3.1e6, rollTime: 2.2, handPrice: 2.1e13, basePrice: 3.6e14, priceGrowth: 1.43, mergeNeed: 3 },
  { id: 'd16', name: 'd16', faces: range(1, 16), tierMult: 95e6, rollTime: 2.5, handPrice: 8.4e16, basePrice: 6.5e16, priceGrowth: 1.45, mergeNeed: 3 },
  { id: 'd20', name: 'd20', faces: range(1, 20), tierMult: 3.1e9, rollTime: 2.8, handPrice: 1.7e19, basePrice: 1.3e19, priceGrowth: 1.38, mergeNeed: 4 },
  { id: 'd24', name: 'd24', faces: range(1, 24), tierMult: 140e9, rollTime: 2.9, handPrice: 8.5e21, basePrice: 2.7e21, priceGrowth: 1.38, mergeNeed: 4 },
  { id: 'd30', name: 'd30', faces: range(1, 30), tierMult: 6.1e12, rollTime: 3.1, handPrice: 1.8e24, basePrice: 6.3e23, priceGrowth: 1.38, mergeNeed: 4 },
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

/** Fantasy coins. They sit in the pile with the other coins and flip with the table. Two of one kind merge into the next kind up (about 1.5 times the value). Heads pays `heads`, tails nothing. */
export interface ThemedCoinDef {
  id: string;
  name: string;
  /** What shows on the face. */
  glyph: string;
  heads: number;
  /** Face colour and ink. */
  color: string;
  ink: string;
  note: string;
}

export const THEMED_COINS: ThemedCoinDef[] = [
  { id: 'goblin', name: 'Goblin groat', glyph: '☠', heads: 0.1, color: '#7fa650', ink: '#1f2e12', note: 'Chewed at the edges. Goblins pay in these and then take them back.' },
  { id: 'pixie', name: 'Pixie penny', glyph: '✦', heads: 0.3, color: '#e7a8d8', ink: '#5a1f4b', note: 'Light as a petal. It is gone if you blink.' },
  { id: 'dwarf', name: 'Dwarf nugget', glyph: '⚒', heads: 1, color: '#b88a4a', ink: '#3a2509', note: 'Struck in a mountain forge. Very heavy for its size.' },
  { id: 'elf', name: 'Elven leaf', glyph: '❦', heads: 3, color: '#9fe0b0', ink: '#14502a', note: 'A coin shaped by a tree, not a mint.' },
  { id: 'dragon', name: 'Dragon scale', glyph: '⚔', heads: 9, color: '#d9503a', ink: '#ffe0b0', note: 'Still warm. Nobody asks where it came from.' },
  { id: 'wizard', name: 'Wizard moon', glyph: '☾', heads: 27, color: '#9fb6ff', ink: '#1c2a6b', note: 'Shows a different phase every time you look.' },
  { id: 'phoenix', name: 'Phoenix ember', glyph: '☀', heads: 81, color: '#ff9a3c', ink: '#5a1c00', note: 'Burns out and comes back as a coin again.' },
];

/** Dollar bills. They are not rolled: they pay interest every second, even while you are away. */
export const BILLS = [1, 5, 10, 20, 50, 100] as const;

export const BAL = {
  /** Each different themed coin in the Coin case adds this much to every payout. */
  caseBonus: 0.04,
  /** Themed coin price per point of heads value, at the first coin of a kind. */
  themedPricePerHead: 150,
  themedPriceGrowth: 1.15,
  /** Bill price per dollar for the first bill of a kind; bigger bills are a little cheaper per dollar. */
  billPricePerDollar: 100,
  billPriceGrowth: 1.1,
  billBulkDiscount: [1, 0.96, 0.92, 0.88, 0.84, 0.8],
  /** Pips per second paid per dollar held, before the hand die's size and payout upgrades scale it. */
  billRate: 0.05,
  /** The first coins bought cost this share of the shop price (the first Copper is 10 instead of 15), rising back to the full price by the coin after `openingCoins`. */
  openingPriceShare: 2 / 3,
  openingCoins: 6,
  /** A goal pays this share of the Pips earned while you worked on it, between the two limits below (seconds of income). */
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
  recastTier: 3,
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
  { id: 'speed', name: 'Quicker table', text: 'The table rolls 5% faster', base: 5e6, growth: 4, max: 12, unlockTier: 3 },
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
    text: 'Rolls the table for you. Each level after the first: all payouts +20%',
    hire: 600, growth: 4, max: 10, unlockTier: 0,
    look: { skin: '#f1c9a5', outfit: '#c8553d', hat: '#3b2a20', accent: '#f6e7c8', prop: 'dice' },
  },
  {
    id: 'banker', name: 'Marlo', role: 'Banker', flavor: 'Counts every pip twice, just to be sure.',
    text: 'All payouts +15% and +2 hours of offline earnings per level',
    hire: 8000, growth: 6, max: 10, unlockTier: 2,
    look: { skin: '#c68b62', outfit: '#2f5d50', hat: '#1d1d1d', accent: '#e2b23c', prop: 'bag' },
  },
  {
    id: 'charmer', name: 'Wren', role: 'Luck-charmer', flavor: 'Hums to the dice. They seem to like it.',
    text: 'Per level: 4% chance to reroll a low face, +1% lucky chance',
    hire: 40e3, growth: 5, max: 15, unlockTier: 2,
    look: { skin: '#f3d6c1', outfit: '#6b4a9a', hat: '#d9a441', accent: '#8fd18a', prop: 'clover' },
  },
  {
    id: 'spotter', name: 'Tobble', role: 'Combo-spotter', flavor: 'Sees patterns in everything, even the soup.',
    text: 'Combo bonuses +20% and Tokens +25% per level',
    hire: 400e3, growth: 6, max: 10, unlockTier: 3,
    look: { skin: '#e0b48f', outfit: '#3d6fa0', hat: '#8a5a33', accent: '#f0e0a0', prop: 'glass' },
  },
  {
    id: 'smith', name: 'Old Marrow', role: 'Smith', flavor: 'Only trusts bone dice. Merges anything.',
    text: 'Unlocks auto-merge. Per level: 5% chance a merge refunds one die',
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

/** Every Ember ever earned adds this much to all payouts, even after it is spent. */
export const EMBER_BONUS = 0.02;

/** Grades for a die type in the pile: its own list if it has one, else the shared grades. */
export function gradesFor(tier: number): GradeDef[] {
  return DICE[tier].grades ?? GRADES;
}

/** Grade multiplier. Grade -1 means full value (Rough, or Gold for coins). */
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
