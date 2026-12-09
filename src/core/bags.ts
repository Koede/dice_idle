import { BAL, tierOf } from './data';

// Mystery dice bags. A bag holds themed dice of five rarities, and now and then a chaser:
// a rare shimmering version of a die. Bags are bought with Tokens only.
// The dice you find roll with your pile and pay a share of what your hand die pays.
// They score on their own (they are not part of combos), and owning more of one theme strengthens that theme.

/**
 * share: what a die of this rarity pays, as a share of what the die in your hand pays.
 * refund: a duplicate of a die at full stars is traded back for this share of its bag's price per die (always less than it cost).
 */
export const RARITIES = [
  { name: 'Common', color: '#b9c2c9', share: 0.005, refund: 0.05 },
  { name: 'Uncommon', color: '#6fbf73', share: 0.01, refund: 0.1 },
  { name: 'Rare', color: '#5aa2e6', share: 0.025, refund: 0.2 },
  { name: 'Epic', color: '#b678e8', share: 0.06, refund: 0.35 },
  { name: 'Legendary', color: '#f2b53c', share: 0.15, refund: 0.5 },
] as const;

export type ThemeId = 'wood' | 'bone' | 'crystal' | 'brass' | 'obsidian' | 'ember' | 'frost' | 'moss' | 'ghost' | 'candy' | 'cheese' | 'star';

export interface ThemeDef {
  id: ThemeId;
  name: string;
  style: 'Material' | 'Element' | 'Whimsical';
  /** What one synergy point of this theme does, as text and as a number. */
  effect: string;
  per: number;
  /** How the bonus is written, for a given total. */
  show: (total: number) => string;
  /** Body and number colours of this theme's dice, and how shiny they are. */
  look: { color: string; ink: string; roughness: number; metalness: number; glow: number; opacity: number };
}

const pct = (x: number, digits = 2) => `${Number((x * 100).toFixed(digits))}%`;

export const THEMES: ThemeDef[] = [
  {
    id: 'wood', name: 'Wood', style: 'Material', effect: 'All dice pay more', per: 0.01,
    show: (t) => `All dice pay +${pct(t)}`,
    look: { color: '#a8703f', ink: '#2e1a0b', roughness: 0.7, metalness: 0, glow: 0, opacity: 1 },
  },
  {
    id: 'bone', name: 'Bone', style: 'Material', effect: 'Lucky ×3 rolls come more often', per: 0.0025,
    show: (t) => `+${pct(t)} lucky chance`,
    look: { color: '#efe6cf', ink: '#4a3a28', roughness: 0.5, metalness: 0, glow: 0, opacity: 1 },
  },
  {
    id: 'crystal', name: 'Crystal', style: 'Material', effect: 'Low faces are rolled again more often', per: 0.0075,
    show: (t) => `+${pct(t)} chance to reroll a low face`,
    look: { color: '#8fe3ee', ink: '#0d4a57', roughness: 0.08, metalness: 0.1, glow: 0.25, opacity: 0.82 },
  },
  {
    id: 'brass', name: 'Brass', style: 'Material', effect: 'Dice in the shop cost less', per: 0.005,
    show: (t) => `Dice cost ${pct(t)} less`,
    look: { color: '#e0b85a', ink: '#3b2a08', roughness: 0.3, metalness: 0.55, glow: 0.12, opacity: 1 },
  },
  {
    id: 'obsidian', name: 'Obsidian', style: 'Material', effect: 'Upgrades and helpers cost less', per: 0.0075,
    show: (t) => `Upgrades and helpers cost ${pct(t)} less`,
    look: { color: '#2a2433', ink: '#cdb8ff', roughness: 0.06, metalness: 0.3, glow: 0.06, opacity: 1 },
  },
  {
    id: 'ember', name: 'Ember', style: 'Element', effect: 'Combo bonuses are bigger', per: 0.015,
    show: (t) => `Combo bonuses +${pct(t, 1)}`,
    look: { color: '#d9542b', ink: '#ffe7a3', roughness: 0.4, metalness: 0, glow: 0.45, opacity: 1 },
  },
  {
    id: 'frost', name: 'Frost', style: 'Element', effect: 'Offline earnings last longer', per: 1 / 6,
    show: (t) => `+${Math.round(t * 60)} minutes of offline earnings`,
    look: { color: '#cdeeff', ink: '#2b6a8f', roughness: 0.12, metalness: 0, glow: 0.18, opacity: 0.75 },
  },
  {
    id: 'moss', name: 'Moss', style: 'Element', effect: 'Mystery dice pay more', per: 0.03,
    show: (t) => `Mystery dice pay +${pct(t, 0)}`,
    look: { color: '#6f9a4a', ink: '#f1f5d8', roughness: 0.85, metalness: 0, glow: 0, opacity: 1 },
  },
  {
    id: 'ghost', name: 'Ghost', style: 'Whimsical', effect: 'Dice roll twice and keep the higher more often', per: 0.005,
    show: (t) => `+${pct(t)} chance to roll twice`,
    look: { color: '#dfe9ff', ink: '#5b6aa8', roughness: 0.35, metalness: 0, glow: 0.5, opacity: 0.6 },
  },
  {
    id: 'candy', name: 'Candy', style: 'Whimsical', effect: 'Combos give more Tokens', per: 0.02,
    show: (t) => `+${pct(t, 0)} Tokens`,
    look: { color: '#ff8fb8', ink: '#ffffff', roughness: 0.18, metalness: 0, glow: 0.08, opacity: 1 },
  },
  {
    id: 'cheese', name: 'Cheese', style: 'Whimsical', effect: 'Mystery bags cost less', per: 0.01,
    show: (t) => `Bags cost ${pct(t, 0)} less`,
    look: { color: '#f4cc4c', ink: '#7a4f06', roughness: 0.6, metalness: 0, glow: 0.05, opacity: 1 },
  },
  {
    id: 'star', name: 'Star', style: 'Whimsical', effect: 'Lucky rolls pay more', per: 0.05,
    show: (t) => `Lucky rolls pay ×${Number((BAL.luckyMult + t).toFixed(2))}`,
    look: { color: '#2c3170', ink: '#ffe58a', roughness: 0.25, metalness: 0.2, glow: 0.3, opacity: 1 },
  },
];

/** Every theme has one die per rarity. Bigger shapes are rarer. */
export const MYSTERY_SHAPES = ['d6', 'd8', 'd12', 'd20', 'd30'] as const;

export interface MysteryDef {
  id: string;
  theme: ThemeId;
  rarity: number;
  /** The die type whose shape and faces it uses. */
  tier: number;
  name: string;
}

export const MYSTERY: MysteryDef[] = THEMES.flatMap((t) =>
  MYSTERY_SHAPES.map((shape, rarity) => ({ id: `${t.id}-${shape}`, theme: t.id, rarity, tier: tierOf(shape), name: `${t.name} ${shape}` })),
);

export const mysteryById = (id: string): MysteryDef | undefined => MYSTERY.find((m) => m.id === id);

export type BagId = 'pouch' | 'bag' | 'satchel';

export interface BagDef {
  id: BagId;
  name: string;
  flavor: string;
  /** Dice inside. */
  dice: number;
  /** Chance of each rarity for one die, Common to Legendary. Adds up to 1. */
  odds: number[];
  /** Chance that a die is a chaser, before the streak bonus. */
  chase: number;
  /** At least one die is this rarity or better (0 = no promise). */
  floor: number;
  /** Price in Tokens of the first one, and how much dearer each one bought makes the next. */
  base: number;
  growth: number;
}

export const BAGS: BagDef[] = [
  { id: 'pouch', name: 'Linen pouch', flavor: 'One die, wrapped in a scrap of cloth.', dice: 1, odds: [0.7, 0.22, 0.065, 0.013, 0.002], chase: 0.01, floor: 0, base: 300, growth: 1.15 },
  { id: 'bag', name: 'Velvet bag', flavor: 'Three dice. One is Uncommon or better.', dice: 3, odds: [0.5, 0.3, 0.15, 0.042, 0.008], chase: 0.02, floor: 1, base: 5000, growth: 1.25 },
  { id: 'satchel', name: 'Starlit satchel', flavor: 'Five dice. One is Rare or better.', dice: 5, odds: [0.3, 0.35, 0.24, 0.09, 0.02], chase: 0.04, floor: 2, base: 60000, growth: 1.4 },
];

export const BAG_RULES = {
  /** After this many dice in a row below Rare, the next die is Rare or better. */
  rarePity: 12,
  /** Every die opened since your last chaser adds this much to the chaser chance. */
  chaseStep: 0.001,
  /** A duplicate adds a star, up to this many; each star adds starBonus to what the die pays. */
  maxStars: 5,
  starBonus: 0.2,
  /** A chaser pays this many times as much and counts double for its theme. */
  chaseMult: 2,
  /** A chaser traded back at full stars returns this much more. */
  chaseRefund: 1.5,
  /** Bags appear in the shop once the hand die is at least this type (the d6). */
  unlockTier: 2,
};

/** Extra synergy points for owning 2, 4 and all 5 dice of a theme. */
export const SET_STEPS: { own: number; points: number }[] = [
  { own: 2, points: 1 },
  { own: 4, points: 2 },
  { own: 5, points: 3 },
];

export interface OwnedMystery {
  stars: number;
  chase: boolean;
}

export interface BagState {
  /** How many of each bag were bought (drives the price). */
  bought: Record<BagId, number>;
  /** Dice opened in a row below Rare, and since the last chaser. */
  sinceRare: number;
  sinceChase: number;
  /** Dice opened in all. */
  opened: number;
}

export const newBagState = (): BagState => ({ bought: { pouch: 0, bag: 0, satchel: 0 }, sinceRare: 0, sinceChase: 0, opened: 0 });

export interface BagReveal {
  def: MysteryDef;
  chase: boolean;
  /** What the die did for your collection. */
  outcome: 'new' | 'chase' | 'star' | 'tokens';
  stars: number;
  /** Tokens paid back for a die that was already at full stars. */
  tokens: number;
}

/** Synergy points of a theme: one per die owned, one more per chaser, plus the set steps. */
export function themePoints(owned: Record<string, OwnedMystery>, theme: ThemeId): number {
  let dice = 0;
  let chasers = 0;
  for (const m of MYSTERY) {
    if (m.theme !== theme) continue;
    const o = owned[m.id];
    if (!o) continue;
    dice++;
    if (o.chase) chasers++;
  }
  let points = dice + chasers;
  for (const step of SET_STEPS) if (dice >= step.own) points += step.points;
  return points;
}

/** How many dice of a theme are owned. */
export function themeCount(owned: Record<string, OwnedMystery>, theme: ThemeId): number {
  return MYSTERY.filter((m) => m.theme === theme && owned[m.id]).length;
}

/** Picks a rarity from odds, at least `min`. */
export function pickRarity(odds: number[], roll: number, min = 0): number {
  const total = odds.slice(min).reduce((a, x) => a + x, 0);
  let acc = 0;
  for (let r = min; r < odds.length; r++) {
    acc += odds[r] / total;
    if (roll < acc) return r;
  }
  return odds.length - 1;
}

/** The chance that the next die out of a bag is a chaser. */
export function chaseChance(bag: BagDef, sinceChase: number): number {
  return Math.min(1, bag.chase + BAG_RULES.chaseStep * sinceChase);
}

/** The odds sheet as plain rows, for the game and for the design doc. */
export function oddsRows(): { bag: string; dice: number; odds: string[]; chase: string; promise: string }[] {
  return BAGS.map((b) => ({
    bag: b.name,
    dice: b.dice,
    odds: b.odds.map((o) => pct(o)),
    chase: pct(b.chase),
    promise: b.floor > 0 ? `One die is ${RARITIES[b.floor].name} or better` : 'None',
  }));
}
