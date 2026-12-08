import { BAL, DICE, GRADES, averageFace, gradeMult } from './data';
import type { NumberFormat } from './format';

export interface GameState {
  version: number;
  pips: number;
  totalPips: number;
  /** Tier of the die in your hand. Tiers below it sit on the shelf. */
  handTier: number;
  /** pile[tier][grade] = how many dice of that type and grade are in the pile. */
  pile: number[][];
  /** How many dice of each type were bought directly (drives the price). */
  bought: number[];
  /** Whether the shelf helper for each retired tier is hired. */
  shelfHelpers: boolean[];
  tableRoller: boolean;
  speedLvl: number[];
  multLvl: number;
  rolls: number;
  lastSeen: number;
  settings: { numberFormat: NumberFormat; muted: boolean; physics: boolean };
}

export interface DieResult {
  tier: number;
  grade: number;
  face: number;
  payout: number;
}

export interface RollEvent {
  source: 'table' | 'shelf';
  manual: boolean;
  /** For shelf rolls, the tier that rolled. */
  shelfTier?: number;
  /** Hand die result (table rolls only). */
  hand?: DieResult;
  /** Per-die results in pile order, limited to the dice that are drawn. */
  pile: DieResult[];
  total: number;
}

export interface OfflineReport {
  seconds: number;
  capped: boolean;
  earned: number;
}

export type Rng = () => number;

export function newState(now = Date.now()): GameState {
  return {
    version: 1,
    pips: 0,
    totalPips: 0,
    handTier: 0,
    pile: DICE.map(() => GRADES.map(() => 0)),
    bought: DICE.map(() => 0),
    shelfHelpers: DICE.map(() => false),
    tableRoller: false,
    speedLvl: DICE.map(() => 0),
    multLvl: 0,
    rolls: 0,
    lastSeen: now,
    settings: { numberFormat: 'suffix', muted: false, physics: false },
  };
}

export class Game {
  state: GameState;
  onRoll: (e: RollEvent) => void = () => {};
  private rng: Rng;
  /** Seconds until the table can roll again. */
  tableCooldown = 0;
  private shelfTimers: number[] = DICE.map(() => 0);

  constructor(state: GameState = newState(), rng: Rng = Math.random) {
    this.state = state;
    this.rng = rng;
  }

  // ---------- derived values ----------

  globalMult(): number {
    return 1 + this.state.multLvl * BAL.multStep;
  }

  rollTime(tier: number): number {
    return DICE[tier].rollTime * BAL.speedStep ** this.state.speedLvl[tier];
  }

  /** Expected payout of one die per roll, without the manual bonus. Grade -1 is the hand or shelf die. */
  expectedDie(tier: number, grade: number): number {
    return averageFace(tier) * DICE[tier].tierMult * gradeMult(tier, grade) * this.globalMult();
  }

  pileCount(): number {
    return this.state.pile.reduce((a, g) => a + g.reduce((x, y) => x + y, 0), 0);
  }

  expectedPile(): number {
    let ev = 0;
    this.state.pile.forEach((grades, tier) =>
      grades.forEach((count, grade) => {
        ev += count * this.expectedDie(tier, grade);
      }),
    );
    return ev;
  }

  /** Expected Pips per second from helpers only (used for the HUD and offline progress). */
  incomePerSecond(): number {
    const s = this.state;
    let perSec = 0;
    if (s.tableRoller) {
      perSec += (this.expectedDie(s.handTier, -1) + this.expectedPile()) / this.rollTime(s.handTier);
    }
    for (let t = 0; t < s.handTier; t++) {
      if (s.shelfHelpers[t]) perSec += this.expectedDie(t, -1) / this.rollTime(t);
    }
    return perSec;
  }

  // ---------- rolling ----------

  private rollDie(tier: number, grade: number, bonus = 1): DieResult {
    const faces = DICE[tier].faces;
    const face = faces[Math.floor(this.rng() * faces.length)];
    const payout = face * DICE[tier].tierMult * gradeMult(tier, grade) * this.globalMult() * bonus;
    return { tier, grade, face, payout };
  }

  private earn(amount: number): void {
    this.state.pips += amount;
    this.state.totalPips += amount;
  }

  /** Rolls the hand die and the whole pile. Returns null while the table is still rolling. */
  rollTable(manual: boolean): RollEvent | null {
    if (this.tableCooldown > 0) return null;
    const s = this.state;
    const hand = this.rollDie(s.handTier, -1, manual ? BAL.manualBonus : 1);
    let total = hand.payout;
    const pile: DieResult[] = [];
    const simulate = this.pileCount() <= BAL.maxSimulatedDice;
    // Highest dice first, so the drawn dice are the most valuable ones.
    for (let tier = DICE.length - 1; tier >= 0; tier--) {
      for (let grade = GRADES.length - 1; grade >= 0; grade--) {
        const count = s.pile[tier][grade];
        for (let i = 0; i < count; i++) {
          if (simulate || pile.length < BAL.maxVisiblePileDice) {
            const r = this.rollDie(tier, grade);
            total += r.payout;
            if (pile.length < BAL.maxVisiblePileDice) pile.push(r);
          } else {
            total += (count - i) * this.expectedDie(tier, grade);
            break;
          }
        }
      }
    }
    this.earn(total);
    s.rolls++;
    this.tableCooldown = this.rollTime(s.handTier);
    const event: RollEvent = { source: 'table', manual, hand, pile, total };
    this.onRoll(event);
    return event;
  }

  private rollShelf(tier: number): void {
    const r = this.rollDie(tier, -1);
    this.earn(r.payout);
    this.onRoll({ source: 'shelf', manual: false, shelfTier: tier, pile: [r], total: r.payout });
  }

  /** Advances the game by dt seconds of live play. */
  tick(dt: number): void {
    const s = this.state;
    this.tableCooldown = Math.max(0, this.tableCooldown - dt);
    if (s.tableRoller && this.tableCooldown <= 0) this.rollTable(false);
    for (let t = 0; t < s.handTier; t++) {
      if (!s.shelfHelpers[t]) continue;
      this.shelfTimers[t] -= dt;
      if (this.shelfTimers[t] <= 0) {
        this.rollShelf(t);
        this.shelfTimers[t] = this.rollTime(t);
      }
    }
    s.lastSeen = Date.now();
  }

  /** Grants capped offline earnings for the time since the game was last seen. */
  applyOffline(now = Date.now()): OfflineReport | null {
    const elapsed = (now - this.state.lastSeen) / 1000;
    this.state.lastSeen = now;
    if (elapsed < BAL.offlineMinSeconds) return null;
    const cap = BAL.offlineCapHours * 3600;
    const seconds = Math.min(elapsed, cap);
    const earned = this.incomePerSecond() * seconds;
    if (earned <= 0) return null;
    this.earn(earned);
    return { seconds, capped: elapsed > cap, earned };
  }

  // ---------- buying ----------

  diePrice(tier: number): number {
    // Stepping up to a new hand die has a fixed price; extra dice for the pile get pricier each time.
    if (tier > this.state.handTier) return DICE[tier].handPrice;
    return Math.ceil(DICE[tier].basePrice * (DICE[tier].priceGrowth ?? BAL.priceGrowth) ** this.state.bought[tier]);
  }

  /** You can buy any type you already hold, plus the next one up. */
  canSeeDie(tier: number): boolean {
    return tier <= this.state.handTier + 1 && tier < DICE.length;
  }

  private spend(cost: number): boolean {
    if (this.state.pips < cost) return false;
    this.state.pips -= cost;
    return true;
  }

  /** The first die of a new type goes into your hand; the old hand die retires to the shelf. */
  private gainDie(tier: number): void {
    if (tier > this.state.handTier) {
      this.state.handTier = tier;
      this.tableCooldown = 0;
    } else {
      this.state.pile[tier][0]++;
    }
  }

  buyDie(tier: number): boolean {
    if (!this.canSeeDie(tier) || !this.spend(this.diePrice(tier))) return false;
    if (tier <= this.state.handTier) this.state.bought[tier]++;
    this.gainDie(tier);
    return true;
  }

  // ---------- merging ----------

  canMergeGrade(tier: number, grade: number): boolean {
    return grade < GRADES.length - 1 && this.state.pile[tier][grade] >= BAL.gradeMergeNeed;
  }

  mergeGrade(tier: number, grade: number): boolean {
    if (!this.canMergeGrade(tier, grade)) return false;
    this.state.pile[tier][grade] -= BAL.gradeMergeNeed;
    this.state.pile[tier][grade + 1]++;
    return true;
  }

  canMergeUp(tier: number): boolean {
    return tier < DICE.length - 1 && this.state.pile[tier][GRADES.length - 1] >= DICE[tier].mergeNeed;
  }

  /** Flawless dice of one type become one Rough die of the next type. */
  mergeUp(tier: number): boolean {
    if (!this.canMergeUp(tier)) return false;
    this.state.pile[tier][GRADES.length - 1] -= DICE[tier].mergeNeed;
    this.gainDie(tier + 1);
    return true;
  }

  /** Performs every merge that is currently possible. Returns how many merges happened. */
  mergeAll(): number {
    let merges = 0;
    let progress = true;
    while (progress) {
      progress = false;
      for (let tier = 0; tier < DICE.length; tier++) {
        for (let grade = 0; grade < GRADES.length - 1; grade++) {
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
    }
    return merges;
  }

  // ---------- upgrades and helpers ----------

  speedCost(tier: number): number {
    return Math.ceil(BAL.speedBaseCost[tier] * BAL.speedCostGrowth ** this.state.speedLvl[tier]);
  }

  buySpeed(tier: number): boolean {
    if (tier > this.state.handTier || this.state.speedLvl[tier] >= BAL.speedMaxLevel) return false;
    if (!this.spend(this.speedCost(tier))) return false;
    this.state.speedLvl[tier]++;
    return true;
  }

  multCost(): number {
    return Math.ceil(BAL.multBaseCost * BAL.multCostGrowth ** this.state.multLvl);
  }

  buyMult(): boolean {
    if (!this.spend(this.multCost())) return false;
    this.state.multLvl++;
    return true;
  }

  hireShelfHelper(tier: number): boolean {
    const s = this.state;
    if (tier >= s.handTier || s.shelfHelpers[tier]) return false;
    if (!this.spend(BAL.shelfHelperCost[tier])) return false;
    s.shelfHelpers[tier] = true;
    return true;
  }

  hireTableRoller(): boolean {
    if (this.state.tableRoller || !this.spend(BAL.tableRollerCost)) return false;
    this.state.tableRoller = true;
    return true;
  }
}
