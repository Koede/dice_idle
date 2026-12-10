import {
  BAL,
  BILLS,
  COIN_START_GRADE,
  DICE,
  EMBER_BONUS,
  HELPERS,
  PERKS,
  THEMED_COINS,
  TOKEN_UPGRADES,
  UPGRADES,
  averageFace,
  gradeMult,
  gradesFor,
  shareOf,
  type HelperId,
  type PerkId,
  type TokenUpgradeId,
  type UpgradeId,
} from './data';
import type { NumberFormat } from './format';
import { dieLabel, goalAt, tidy } from './goals';
import { scoreCombos, type ComboResult } from './combos';
import {
  BAGS,
  BAG_RULES,
  MYSTERY,
  RARITIES,
  THEMES,
  chaseChance,
  newBagState,
  pickRarity,
  themePoints,
  type BagId,
  type BagReveal,
  type BagState,
  type MysteryDef,
  type OwnedMystery,
  type ThemeId,
} from './bags';

export interface GameState {
  version: number;
  pips: number;
  /** Pips earned over all time (drives unlock hints). */
  totalPips: number;
  /** Pips earned this run (drives the Recast preview). */
  runPips: number;
  tokens: number;
  embers: number;
  totalEmbers: number;
  recasts: number;
  /** Tier and grade of the die in your hand. */
  handTier: number;
  handGrade: number;
  /** pile[tier][grade] = how many dice of that type and grade are in the pile. */
  pile: number[][];
  /** How many dice of each type were bought for the pile. */
  bought: number[];
  /** How much was bought for the pile since the hand die last changed type, counted in dice of the hand's type (drives the price). */
  shopHeat: number;
  /** Themed coins owned, by id. The collection survives a Recast. */
  coinCase: Record<string, number>;
  /** Dollar bills held, by denomination. A Recast spends them. */
  bills: Record<string, number>;
  /** Mystery dice found in bags, by id. They are part of the run's dice pool, so a Recast clears them. */
  mystery: Record<string, OwnedMystery>;
  /** Bag prices and streak counters. */
  bags: BagState;
  /** Which goal you are on in this run, and its numbers (set when the goal starts; a target of 0 means not started). */
  goal: number;
  goalStart: number;
  goalTarget: number;
  /** For goals reached by a single roll (a good combo). */
  goalHit: boolean;
  /** Pips earned this run when the current goal started, not counting offline time (sets its reward). */
  goalFrom: number;
  /** The biggest single table roll this run. */
  bestRoll: number;
  upgrades: Record<UpgradeId, number>;
  helpers: Record<HelperId, number>;
  tokenUps: Record<TokenUpgradeId, number>;
  perks: Record<PerkId, number>;
  autoMerge: boolean;
  /** Running average of the combo multiplier, used for helper and offline income. */
  comboAvg: number;
  bestCombo: number;
  /** Hand rolls below average in a row (for Pity). */
  lowStreak: number;
  rolls: number;
  lastSeen: number;
  settings: { numberFormat: NumberFormat; muted: boolean; physics: boolean; glow: boolean; /** True once the player has used the Glow switch, so the game stops deciding for them. */ glowPicked: boolean };
}

export interface DieResult {
  tier: number;
  grade: number;
  face: number;
  payout: number;
  lucky: boolean;
  /** The low face Wren rerolled away, when her charm changed the result. */
  charmed?: number;
}

/** One mystery die's part in a roll. `tier` is the die type whose shape it has. */
export interface MysteryResult {
  id: string;
  tier: number;
  face: number;
  payout: number;
  lucky: boolean;
  chase: boolean;
}

/** How one drawn Coin case coin landed. */
export interface CaseFlip {
  id: string;
  heads: boolean;
}

export interface RollEvent {
  manual: boolean;
  /** The Coin case coins that are drawn on the table (up to two of each kind), in the order of visibleCase(). */
  cased: CaseFlip[];
  hand: DieResult;
  /** Mystery dice, in the order of ownedMystery(). */
  mystery: MysteryResult[];
  /** Per-die results in pile order, limited to the dice that are drawn. */
  pile: DieResult[];
  total: number;
  combo: ComboResult;
  luckyCount: number;
  /** Tokens this roll paid (the token coin's heads pays the combo's Tokens twice over; tails pays none). */
  tokens: number;
  /** How the token coin landed: true heads, false tails, null while there is no token coin yet (coin stage). */
  tokenHeads: boolean | null;
  /** This roll beat the run's best roll. */
  record: boolean;
}

export interface OfflineReport {
  seconds: number;
  capped: boolean;
  earned: number;
}

export type Rng = () => number;

const zeroes = <K extends string>(ids: readonly { id: K }[]) =>
  Object.fromEntries(ids.map((d) => [d.id, 0])) as Record<K, number>;

/** The grade a fresh hand die starts at: coins are Gold, dice are Rough. */
export const startGrade = (tier: number) => (tier === 0 ? COIN_START_GRADE : 0);
export const topGrade = (tier: number) => gradesFor(tier).length - 1;

export function newState(now = Date.now()): GameState {
  return {
    version: 6,
    pips: 0,
    totalPips: 0,
    runPips: 0,
    tokens: 0,
    embers: 0,
    totalEmbers: 0,
    recasts: 0,
    handTier: 0,
    handGrade: startGrade(0),
    pile: DICE.map((_, t) => gradesFor(t).map(() => 0)),
    bought: DICE.map(() => 0),
    shopHeat: 0,
    coinCase: Object.fromEntries(THEMED_COINS.map((c) => [c.id, 0])),
    bills: Object.fromEntries(BILLS.map((b) => [String(b), 0])),
    mystery: {},
    bags: newBagState(),
    goal: 0,
    goalStart: 0,
    goalTarget: 0,
    goalHit: false,
    goalFrom: 0,
    bestRoll: 0,
    upgrades: zeroes(UPGRADES),
    helpers: zeroes(HELPERS),
    tokenUps: zeroes(TOKEN_UPGRADES),
    perks: zeroes(PERKS),
    autoMerge: false,
    comboAvg: 1,
    bestCombo: 1,
    lowStreak: 0,
    rolls: 0,
    lastSeen: now,
    settings: { numberFormat: 'suffix', muted: false, physics: false, glow: true, glowPicked: false },
  };
}

export class Game {
  state: GameState;
  onRoll: (e: RollEvent) => void = () => {};
  /** Called when Old Marrow's auto-merge merged something (before onRoll). */
  onAutoMerge: (merges: number) => void = () => {};
  private rng: Rng;
  /** Seconds until the table can roll again. */
  tableCooldown = 0;

  constructor(state: GameState = newState(), rng: Rng = Math.random) {
    this.state = state;
    this.rng = rng;
  }

  // ---------- derived values ----------

  private up(id: UpgradeId): number {
    return this.state.upgrades[id];
  }

  globalMult(): number {
    const s = this.state;
    return (
      1.2 ** this.up('mult') *
      (1 + 0.15 * s.helpers.banker) *
      (1 + 0.2 * Math.max(0, s.helpers.roller - 1)) *
      1.5 ** s.perks.kindling *
      (1 + EMBER_BONUS * s.totalEmbers) *
      (1 + BAL.caseBonus * this.caseKinds()) *
      (1 + this.themeBonus('wood'))
    );
  }

  /** Grade multiplier including the Polishing cloth bonus. */
  gradeValue(tier: number, grade: number): number {
    const g = grade < 0 ? 0 : grade;
    return gradeMult(tier, grade) * (g >= 1 ? 1 + 0.25 * this.up('polish') : 1);
  }

  /** Chance that a face below average is rolled again. */
  pLow(): number {
    return Math.min(0.6, 0.04 * this.state.helpers.charmer) + this.themeBonus('crystal');
  }

  /** Chance that a die rolls twice and keeps the higher face. */
  pBias(): number {
    return Math.min(0.5, 0.04 * this.state.tokenUps.bias) + this.themeBonus('ghost');
  }

  pLucky(): number {
    return Math.min(0.5, 0.02 * this.up('lucky') + 0.01 * this.state.helpers.charmer) + this.themeBonus('bone');
  }

  manualBonus(): number {
    return BAL.manualBonus + 0.5 * this.up('grip');
  }

  /** What a lucky roll multiplies by (Star dice raise it). */
  luckyMult(): number {
    return BAL.luckyMult + this.themeBonus('star');
  }

  comboBoost(): number {
    return 1 + 0.2 * this.state.helpers.spotter + 0.1 * this.state.tokenUps.eyes + this.themeBonus('ember');
  }

  /** Seconds per table roll, set by the hand die. */
  rollTime(): number {
    const s = this.state;
    // Speed comes late (Quicker table unlocks at the d8) and is capped, so the dice never get frantic.
    const boost = Math.max(BAL.minRollShare, 0.95 ** this.up('speed') * 0.92 ** s.perks.nimble);
    return DICE[s.handTier].rollTime * boost;
  }

  offlineCapHours(): number {
    return BAL.offlineCapHours + 2 * this.state.helpers.banker + 4 * this.state.perks.coals + this.themeBonus('frost');
  }

  /** Expected face after the low-face reroll and the keep-the-higher bias. */
  expectedFace(tier: number): number {
    const faces = DICE[tier].faces;
    const n = faces.length;
    const avg = averageFace(tier);
    const pLow = this.pLow();
    const below = faces.filter((f) => f < avg).length / n;
    // Distribution after the low-face reroll.
    const p = faces.map((f) => (f < avg ? (1 - pLow) / n : 1 / n) + (pLow * below) / n);
    const e1 = faces.reduce((a, f, i) => a + f * p[i], 0);
    const pBias = this.pBias();
    if (pBias === 0) return e1;
    // Max of two draws: P(max <= f) = F(f)^2 (faces are sorted ascending).
    let cdf = 0;
    let prev = 0;
    let eMax = 0;
    faces.forEach((f, i) => {
      cdf += p[i];
      eMax += f * (cdf * cdf - prev);
      prev = cdf * cdf;
    });
    return (1 - pBias) * e1 + pBias * eMax;
  }

  /** Expected payout of one die per roll, without the manual bonus or combos. */
  expectedDie(tier: number, grade: number): number {
    return (
      this.expectedFace(tier) *
      DICE[tier].tierMult *
      this.gradeValue(tier, grade) *
      this.globalMult() *
      (1 + (this.luckyMult() - 1) * this.pLucky())
    );
  }

  expectedHand(): number {
    return this.expectedDie(this.state.handTier, this.state.handGrade);
  }

  pileCount(): number {
    return this.state.pile.reduce((a, g) => a + g.reduce((x, y) => x + y, 0), 0);
  }

  expectedPile(): number {
    let ev = 0;
    this.state.pile.forEach((grades, tier) =>
      grades.forEach((count, grade) => {
        if (count) ev += count * this.expectedDie(tier, grade);
      }),
    );
    return ev;
  }

  /** Expected Pips per second from the Roller (used for the HUD and offline progress). */
  incomePerSecond(): number {
    const interest = this.billIncome();
    if (!this.state.helpers.roller) return interest;
    return interest + ((this.expectedHand() + this.expectedPile() + this.expectedMystery() + this.expectedThemed()) * this.state.comboAvg) / this.rollTime();
  }

  // ---------- mystery dice ----------

  private synergyFor: GameState | null = null;
  private synergy: Record<string, number> = {};

  /** Call after changing state.mystery by hand (the game does it itself when a bag is opened). */
  refreshSynergy(): void {
    this.synergyFor = null;
  }

  /** The total bonus a theme gives right now: its per-point effect times its synergy points. */
  themeBonus(id: ThemeId): number {
    if (this.synergyFor !== this.state) {
      this.synergyFor = this.state;
      this.synergy = Object.fromEntries(THEMES.map((t) => [t.id, t.per * themePoints(this.state.mystery, t.id)]));
    }
    return this.synergy[id] ?? 0;
  }

  /** Your mystery dice, best first. */
  ownedMystery(): { def: MysteryDef; own: OwnedMystery }[] {
    const s = this.state;
    return MYSTERY.filter((m) => s.mystery[m.id])
      .map((def) => ({ def, own: s.mystery[def.id] }))
      .sort((a, b) => b.def.rarity - a.def.rarity || Number(b.own.chase) - Number(a.own.chase));
  }

  /**
   * What one face point of a mystery die pays before the usual multipliers.
   * A mystery die echoes the die in your hand: on average it pays a share of what that die pays,
   * so it keeps its worth as you climb.
   */
  mysteryUnit(def: MysteryDef, own: OwnedMystery): number {
    const s = this.state;
    const hand = averageFace(s.handTier) * DICE[s.handTier].tierMult * this.gradeValue(s.handTier, s.handGrade);
    return (hand / averageFace(def.tier)) * RARITIES[def.rarity].share * (1 + BAG_RULES.starBonus * own.stars) * (own.chase ? BAG_RULES.chaseMult : 1) * (1 + this.themeBonus('moss'));
  }

  expectedMystery(): number {
    let ev = 0;
    const tail = this.globalMult() * (1 + (this.luckyMult() - 1) * this.pLucky());
    for (const { def, own } of this.ownedMystery()) ev += this.expectedFace(def.tier) * this.mysteryUnit(def, own) * tail;
    return ev;
  }

  private rollMystery(def: MysteryDef, own: OwnedMystery): MysteryResult {
    let face = this.drawFace(def.tier);
    if (this.rng() < this.pBias()) face = Math.max(face, this.drawFace(def.tier));
    const lucky = this.rng() < this.pLucky();
    const payout = face * this.mysteryUnit(def, own) * this.globalMult() * (lucky ? this.luckyMult() : 1);
    return { id: def.id, tier: def.tier, face, payout, lucky, chase: own.chase };
  }

  bagsUnlocked(): boolean {
    const s = this.state;
    return s.handTier >= BAG_RULES.unlockTier || s.bags.opened > 0;
  }

  bagCost(id: BagId): number {
    const b = BAGS.find((x) => x.id === id)!;
    return Math.ceil(b.base * b.growth ** this.state.bags.bought[id] * (1 - this.themeBonus('cheese')));
  }

  /** Buys a bag with Tokens and opens it. Returns what was inside, in order. */
  openBag(id: BagId): BagReveal[] | null {
    const s = this.state;
    const bag = BAGS.find((x) => x.id === id);
    if (!bag || !this.bagsUnlocked()) return null;
    const cost = this.bagCost(id);
    if (s.tokens < cost) return null;
    s.tokens -= cost;
    s.bags.bought[id]++;
    const reveals: BagReveal[] = [];
    let promised = bag.floor > 0;
    for (let i = 0; i < bag.dice; i++) {
      // The promise ("one die is Rare or better") is kept by the last die if no earlier one did.
      let min = promised && i === bag.dice - 1 ? bag.floor : 0;
      if (s.bags.sinceRare >= BAG_RULES.rarePity) min = Math.max(min, 2);
      const rarity = pickRarity(bag.odds, this.rng(), min);
      if (rarity >= bag.floor) promised = false;
      const chase = this.rng() < chaseChance(bag, s.bags.sinceChase);
      const theme = THEMES[Math.min(THEMES.length - 1, Math.floor(this.rng() * THEMES.length))];
      const def = MYSTERY.find((m) => m.theme === theme.id && m.rarity === rarity)!;
      s.bags.opened++;
      s.bags.sinceRare = rarity >= 2 ? 0 : s.bags.sinceRare + 1;
      s.bags.sinceChase = chase ? 0 : s.bags.sinceChase + 1;
      const own = s.mystery[def.id];
      let outcome: BagReveal['outcome'];
      let tokens = 0;
      if (!own) {
        s.mystery[def.id] = { stars: 0, chase };
        outcome = 'new';
      } else if (chase && !own.chase) {
        own.chase = true;
        outcome = 'chase';
      } else if (own.stars < BAG_RULES.maxStars) {
        own.stars++;
        outcome = 'star';
      } else {
        // Already at full stars: the shop trades it back for a share of the bag's price (double for a chaser).
        tokens = Math.round((cost / bag.dice) * RARITIES[rarity].refund * (chase ? BAG_RULES.chaseRefund : 1));
        s.tokens += tokens;
        outcome = 'tokens';
      }
      reveals.push({ def, chase, outcome, stars: s.mystery[def.id].stars, tokens });
    }
    this.refreshSynergy();
    return reveals;
  }

  // ---------- rolling ----------

  /** The face the last drawFace call rerolled away, if any. */
  private lastCharm: number | null = null;

  private drawFace(tier: number): number {
    const faces = DICE[tier].faces;
    const avg = averageFace(tier);
    let face = faces[Math.floor(this.rng() * faces.length)];
    this.lastCharm = null;
    if (face < avg && this.rng() < this.pLow()) {
      this.lastCharm = face;
      face = faces[Math.floor(this.rng() * faces.length)];
    }
    return face;
  }

  private rollDie(tier: number, grade: number, bonus = 1, forcedFace?: number): DieResult {
    let face = forcedFace ?? this.drawFace(tier);
    const charm = forcedFace === undefined ? this.lastCharm : null;
    if (forcedFace === undefined && this.rng() < this.pBias()) face = Math.max(face, this.drawFace(tier));
    const lucky = this.rng() < this.pLucky();
    const payout =
      face * DICE[tier].tierMult * this.gradeValue(tier, grade) * this.globalMult() * bonus * (lucky ? this.luckyMult() : 1);
    const result: DieResult = { tier, grade, face, payout, lucky };
    if (charm !== null && charm !== face) result.charmed = charm;
    return result;
  }

  private earn(amount: number): void {
    this.state.pips += amount;
    this.state.totalPips += amount;
    this.state.runPips += amount;
  }

  /** Rolls the hand die and the whole pile. Returns null while the table is still rolling. */
  rollTable(manual: boolean): RollEvent | null {
    if (this.tableCooldown > 0) return null;
    const s = this.state;
    const faces = DICE[s.handTier].faces;
    const pity = s.tokenUps.pity > 0 && s.lowStreak >= 3;
    const hand = this.rollDie(s.handTier, s.handGrade, manual ? this.manualBonus() : 1, pity ? faces[faces.length - 1] : undefined);
    s.lowStreak = hand.face < averageFace(s.handTier) ? s.lowStreak + 1 : 0;
    let sum = hand.payout;
    let luckyCount = hand.lucky ? 1 : 0;
    const rolled: { tier: number; face: number }[] = [{ tier: hand.tier, face: hand.face }];
    const pile: DieResult[] = [];
    const simulate = this.pileCount() <= BAL.maxSimulatedDice;
    // Highest dice first, so the drawn dice are the most valuable ones.
    for (let tier = DICE.length - 1; tier >= 0; tier--) {
      const grades = s.pile[tier];
      for (let grade = grades.length - 1; grade >= 0; grade--) {
        const count = grades[grade];
        for (let i = 0; i < count; i++) {
          if (simulate || pile.length < BAL.maxVisiblePileDice) {
            const r = this.rollDie(tier, grade);
            sum += r.payout;
            if (r.lucky) luckyCount++;
            rolled.push({ tier, face: r.face });
            if (pile.length < BAL.maxVisiblePileDice) pile.push(r);
          } else {
            sum += (count - i) * this.expectedDie(tier, grade);
            break;
          }
        }
      }
    }
    const combo = scoreCombos(rolled, this.comboBoost());
    // Mystery dice roll with everything else. They score on their own: they are not part of
    // combos (thirty extra dice would max out every combo), but the combo bonus lifts them too.
    const mystery: MysteryResult[] = [];
    for (const { def, own } of this.ownedMystery()) {
      const r = this.rollMystery(def, own);
      sum += r.payout;
      if (r.lucky) luckyCount++;
      mystery.push(r);
    }
    const flips = this.flipThemed();
    sum += flips.sum;
    const total = sum * combo.mult;
    const comboTokens = combo.tokens * (1 + 0.25 * s.helpers.spotter) * (1 + this.themeBonus('candy'));
    // Tokens come from a separate token coin that flips with the table (from the d4 on): heads pays double, tails nothing.
    const tokenHeads = s.handTier > 0 ? this.rng() < 0.5 : null;
    const tokens = tokenHeads === null ? 0 : tokenHeads ? comboTokens * 2 : 0;
    s.tokens += tokens;
    s.comboAvg = s.comboAvg * 0.95 + combo.mult * 0.05;
    s.bestCombo = Math.max(s.bestCombo, combo.mult);
    this.earn(total);
    s.rolls++;
    this.tableCooldown = this.rollTime();
    const goal = goalAt(s.goal);
    if (goal.kind === 'combo' && s.goalTarget > 0 && combo.mult >= s.goalTarget) s.goalHit = true;
    const record = s.bestRoll > 0 && total > s.bestRoll * 1.2;
    s.bestRoll = Math.max(s.bestRoll, total);
    const event: RollEvent = { manual, cased: flips.drawn, hand, mystery, pile, total, combo, luckyCount, tokens, tokenHeads, record };
    if (s.autoMerge && s.helpers.smith > 0) {
      const merges = this.mergeAll();
      if (merges > 0) this.onAutoMerge(merges);
    }
    this.onRoll(event);
    return event;
  }

  /** Advances the game by dt seconds of live play. */
  tick(dt: number): void {
    if (this.state.goalTarget === 0) this.startGoal();
    this.tableCooldown = Math.max(0, this.tableCooldown - dt);
    const interest = this.billIncome() * dt;
    if (interest > 0) {
      this.earn(interest);
      this.state.goalFrom += interest;
    }
    if (this.state.helpers.roller && this.tableCooldown <= 0) this.rollTable(false);
    this.state.lastSeen = Date.now();
  }

  /** Grants capped offline earnings for the time since the game was last seen. */
  applyOffline(now = Date.now()): OfflineReport | null {
    const elapsed = (now - this.state.lastSeen) / 1000;
    this.state.lastSeen = now;
    if (elapsed < BAL.offlineMinSeconds) return null;
    const cap = this.offlineCapHours() * 3600;
    const seconds = Math.min(elapsed, cap);
    const earned = this.incomePerSecond() * seconds;
    if (earned <= 0) return null;
    this.earn(earned);
    this.state.goalFrom += earned;
    return { seconds, capped: elapsed > cap, earned };
  }

  // ---------- buying dice ----------

  private discount(): number {
    return 0.92 ** this.up('haggle') * (1 - this.themeBonus('brass'));
  }

  diePrice(tier: number): number {
    const s = this.state;
    // Stepping up to a new hand die has a fixed price.
    if (tier > s.handTier) return Math.ceil(DICE[tier].handPrice * this.discount());
    // The whole shelf follows one price: the hand's type sets it, and it climbs as you buy.
    // A smaller die costs its fair share, so merging small dice up costs the same as buying big.
    const top = DICE[s.handTier];
    const price = top.basePrice * (top.priceGrowth ?? BAL.priceGrowth) ** s.shopHeat * this.discount();
    return Math.max(1, Math.ceil(price / this.shopShare(tier)));
  }

  /** The shop stocks the next die up, the hand's type, and a few types below it. */
  canSeeDie(tier: number): boolean {
    // Coins are small change for the coin stage only: once a d4 is in your hand the shop stops stocking them.
    if (tier === 0 && this.state.handTier > 0) return false;
    return tier <= this.state.handTier + 1 && tier >= this.state.handTier - BAL.shopDepth && tier < DICE.length;
  }

  private spend(cost: number): boolean {
    if (this.state.pips < cost) return false;
    this.state.pips -= cost;
    return true;
  }

  /** A die of a new type goes into your hand, and your old hand die joins the pile. */
  private gainDie(tier: number, grade = 0): void {
    const s = this.state;
    if (tier > s.handTier) {
      s.pile[s.handTier][s.handGrade]++;
      s.handTier = tier;
      s.handGrade = grade;
      s.shopHeat = 0;
      this.tableCooldown = 0;
    } else {
      s.pile[tier][grade]++;
    }
  }

  /** What a coin of this denomination costs: a Copper coin's price times 3 for every step up (they are worth about 3 times more). Coin stage only. */
  coinPrice(grade: number): number {
    // The first few coins are cheaper and the discount fades out, so the opening is short.
    const ramp = Math.min(this.state.bought[0], BAL.openingCoins) / BAL.openingCoins;
    const opening = BAL.openingPriceShare + (1 - BAL.openingPriceShare) * ramp;
    return Math.max(1, Math.ceil(this.diePrice(0) * 3 ** grade * opening - 1e-9));
  }

  // ---------- themed coins and bills ----------

  /** How many different themed coins are in the Coin case. */
  caseKinds(): number {
    return THEMED_COINS.reduce((n, c) => n + ((this.state.coinCase[c.id] ?? 0) > 0 ? 1 : 0), 0);
  }

  themedPrice(id: string): number {
    const def = THEMED_COINS.find((c) => c.id === id)!;
    return Math.max(1, Math.ceil(def.heads * BAL.themedPricePerHead * BAL.themedPriceGrowth ** (this.state.coinCase[id] ?? 0) * this.discount()));
  }

  /** Two fantasy coins of one kind merge into one of the next kind up. The last kind has nowhere to go. */
  canMergeThemed(id: string): boolean {
    const i = THEMED_COINS.findIndex((c) => c.id === id);
    return i >= 0 && i < THEMED_COINS.length - 1 && (this.state.coinCase[id] ?? 0) >= BAL.gradeMergeNeed;
  }

  mergeThemed(id: string): boolean {
    if (!this.canMergeThemed(id)) return false;
    const next = THEMED_COINS[THEMED_COINS.findIndex((c) => c.id === id) + 1].id;
    this.state.coinCase[id] -= BAL.gradeMergeNeed;
    this.state.coinCase[next] = (this.state.coinCase[next] ?? 0) + 1;
    return true;
  }

  /** Themed coins are sold in the coin stage only, like the plain coins. */
  canBuyThemed(): boolean {
    return this.state.handTier === 0;
  }

  buyThemed(id: string): boolean {
    if (!this.canBuyThemed() || !THEMED_COINS.some((c) => c.id === id) || !this.spend(this.themedPrice(id))) return false;
    this.state.coinCase[id] = (this.state.coinCase[id] ?? 0) + 1;
    return true;
  }

  /** What the Coin case pays per roll on average. */
  expectedThemed(): number {
    let heads = 0;
    for (const c of THEMED_COINS) heads += (this.state.coinCase[c.id] ?? 0) * c.heads;
    return 0.5 * heads * this.globalMult();
  }

  /** The Coin case coins drawn on the table: up to two of each kind you own. */
  visibleCase(): string[] {
    const out: string[] = [];
    for (const c of THEMED_COINS) {
      const n = Math.min(2, this.state.coinCase[c.id] ?? 0);
      for (let i = 0; i < n; i++) out.push(c.id);
    }
    return out;
  }

  /** Flips every themed coin. A coin is a coin: heads pays its value, tails nothing. */
  private flipThemed(): { sum: number; drawn: CaseFlip[] } {
    let sum = 0;
    const drawn: CaseFlip[] = [];
    for (const c of THEMED_COINS) {
      const n = this.state.coinCase[c.id] ?? 0;
      const rolled = Math.min(n, 1000);
      for (let i = 0; i < rolled; i++) {
        const heads = this.rng() < 0.5;
        if (heads) sum += c.heads * this.globalMult();
        if (i < 2) drawn.push({ id: c.id, heads });
      }
      // A huge case is paid at its average instead of coin by coin.
      if (n > rolled) sum += 0.5 * (n - rolled) * c.heads * this.globalMult();
    }
    return { sum, drawn };
  }

  /** Bills grow in price with the size of your hand die, so they stay worth buying all game. */
  private billScale(): number {
    return DICE[this.state.handTier].tierMult;
  }

  billPrice(value: number): number {
    const i = BILLS.indexOf(value as (typeof BILLS)[number]);
    const owned = this.state.bills[String(value)] ?? 0;
    return Math.max(1, Math.ceil(value * BAL.billPricePerDollar * BAL.billBulkDiscount[i] * BAL.billPriceGrowth ** owned * this.billScale() * this.discount()));
  }

  buyBill(value: number): boolean {
    if (!BILLS.includes(value as (typeof BILLS)[number]) || !this.spend(this.billPrice(value))) return false;
    this.state.bills[String(value)] = (this.state.bills[String(value)] ?? 0) + 1;
    return true;
  }

  /** Dollars held in bills. */
  billTotal(): number {
    return BILLS.reduce((n, b) => n + b * (this.state.bills[String(b)] ?? 0), 0);
  }

  /** Interest per second. It grows with your payout upgrades and the size of your hand die. */
  billIncome(): number {
    return this.billTotal() * BAL.billRate * this.billScale() * this.globalMult();
  }

  /** Buys a coin of any denomination for the pile while a coin is your hand die. */
  buyCoin(grade: number): boolean {
    const s = this.state;
    if (s.handTier !== 0 || grade < 0 || grade > topGrade(0) || !this.spend(this.coinPrice(grade))) return false;
    s.bought[0]++;
    // A Gold coin's worth of coins heats the shop by one step.
    s.shopHeat += 3 ** grade / 9;
    s.pile[0][grade]++;
    return true;
  }

  buyDie(tier: number): boolean {
    if (tier === 0) return this.buyCoin(0);
    if (!this.canSeeDie(tier) || !this.spend(this.diePrice(tier))) return false;
    if (tier <= this.state.handTier) {
      this.state.bought[tier]++;
      this.state.shopHeat += 1 / this.shopShare(tier);
    }
    // A bought coin is small change (Copper); dice arrive Rough.
    this.gainDie(tier, 0);
    return true;
  }

  // ---------- merging ----------

  /** The Smith's chance to give one input die back from a merge. */
  refundChance(): number {
    return BAL.smithRefund * this.state.helpers.smith;
  }

  /** How many dice of a type the shop counts as one die of the hand's type (what merging them up would take). */
  shopShare(tier: number): number {
    return shareOf(tier, this.state.handTier, this.refundChance());
  }

  /** The Smith sometimes gives one input die back. */
  private smithRefund(tier: number, grade: number): void {
    if (this.rng() < this.refundChance()) this.state.pile[tier][grade]++;
  }

  canMergeGrade(tier: number, grade: number): boolean {
    return grade < topGrade(tier) && this.state.pile[tier][grade] >= BAL.gradeMergeNeed;
  }

  mergeGrade(tier: number, grade: number): boolean {
    if (!this.canMergeGrade(tier, grade)) return false;
    this.state.pile[tier][grade] -= BAL.gradeMergeNeed;
    this.state.pile[tier][grade + 1]++;
    this.smithRefund(tier, grade);
    return true;
  }

  canMergeUp(tier: number): boolean {
    return tier < DICE.length - 1 && this.state.pile[tier][topGrade(tier)] >= DICE[tier].mergeNeed;
  }

  /** Top-grade dice of one type become one Rough die of the next type. */
  mergeUp(tier: number): boolean {
    if (!this.canMergeUp(tier)) return false;
    this.state.pile[tier][topGrade(tier)] -= DICE[tier].mergeNeed;
    this.smithRefund(tier, topGrade(tier));
    this.gainDie(tier + 1, 0);
    return true;
  }

  /** What merging into the hand die needs: one pile die of the same type and grade, or more at the top grade. */
  handMergeNeed(): { grade: number; count: number; up: boolean } {
    const s = this.state;
    const g = s.handGrade;
    if (g < topGrade(s.handTier)) return { grade: g, count: BAL.gradeMergeNeed - 1, up: false };
    return { grade: g, count: DICE[s.handTier].mergeNeed - 1, up: true };
  }

  canMergeHand(): boolean {
    const s = this.state;
    const need = this.handMergeNeed();
    if (need.up && s.handTier >= DICE.length - 1) return false;
    return s.pile[s.handTier][need.grade] >= need.count;
  }

  /** Merges pile dice into the hand die: it goes up a grade, or up to the next die type. */
  mergeHand(): boolean {
    if (!this.canMergeHand()) return false;
    const s = this.state;
    const need = this.handMergeNeed();
    s.pile[s.handTier][need.grade] -= need.count;
    this.smithRefund(s.handTier, need.grade);
    if (need.up) {
      s.handTier++;
      s.handGrade = 0;
      s.shopHeat = 0;
      this.tableCooldown = 0;
    } else {
      s.handGrade++;
    }
    return true;
  }

  /** Performs every merge that is currently possible, hand die first. Returns how many happened. */
  mergeAll(): number {
    let merges = 0;
    let progress = true;
    while (progress) {
      progress = false;
      while (this.mergeHand()) {
        merges++;
        progress = true;
      }
      for (let tier = 0; tier < DICE.length; tier++) {
        for (let grade = 0; grade < topGrade(tier); grade++) {
          while (this.mergeGrade(tier, grade)) {
            merges++;
            progress = true;
          }
        }
        while (this.mergeUp(tier)) {
          merges++;
          progress = true;
        }
      }
      for (const c of THEMED_COINS) {
        while (this.mergeThemed(c.id)) {
          merges++;
          progress = true;
        }
      }
    }
    return merges;
  }

  // ---------- upgrades, helpers, tokens ----------

  upgradeCost(id: UpgradeId): number {
    const d = UPGRADES.find((u) => u.id === id)!;
    return Math.ceil(d.base * d.growth ** this.state.upgrades[id] * (1 - this.themeBonus('obsidian')));
  }

  buyUpgrade(id: UpgradeId): boolean {
    const d = UPGRADES.find((u) => u.id === id)!;
    if (this.state.upgrades[id] >= d.max || !this.spend(this.upgradeCost(id))) return false;
    this.state.upgrades[id]++;
    return true;
  }

  helperCost(id: HelperId): number {
    const d = HELPERS.find((h) => h.id === id)!;
    return Math.ceil(d.hire * d.growth ** this.state.helpers[id] * (1 - this.themeBonus('obsidian')));
  }

  helperVisible(id: HelperId): boolean {
    const d = HELPERS.find((h) => h.id === id)!;
    const s = this.state;
    if (s.helpers[id] > 0) return true;
    if (id === 'roller') return s.handTier > 0 || s.totalPips >= 50;
    return s.handTier >= d.unlockTier;
  }

  hireHelper(id: HelperId): boolean {
    const d = HELPERS.find((h) => h.id === id)!;
    if (!this.helperVisible(id) || this.state.helpers[id] >= d.max) return false;
    if (!this.spend(this.helperCost(id))) return false;
    this.state.helpers[id]++;
    return true;
  }

  tokenCost(id: TokenUpgradeId): number {
    const d = TOKEN_UPGRADES.find((u) => u.id === id)!;
    return Math.ceil(d.base * d.growth ** this.state.tokenUps[id]);
  }

  buyTokenUpgrade(id: TokenUpgradeId): boolean {
    const d = TOKEN_UPGRADES.find((u) => u.id === id)!;
    const s = this.state;
    const cost = this.tokenCost(id);
    if (s.tokenUps[id] >= d.max || s.tokens < cost) return false;
    s.tokens -= cost;
    s.tokenUps[id]++;
    return true;
  }

  // ---------- prestige ----------

  canRecast(): boolean {
    return this.state.handTier >= BAL.recastTier;
  }

  /** Embers a Recast would give now. */
  embersPreview(): number {
    if (!this.canRecast()) return 0;
    const s = this.state;
    return Math.floor((s.runPips / 1e9) ** 0.4) + 5 * (s.handTier - BAL.recastTier + 1);
  }

  /** Starts a new run from the coin, keeping Embers, perks and settings. */
  recast(): number {
    if (!this.canRecast()) return 0;
    const gained = this.embersPreview();
    const old = this.state;
    const s = newState();
    s.totalPips = old.totalPips;
    s.embers = old.embers + gained;
    s.totalEmbers = old.totalEmbers + gained;
    s.recasts = old.recasts + 1;
    s.perks = { ...old.perks };
    s.coinCase = { ...old.coinCase };
    s.settings = { ...old.settings };
    s.bestCombo = old.bestCombo;
    if (s.perks.friends) s.helpers.roller = 1;
    if (s.perks.start) {
      s.handTier = s.perks.start;
      s.handGrade = 0;
    }
    this.state = s;
    this.tableCooldown = 0;
    return gained;
  }

  // ---------- goals ----------

  /** What one table roll is worth on average right now. */
  rollValue(): number {
    return (this.expectedHand() + this.expectedPile() + this.expectedMystery() + this.expectedThemed()) * this.state.comboAvg;
  }

  upgradeLevels(): number {
    return Object.values(this.state.upgrades).reduce((a, n) => a + n, 0);
  }

  /** Sets up the current goal's numbers as it starts. */
  startGoal(): void {
    const s = this.state;
    const def = goalAt(s.goal);
    s.goalHit = false;
    s.goalFrom = s.runPips;
    s.goalStart = 0;
    s.goalTarget = 1;
    if (def.kind === 'earn') {
      s.goalStart = s.runPips;
      // About half a minute of rolling; the very first goal is a quick one.
      s.goalTarget = s.runPips + (s.goal === 0 ? 10 : tidy(Math.max(10, 30 * this.rollValue())));
    } else if (def.kind === 'pile') {
      s.goalStart = this.pileCount();
      s.goalTarget = s.goalStart + 2;
    } else if (def.kind === 'ups') {
      s.goalStart = this.upgradeLevels();
      s.goalTarget = s.goalStart + 3;
    } else if (def.kind === 'combo') {
      s.goalTarget = Math.round(Math.max(1.05, s.comboAvg * 1.08) * 100) / 100;
    }
  }

  /** The current goal: what to do, how far along you are, and what it pays. */
  goalInfo(fmt: (n: number) => string = String): { text: string; progress: number; done: boolean; pips: number; tokens: number } {
    const s = this.state;
    if (s.goalTarget === 0) this.startGoal();
    const def = goalAt(s.goal);
    const part = (now: number) => Math.max(0, Math.min(1, (now - s.goalStart) / Math.max(1e-9, s.goalTarget - s.goalStart)));
    let text = '';
    let progress = 0;
    let tokens = 0;
    switch (def.kind) {
      case 'earn':
        text = `Earn ${fmt(s.goalTarget - s.goalStart)} Pips`;
        progress = part(s.runPips);
        break;
      case 'pile':
        text = `Have ${s.goalTarget} dice in your pile`;
        progress = part(this.pileCount());
        break;
      case 'ups':
        text = `Buy ${s.goalTarget - s.goalStart} more upgrade levels`;
        progress = part(this.upgradeLevels());
        break;
      case 'combo':
        text = `Roll a combo worth ×${s.goalTarget.toFixed(2)} or more`;
        progress = s.goalHit ? 1 : 0;
        tokens = 5;
        break;
      case 'hand': {
        const have = s.handTier * 10 + s.handGrade;
        const want = def.tier * 10 + def.grade;
        text = def.grade === 0 ? `Get a ${DICE[def.tier].name} in your hand` : `Get a ${dieLabel(def.tier, def.grade)} in your hand`;
        const first = startGrade(def.tier);
        progress = have >= want ? 1 : s.handTier === def.tier ? (s.handGrade - first + 0.5) / (def.grade - first + 1) : 0;
        if (def.grade === 0 && def.tier >= 2) tokens = 5 * def.tier;
        break;
      }
      case 'hire': {
        const h = HELPERS.find((x) => x.id === def.id)!;
        text = `Hire ${h.name} the ${h.role}`;
        progress = s.helpers[def.id] > 0 ? 1 : 0;
        break;
      }
    }
    const done = progress >= 1;
    return { text, progress, done, pips: this.goalPips(), tokens };
  }

  /**
   * A goal's Pips: a fifth of what you earned while you worked on it (offline time left out), at least a few
   * seconds' worth and at most two minutes' worth of what the table makes now, so a reward never outruns the time it took.
   */
  goalPips(): number {
    const s = this.state;
    if (s.handTier === 0) return 0; // no goal bonuses in the coin stage
    const perSecond = this.rollValue() / this.rollTime();
    const share = BAL.goalShare * Math.max(0, s.runPips - s.goalFrom);
    const pips = Math.min(BAL.goalMaxSeconds * perSecond, Math.max(BAL.goalMinSeconds * perSecond, share));
    return Math.max(3, roundTo2(pips));
  }

  /** Collects the reward for a finished goal and starts the next one. */
  claimGoal(): { pips: number; tokens: number } | null {
    const info = this.goalInfo();
    if (!info.done) return null;
    const s = this.state;
    this.earn(info.pips);
    s.tokens += info.tokens;
    s.goal++;
    this.startGoal();
    return { pips: info.pips, tokens: info.tokens };
  }

  perkCost(id: PerkId): number {
    const d = PERKS.find((p) => p.id === id)!;
    return Math.ceil(d.base * d.growth ** this.state.perks[id]);
  }

  buyPerk(id: PerkId): boolean {
    const d = PERKS.find((p) => p.id === id)!;
    const s = this.state;
    const cost = this.perkCost(id);
    if (s.perks[id] >= d.max || s.embers < cost) return false;
    s.embers -= cost;
    s.perks[id]++;
    return true;
  }
}

/** Rounds to two significant figures, so a reward reads as a tidy number. */
function roundTo2(n: number): number {
  if (n <= 0) return 0;
  const p = 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.round(n / p) * p;
}
