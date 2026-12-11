// The run: Antes of Small Purse, Big Purse and Boss, the bag, the table, scoring and the shop.
// Pure logic with a seeded random source. The 3D table and the HTML read this and call its actions.

import {
  BOSSES, CHARMS, COINS, DEEDS, HANDS, LADDER, POUCHES, RELICS, RULES, STARTS, THEME, TOKEN_COIN,
  bossDef, charmDef, facesOf, handDef, relicDef,
  type BossId, type Charm, type DeedId, type HandId, type Item, type PouchId, type RelicId, type StartId,
} from './data';
import { findHand, type HandFound } from './hands';
import { makeRng, pick, randInt, shuffle, weighted, type Rng } from './rng';
import type { ThemeId } from '../core/bags';

export type Phase = 'blind' | 'round' | 'cashout' | 'shop' | 'pouch' | 'lost' | 'won';

export interface TableDie {
  item: Item;
  /** Die: the face on top. Coin: 1 heads, 0 tails. */
  face: number;
  /** Wren rerolled this die: the face it first rolled. */
  charmed?: number;
}

export type Offer = { kind: 'relic'; id: RelicId } | { kind: 'item'; item: Item } | { kind: 'charm'; charm: Charm };
export interface StallSlot {
  offer: Offer;
  price: number;
  sold: boolean;
}

export interface Cashout {
  reward: number;
  scoresLeft: number;
  interest: number;
  bonus: number;
  total: number;
}

export interface RunState {
  version: 1;
  seed: number;
  rng: number;
  start: StartId;
  /** Relics and starting bags the player has unlocked (the shop only offers these). */
  unlocked: string[];
  ante: number;
  /** 0 Small Purse, 1 Big Purse, 2 Boss. */
  round: number;
  boss: BossId;
  bossesSeen: BossId[];
  phase: Phase;
  endless: boolean;
  money: number;
  bag: Item[];
  /** Uids still to draw this round, top last. */
  draw: number[];
  discard: number[];
  table: TableDie[];
  scoresLeft: number;
  swapsLeft: number;
  roundScore: number;
  target: number;
  usedHands: HandId[];
  relics: RelicId[];
  /** Counters some relics keep (the Sand Glass's Mult). */
  relicState: Partial<Record<RelicId, number>>;
  charms: Charm[];
  levels: Record<HandId, number>;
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
  stats: { scored: number; best: number; bestHand: HandId | null };
  /** Embers were already paid out for this run. */
  rewarded: boolean;
}

export interface Step {
  kind: 'hand' | 'die' | 'coin' | 'relic';
  /** Table index of the die or coin this step is about. */
  index?: number;
  relic?: RelicId;
  chips?: number;
  mult?: number;
  xmult?: number;
  cash?: number;
  text: string;
}

export interface ScoreResult {
  hand: (HandFound & { name: string; level: number }) | null;
  chips: number;
  mult: number;
  total: number;
  cash: number;
  steps: Step[];
  /** Why this hand scores nothing (a boss rule). */
  blocked?: string;
}

const levelsAtStart = () => Object.fromEntries(HANDS.map((h) => [h.id, 1])) as Record<HandId, number>;

export function newRun(seed = Math.floor(Math.random() * 2 ** 31), start: StartId = 'plain', unlocked: string[] = []): RunState {
  const def = STARTS.find((s) => s.id === start) ?? STARTS[0];
  const s: RunState = {
    version: 1, seed, rng: seed >>> 0, start: def.id, unlocked: [...unlocked],
    ante: 1, round: 0, boss: 'pickpocket', bossesSeen: [], phase: 'blind', endless: false,
    money: RULES.startMoney + (def.money ?? 0),
    bag: [], draw: [], discard: [], table: [],
    scoresLeft: 0, swapsLeft: 0, roundScore: 0, target: 0, usedHands: [],
    relics: [...(def.relics ?? [])], relicState: {}, charms: [], levels: levelsAtStart(), deeds: [],
    deedOffer: null, deedBought: false, stall: [], pouches: [], rerolls: 0, pouch: null, cashout: null,
    nextUid: 1, stats: { scored: 0, best: 0, bestHand: null }, rewarded: false,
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

  isBoss(): boolean {
    return this.state.round === 2;
  }

  /** The boss rule in force right now (only during the boss round). */
  bossRule(): BossId | null {
    return this.isBoss() ? this.state.boss : null;
  }

  // ---------- sizes and targets ----------

  tableSize(): number {
    const s = this.state;
    return RULES.tableSize + (this.has('cup') ? 1 : 0) + s.deeds.filter((d) => d === 'table').length - (this.bossRule() === 'manacle' ? 1 : 0);
  }

  scoresPerRound(): number {
    const start = STARTS.find((x) => x.id === this.state.start);
    return RULES.scores + (start?.scores ?? 0) + this.state.deeds.filter((d) => d === 'score').length;
  }

  swapsPerRound(): number {
    if (this.bossRule() === 'stickler') return 0;
    return RULES.swaps + this.state.deeds.filter((d) => d === 'swap').length;
  }

  relicSlots(): number {
    return RULES.relicSlots + this.state.deeds.filter((d) => d === 'chair').length;
  }

  charmSlots(): number {
    return RULES.charmSlots + this.state.deeds.filter((d) => d === 'pockets').length;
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
    // The Hoard's huge target waits until the second Ante.
    const fits = (id: BossId) => !(id === 'hoard' && s.ante < 2);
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

  // ---------- the round ----------

  /** Starts the round shown on the blind screen. */
  playRound(): boolean {
    const s = this.state;
    if (s.phase !== 'blind') return false;
    s.phase = 'round';
    s.target = this.targetFor(s.round);
    s.roundScore = 0;
    s.usedHands = [];
    s.scoresLeft = this.scoresPerRound();
    s.swapsLeft = this.swapsPerRound();
    s.table = [];
    s.discard = [];
    s.draw = shuffle(this.rng, s.bag.map((i) => i.uid));
    this.refill();
    this.sync();
    return true;
  }

  private item(uid: number): Item | undefined {
    return this.state.bag.find((i) => i.uid === uid);
  }

  /** Rolls one die or flips one coin as it comes out of the bag. */
  rollItem(item: Item): TableDie {
    if (item.kind === 'coin') {
      const p = this.bossRule() === 'mint' ? 0 : this.has('pip') ? RULES.pipHeads : 0.5;
      return { item, face: this.rng.next() < p ? 1 : 0 };
    }
    const faces = facesOf(item.size);
    const usable = item.loaded ? faces.slice(1) : faces;
    const face = pick(this.rng, usable);
    if (this.has('wren') && face === faces[0]) return { item, face: pick(this.rng, usable), charmed: face };
    return { item, face };
  }

  /** Draws from the bag until the table is full. The discard is shuffled back in when the bag runs dry. */
  private refill(): TableDie[] {
    const s = this.state;
    const fresh: TableDie[] = [];
    while (s.table.length < this.tableSize()) {
      if (s.draw.length === 0) {
        if (s.discard.length === 0) break;
        s.draw = shuffle(this.rng, s.discard);
        s.discard = [];
      }
      const it = this.item(s.draw.pop()!);
      if (!it) continue;
      const d = this.rollItem(it);
      s.table.push(d);
      fresh.push(d);
    }
    this.sync();
    return fresh;
  }

  private validSelection(sel: number[]): boolean {
    const s = this.state;
    return sel.length >= 1 && sel.length <= RULES.maxSelect && new Set(sel).size === sel.length && sel.every((i) => Number.isInteger(i) && i >= 0 && i < s.table.length);
  }

  /**
   * What a selection would score. With `rng` null it is a preview: chance effects (Star dice) are left out.
   * Steps are in the order the table shows them: hand, dice left to right, coins, then crew and relics left to right.
   */
  evaluate(selected: number[], rng: Rng | null = null): ScoreResult {
    const s = this.state;
    const sel = [...selected].sort((a, b) => a - b);
    const steps: Step[] = [];
    const diceIdx = sel.filter((i) => s.table[i].item.kind === 'die');
    const coinIdx = sel.filter((i) => s.table[i].item.kind === 'coin');
    const found = findHand(diceIdx.map((i) => ({ size: s.table[i].item.size, face: s.table[i].face })));
    if (!found) return { hand: null, chips: 0, mult: 0, total: 0, cash: 0, steps };
    const scoring = found.scoring.map((k) => diceIdx[k]);
    const def = handDef(found.id);
    const level = s.levels[found.id];
    const hand = { ...found, scoring, name: def.name, level };
    if (this.bossRule() === 'eye' && s.usedHands.includes(found.id)) {
      return { hand, chips: 0, mult: 0, total: 0, cash: 0, steps, blocked: `${bossDef('eye').name}: ${def.name} was already Scored this round` };
    }
    let chips = def.chips + def.levelChips * (level - 1);
    let mult = def.mult + def.levelMult * (level - 1);
    let cash = 0;
    steps.push({ kind: 'hand', chips, mult, text: `${def.name}${level > 1 ? ` Lv ${level}` : ''}` });

    for (const i of scoring) {
      const d = s.table[i];
      const top = facesOf(d.item.size).at(-1)!;
      const dwarfed = this.bossRule() === 'dwarf' && d.item.size <= 1;
      const add = dwarfed ? 0 : d.face + (d.item.gild ?? 0);
      chips += add;
      steps.push({ kind: 'die', index: i, chips: add, text: dwarfed ? 'No Chips' : `+${add}` });
      if (d.item.theme === 'moss') {
        chips += THEME.mossChips;
        steps.push({ kind: 'die', index: i, chips: THEME.mossChips, text: `Moss +${THEME.mossChips}` });
      }
      if (d.item.theme === 'cheese') {
        cash += THEME.cheeseCash;
        steps.push({ kind: 'die', index: i, cash: THEME.cheeseCash, text: `+$${THEME.cheeseCash}` });
      }
      if (d.item.theme === 'star' && rng && rng.next() < THEME.starChance) {
        mult *= THEME.starX;
        steps.push({ kind: 'die', index: i, xmult: THEME.starX, text: `Star x${THEME.starX}` });
      }
      for (const r of s.relics) {
        if (r === 'scholar' && d.face === top) {
          chips += RULES.scholarChips;
          steps.push({ kind: 'relic', relic: r, index: i, chips: RULES.scholarChips, text: `+${RULES.scholarChips}` });
        }
        if (r === 'snake' && d.face === 1) {
          mult += RULES.snakeMult;
          steps.push({ kind: 'relic', relic: r, index: i, mult: RULES.snakeMult, text: `+${RULES.snakeMult} Mult` });
        }
      }
    }

    for (const i of coinIdx) {
      const c = s.table[i];
      const heads = c.face === 1;
      const add = c.item.token ? (heads ? TOKEN_COIN.heads : TOKEN_COIN.tails) : heads ? COINS[c.item.size].mult : 0;
      if (add) {
        mult += add;
        steps.push({ kind: 'coin', index: i, mult: add, text: `+${add} Mult` });
      }
      if (heads && this.has('thimble')) {
        mult *= RULES.thimbleX;
        steps.push({ kind: 'relic', relic: 'thimble', index: i, xmult: RULES.thimbleX, text: `x${RULES.thimbleX}` });
      }
      if (!heads && this.has('tipjar')) {
        cash += 1;
        steps.push({ kind: 'relic', relic: 'tipjar', index: i, cash: 1, text: '+$1' });
      }
    }

    for (const r of s.relics) {
      if (r === 'tobble' && hand.pairs > 0) {
        const add = RULES.tobblePerPair * hand.pairs;
        mult += add;
        steps.push({ kind: 'relic', relic: r, mult: add, text: `+${add} Mult` });
      }
      if (r === 'wallet') {
        const add = Math.floor(s.money / RULES.walletStep);
        if (add > 0) {
          mult += add;
          steps.push({ kind: 'relic', relic: r, mult: add, text: `+${add} Mult` });
        }
      }
      if (r === 'hourglass' && (s.relicState.hourglass ?? 0) > 0) {
        const add = s.relicState.hourglass!;
        mult += add;
        steps.push({ kind: 'relic', relic: r, mult: add, text: `+${add} Mult` });
      }
      if (r === 'crown' && scoring.length === 5) {
        mult *= RULES.crownX;
        steps.push({ kind: 'relic', relic: r, xmult: RULES.crownX, text: `x${RULES.crownX}` });
      }
      if (r === 'straw' && (found.id === 'straight' || found.id === 'longStraight')) {
        mult *= RULES.strawX;
        steps.push({ kind: 'relic', relic: r, xmult: RULES.strawX, text: `x${RULES.strawX}` });
      }
    }
    mult = Math.round(mult * 100) / 100;
    return { hand, chips, mult, total: Math.floor(chips * mult), cash, steps };
  }

  /** Scores the selected table dice. Returns the result, or null if it is not allowed. */
  score(selected: number[]): (ScoreResult & { drawn: TableDie[] }) | null {
    const s = this.state;
    if (s.phase !== 'round' || s.scoresLeft <= 0 || !this.validSelection(selected)) return null;
    const r = this.evaluate(selected, this.rng);
    s.scoresLeft--;
    s.roundScore += r.total;
    s.money += r.cash;
    if (this.bossRule() === 'pickpocket') s.money = Math.max(0, s.money - 1);
    if (r.hand) {
      if (this.bossRule() === 'arm') s.levels[r.hand.id] = Math.max(1, s.levels[r.hand.id] - 1);
      s.usedHands.push(r.hand.id);
    }
    s.stats.scored++;
    if (r.total > s.stats.best) {
      s.stats.best = r.total;
      s.stats.bestHand = r.hand?.id ?? null;
    }
    this.removeFromTable(selected);
    let drawn: TableDie[] = [];
    if (s.roundScore >= s.target) this.winRound();
    else if (s.scoresLeft <= 0) this.loseRun();
    else drawn = this.refill();
    this.sync();
    return { ...r, drawn };
  }

  /** Sends the selected dice to the discard and draws fresh ones. */
  swap(selected: number[]): TableDie[] | null {
    const s = this.state;
    if (s.phase !== 'round' || s.swapsLeft <= 0 || !this.validSelection(selected)) return null;
    s.swapsLeft--;
    this.removeFromTable(selected);
    return this.refill();
  }

  private removeFromTable(selected: number[]): void {
    const s = this.state;
    const gone = new Set(selected);
    s.discard.push(...s.table.filter((_, i) => gone.has(i)).map((d) => d.item.uid));
    s.table = s.table.filter((_, i) => !gone.has(i));
  }

  interest(money = this.state.money): number {
    const cap = this.has('marlo') ? RULES.marloInterestCap : RULES.interestCap;
    return Math.min(cap, Math.floor(money / RULES.interestStep));
  }

  private winRound(): void {
    const s = this.state;
    const reward = RULES.reward[s.round];
    const left = s.scoresLeft * RULES.perScoreLeft;
    const interest = this.interest();
    const bonus = this.bossRule() === 'hoard' ? RULES.hoardBonus : 0;
    s.cashout = { reward, scoresLeft: left, interest, bonus, total: reward + left + interest + bonus };
    s.phase = 'cashout';
    s.table = [];
    if (this.has('hourglass')) s.relicState.hourglass = (s.relicState.hourglass ?? 0) + RULES.hourglassMult;
  }

  private loseRun(): void {
    this.state.phase = 'lost';
  }

  /** Antes fully cleared this run. */
  antesCleared(): number {
    const s = this.state;
    if (s.phase === 'won') return s.ante;
    return s.ante - 1;
  }

  /** Takes the round's pay and opens the shop (or ends the run on the last boss). */
  collect(): boolean {
    const s = this.state;
    if (s.phase !== 'cashout' || !s.cashout) return false;
    s.money += s.cashout.total;
    s.cashout = null;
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
    return Math.max(1, Math.round(base * (this.state.deeds.includes('haggle') ? RULES.hagglePrice : 1)));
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
    const size = Math.min(top, Math.floor(this.rng.next() ** 1.4 * (top + 1)));
    return { uid: 0, kind: 'die', size };
  }

  private randomCharm(): Charm {
    const id = this.rng.next() < RULES.ledgerChance ? 'ledger' : pick(this.rng, CHARMS.filter((c) => c.id !== 'ledger')).id;
    return id === 'ledger' ? { id, hand: pick(this.rng, HANDS).id } : { id };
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
      const pool = DEEDS.map((d) => d.id).filter((id) => !s.deeds.includes(id) || id === 'table' || id === 'score' || id === 'swap');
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

  buyDeed(): boolean {
    const s = this.state;
    const cost = this.price(RULES.deedCost);
    if (s.phase !== 'shop' || !s.deedOffer || s.deedBought || s.money < cost) return false;
    s.money -= cost;
    s.deeds.push(s.deedOffer);
    s.deedBought = true;
    return true;
  }

  deedCost(): number {
    return this.price(RULES.deedCost);
  }

  sellValue(id: RelicId): number {
    return Math.floor(relicDef(id).price / 2) + (this.has('marlo') ? RULES.marloSellBonus : 0);
  }

  sellRelic(i: number): boolean {
    const s = this.state;
    const id = s.relics[i];
    if (!id || (s.phase !== 'shop' && s.phase !== 'blind')) return false;
    s.money += this.sellValue(id);
    s.relics.splice(i, 1);
    delete s.relicState[id];
    return true;
  }

  sellCharm(i: number): boolean {
    const s = this.state;
    const c = s.charms[i];
    if (!c) return false;
    s.money += Math.max(1, Math.floor(charmDef(c.id).price / 2));
    s.charms.splice(i, 1);
    return true;
  }

  /** Moves a relic to a new place in the row (they fire left to right). */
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

  /** Uses a charm. Charms that work on one die or coin need its uid; a Ledger page names its own hand. */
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
      case 'gild':
        it!.gild = (it!.gild ?? 0) + RULES.gildChips;
        break;
      case 'melt':
        if (s.bag.length <= RULES.maxSelect) return false;
        s.bag = s.bag.filter((x) => x.uid !== target);
        break;
      case 'duplicate':
        s.bag.push({ ...it!, uid: s.nextUid++ });
        break;
      case 'recast':
        if (it!.size >= this.maxSize(it!)) return false;
        it!.size++;
        break;
      case 'ledger':
        s.levels[c.hand ?? 'pair']++;
        break;
    }
    s.charms.splice(i, 1);
    return true;
  }

  // ---------- moving on ----------

  /** Leaves the shop for the next round's blind screen. */
  leaveShop(): boolean {
    const s = this.state;
    if (s.phase !== 'shop') return false;
    s.round++;
    if (s.round > 2) {
      s.round = 0;
      s.ante++;
      s.deedOffer = null;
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

export const roundName = (round: number) => ['Small Purse', 'Big Purse', 'Boss'][round];
