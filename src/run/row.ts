// The row: how a throw lands and what it scores. Pure functions, no state, so previews and tests are exact.
//
// A row has slots for dice and a gap between each pair of slots for coins. After a throw:
// - A 1 is a dud (with the Viper, a 2 too). A dud scores nothing and cuts both of its gaps.
// - Two or more duds in one throw is a Bust: the whole throw scores nothing.
// - Two dice next to each other link when their faces are 2 or less apart, when a coin on their gap lands heads,
//   or when the felt or a relic says so. Linked dice form a chain.
// - A chain scores (its faces + its heads coins) x its Mult. Longer chains have a bigger Mult, and combos multiply it.
// - Elbow room: each empty slot gives every chain of 2 or more +1 Mult, so a short, safe row still pays.

import {
  COINS, RULES, THEME, TOKEN_COIN, chainMult, facesOf,
  type BossId, type ComboId, type Item, type RelicId,
} from './data';
import { pick, type Rng } from './rng';

export interface Marks {
  /** Slot index of the Gold slot. */
  gold?: number;
  /** Gap index of the Lantern gap. */
  lantern?: number;
  /** Gap index of the Thorn gap. */
  thorn?: number;
}

export interface RowSpec {
  /** One entry per slot: a die, or null for an empty slot. */
  slots: (Item | null)[];
  /** One entry per gap (slots.length - 1): the coins resting on it. */
  gaps: Item[][];
}

export interface RowCtx {
  relics: RelicId[];
  boss: BossId | null;
  marks: Marks;
  money: number;
  /** Extra Mult for chains of each length, from Ledger pages. */
  chainLevels: Record<number, number>;
  /** A slot that is a hole (the Gap boss): it is not elbow room. */
  hole?: number;
}

/** Empty slots, each worth +1 Mult to every chain of 2 or more (a hole does not count). */
export function elbowRoom(spec: RowSpec, ctx: Pick<RowCtx, 'hole'>): number {
  return spec.slots.filter((d, i) => d === null && i !== ctx.hole).length;
}

export interface Landing {
  /** Face per slot (null for an empty slot). */
  faces: (number | null)[];
  /** Star dice that shine this throw. */
  shine: boolean[];
  /** Per gap, per coin: true for heads. */
  coins: boolean[][];
  /** Wren hummed to this slot. */
  wren: number | null;
}

export type LinkWhy = 'match' | 'step' | 'moss' | 'coin' | 'lantern' | 'star' | 'snake';
export type CutWhy = 'empty' | 'dud' | 'thorn' | 'apart';

export interface Seam {
  linked: boolean;
  why: LinkWhy | null;
  cut: CutWhy | null;
  /** Heads coins on this gap (a heads token counts). */
  heads: number;
  /** Chips the coins on this gap add to the chain (only if the gap links). */
  chips: number;
}

export interface ChainScore {
  /** Slot indexes, left to right. */
  slots: number[];
  chips: number;
  mult: number;
  combos: ComboId[];
  /** Heads coins the chain crosses. */
  coins: number;
  credit: number;
  /** Why this chain earns nothing (a boss rule). */
  blocked?: string;
}

export interface ThrowResult {
  landing: Landing;
  /** Per slot: is it a dud. */
  duds: boolean[];
  dudCount: number;
  bust: boolean;
  seams: Seam[];
  chains: ChainScore[];
  /** Longest chain length (0 on a Bust). */
  longest: number;
  sweep: boolean;
  total: number;
  cash: number;
}

const has = (ctx: RowCtx, id: RelicId) => ctx.relics.includes(id);

export const bustAt = (ctx: Pick<RowCtx, 'relics'>) => (ctx.relics.includes('helmet') ? 3 : RULES.bustAt);

/** The slot Wren hums to: the smallest die in the row, leftmost on a tie. */
export function wrenSlot(spec: RowSpec, ctx: RowCtx): number | null {
  if (!has(ctx, 'wren')) return null;
  let best: number | null = null;
  spec.slots.forEach((d, i) => {
    if (d && (best === null || d.size < spec.slots[best]!.size)) best = i;
  });
  return best;
}

/** Faces a die in a slot can land on this throw. */
export function slotFaces(spec: RowSpec, ctx: RowCtx, i: number): number[] {
  const d = spec.slots[i];
  if (!d) return [];
  const f = facesOf(d);
  return i === wrenSlot(spec, ctx) ? f.filter((x) => x !== 1) : f;
}

export function headsChance(ctx: Pick<RowCtx, 'relics' | 'boss'>): number {
  if (ctx.boss === 'mint') return 0;
  return ctx.relics.includes('pip') ? RULES.pipHeads : 0.5;
}

/** Throws the row. Draws faces slot by slot (left to right, a Star's shine right after its face), then coins gap by gap. */
export function throwRow(spec: RowSpec, ctx: RowCtx, rng: Rng): Landing {
  const faces: (number | null)[] = [];
  const shine: boolean[] = [];
  spec.slots.forEach((d, i) => {
    if (!d) {
      faces.push(null);
      shine.push(false);
      return;
    }
    faces.push(pick(rng, slotFaces(spec, ctx, i)));
    shine.push(d.theme === 'star' ? rng.next() < THEME.starChance : false);
  });
  const p = headsChance(ctx);
  const coins = spec.gaps.map((g) => g.map(() => rng.next() < p));
  return { faces, shine, coins, wren: wrenSlot(spec, ctx) };
}

export function isDud(face: number, ctx: Pick<RowCtx, 'relics' | 'boss'>): boolean {
  if (face === 1 && !ctx.relics.includes('snake')) return true;
  return face === 2 && ctx.boss === 'viper';
}

function coinChips(c: Item, heads: boolean): number {
  if (c.token) return heads ? TOKEN_COIN.heads : TOKEN_COIN.tails;
  return heads ? COINS[c.size].chips : 0;
}

/** Scores a landed row. */
export function resolveRow(spec: RowSpec, landing: Landing, ctx: RowCtx): ThrowResult {
  const n = spec.slots.length;
  const f = landing.faces;
  const duds = f.map((x) => x !== null && isDud(x, ctx));
  // With the Snake Charm a 1 still counts toward a Bust, even though it links.
  const dudCount = f.filter((x, i) => duds[i] || (x === 1 && has(ctx, 'snake'))).length;
  const bust = dudCount >= bustAt(ctx);

  const seams: Seam[] = [];
  for (let g = 0; g < n - 1; g++) {
    const coins = spec.gaps[g] ?? [];
    const flips = landing.coins[g] ?? [];
    const heads = coins.filter((_, k) => flips[k]).length;
    const token = coins.some((c) => c.token);
    const chips = coins.reduce((a, c, k) => a + coinChips(c, !!flips[k]), 0);
    const a = spec.slots[g];
    const b = spec.slots[g + 1];
    const fa = f[g];
    const fb = f[g + 1];
    const seam: Seam = { linked: false, why: null, cut: null, heads, chips: 0 };
    if (!a || !b || fa === null || fb === null) seam.cut = 'empty';
    else if (duds[g] || duds[g + 1]) seam.cut = 'dud';
    else if (ctx.marks.thorn === g) seam.cut = 'thorn';
    else {
      const reach = a.theme === 'moss' || b.theme === 'moss' ? THEME.mossReach : RULES.reach;
      const d = Math.abs(fa - fb);
      if (ctx.marks.lantern === g) seam.why = 'lantern';
      else if (heads > 0 || token) seam.why = 'coin';
      else if (landing.shine[g] || landing.shine[g + 1]) seam.why = 'star';
      else if (has(ctx, 'snake') && (fa === 1 || fb === 1)) seam.why = 'snake';
      else if (d === 0) seam.why = 'match';
      else if (d <= RULES.reach) seam.why = 'step';
      else if (d <= reach) seam.why = 'moss';
      if (seam.why) {
        seam.linked = true;
        seam.chips = chips;
      } else seam.cut = 'apart';
    }
    seams.push(seam);
  }

  // Chains: runs of linked, non-dud dice.
  const groups: number[][] = [];
  let cur: number[] = [];
  for (let i = 0; i < n; i++) {
    if (f[i] === null || duds[i]) {
      if (cur.length) groups.push(cur);
      cur = [];
      continue;
    }
    if (cur.length && !seams[i - 1]?.linked) {
      groups.push(cur);
      cur = [];
    }
    cur.push(i);
  }
  if (cur.length) groups.push(cur);

  let cash = 0;
  const chains = groups.map((slots) => scoreChain(spec, landing, ctx, seams, slots));
  const diceCount = spec.slots.filter(Boolean).length;
  const sweep = !bust && diceCount >= 4 && chains.length === 1 && chains[0].slots.length === diceCount;
  let total = chains.reduce((a, c) => a + c.credit, 0);
  if (sweep) total *= RULES.sweepX;

  // Money from the throw.
  seams.forEach((s, g) => {
    if (!s.linked) return;
    if (spec.slots[g]?.theme === 'cheese') cash += THEME.cheeseCash;
    if (spec.slots[g + 1]?.theme === 'cheese') cash += THEME.cheeseCash;
  });
  if (has(ctx, 'tipjar')) cash += landing.coins.flat().filter((h) => !h).length;

  if (bust) return { landing, duds, dudCount, bust, seams, chains, longest: 0, sweep: false, total: 0, cash: 0 };
  const longest = chains.reduce((a, c) => Math.max(a, c.slots.length), 0);
  return { landing, duds, dudCount, bust, seams, chains, longest, sweep, total: Math.floor(total), cash };
}

function scoreChain(spec: RowSpec, landing: Landing, ctx: RowCtx, seams: Seam[], slots: number[]): ChainScore {
  const len = slots.length;
  const dice = slots.map((i) => spec.slots[i]!);
  const faces = slots.map((i) => landing.faces[i]!);
  let chips = 0;
  slots.forEach((i, k) => {
    const d = dice[k];
    const giant = ctx.boss === 'giant' && d.size >= 3;
    const face = giant ? 0 : faces[k] * (ctx.marks.gold === i ? 2 : 1);
    chips += face + (d.gild ?? 0);
  });
  let coins = 0;
  for (let k = 0; k < len - 1; k++) {
    const s = seams[slots[k]];
    chips += s.chips;
    coins += s.heads;
  }

  const combos: ComboId[] = [];
  let mult = chainMult(len) + (ctx.chainLevels[len] ?? 0) + (len >= 2 ? elbowRoom(spec, ctx) * RULES.elbowMult : 0);
  if (has(ctx, 'domino') && len >= 3) mult += RULES.dominoMult;
  if (has(ctx, 'wallet') && len >= 2) mult += Math.floor(ctx.money / RULES.walletStep);
  if (coins > 0) {
    combos.push('bridge');
    mult += coins * (has(ctx, 'penny') ? RULES.pennyBridgeMult : RULES.bridgeMult);
  }
  let x = 1;
  if (len >= 2 && faces.every((v) => v === faces[0])) {
    combos.push('twins');
    x *= has(ctx, 'mirror') ? RULES.mirrorX : RULES.twinsX;
  }
  if (len >= 3) {
    const step = faces[1] - faces[0];
    if ((step === 1 || step === -1) && faces.every((v, k) => k === 0 || v - faces[k - 1] === step)) {
      combos.push('stair');
      x *= has(ctx, 'straw') ? RULES.strawX : RULES.stairX;
    }
  }
  const prism = has(ctx, 'prism');
  if (len >= (prism ? 2 : 3) && new Set(dice.map((d) => d.size)).size === len) {
    combos.push('rainbow');
    x *= prism ? RULES.prismX : RULES.rainbowX;
  }
  if (has(ctx, 'tobble')) mult += RULES.tobbleMult * combos.length;
  mult *= x;

  const out: ChainScore = { slots, chips, mult, combos, coins, credit: Math.floor(chips * mult) };
  if (ctx.boss === 'miser' && len < 3) {
    out.credit = 0;
    out.blocked = 'The Miser: chains shorter than 3 earn nothing';
  }
  return out;
}

// ---------- odds ----------

export interface Odds {
  /** Throws simulated. */
  n: number;
  /** Average Credit. */
  mean: number;
  /** A good throw: 1 in 10 throws scores at least this. */
  high: number;
  /** Chance the throw Busts. */
  bust: number;
  /** Chance this throw alone reaches the Credit still needed. */
  clear: number;
  /** Per gap: chance it links. */
  gaps: number[];
  /** Chance the longest chain is at least k long, by k (index 0 unused). */
  longest: number[];
  /** Chance each combo shows up. */
  combos: Partial<Record<ComboId, number>>;
  /** Average money the throw pays. */
  cash: number;
}

/** Simulates the row many times with its own random source. Never touches the run's random source. */
export function rowOdds(spec: RowSpec, ctx: RowCtx, rng: Rng, n = 300, need = Infinity): Odds {
  const totals: number[] = [];
  const gaps = spec.gaps.map(() => 0);
  const longest = new Array(spec.slots.length + 2).fill(0);
  const combos: Partial<Record<ComboId, number>> = {};
  let bust = 0;
  let clear = 0;
  let cash = 0;
  for (let t = 0; t < n; t++) {
    const r = resolveRow(spec, throwRow(spec, ctx, rng), ctx);
    totals.push(r.total);
    if (r.bust) bust++;
    if (r.total >= need) clear++;
    cash += r.cash;
    r.seams.forEach((s, g) => s.linked && !r.bust && gaps[g]++);
    for (let k = 1; k <= r.longest; k++) longest[k]++;
    const seen = new Set<ComboId>();
    for (const c of r.chains) if (c.credit > 0) c.combos.forEach((id) => seen.add(id));
    if (r.sweep) seen.add('sweep');
    seen.forEach((id) => (combos[id] = (combos[id] ?? 0) + 1));
  }
  totals.sort((a, b) => a - b);
  const mean = totals.reduce((a, b) => a + b, 0) / Math.max(1, n);
  for (const k of Object.keys(combos) as ComboId[]) combos[k]! /= n;
  return {
    n, mean, high: totals[Math.floor(n * 0.9)] ?? 0, bust: bust / n, clear: clear / n,
    gaps: gaps.map((x) => x / n), longest: longest.map((x) => x / n), combos, cash: cash / n,
  };
}

/** Chance two plain dice link on their own (faces close enough, and neither a dud 1). */
export function linkChance(a: number[], b: number[]): number {
  let hits = 0;
  for (const x of a) for (const y of b) if (x !== 1 && y !== 1 && Math.abs(x - y) <= RULES.reach) hits++;
  return hits / (a.length * b.length);
}
