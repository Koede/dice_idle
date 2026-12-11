import { DICE, isCoin } from './data';

// Combos: patterns in one table roll that raise the whole roll's payout.
// Coins are left out (with only 0 and 1 they would pair up on every flip).

export interface ComboPart {
  name: string;
  bonus: number;
}

export interface ComboResult {
  /** Multiplier for the whole roll (1 when nothing matched). */
  mult: number;
  parts: ComboPart[];
  /** Tokens earned before helper bonuses. */
  tokens: number;
  /** Sets of dice that matched (indexes into the rolled list): one set per repeated face, plus the longest straight. */
  groups: number[][];
}

/** Diminishing returns for many combos of one kind. */
const dim = (n: number) => n ** 0.8;

/** The most a roll's combos can add before helper and Token boosts (+200%). */
export const COMBO_CAP = 2;

export const COMBO_RULES = {
  pair: 0.05,
  triple: 0.15,
  quad: 0.35,
  five: 0.75,
  straightPerDie: 0.1,
  fullHouse: 0.5,
  maxRoll: 0.03,
};

export function scoreCombos(rolled: { tier: number; face: number }[], boost = 1): ComboResult {
  const dice = rolled.filter((r) => !isCoin(r.tier));
  const parts: ComboPart[] = [];
  let tokens = 0;
  if (dice.length === 0) return { mult: 1, parts, tokens, groups: [] };

  const counts = new Map<number, number>();
  let maxRolls = 0;
  for (const d of dice) {
    counts.set(d.face, (counts.get(d.face) ?? 0) + 1);
    const faces = DICE[d.tier].faces;
    if (d.face === faces[faces.length - 1]) maxRolls++;
  }
  let pairs = 0, triples = 0, quads = 0, fives = 0;
  for (const c of counts.values()) {
    if (c === 2) pairs++;
    else if (c === 3) triples++;
    else if (c === 4) quads++;
    else if (c >= 5) fives++;
  }
  const add = (name: string, bonus: number, tok: number) => {
    parts.push({ name, bonus: bonus * boost });
    tokens += tok;
  };
  if (pairs) add(pairs > 1 ? `${pairs} pairs` : 'Pair', COMBO_RULES.pair * dim(pairs), pairs);
  if (triples) add(triples > 1 ? `${triples} triples` : 'Triple', COMBO_RULES.triple * dim(triples), 3 * triples);
  if (quads) add(quads > 1 ? `${quads} four of a kinds` : 'Four of a kind', COMBO_RULES.quad * dim(quads), 8 * quads);
  if (fives) add(fives > 1 ? `${fives} five of a kinds` : 'Five of a kind', COMBO_RULES.five * dim(fives), 20 * fives);
  if (triples + quads + fives > 0 && pairs + triples + quads + fives > 1) add('Full house', COMBO_RULES.fullHouse, 5);

  // Longest run of consecutive faces.
  const values = [...counts.keys()].sort((a, b) => a - b);
  let best = 1, run = 1, bestEnd = values[0];
  for (let i = 1; i < values.length; i++) {
    run = values[i] === values[i - 1] + 1 ? run + 1 : 1;
    if (run > best) {
      best = run;
      bestEnd = values[i];
    }
  }
  if (best >= 3) add(`Straight of ${best}`, COMBO_RULES.straightPerDie * best, best);

  // Which dice took part, so the table can point them out.
  const groups: number[][] = [];
  const byFace = new Map<number, number[]>();
  rolled.forEach((r, i) => {
    if (isCoin(r.tier)) return;
    byFace.set(r.face, [...(byFace.get(r.face) ?? []), i]);
  });
  for (const members of byFace.values()) if (members.length >= 2) groups.push(members);
  if (best >= 3) {
    const straight: number[] = [];
    for (let v = bestEnd - best + 1; v <= bestEnd; v++) straight.push(byFace.get(v)![0]);
    groups.push(straight);
  }

  if (maxRolls) add(maxRolls > 1 ? `${maxRolls} top faces` : 'Top face', COMBO_RULES.maxRoll * dim(maxRolls), 0);

  // Soft cap: big piles make lots of combos, so the total levels off at +COMBO_CAP.
  const raw = parts.reduce((a, p) => a + p.bonus, 0) / boost;
  const capped = COMBO_CAP * (1 - Math.exp(-raw / COMBO_CAP));
  const mult = 1 + capped * boost;
  return { mult, parts, tokens, groups };
}
