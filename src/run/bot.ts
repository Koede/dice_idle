// A simple autoplayer, used to tune targets and to test that whole runs work end to end.
// For each throw it tries a handful of rows built from the hand, checks each one's odds, and throws the best.

import { charmDef } from './data';
import { rowOdds } from './row';
import { makeRng } from './rng';
import { Run } from './run';

export interface Plan {
  /** Die uids in the order they go into the free slots. */
  dice: number[];
  /** Whether to add coins after the dice. */
  coins: boolean;
  mean: number;
  clear: number;
  bust: number;
}

/** Puts a plan on the row (the row must be empty). */
export function applyPlan(run: Run, plan: Pick<Plan, 'dice' | 'coins'>): void {
  const s = run.state;
  run.clearRow();
  const free = s.row.map((_, i) => i).filter((i) => i !== run.hole());
  const dice = plan.dice.map((u) => run.item(u)!);
  // The biggest die goes on the Gold slot if the row reaches it.
  const order = [...plan.dice];
  const gold = s.marks.gold;
  const slots = free.slice(0, order.length);
  if (gold !== undefined && slots.includes(gold)) {
    const big = dice.reduce((a, b) => (b.size > a.size ? b : a));
    const at = slots.indexOf(gold);
    const from = order.indexOf(big.uid);
    [order[at], order[from]] = [order[from], order[at]];
  }
  order.forEach((u, k) => run.place(u, slots[k]));
  if (plan.coins) {
    const coins = s.hand.map((u) => run.item(u)!).filter((x) => x.kind === 'coin').sort((a, b) => b.size - a.size);
    for (const c of coins) if (!run.place(c.uid)) break;
  }
}

/** Candidate rows: windows of the hand's dice sorted by size (similar sizes link more), with and without coins. */
export function plans(run: Run, n = 60): Plan[] {
  const s = run.state;
  const dice = s.hand.map((u) => run.item(u)!).filter((x) => x.kind === 'die').sort((a, b) => a.size - b.size || a.uid - b.uid);
  const free = s.row.filter((_, i) => i !== run.hole()).length;
  const max = Math.min(free, run.piecesLimit(), dice.length);
  const out: Plan[] = [];
  const seen = new Set<string>();
  const hasCoins = s.hand.some((u) => run.item(u)?.kind === 'coin');
  for (let k = 1; k <= max; k++) {
    for (let from = 0; from + k <= dice.length; from++) {
      const pick = dice.slice(from, from + k).map((d) => d.uid);
      const key = dice.slice(from, from + k).map((d) => d.size).join(',');
      for (const coins of hasCoins ? [false, true] : [false]) {
        if (seen.has(key + coins)) continue;
        seen.add(key + coins);
        applyPlan(run, { dice: pick, coins });
        const o = rowOdds(run.spec(), run.ctx(), makeRng(777 + k * 31 + from), n, run.need());
        out.push({ dice: pick, coins, mean: o.mean, clear: o.clear, bust: o.bust });
      }
    }
  }
  run.clearRow();
  return out;
}

export function bestPlan(run: Run): Plan | null {
  const s = run.state;
  const list = plans(run);
  if (!list.length) return null;
  const need = run.need();
  const last = s.throwsLeft <= 1;
  // Dice thrown are spent for the table: going over a fair share now leaves too few for later throws.
  const diceLeft = [...s.hand, ...s.draw].filter((u) => run.item(u)?.kind === 'die').length;
  const fair = diceLeft / Math.max(1, s.throwsLeft);
  const value = (p: Plan) =>
    last ? p.clear * 1e6 + p.mean : p.clear * need + Math.min(p.mean, need) - Math.max(0, p.dice.length - fair) * need * 0.15;
  return list.reduce((a, b) => (value(b) > value(a) ? b : a));
}

export function playThrowStep(run: Run): void {
  const s = run.state;
  const plan = bestPlan(run);
  if (!plan) {
    s.phase = 'lost';
    return;
  }
  applyPlan(run, plan);
  // Call when a long chain is likely.
  if (!s.callMade && run.callRoom() >= 1) {
    const o = run.odds(80, 99);
    const stake = Math.min(2, run.callRoom());
    for (const need of [5, 4, 3]) {
      const p = o.longest[need] ?? 0;
      if (p * (1 + run.callPays(need)) > 1.15) {
        run.makeCall(stake, need);
        break;
      }
    }
  }
  if (!run.throwRow()) s.phase = 'lost';
}

export function shop(run: Run): void {
  const s = run.state;
  // Crew and relics first, then charms, then dice d8 and up and coins.
  for (let pass = 0; pass < 2; pass++) {
    s.stall.forEach((slot, i) => {
      if (slot.sold) return;
      const o = slot.offer;
      const want = o.kind === 'relic' || o.kind === 'charm' || (pass === 1 && o.kind === 'item' && (o.item.size >= 2 || o.item.kind === 'coin'));
      if (want && s.money - slot.price >= (pass === 0 ? 0 : 5)) run.buyStall(i);
    });
  }
  if (s.deedOffer && !s.deedBought && s.money >= run.deedCost() + 5) run.buyDeed();
  s.pouches.forEach((p, i) => {
    if (!p.sold && p.id === 'crew' && s.relics.length < run.relicSlots() && s.money >= run.pouchPrice(p.id)) {
      run.buyPouch(i);
      run.pickPouch(s.pouch && s.pouch.choices.length ? 0 : -1);
    }
  });
  // Use charms: oil and gild on the smallest dice (fewest duds), melt the smallest die, ledger as is.
  while (s.charms.length) {
    const c = s.charms[0];
    const dice = [...s.bag].filter((x) => x.kind === 'die').sort((a, b) => a.size - b.size);
    const target =
      charmDef(c.id).target === 'none' ? undefined
      : c.id === 'oil' ? dice.find((d) => !d.loaded)?.uid
      : c.id === 'duplicate' ? dice[Math.floor(dice.length / 2)]?.uid
      : dice[0]?.uid;
    if (!run.useCharm(0, target)) run.sellCharm(0);
  }
}

/** Plays a whole run with the bot. Returns the Ante it ended on and whether it won. */
export function autoplay(run: Run, maxSteps = 5000): { ante: number; won: boolean } {
  for (let step = 0; step < maxSteps; step++) {
    const s = run.state;
    switch (s.phase) {
      case 'blind':
        run.playRound();
        break;
      case 'table':
        playThrowStep(run);
        break;
      case 'cashout':
        run.collect();
        break;
      case 'shop':
        shop(run);
        run.leaveShop();
        break;
      case 'pouch':
        run.pickPouch(-1);
        break;
      case 'lost':
        return { ante: s.ante, won: false };
      case 'won':
        return { ante: s.ante, won: true };
    }
  }
  return { ante: run.state.ante, won: false };
}
