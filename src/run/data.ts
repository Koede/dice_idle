// Every rule number for Rattle Row lives here, so tuning never needs logic changes.
// A run is 6 Antes of Small, Big and Boss tables. You build a row of dice with coins on the gaps,
// throw it, and fate decides: touching faces link into chains, and longer chains multiply more.
// The catch: two or more duds (1s) in one throw is a Bust and the throw scores nothing.

import { DICE, tierOf } from '../core/data';
import type { ThemeId } from '../core/bags';

/** Dice sizes in a run, smallest first. Two of one size merge into the next at the Forge. */
export const LADDER = ['d4', 'd6', 'd8', 'd12', 'd20', 'd30', 'd100'] as const;
export type DieId = (typeof LADDER)[number];

/** The die type (index into the shared DICE list) for a run size, used for faces and art. */
export const ladderTier = (size: number) => tierOf(LADDER[size]);

/** Fantasy coins, smallest first. A heads coin on a gap links its two dice and adds this many Chips. */
export const COINS = [
  { name: 'Goblin groat', chips: 1 },
  { name: 'Pixie penny', chips: 2 },
  { name: 'Dwarf nugget', chips: 3 },
  { name: 'Wizard moon', chips: 5 },
  { name: 'Dragon scale', chips: 8 },
] as const;

/** The brass token coin always links: heads adds 2 Chips, tails 1. */
export const TOKEN_COIN = { heads: 2, tails: 1 };

/** Themed dice from the old mystery bags. */
export const THEME_RULES: Record<ThemeId, { name: string; text: string }> = {
  moss: { name: 'Moss', text: 'Links to faces up to 3 apart' },
  cheese: { name: 'Cheese', text: '+$1 for each link it makes' },
  star: { name: 'Star', text: '1 throw in 4 it shines and links to anything' },
};
export const THEME = { mossReach: 3, cheeseCash: 1, starChance: 0.25 };

export interface Item {
  /** Unique within a run. */
  uid: number;
  kind: 'die' | 'coin';
  /** Die: index into LADDER. Coin: denomination, index into COINS. */
  size: number;
  /** A token coin (kind 'coin'): always links. */
  token?: boolean;
  theme?: ThemeId;
  /** Loaded oil: this die never rolls a 1. */
  loaded?: boolean;
  /** Shave: this die has lost its top face. */
  shaved?: number;
  /** Extra Chips this die adds when it lands (Gild, Old Marrow). */
  gild?: number;
}

/** The faces a die can land on. */
export function facesOf(it: Pick<Item, 'size' | 'loaded' | 'shaved'>): number[] {
  let f = DICE[ladderTier(it.size)].faces;
  const cut = Math.min(it.shaved ?? 0, f.length - 2);
  if (cut > 0) f = f.slice(0, f.length - cut);
  if (it.loaded) f = f.filter((x) => x !== 1);
  return f;
}

// ---------- chains and combos ----------

/** Mult for a chain of each length (index 0 is a lone die). */
export const CHAIN_MULT = [1, 2, 4, 7, 12, 18, 25, 33];
export const chainMult = (len: number) => CHAIN_MULT[Math.min(len, CHAIN_MULT.length) - 1];

export type ComboId = 'twins' | 'stair' | 'rainbow' | 'bridge' | 'sweep';
export interface ComboDef {
  id: ComboId;
  name: string;
  text: string;
}
export const COMBOS: ComboDef[] = [
  { id: 'twins', name: 'Twins', text: 'Every face in a chain matches: x2 Mult' },
  { id: 'stair', name: 'Stair', text: 'Faces step up (or down) by one each time, 3 or more dice: x2 Mult' },
  { id: 'rainbow', name: 'Rainbow', text: 'Every die in a chain is a different size, 3 or more dice: x1.5 Mult' },
  { id: 'bridge', name: 'Bridge', text: '+2 Mult for each heads coin a chain crosses' },
  { id: 'sweep', name: 'Clean sweep', text: 'The whole row is one chain, 4 or more dice: x2 for the throw' },
];
export const comboDef = (id: ComboId) => COMBOS.find((c) => c.id === id)!;

// ---------- felt marks: spots on the row that change every table ----------

export type MarkId = 'gold' | 'lantern' | 'thorn';
export const MARKS: Record<MarkId, { name: string; text: string; on: 'slot' | 'gap' }> = {
  gold: { name: 'Gold slot', text: 'The die here counts its face twice', on: 'slot' },
  lantern: { name: 'Lantern gap', text: 'This gap always links', on: 'gap' },
  thorn: { name: 'Thorn gap', text: 'This gap never links', on: 'gap' },
};

// ---------- crew and relics ----------

export type RelicId =
  | 'pip' | 'marlo' | 'wren' | 'tobble' | 'marrow' | 'snake' | 'domino' | 'straw'
  | 'mirror' | 'prism' | 'penny' | 'wallet' | 'twobill' | 'cup' | 'tipjar' | 'helmet';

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
  { id: 'pip', name: 'Pip, the Roller', crew: 'roller', price: 6, unlock: 0, text: 'Thinks heads is luckier: coins land heads 65% of the time' },
  { id: 'marlo', name: 'Marlo, the Banker', crew: 'banker', price: 6, unlock: 0, text: 'Counts twice: interest goes up to $10, and a won Call pays 1 more stake' },
  { id: 'wren', name: 'Wren, the Luck-charmer', crew: 'charmer', price: 5, unlock: 0, text: 'Hums to the smallest die in the row, so it never rolls a 1' },
  { id: 'tobble', name: 'Tobble, the Combo-spotter', crew: 'spotter', price: 6, unlock: 0, text: 'Sees patterns: every combo also gives +3 Mult' },
  { id: 'marrow', name: 'Old Marrow, the Smith', crew: 'smith', price: 6, unlock: 3, text: 'The Forge is free, and a die he forges gets +3 Chips' },
  { id: 'snake', name: 'Snake Charm', price: 6, unlock: 2, text: 'A 1 links to anything instead of breaking links (it still counts toward a Bust)' },
  { id: 'helmet', name: 'Iron Helmet', price: 7, unlock: 0, text: 'It takes 3 duds to Bust, not 2' },
  { id: 'domino', name: 'Domino Box', price: 7, unlock: 0, text: 'Chains of 3 or more get +4 Mult' },
  { id: 'straw', name: 'The Long Straw', price: 6, unlock: 0, text: 'Stair gives x3 instead of x2' },
  { id: 'mirror', name: 'Silver Mirror', price: 6, unlock: 0, text: 'Twins gives x3 instead of x2' },
  { id: 'prism', name: 'Glass Prism', price: 6, unlock: 4, text: 'Rainbow needs only 2 dice and gives x2' },
  { id: 'penny', name: 'Lucky Penny', price: 5, unlock: 0, text: 'Bridge gives +4 Mult per coin instead of +2' },
  { id: 'wallet', name: 'Fat Wallet', price: 6, unlock: 4, text: 'Chains of 2 or more get +1 Mult for every $5 you hold' },
  { id: 'twobill', name: 'Lucky Two-Dollar Bill', price: 5, unlock: 0, text: 'Once per Ante, a lost Call gives its stake back' },
  { id: 'cup', name: 'Loaded Cup', price: 7, unlock: 0, text: 'Your hand holds 1 more piece' },
  { id: 'tipjar', name: 'Tip Jar', price: 4, unlock: 0, text: 'Each tails coin you throw pays $1' },
];
export const relicDef = (id: RelicId) => RELICS.find((r) => r.id === id)!;

// ---------- charms (one-use) ----------

export type CharmId = 'oil' | 'shave' | 'gild' | 'ledger' | 'melt' | 'duplicate';

export interface CharmDef {
  id: CharmId;
  name: string;
  text: string;
  price: number;
  /** Charms that work on one die or coin from the bag. */
  target: 'die' | 'any' | 'none';
}

export const CHARMS: CharmDef[] = [
  { id: 'oil', name: 'Loaded oil', text: 'A die never rolls a 1', price: 4, target: 'die' },
  { id: 'shave', name: 'Shave', text: 'A die loses its top face: it links more often, but rolls 1s more often too', price: 3, target: 'die' },
  { id: 'gild', name: 'Gild', text: 'A die adds +5 Chips when it lands', price: 3, target: 'die' },
  { id: 'ledger', name: 'Ledger page', text: '+1 Mult for chains of one length', price: 3, target: 'none' },
  { id: 'melt', name: 'Melt', text: 'Remove a die or coin from your bag', price: 3, target: 'any' },
  { id: 'duplicate', name: 'Duplicate', text: 'Add a copy of a die or coin to your bag', price: 4, target: 'any' },
];
export const charmDef = (id: CharmId) => CHARMS.find((c) => c.id === id)!;

export interface Charm {
  id: CharmId;
  /** Ledger pages name the chain length they level (1 to 5). */
  len?: number;
}

// ---------- deeds (permanent for the run, one offered per Ante) ----------

export type DeedId = 'row' | 'sack' | 'pockets' | 'throw' | 'chair' | 'haggle';
export const DEEDS: { id: DeedId; name: string; text: string; repeat: boolean }[] = [
  { id: 'row', name: 'Longer row', text: 'The row gets 1 more slot', repeat: true },
  { id: 'sack', name: 'Coin sack', text: 'Coins stop counting toward your 6 pieces, and up to 3 can stack on a gap', repeat: false },
  { id: 'pockets', name: 'Deep pockets', text: 'Your hand holds 1 more piece', repeat: true },
  { id: 'throw', name: 'Extra throw', text: '+1 throw every table', repeat: true },
  { id: 'chair', name: 'Extra chair', text: '+1 crew and relic seat', repeat: true },
  { id: 'haggle', name: 'Haggler', text: 'Everything in the shop costs 25% less', repeat: false },
];

// ---------- bosses ----------

export type BossId = 'gap' | 'viper' | 'giant' | 'mint' | 'miser' | 'fog' | 'hoard';
export const BOSSES: { id: BossId; name: string; text: string; target: number }[] = [
  { id: 'gap', name: 'The Gap', text: 'The middle slot is a hole', target: 2 },
  { id: 'viper', name: 'The Viper', text: '2s are duds too', target: 2 },
  { id: 'giant', name: 'The Giant', text: 'd12 and bigger give no Chips', target: 2 },
  { id: 'mint', name: 'The Blank Mint', text: 'Every coin lands tails', target: 2 },
  { id: 'miser', name: 'The Miser', text: 'Chains shorter than 3 earn nothing', target: 2 },
  { id: 'fog', name: 'The Fog', text: 'You cannot see the odds', target: 2 },
  { id: 'hoard', name: 'The Hoard', text: 'A huge target, but it pays $10 more', target: 3 },
];
export const bossDef = (id: BossId) => BOSSES.find((b) => b.id === id)!;

// ---------- starting bags ----------

export type StartId = 'plain' | 'purse' | 'banker' | 'bone';
type Start = {
  id: StartId; name: string; text: string; unlock: number;
  dice: [DieId, number][]; coins: [number, number][]; money?: number; relics?: RelicId[]; deeds?: DeedId[];
};
export const STARTS: Start[] = [
  { id: 'plain', name: 'Plain bag', text: '14 dice and 3 coins', unlock: 0, dice: [['d4', 3], ['d6', 6], ['d8', 3], ['d12', 2]], coins: [[0, 2], [1, 1]] },
  { id: 'purse', name: 'Coin purse', text: 'A pile of small coins with the Coin sack rule, and Pip comes along', unlock: 4, dice: [['d6', 6], ['d8', 4], ['d12', 2]], coins: [[0, 6], [1, 2]], relics: ['pip'], deeds: ['sack'] },
  { id: 'banker', name: "Banker's bag", text: 'Start with $10 more, and Marlo comes along', unlock: 6, dice: [['d4', 3], ['d6', 6], ['d8', 3], ['d12', 2]], coins: [[0, 2], [1, 1]], money: 10, relics: ['marlo'] },
  { id: 'bone', name: 'Bone bag', text: 'Sixteen d6 and a Dwarf nugget', unlock: 8, dice: [['d6', 16]], coins: [[2, 1]] },
];

// ---------- the numbers ----------

export const RULES = {
  antes: 6,
  rowSlots: 5,
  /** Pieces in one throw: dice plus coins (coins are free with the Coin sack). */
  pieces: 6,
  /** Pieces in your hand. Thrown pieces are spent; the hand refills from the bag, which is not reshuffled until the next table. */
  hand: 7,
  throws: 4,
  /** This many duds in one throw is a Bust: the throw scores nothing. */
  bustAt: 2,
  /** A Bust also knocks this share off the Credit you already have at this table. */
  bustLoss: 0.25,
  /** Elbow room: every empty slot gives each chain of 2 or more this much Mult. */
  elbowMult: 1,
  /** Two dice link when their faces are this close (or a coin, the felt or a relic links them). */
  reach: 2,
  relicSlots: 5,
  charmSlots: 2,
  startMoney: 4,
  /** Coins on one gap with the Coin sack. */
  stackCap: 3,
  /** Base target per Ante. Small x1, Big x1.5, Boss x its own number. */
  targets: [30, 65, 130, 240, 420, 700],
  endlessGrowth: 2.5,
  bigMult: 1.5,
  /** Pay for clearing Small, Big and Boss tables. */
  reward: [3, 4, 5],
  perThrowLeft: 1,
  hoardBonus: 10,
  interestStep: 5,
  interestCap: 5,
  marloInterestCap: 10,
  /** Calls: a bet on your longest chain. A win pays this many stakes on top of the stake back. */
  callPays: { 3: 1, 4: 3, 5: 8 } as Record<number, number>,
  /** Most you can stake on Calls in one Ante. */
  callLimit: 5,
  pipHeads: 0.65,
  tobbleMult: 3,
  dominoMult: 4,
  bridgeMult: 2,
  pennyBridgeMult: 4,
  twinsX: 2,
  mirrorX: 3,
  stairX: 2,
  strawX: 3,
  rainbowX: 1.5,
  prismX: 2,
  sweepX: 2,
  walletStep: 5,
  marrowChips: 3,
  gildChips: 5,
  /** Felt marks: the chance a table gets each one. */
  markChance: { gold: 0.5, lantern: 0.35, thorn: 0.3 } as Record<'gold' | 'lantern' | 'thorn', number>,
  /** Shop. */
  stallSlots: 3,
  pouchSlots: 2,
  rerollBase: 3,
  forgeCost: 4,
  deedCost: 10,
  hagglePrice: 0.75,
  diePrice: [2, 3, 4, 6, 9, 12, 18],
  coinPrice: [2, 3, 5, 7, 10],
  tokenCoinPrice: 6,
  themedDiePrice: 5,
  stallWeights: { relic: 35, die: 25, coin: 20, charm: 20 },
  ledgerChance: 0.3,
  /** Which sizes the shop stocks, by Ante: the biggest die size on offer. */
  shopTopSize: [3, 4, 4, 5, 5, 6],
  /** Embers for a run: one per Ante cleared, five more for a win. */
  winEmbers: 5,
};

export type PouchId = 'dice' | 'charm' | 'crew';
export const POUCHES: Record<PouchId, { name: string; text: string; price: number; choices: number }> = {
  dice: { name: 'Dice pouch', text: 'Pick 1 of 3 dice or coins', price: 4, choices: 3 },
  charm: { name: 'Charm pouch', text: 'Pick 1 of 3 charms', price: 4, choices: 3 },
  crew: { name: 'Crew pouch', text: 'Pick 1 of 2 crew or relics', price: 6, choices: 2 },
};
