// The run: Antes of Small, Big and Boss tables, the bag, the hand, the row, throws and the shop.
// Pure logic with a seeded random source. The 3D table and the HTML read this and call its actions.

import {
  BOSSES, CHARMS, COINS, DEEDS, LADDER, POUCHES, RELICS, RULES, STARTS,
  bossDef, charmDef, relicDef,
  type BossId, type Charm, type DeedId, type Item, type PouchId, type RelicId, type StartId,
} from './data';
import { resolveRow, rowOdds, throwRow, type Landing, type Marks, type Odds, type RowCtx, type RowSpec, type ThrowResult } from './row';
import { makeRng, pick, randInt, shuffle, weighted, type Rng } from './rng';
import type { ThemeId } from '../core/bags';

export type Phase = 'blind' | 'table' | 'cashout' | 'shop' | 'pouch' | 'lost' | 'won';

export type Offer = { kind: 'relic'; id: RelicId } | { kind: 'item'; item: Item } | { kind: 'charm'; charm: Charm };
export interface StallSlot {
  offer: Offer;
  price: number;
  sold: boolean;
}

export interface Cashout {
  reward: number;
  throwsLeft: number;
  interest: number;
  bonus: number;
  total: number;
}

export interface Call {
  stake: number;
  /** The longest chain must be at least this long: 3, 4 or 5. */
  need: number;
}

export interface CallResult extends Call {
  won: boolean;
  /** Money back on top of what was already paid (0 on a loss, unless the Two-Dollar Bill saves it). */
  paid: number;
  saved?: boolean;
}

export interface ThrowOutcome {
  result: ThrowResult;
  call: CallResult | null;
  /** Uids of the dice in each slot and the coins on each gap, as they were thrown. */
  slots: (number | null)[];
  gaps: number[][];
  /** Pieces drawn into the hand after the throw. */
  drawn: number[];
  /** Credit a Bust knocked off the table. */
  lost: number;
}

export interface RunState {
  version: 2;
  seed: number;
  rng: number;
  start: StartId;
  /** Relics and starting bags the player has unlocked (the shop only offers these). */
  unlocked: string[];
  ante: number;
  /** 0 Small, 1 Big, 2 Boss. */
  round: number;
  boss: BossId;
  bossesSeen: BossId[];
  phase: Phase;
  endless: boolean;
  money: number;
  bag: Item[];
  /** Uids still to draw this table, top last. Not reshuffled until the next table. */
  draw: number[];
  hand: number[];
  /** Uids thrown this table. */
  spent: number[];
  /** Uid of the die in each slot. */
  row: (number | null)[];
  /** Uids of the coins on each gap. */
  gaps: number[][];
  marks: Marks;
  throwsLeft: number;
  roundScore: number;
  target: number;
  call: Call | null;
  /** A Call was already made this table. */
  callMade: boolean;
  /** Money staked on Calls this Ante. */
  callStaked: number;
  twobillUsed: boolean;
  /** The last throw, for the table to show. */
  last: ThrowOutcome | null;
  relics: RelicId[];
  charms: Charm[];
  /** Extra Mult for chains of each length (Ledger pages). */
  chainLevels: Record<number, number>;
  deeds: DeedId[];
  /** The deed on offer this Ante (bought or not). */
  deedOffer: DeedId | null;
  deedBought: boolean;
  stall: StallSlot[];
  pouches: { id: PouchId; sold: boolean }[];
  rerolls: number;
  pouch: { id: PouchId; choices: Offer[] } | null;
  cashout: Cashout | null;
  nextUid: number;
  stats: { throws: number; best: number; busts: number; longest: number; calls: number; callsWon: number };
  /** Embers were already paid out for this run. */
  rewarded: boolean;
}

export function newRun(seed = Math.floor(Math.random() * 2 ** 31), start: StartId = 'plain', unlocked: string[] = []): RunState {
  const def = STARTS.find((s) => s.id === start) ?? STARTS[0];
  const s: RunState = {
    version: 2, seed, rng: seed >>> 0, start: def.id, unlocked: [...unlocked],
    ante: 1, round: 0, boss: 'gap', bossesSeen: [], phase: 'blind', endless: false,
    money: RULES.startMoney + (def.money ?? 0),
    bag: [], draw: [], hand: [], spent: [], row: [], gaps: [], marks: {},
    throwsLeft: 0, roundScore: 0, target: 0, call: null, callMade: false, callStaked: 0, twobillUsed: false, last: null,
    relics: [...(def.relics ?? [])], charms: [], chainLevels: {}, deeds: [...(def.deeds ?? [])],
    deedOffer: null, deedBought: false, stall: [], pouches: [], rerolls: 0, pouch: null, cashout: null,
    nextUid: 1, stats: { throws: 0, best: 0, busts: 0, longest: 0, calls: 0, callsWon: 0 }, rewarded: false,
  };
  for (const [id, n] of def.dice) for (let i = 0; i < n; i++) s.bag.push({ uid: s.nextUid++, kind: 'die', size: LADDER.indexOf(id) });
  for (const [denom, n] of def.coins) for (let i = 0; i < n; i++) s.bag.push({ uid: s.nextUid++, kind: 'coin', size: denom });
  const run = new Run(s);
  run.state.boss = run.rollBoss();
  run.state.target = run.targetFor(run.state.round);
  return s;
}

export class Run {
  private rng: Rng;
  constructor(public state: RunState) {
    this.rng = makeRng(0);
    this.rng.state = state.rng;
  }

  private sync(): void {
    this.state.rng = this.rng.state;
  }

  has(id: RelicId): boolean {
    return this.state.relics.includes(id);
  }

  hasDeed(id: DeedId): boolean {
    return this.state.deeds.includes(id);
  }

  private deedCount(id: DeedId): number {
    return this.state.deeds.filter((d) => d === id).length;
  }

  isBoss(): boolean {
    return this.state.round === 2;
  }

  /** The boss rule in force right now (only at the boss table). */
  bossRule(): BossId | null {
    return this.isBoss() ? this.state.boss : null;
  }

  // ---------- sizes and targets ----------

  rowSlots(): number {
    return RULES.rowSlots + this.deedCount('row');
  }

  /** Slot index that is a hole (the Gap boss), or -1. */
  hole(): number {
    return this.bossRule() === 'gap' ? Math.floor(this.rowSlots() / 2) : -1;
  }

  handSize(): number {
    return RULES.hand + (this.has('cup') ? 1 : 0) + this.deedCount('pockets');
  }

  throwsPerTable(): number {
    return RULES.throws + this.deedCount('throw');
  }

  relicSlots(): number {
    return RULES.relicSlots + this.deedCount('chair');
  }

  charmSlots(): number {
    return RULES.charmSlots;
  }

  /** Coins stop counting toward pieces, and stack, with the Coin sack. */
  sack(): boolean {
    return this.hasDeed('sack');
  }

  stackCap(): number {
    return this.sack() ? RULES.stackCap : 1;
  }

  anteBase(ante = this.state.ante): number {
    const t = RULES.targets;
    if (ante <= t.length) return t[ante - 1];
    return Math.round(t[t.length - 1] * RULES.endlessGrowth ** (ante - t.length));
  }

  targetFor(round: number): number {
    const base = this.anteBase();
    if (round === 0) return base;
    if (round === 1) return Math.round(base * RULES.bigMult);
    return Math.round(base * bossDef(this.state.boss).target);
  }

  rollBoss(): BossId {
    const s = this.state;
    // The Hoard and the Miser wait until the second Ante.
    const fits = (id: BossId) => !((id === 'hoard' || id === 'miser') && s.ante < 2);
    let pool = BOSSES.map((b) => b.id).filter((id) => !s.bossesSeen.includes(id) && fits(id));
    if (pool.length === 0) {
      s.bossesSeen = [];
      pool = BOSSES.map((b) => b.id).filter(fits);
    }
    const id = pick(this.rng, pool);
    s.bossesSeen.push(id);
    this.sync();
    return id;
  }

  // ---------- the table ----------

  item(uid: number): Item | undefined {
    return this.state.bag.find((i) => i.uid === uid);
  }

  /** Starts the table shown on the blind screen. */
  playRound(): boolean {
    const s = this.state;
    if (s.phase !== 'blind') return false;
    s.phase = 'table';
    s.target = this.targetFor(s.round);
    s.roundScore = 0;
    s.throwsLeft = this.throwsPerTable();
    s.spent = [];
    s.hand = [];
    s.row = new Array(this.rowSlots()).fill(null);
    s.gaps = Array.from({ length: this.rowSlots() - 1 }, () => []);
    s.call = null;
    s.callMade = false;
    s.last = null;
    s.draw = shuffle(this.rng, s.bag.map((i) => i.uid));
    s.marks = this.rollMarks();
    this.refill();
    if (!this.ensureDie()) s.phase = 'lost';
    this.sync();
    return true;
  }

  private rollMarks(): Marks {
    const slots = this.rowSlots();
    const hole = this.hole();
    const m: Marks = {};
    const c = RULES.markChance;
    if (this.rng.next() < c.gold) {
      const opts = Array.from({ length: slots }, (_, i) => i).filter((i) => i !== hole);
      m.gold = pick(this.rng, opts);
    }
    const gaps = Array.from({ length: slots - 1 }, (_, i) => i).filter((g) => g !== hole && g + 1 !== hole);
    if (this.rng.next() < c.lantern && gaps.length) m.lantern = pick(this.rng, gaps);
    const rest = gaps.filter((g) => g !== m.lantern);
    if (this.rng.next() < c.thorn && rest.length) m.thorn = pick(this.rng, rest);
    return m;
  }

  /** Draws into the hand until it is full or the bag is empty for this table. */
  private refill(): number[] {
    const s = this.state;
    const drawn: number[] = [];
    while (this.piecesHeld() < this.handSize() && s.draw.length) {
      const uid = s.draw.pop()!;
      if (!this.item(uid)) continue;
      s.hand.push(uid);
      drawn.push(uid);
    }
    return drawn;
  }

  /**
   * A hand of only coins can never throw. If the hand holds no die but the bag still does,
   * coins go back under the bag until a die comes up. Returns false if no die is left at this table.
   */
  private ensureDie(): boolean {
    const s = this.state;
    const isDie = (u: number) => this.item(u)?.kind === 'die';
    if (s.hand.some(isDie)) return true;
    const k = s.draw.findIndex(isDie);
    if (k < 0) return false;
    const uid = s.draw.splice(k, 1)[0];
    if (s.hand.length >= this.handSize()) s.draw.unshift(s.hand.shift()!);
    s.hand.push(uid);
    return true;
  }

  /** Pieces in the hand plus pieces placed on the row (placed pieces still come out of the hand). */
  piecesHeld(): number {
    const s = this.state;
    return s.hand.length + s.row.filter((x) => x !== null).length + s.gaps.reduce((a, g) => a + g.length, 0);
  }

  diceOnRow(): number {
    return this.state.row.filter((x) => x !== null).length;
  }

  coinsOnRow(): number {
    return this.state.gaps.reduce((a, g) => a + g.length, 0);
  }

  /** Pieces that count toward the limit for one throw. */
  piecesUsed(): number {
    return this.diceOnRow() + (this.sack() ? 0 : this.coinsOnRow());
  }

  piecesLimit(): number {
    return RULES.pieces;
  }

  /** Can this gap take a coin: both slots filled, room in the stack. */
  gapOpen(g: number): boolean {
    const s = this.state;
    return g >= 0 && g < s.gaps.length && s.row[g] !== null && s.row[g + 1] !== null && s.gaps[g].length < this.stackCap();
  }

  /**
   * Puts a piece from the hand on the row. A die goes to the given slot or the first free one;
   * a coin goes to the given gap or the open gap least likely to link on its own.
   */
  place(uid: number, at?: number): boolean {
    const s = this.state;
    const it = this.item(uid);
    if (s.phase !== 'table' || !it || !s.hand.includes(uid)) return false;
    if (it.kind === 'die') {
      if (this.diceOnRow() >= this.piecesLimit() || this.piecesUsed() >= this.piecesLimit()) return false;
      const slot = at ?? s.row.findIndex((x, i) => x === null && i !== this.hole());
      if (slot < 0 || slot >= s.row.length || slot === this.hole() || s.row[slot] !== null) return false;
      s.row[slot] = uid;
    } else {
      if (!this.sack() && this.piecesUsed() >= this.piecesLimit()) return false;
      const g = at ?? this.bestGapForCoin();
      if (g < 0 || !this.gapOpen(g)) return false;
      s.gaps[g].push(uid);
    }
    s.hand = s.hand.filter((x) => x !== uid);
    return true;
  }

  /** The open gap where a coin helps most: fewest coins, then the least likely to link by itself. */
  bestGapForCoin(): number {
    const s = this.state;
    let best = -1;
    let bestScore = Infinity;
    for (let g = 0; g < s.gaps.length; g++) {
      if (!this.gapOpen(g) || s.marks.lantern === g || s.marks.thorn === g) continue;
      const a = this.item(s.row[g]!)!;
      const b = this.item(s.row[g + 1]!)!;
      const score = s.gaps[g].length * 10 - Math.abs(a.size - b.size) - (a.size + b.size) / 10;
      if (score < bestScore) {
        bestScore = score;
        best = g;
      }
    }
    if (best < 0) best = s.gaps.findIndex((_, g) => this.gapOpen(g));
    return best;
  }

  /** Takes a piece off the row back into the hand. Coins left without two neighbors come back too. */
  unplace(uid: number): boolean {
    const s = this.state;
    if (s.phase !== 'table') return false;
    const slot = s.row.indexOf(uid);
    if (slot >= 0) {
      s.row[slot] = null;
      s.hand.push(uid);
      for (const g of [slot - 1, slot]) {
        if (g >= 0 && g < s.gaps.length && s.gaps[g].length) {
          s.hand.push(...s.gaps[g]);
          s.gaps[g] = [];
        }
      }
      return true;
    }
    const g = s.gaps.findIndex((x) => x.includes(uid));
    if (g < 0) return false;
    s.gaps[g] = s.gaps[g].filter((x) => x !== uid);
    s.hand.push(uid);
    return true;
  }

  /** Swaps the dice in two slots (coins stay on their gaps). */
  moveDie(from: number, to: number): boolean {
    const s = this.state;
    if (s.phase !== 'table' || from === to || to === this.hole() || from < 0 || to < 0 || from >= s.row.length || to >= s.row.length) return false;
    if (s.row[from] === null) return false;
    [s.row[from], s.row[to]] = [s.row[to], s.row[from]];
    // Coins need both neighbors.
    s.gaps.forEach((g, i) => {
      if (g.length && (s.row[i] === null || s.row[i + 1] === null)) {
        s.hand.push(...g);
        s.gaps[i] = [];
      }
    });
    return true;
  }

  /** Swaps a die from the hand into an occupied slot; the die that was there goes back to the hand. Coins stay put. */
  swapInDie(uid: number, slot: number): boolean {
    const s = this.state;
    const it = this.item(uid);
    if (s.phase !== 'table' || !it || it.kind !== 'die' || !s.hand.includes(uid)) return false;
    if (slot < 0 || slot >= s.row.length || slot === this.hole() || s.row[slot] === null) return false;
    s.hand = s.hand.filter((x) => x !== uid);
    s.hand.push(s.row[slot]!);
    s.row[slot] = uid;
    return true;
  }

  /** Moves a coin that is already on the row to another gap. */
  moveCoin(uid: number, to: number): boolean {
    const s = this.state;
    if (s.phase !== 'table') return false;
    const from = s.gaps.findIndex((x) => x.includes(uid));
    if (from < 0 || from === to || !this.gapOpen(to)) return false;
    s.gaps[from] = s.gaps[from].filter((x) => x !== uid);
    s.gaps[to].push(uid);
    return true;
  }

  /** Clears the row back into the hand. */
  clearRow(): void {
    const s = this.state;
    if (s.phase !== 'table') return;
    for (const g of s.gaps) s.hand.push(...g);
    for (const d of s.row) if (d !== null) s.hand.push(d);
    s.row = s.row.map(() => null);
    s.gaps = s.gaps.map(() => []);
  }

  spec(): RowSpec {
    const s = this.state;
    return {
      slots: s.row.map((u) => (u === null ? null : this.item(u) ?? null)),
      gaps: s.gaps.map((g) => g.map((u) => this.item(u)!).filter(Boolean)),
    };
  }

  ctx(): RowCtx {
    const s = this.state;
    return { relics: s.relics, boss: this.bossRule(), marks: s.marks, money: s.money, chainLevels: s.chainLevels, hole: this.hole() };
  }

  /** Credit still needed to clear the table. */
  need(): number {
    return Math.max(0, this.state.target - this.state.roundScore);
  }

  /** Odds for the row as it stands. Uses its own random source, so it never changes what the throw will do. */
  odds(n = 300, seed = 12345): Odds {
    return rowOdds(this.spec(), this.ctx(), makeRng(seed), n, this.need());
  }

  /** Can the row be thrown right now. */
  canThrow(): boolean {
    const s = this.state;
    return s.phase === 'table' && s.throwsLeft > 0 && this.diceOnRow() > 0 && this.piecesUsed() <= this.piecesLimit();
  }

  // ---------- Calls ----------

  /** Most you can stake on a Call right now. */
  callRoom(): number {
    const s = this.state;
    return Math.max(0, Math.min(s.money, RULES.callLimit - s.callStaked));
  }

  callPays(need: number): number {
    return (RULES.callPays[need] ?? 0) + (this.has('marlo') ? 1 : 0);
  }

  /** Bets on the next throw's longest chain. The stake is paid now. */
  makeCall(stake: number, need: number): boolean {
    const s = this.state;
    if (s.phase !== 'table' || s.callMade || s.call || !RULES.callPays[need] || !Number.isInteger(stake) || stake < 1 || stake > this.callRoom()) return false;
    s.money -= stake;
    s.callStaked += stake;
    s.call = { stake, need };
    return true;
  }

  /** Takes back a Call before the throw. */
  cancelCall(): boolean {
    const s = this.state;
    if (s.phase !== 'table' || !s.call) return false;
    s.money += s.call.stake;
    s.callStaked -= s.call.stake;
    s.call = null;
    return true;
  }

  // ---------- the throw ----------

  /** Throws the row: fate decides. Tests can pass the landing to skip the dice. */
  throwRow(forced?: Landing): ThrowOutcome | null {
    const s = this.state;
    if (!this.canThrow()) return null;
    const spec = this.spec();
    const ctx = this.ctx();
    const result = resolveRow(spec, forced ?? throwRow(spec, ctx, this.rng), ctx);
    s.throwsLeft--;
    const lost = result.bust ? Math.floor(s.roundScore * RULES.bustLoss) : 0;
    s.roundScore += result.total - lost;
    s.money += result.cash;
    s.stats.throws++;
    if (result.bust) s.stats.busts++;
    s.stats.best = Math.max(s.stats.best, result.total);
    s.stats.longest = Math.max(s.stats.longest, result.longest);

    let call: CallResult | null = null;
    if (s.call) {
      const won = result.longest >= s.call.need;
      s.stats.calls++;
      if (won) {
        s.stats.callsWon++;
        const paid = s.call.stake * (1 + this.callPays(s.call.need));
        s.money += paid;
        call = { ...s.call, won, paid };
      } else if (this.has('twobill') && !s.twobillUsed) {
        s.twobillUsed = true;
        s.money += s.call.stake;
        call = { ...s.call, won, paid: s.call.stake, saved: true };
      } else call = { ...s.call, won, paid: 0 };
      s.call = null;
      s.callMade = true;
    }

    const slots = [...s.row];
    const gaps = s.gaps.map((g) => [...g]);
    for (const d of slots) if (d !== null) s.spent.push(d);
    for (const g of gaps) s.spent.push(...g);
    s.row = s.row.map(() => null);
    s.gaps = s.gaps.map(() => []);

    let drawn: number[] = [];
    if (s.roundScore >= s.target) this.winRound();
    else {
      drawn = this.refill();
      if (s.throwsLeft <= 0 || !this.ensureDie()) s.phase = 'lost';
    }
    const out: ThrowOutcome = { result, call, slots, gaps, drawn, lost };
    s.last = out;
    this.sync();
    return out;
  }

  interest(money = this.state.money): number {
    const cap = this.has('marlo') ? RULES.marloInterestCap : RULES.interestCap;
    return Math.min(cap, Math.floor(money / RULES.interestStep));
  }

  private winRound(): void {
    const s = this.state;
    const reward = RULES.reward[s.round];
    const left = s.throwsLeft * RULES.perThrowLeft;
    const interest = this.interest();
    const bonus = this.bossRule() === 'hoard' ? RULES.hoardBonus : 0;
    s.cashout = { reward, throwsLeft: left, interest, bonus, total: reward + left + interest + bonus };
    s.phase = 'cashout';
  }

  /** Antes fully cleared this run. */
  antesCleared(): number {
    const s = this.state;
    if (s.phase === 'won') return s.ante;
    return s.ante - 1;
  }

  /** Takes the table's pay and opens the shop (or ends the run on the last boss). */
  collect(): boolean {
    const s = this.state;
    if (s.phase !== 'cashout' || !s.cashout) return false;
    s.money += s.cashout.total;
    s.cashout = null;
    s.hand = [];
    s.draw = [];
    s.spent = [];
    s.last = null;
    if (s.round === 2 && s.ante === RULES.antes && !s.endless) {
      s.phase = 'won';
      return true;
    }
    this.openShop();
    return true;
  }

  /** After a win: keep going into endless Antes. */
  continueEndless(): boolean {
    const s = this.state;
    if (s.phase !== 'won') return false;
    s.endless = true;
    this.openShop();
    return true;
  }

  // ---------- the shop ----------

  private price(base: number): number {
    return Math.max(1, Math.round(base * (this.hasDeed('haggle') ? RULES.hagglePrice : 1)));
  }

  offerPrice(o: Offer): number {
    if (o.kind === 'relic') return this.price(relicDef(o.id).price);
    if (o.kind === 'charm') return this.price(charmDef(o.charm.id).price);
    const it = o.item;
    if (it.kind === 'coin') return this.price(it.token ? RULES.tokenCoinPrice : RULES.coinPrice[it.size]);
    return this.price(it.theme ? RULES.themedDiePrice + RULES.diePrice[it.size] - RULES.diePrice[1] : RULES.diePrice[it.size]);
  }

  relicPool(): RelicId[] {
    const s = this.state;
    return RELICS.filter((r) => (r.unlock === 0 || s.unlocked.includes(r.id)) && !s.relics.includes(r.id)).map((r) => r.id);
  }

  private randomItem(themedChance = 0.12): Item {
    const s = this.state;
    const top = RULES.shopTopSize[Math.min(s.ante, RULES.shopTopSize.length) - 1];
    const r = this.rng.next();
    if (r < 0.35) {
      if (this.rng.next() < 0.15) return { uid: 0, kind: 'coin', size: 2, token: true };
      const coinTop = Math.min(COINS.length - 1, 1 + Math.floor(s.ante / 2));
      return { uid: 0, kind: 'coin', size: randInt(this.rng, coinTop + 1) };
    }
    if (r < 0.35 + themedChance) {
      const theme = pick<ThemeId>(this.rng, ['moss', 'cheese', 'star']);
      return { uid: 0, kind: 'die', size: 1 + randInt(this.rng, 2), theme };
    }
    // Bigger dice are rarer.
    const size = Math.min(top, Math.floor(this.rng.next() ** 1.3 * (top + 1)));
    return { uid: 0, kind: 'die', size };
  }

  private randomCharm(): Charm {
    const id = this.rng.next() < RULES.ledgerChance ? 'ledger' : pick(this.rng, CHARMS.filter((c) => c.id !== 'ledger')).id;
    return id === 'ledger' ? { id, len: 1 + randInt(this.rng, 5) } : { id };
  }

  private randomOffer(taken: RelicId[]): Offer {
    const kind = weighted(this.rng, RULES.stallWeights);
    if (kind === 'relic') {
      const pool = this.relicPool().filter((r) => !taken.includes(r));
      if (pool.length) return { kind: 'relic', id: pick(this.rng, pool) };
    }
    if (kind === 'charm') return { kind: 'charm', charm: this.randomCharm() };
    return { kind: 'item', item: this.randomItem() };
  }

  private fillStall(): void {
    const taken: RelicId[] = [];
    this.state.stall = Array.from({ length: RULES.stallSlots }, () => {
      const offer = this.randomOffer(taken);
      if (offer.kind === 'relic') taken.push(offer.id);
      return { offer, price: this.offerPrice(offer), sold: false };
    });
    this.sync();
  }

  private openShop(): void {
    const s = this.state;
    s.phase = 'shop';
    s.rerolls = 0;
    if (!s.deedOffer) {
      const pool = DEEDS.filter((d) => d.repeat || !s.deeds.includes(d.id)).map((d) => d.id);
      s.deedOffer = pick(this.rng, pool);
      s.deedBought = false;
    }
    this.fillStall();
    const ids = Object.keys(POUCHES) as PouchId[];
    s.pouches = Array.from({ length: RULES.pouchSlots }, () => ({ id: pick(this.rng, ids), sold: false }));
    this.sync();
  }

  rerollCost(): number {
    return this.price(RULES.rerollBase + this.state.rerolls);
  }

  reroll(): boolean {
    const s = this.state;
    const cost = this.rerollCost();
    if (s.phase !== 'shop' || s.money < cost) return false;
    s.money -= cost;
    s.rerolls++;
    this.fillStall();
    return true;
  }

  /** Whether an offer can be taken right now (space for it). */
  canTake(o: Offer): boolean {
    if (o.kind === 'relic') return this.state.relics.length < this.relicSlots() && !this.has(o.id);
    if (o.kind === 'charm') return this.state.charms.length < this.charmSlots();
    return true;
  }

  private take(o: Offer): void {
    const s = this.state;
    if (o.kind === 'relic') s.relics.push(o.id);
    else if (o.kind === 'charm') s.charms.push({ ...o.charm });
    else s.bag.push({ ...o.item, uid: s.nextUid++ });
  }

  buyStall(i: number): boolean {
    const s = this.state;
    const slot = s.stall[i];
    if (s.phase !== 'shop' || !slot || slot.sold || s.money < slot.price || !this.canTake(slot.offer)) return false;
    s.money -= slot.price;
    slot.sold = true;
    this.take(slot.offer);
    return true;
  }

  pouchPrice(id: PouchId): number {
    return this.price(POUCHES[id].price);
  }

  buyPouch(i: number): boolean {
    const s = this.state;
    const p = s.pouches[i];
    if (s.phase !== 'shop' || !p || p.sold || s.money < this.pouchPrice(p.id)) return false;
    s.money -= this.pouchPrice(p.id);
    p.sold = true;
    const n = POUCHES[p.id].choices;
    let choices: Offer[];
    if (p.id === 'charm') choices = Array.from({ length: n }, () => ({ kind: 'charm', charm: this.randomCharm() }));
    else if (p.id === 'dice') choices = Array.from({ length: n }, () => ({ kind: 'item', item: this.randomItem(0.35) }));
    else {
      const pool = shuffle(this.rng, this.relicPool());
      choices = pool.slice(0, n).map((id) => ({ kind: 'relic', id }));
    }
    s.pouch = { id: p.id, choices };
    s.phase = 'pouch';
    this.sync();
    return true;
  }

  /** Takes one choice from the open pouch, or none with -1. */
  pickPouch(i: number): boolean {
    const s = this.state;
    if (s.phase !== 'pouch' || !s.pouch) return false;
    if (i >= 0) {
      const o = s.pouch.choices[i];
      if (!o || !this.canTake(o)) return false;
      this.take(o);
    }
    s.pouch = null;
    s.phase = 'shop';
    return true;
  }

  deedCost(): number {
    return this.price(RULES.deedCost);
  }

  buyDeed(): boolean {
    const s = this.state;
    const cost = this.deedCost();
    if (s.phase !== 'shop' || !s.deedOffer || s.deedBought || s.money < cost) return false;
    s.money -= cost;
    s.deeds.push(s.deedOffer);
    s.deedBought = true;
    return true;
  }

  sellValue(id: RelicId): number {
    return Math.floor(relicDef(id).price / 2);
  }

  sellRelic(i: number): boolean {
    const s = this.state;
    const id = s.relics[i];
    if (!id || (s.phase !== 'shop' && s.phase !== 'blind')) return false;
    s.money += this.sellValue(id);
    s.relics.splice(i, 1);
    return true;
  }

  sellCharm(i: number): boolean {
    const s = this.state;
    const c = s.charms[i];
    if (!c || (s.phase !== 'shop' && s.phase !== 'blind')) return false;
    s.money += Math.max(1, Math.floor(charmDef(c.id).price / 2));
    s.charms.splice(i, 1);
    return true;
  }

  /** Moves a relic to a new seat. */
  moveRelic(from: number, to: number): boolean {
    const r = this.state.relics;
    if (from < 0 || from >= r.length || to < 0 || to >= r.length) return false;
    const [id] = r.splice(from, 1);
    r.splice(to, 0, id);
    return true;
  }

  // ---------- the Forge and charms ----------

  forgeCost(): number {
    return this.has('marrow') ? 0 : this.price(RULES.forgeCost);
  }

  maxSize(it: Item): number {
    return it.kind === 'coin' ? COINS.length - 1 : LADDER.length - 1;
  }

  canForge(a: number, b: number): boolean {
    const s = this.state;
    const x = this.item(a);
    const y = this.item(b);
    return (
      (s.phase === 'shop' || s.phase === 'blind') && a !== b && !!x && !!y && x.kind === y.kind && x.size === y.size &&
      !x.token && !y.token && !x.theme && !y.theme && x.size < this.maxSize(x) && s.money >= this.forgeCost()
    );
  }

  /** Merges two matching dice (or coins) into one of the next size. */
  forge(a: number, b: number): Item | null {
    const s = this.state;
    if (!this.canForge(a, b)) return null;
    const x = this.item(a)!;
    const y = this.item(b)!;
    s.money -= this.forgeCost();
    s.bag = s.bag.filter((i) => i.uid !== a && i.uid !== b);
    const gild = (x.gild ?? 0) + (y.gild ?? 0) + (this.has('marrow') && x.kind === 'die' ? RULES.marrowChips : 0);
    const out: Item = { uid: s.nextUid++, kind: x.kind, size: x.size + 1 };
    if (gild) out.gild = gild;
    if (x.loaded || y.loaded) out.loaded = true;
    s.bag.push(out);
    return out;
  }

  /** Smallest bag allowed (Melt cannot go below it). */
  minBag(): number {
    return RULES.pieces + 2;
  }

  /** Uses a charm. Charms that work on one die or coin need its uid; a Ledger page names its own chain length. */
  useCharm(i: number, target?: number): boolean {
    const s = this.state;
    const c = s.charms[i];
    if (!c || (s.phase !== 'shop' && s.phase !== 'blind')) return false;
    const def = charmDef(c.id);
    const it = target === undefined ? undefined : this.item(target);
    if (def.target !== 'none' && !it) return false;
    if (def.target === 'die' && it!.kind !== 'die') return false;
    switch (c.id) {
      case 'oil':
        if (it!.loaded) return false;
        it!.loaded = true;
        break;
      case 'shave':
        if (it!.size === 0 && (it!.shaved ?? 0) >= 1) return false;
        if ((it!.shaved ?? 0) >= 3) return false;
        it!.shaved = (it!.shaved ?? 0) + 1;
        break;
      case 'gild':
        it!.gild = (it!.gild ?? 0) + RULES.gildChips;
        break;
      case 'melt':
        if (s.bag.filter((x) => x.kind === 'die').length <= this.minBag() && it!.kind === 'die') return false;
        s.bag = s.bag.filter((x) => x.uid !== target);
        break;
      case 'duplicate':
        s.bag.push({ ...it!, uid: s.nextUid++ });
        break;
      case 'ledger': {
        const len = c.len ?? 2;
        s.chainLevels[len] = (s.chainLevels[len] ?? 0) + 1;
        break;
      }
    }
    s.charms.splice(i, 1);
    return true;
  }

  // ---------- moving on ----------

  /** Leaves the shop for the next table's blind screen. */
  leaveShop(): boolean {
    const s = this.state;
    if (s.phase !== 'shop') return false;
    s.round++;
    if (s.round > 2) {
      s.round = 0;
      s.ante++;
      s.deedOffer = null;
      s.callStaked = 0;
      s.twobillUsed = false;
      s.boss = this.rollBoss();
    }
    s.target = this.targetFor(s.round);
    s.stall = [];
    s.pouches = [];
    s.phase = 'blind';
    this.sync();
    return true;
  }
}

export const roundName = (round: number) => ['Small table', 'Big table', 'Boss table'][round];
