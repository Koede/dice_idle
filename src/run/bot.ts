// A simple autoplayer, used to tune targets and to test that whole runs work end to end.
// It is greedy, not clever: it scores the best selection it can see and shops for crew first.

import { RULES, charmDef, type HandId } from './data';
import { Run } from './run';

const WEAK: HandId[] = ['high', 'pair'];

/** Every selection of 1 to 5 table dice. */
function* selections(n: number, max = RULES.maxSelect): Generator<number[]> {
  const pick: number[] = [];
  function* go(from: number): Generator<number[]> {
    if (pick.length) yield [...pick];
    if (pick.length === max) return;
    for (let i = from; i < n; i++) {
      pick.push(i);
      yield* go(i + 1);
      pick.pop();
    }
  }
  yield* go(0);
}

export function bestSelection(run: Run): { sel: number[]; total: number; hand: HandId | null } {
  let best = { sel: [0], total: -1, hand: null as HandId | null };
  for (const sel of selections(run.state.table.length)) {
    const r = run.evaluate(sel);
    if (r.total > best.total) best = { sel, total: r.total, hand: r.hand?.id ?? null };
  }
  return best;
}

export function playRoundStep(run: Run): void {
  const s = run.state;
  const best = bestSelection(run);
  const needed = s.target - s.roundScore;
  const weak = best.hand === null || WEAK.includes(best.hand);
  if (best.total < needed && s.swapsLeft > 0 && weak) {
    // Keep what scores and heads coins; swap the rest.
    const keep = new Set(best.sel);
    const out = s.table.map((_, i) => i).filter((i) => !keep.has(i) && !(s.table[i].item.kind === 'coin' && s.table[i].face === 1));
    if (out.length) {
      run.swap(out.slice(0, RULES.maxSelect));
      return;
    }
  }
  run.score(best.sel);
}

export function shop(run: Run): void {
  const s = run.state;
  // Crew and relics first, then charms, then dice bigger than a d6.
  for (let pass = 0; pass < 2; pass++) {
    s.stall.forEach((slot, i) => {
      if (slot.sold) return;
      const want = slot.offer.kind === 'relic' || slot.offer.kind === 'charm' || (pass === 1 && slot.offer.kind === 'item' && (slot.offer.item.size >= 2 || slot.offer.item.kind === 'coin'));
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
  // Forge any matching pair of small dice.
  for (let again = true; again; ) {
    again = false;
    const dice = s.bag.filter((x) => x.kind === 'die' && !x.theme && x.size <= 1).sort((a, b) => a.size - b.size);
    for (let i = 0; i + 1 < dice.length && !again; i++) {
      if (dice[i].size === dice[i + 1].size && run.forge(dice[i].uid, dice[i + 1].uid)) again = true;
    }
  }
  // Use charms on the biggest die.
  while (s.charms.length) {
    const c = s.charms[0];
    const big = [...s.bag].filter((x) => x.kind === 'die').sort((a, b) => b.size - a.size)[0];
    const target = charmDef(c.id).target === 'none' ? undefined : c.id === 'melt' ? s.bag.find((x) => x.kind === 'die' && x.size === 0)?.uid : big?.uid;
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
      case 'round':
        playRoundStep(run);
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
