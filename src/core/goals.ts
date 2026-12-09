import { COIN_START_GRADE, DICE, HELPERS, gradeName, type HelperId } from './data';

// Goals: there is always one next thing to aim for, with a small reward when you reach it.
// They follow the run from the first coin flip to a Flawless d100, then keep going.

export type GoalDef =
  | { kind: 'earn' } // earn a few minutes' worth of Pips (target set when the goal starts)
  | { kind: 'pile' } // have a couple more dice in the pile
  | { kind: 'ups' } // buy a few more upgrade levels
  | { kind: 'combo' } // roll a combo at least this good (target set when the goal starts)
  | { kind: 'hand'; tier: number; grade: number }
  | { kind: 'hire'; id: HelperId };

function build(): GoalDef[] {
  // The first minutes: earn a little, buy coins, and merge them into your own coin.
  const list: GoalDef[] = [{ kind: 'earn' }, { kind: 'pile' }, { kind: 'hand', tier: 0, grade: COIN_START_GRADE + 1 }, { kind: 'earn' }];
  for (let t = 1; t < DICE.length; t++) {
    list.push({ kind: 'hand', tier: t, grade: 0 });
    for (const h of HELPERS) if (h.unlockTier === t || (h.id === 'roller' && t === 1)) list.push({ kind: 'hire', id: h.id });
    list.push({ kind: 'earn' });
    list.push({ kind: 'hand', tier: t, grade: 1 });
    if (t >= 2) list.push({ kind: 'combo' });
    list.push({ kind: t % 2 ? 'pile' : 'ups' });
    list.push({ kind: 'hand', tier: t, grade: 2 });
  }
  return list;
}

export const GOALS = build();

/** After the list runs out, goals keep coming: earn, upgrade, combo, pile, in turn. */
export function goalAt(index: number): GoalDef {
  if (index < GOALS.length) return GOALS[index];
  const cycle: GoalDef[] = [{ kind: 'earn' }, { kind: 'ups' }, { kind: 'combo' }, { kind: 'earn' }, { kind: 'pile' }];
  return cycle[(index - GOALS.length) % cycle.length];
}

/** Rounds up to a tidy number: 1, 2 or 5 times a power of ten. */
export function tidy(n: number): number {
  if (n <= 10) return Math.max(1, Math.ceil(n));
  const p = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 5, 10]) if (n <= m * p) return m * p;
  return 10 * p;
}

export function dieLabel(tier: number, grade: number): string {
  return tier === 0 ? `${gradeName(0, grade)} coin` : `${gradeName(tier, grade)} ${DICE[tier].name}`;
}
