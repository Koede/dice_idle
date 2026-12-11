// Every rule number for a run lives here, so tuning never needs logic changes.
// See the design: a run is 8 Antes of Small Purse, Big Purse and a Boss.

import { DICE, tierOf } from '../core/data';
import type { ThemeId } from '../core/bags';

/** Dice sizes in a run, smallest first. Two of one size merge into the next at the Forge. */
export const LADDER = ['d4', 'd6', 'd8', 'd12', 'd20', 'd30', 'd100'] as const;
export type DieId = (typeof LADDER)[number];

/** The die type (index into the shared DICE list) for a run size, used for faces and art. */
export const ladderTier = (size: number) => tierOf(LADDER[size]);
export const facesOf = (size: number) => DICE[ladderTier(size)].faces;

/** Fantasy coins, smallest first. A heads coin you Score adds this much Mult. */
export const COINS = [
  { name: 'Goblin groat', mult: 1 },
  { name: 'Pixie penny', mult: 2 },
  { name: 'Dwarf nugget', mult: 3 },
  { name: 'Wizard moon', mult: 5 },
  { name: 'Dragon scale', mult: 8 },
] as const;

/** The token coin is never blank: heads and tails both print a Mult. */
export const TOKEN_COIN = { heads: 2, tails: 1 };

/** Themed dice from the old mystery bags. Each scores a small extra when it is part of a hand. */
export const THEME_RULES: Record<ThemeId, { name: string; text: string }> = {
  moss: { name: 'Moss', text: '+3 Chips when it scores' },
  cheese: { name: 'Cheese', text: '+$1 when it scores' },
  star: { name: 'Star', text: '1 in 4 chance of x1.5 Mult when it scores' },
};
export const THEME = { mossChips: 3, cheeseCash: 1, starChance: 0.25, starX: 1.5 };

export interface Item {
  /** Unique within a run. */
  uid: number;
  kind: 'die' | 'coin';
  /** Die: index into LADDER. Coin: denomination, index into COINS. */
  size: number;
  /** A token coin (kind 'coin'): pays on both faces. */
  token?: boolean;
  theme?: ThemeId;
  /** Loaded oil: this die never rolls its lowest face. */
  loaded?: boolean;
  /** Extra Chips this die adds when it scores (Gild, Old Marrow). */
  gild?: number;
}

// ---------- hands ----------

export type HandId = 'high' | 'pair' | 'twoPair' | 'triple' | 'straight' | 'matched' | 'fullHouse' | 'longStraight' | 'four' | 'five';

export interface HandDef {
  id: HandId;
  name: string;
  needs: string;
  chips: number;
  mult: number;
  /** What each level above the first adds. */
  levelChips: number;
  levelMult: number;
}

/** Strongest first: the best hand found in a selection is the first one that matches. */
export const HANDS: HandDef[] = [
  { id: 'five', name: 'Five of a kind', needs: '5 dice showing the same face', chips: 100, mult: 10, levelChips: 35, levelMult: 3 },
  { id: 'four', name: 'Four of a kind', needs: '4 dice showing the same face', chips: 60, mult: 7, levelChips: 30, levelMult: 3 },
  { id: 'longStraight', name: 'Long straight', needs: '5 faces in a row', chips: 45, mult: 6, levelChips: 30, levelMult: 3 },
  { id: 'fullHouse', name: 'Full house', needs: 'A triple and a pair', chips: 40, mult: 4, levelChips: 25, levelMult: 2 },
  { id: 'matched', name: 'Matched set', needs: '5 dice of one size, like five d6', chips: 35, mult: 4, levelChips: 15, levelMult: 2 },
  { id: 'straight', name: 'Straight', needs: '4 faces in a row', chips: 30, mult: 4, levelChips: 30, levelMult: 3 },
  { id: 'triple', name: 'Triple', needs: '3 dice showing the same face', chips: 30, mult: 3, levelChips: 20, levelMult: 2 },
  { id: 'twoPair', name: 'Two pair', needs: 'Two different pairs', chips: 20, mult: 2, levelChips: 20, levelMult: 1 },
  { id: 'pair', name: 'Pair', needs: '2 dice showing the same face', chips: 10, mult: 2, levelChips: 15, levelMult: 1 },
  { id: 'high', name: 'High roll', needs: 'Any one die', chips: 5, mult: 1, levelChips: 10, levelMult: 1 },
];
export const handDef = (id: HandId) => HANDS.find((h) => h.id === id)!;

// ---------- crew and relics ----------

export type RelicId = 'pip' | 'marlo' | 'wren' | 'tobble' | 'marrow' | 'cup' | 'snake' | 'straw' | 'tipjar' | 'wallet' | 'thimble' | 'scholar' | 'hourglass' | 'crown';

export interface RelicDef {
  id: RelicId;
  name: string;
  text: string;
  price: number;
  /** Crew are the old helpers and use their portraits. Relics are objects. */
  crew?: 'roller' | 'banker' | 'charmer' | 'spotter' | 'smith';
  /** Embers to unlock it into the shop. 0 means it is there from the start. */
  unlock: number;
}

export const RELICS: RelicDef[] = [
  { id: 'pip', name: 'Pip, the Roller', crew: 'roller', price: 6, unlock: 0, text: 'Insists heads is luckier: coins land heads 70% of the time' },
  { id: 'marlo', name: 'Marlo, the Banker', crew: 'banker', price: 6, unlock: 0, text: 'Counts twice: interest goes up to $10, and selling pays $2 more' },
  { id: 'wren', name: 'Wren, the Luck-charmer', crew: 'charmer', price: 5, unlock: 0, text: 'A die that rolls its lowest face is rerolled once' },
  { id: 'tobble', name: 'Tobble, the Combo-spotter', crew: 'spotter', price: 5, unlock: 0, text: '+3 Mult for every pair in the scoring dice' },
  { id: 'marrow', name: 'Old Marrow, the Smith', crew: 'smith', price: 6, unlock: 3, text: 'The Forge is free, and a die he forges gets +3 Chips' },
  { id: 'cup', name: 'Loaded Cup', price: 7, unlock: 0, text: 'The table holds 1 more die' },
  { id: 'snake', name: 'Snake Eyes charm', price: 5, unlock: 2, text: 'Each scoring die showing a 1 adds +4 Mult' },
  { id: 'straw', name: 'The Long Straw', price: 7, unlock: 0, text: 'Straights and Long straights: x2 Mult' },
  { id: 'tipjar', name: 'Tip Jar', price: 4, unlock: 0, text: 'Each tails coin you Score pays $1' },
  { id: 'wallet', name: 'Fat Wallet', price: 6, unlock: 4, text: '+1 Mult for every $5 you hold' },
  { id: 'thimble', name: 'Silver Thimble', price: 8, unlock: 6, text: 'Each heads coin you Score also gives x1.2 Mult' },
  { id: 'scholar', name: 'Dog-eared Ledger', price: 5, unlock: 0, text: 'Dice showing their top face add +8 Chips' },
  { id: 'hourglass', name: 'Sand Glass', price: 6, unlock: 0, text: 'Gains +2 Mult every round you clear while you own it' },
  { id: 'crown', name: 'Goblin Crown', price: 8, unlock: 0, text: 'x2 Mult when 5 dice score' },
];
export const relicDef = (id: RelicId) => RELICS.find((r) => r.id === id)!;

// ---------- charms (one-use) ----------

export type CharmId = 'oil' | 'melt' | 'duplicate' | 'recast' | 'gild' | 'ledger';

export interface CharmDef {
  id: CharmId;
  name: string;
  text: string;
  price: number;
  /** Charms that work on one die or coin from the bag. */
  target: 'die' | 'any' | 'none';
}

export const CHARMS: CharmDef[] = [
  { id: 'oil', name: 'Loaded oil', text: 'A die never rolls its lowest face', price: 3, target: 'die' },
  { id: 'melt', name: 'Melt', text: 'Remove a die or coin from your bag', price: 3, target: 'any' },
  { id: 'duplicate', name: 'Duplicate', text: 'Add a copy of a die or coin to your bag', price: 4, target: 'any' },
  { id: 'recast', name: 'Recast', text: 'A die or coin moves up one size', price: 4, target: 'any' },
  { id: 'gild', name: 'Gild', text: 'A die adds +5 Chips when it scores', price: 3, target: 'die' },
  { id: 'ledger', name: 'Ledger page', text: 'Level up one hand type', price: 3, target: 'none' },
];
export const charmDef = (id: CharmId) => CHARMS.find((c) => c.id === id)!;

export interface Charm {
  id: CharmId;
  /** Ledger pages name the hand they level. */
  hand?: HandId;
}

// ---------- deeds (permanent for the run, one offered per Ante) ----------

export type DeedId = 'table' | 'chair' | 'score' | 'swap' | 'haggle' | 'pockets';
export const DEEDS: { id: DeedId; name: string; text: string }[] = [
  { id: 'table', name: 'Bigger table', text: 'The table holds 1 more die' },
  { id: 'chair', name: 'Extra chair', text: '+1 crew and relic slot' },
  { id: 'score', name: 'Steady hand', text: '+1 Score every round' },
  { id: 'swap', name: 'Quick fingers', text: '+1 Swap every round' },
  { id: 'haggle', name: 'Haggler', text: 'Everything in the shop costs 25% less' },
  { id: 'pockets', name: 'Deep pockets', text: 'Hold 1 more charm' },
];

// ---------- bosses ----------

export type BossId = 'pickpocket' | 'mint' | 'manacle' | 'dwarf' | 'stickler' | 'eye' | 'arm' | 'hoard';
export const BOSSES: { id: BossId; name: string; text: string; target: number }[] = [
  { id: 'pickpocket', name: 'The Pickpocket', text: 'Lose $1 every time you Score', target: 2 },
  { id: 'mint', name: 'The Blank Mint', text: 'Every coin lands tails', target: 2 },
  { id: 'manacle', name: 'The Manacle', text: 'The table holds 1 fewer die', target: 2 },
  { id: 'dwarf', name: 'The Dwarf King', text: 'd4 and d6 score no Chips', target: 2 },
  { id: 'stickler', name: 'The Stickler', text: 'No Swaps this round', target: 2 },
  { id: 'eye', name: 'The Eye', text: 'A hand type you already Scored this round scores nothing', target: 2 },
  { id: 'arm', name: 'The Arm', text: 'Every Score drops that hand type one level', target: 2 },
  { id: 'hoard', name: 'The Hoard', text: 'A huge target, but it pays $10 more', target: 3 },
];
export const bossDef = (id: BossId) => BOSSES.find((b) => b.id === id)!;

// ---------- starting bags ----------

export type StartId = 'plain' | 'purse' | 'banker' | 'bone';
type Start = { id: StartId; name: string; text: string; unlock: number; dice: [DieId, number][]; coins: [number, number][]; money?: number; relics?: RelicId[]; scores?: number };
export const STARTS: Start[] = [
  { id: 'plain', name: 'Plain bag', text: '14 dice and coins', unlock: 0, dice: [['d4', 4], ['d6', 6], ['d8', 1]], coins: [[1, 2], [2, 1]] },
  { id: 'purse', name: 'Coin purse', text: 'Twice the coins, and Pip comes along', unlock: 4, dice: [['d4', 2], ['d6', 6]], coins: [[0, 2], [1, 3], [2, 1]], relics: ['pip'] },
  { id: 'banker', name: "Banker's bag", text: 'Start with $10 more, and Marlo comes along', unlock: 6, dice: [['d4', 4], ['d6', 6], ['d8', 1]], coins: [[1, 2], [2, 1]], money: 10, relics: ['marlo'] },
  { id: 'bone', name: 'Bone bag', text: 'Twelve d6 and +1 Score every round', unlock: 8, dice: [['d6', 12]], coins: [[2, 1]], scores: 1 },
];

// ---------- the numbers ----------

export const RULES = {
  antes: 8,
  tableSize: 7,
  maxSelect: 5,
  scores: 4,
  swaps: 3,
  relicSlots: 5,
  charmSlots: 2,
  startMoney: 4,
  /** Base target per Ante. Small Purse x1, Big Purse x1.5, Boss x its own number. */
  targets: [100, 250, 450, 800, 1400, 2400, 4000, 6500],
  /** Past Ante 8 (endless), each Ante multiplies the target by this. */
  endlessGrowth: 2.5,
  bigMult: 1.5,
  /** Pay for clearing Small, Big and Boss rounds. */
  reward: [3, 4, 5],
  perScoreLeft: 1,
  hoardBonus: 10,
  /** Interest: $1 per $5 held, up to this much. */
  interestStep: 5,
  interestCap: 5,
  marloInterestCap: 10,
  marloSellBonus: 2,
  pipHeads: 0.7,
  tobblePerPair: 3,
  snakeMult: 4,
  strawX: 2,
  walletStep: 5,
  thimbleX: 1.2,
  scholarChips: 8,
  marrowChips: 3,
  gildChips: 5,
  /** Shop. */
  stallSlots: 3,
  pouchSlots: 2,
  rerollBase: 3,
  forgeCost: 4,
  deedCost: 10,
  hagglePrice: 0.75,
  diePrice: [2, 3, 4, 6, 9, 12, 18],
  coinPrice: [2, 3, 5, 7, 10],
  tokenCoinPrice: 5,
  themedDiePrice: 5,
  stallWeights: { relic: 35, die: 20, coin: 15, charm: 30 },
  /** A charm from the stall or a pouch is a Ledger page this often. */
  ledgerChance: 0.4,
  hourglassMult: 2,
  crownX: 2,
  /** Which sizes the shop stocks, by Ante: the biggest die size on offer. */
  shopTopSize: [2, 3, 3, 4, 4, 5, 5, 6],
  /** Embers for a run: one per Ante cleared, five more for a win. */
  winEmbers: 5,
};

export type PouchId = 'dice' | 'charm' | 'crew';
export const POUCHES: Record<PouchId, { name: string; text: string; price: number; choices: number }> = {
  dice: { name: 'Dice pouch', text: 'Pick 1 of 3 dice or coins', price: 4, choices: 3 },
  charm: { name: 'Charm pouch', text: 'Pick 1 of 3 charms', price: 4, choices: 3 },
  crew: { name: 'Crew pouch', text: 'Pick 1 of 2 crew or relics', price: 6, choices: 2 },
};
