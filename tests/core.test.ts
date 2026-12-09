import { describe, expect, it } from 'vitest';
import { BAL, DICE, GRADES, HELPERS } from '../src/core/data';
import { COMBO_CAP, scoreCombos } from '../src/core/combos';
import { Game, newState } from '../src/core/game';
import { formatNumber } from '../src/core/format';
import { exportSave, importSave, normalize } from '../src/core/save';

/** The combo multiplier for a raw bonus, after the soft cap. */
const softCap = (raw: number) => 1 + COMBO_CAP * (1 - Math.exp(-raw / COMBO_CAP));

/** Always rolls the highest face. */
const high = () => 0.999;

describe('rolling', () => {
  it('pays face value times multipliers, with a manual bonus on the hand die', () => {
    const g = new Game(newState(), high);
    const e = g.rollTable(true)!;
    expect(e.hand!.face).toBe(1);
    expect(e.total).toBeCloseTo(1 * BAL.manualBonus);
    expect(g.state.pips).toBeCloseTo(1 * BAL.manualBonus);
  });

  it('pays nothing when the coin lands on tails', () => {
    const g = new Game(newState(), () => 0);
    const e = g.rollTable(true)!;
    expect(e.hand!.face).toBe(0);
    expect(e.total).toBe(0);
  });

  it('bought coins are small change that merge up to a Gold coin worth the main coin', () => {
    const g = new Game(newState(), high);
    expect(g.expectedDie(0, 0)).toBeCloseTo(0.05);
    expect(g.expectedDie(0, 2)).toBeCloseTo(g.expectedDie(0, -1));
  });

  it('cannot roll again until the roll time has passed', () => {
    const g = new Game(newState(), high);
    expect(g.rollTable(true)).not.toBeNull();
    expect(g.rollTable(true)).toBeNull();
    g.tick(DICE[0].rollTime + 0.01);
    expect(g.rollTable(true)).not.toBeNull();
  });

  it('rolls every die in the pile together with the hand die', () => {
    const g = new Game(newState(), high);
    g.state.pile[0][0] = 3;
    g.state.pile[0][1] = 1;
    g.state.pile[1][0] = 1;
    const e = g.rollTable(false)!;
    // hand coin 1, three Copper coins 0.1 each, one Silver coin 0.3, one Rough d4 4 x 6,
    // and the d4 landing on its top face is a +3% combo.
    expect(e.total).toBeCloseTo((1 + 3 * 0.1 + 0.3 + 4 * DICE[1].tierMult * GRADES[0].mult) * softCap(0.03));
    expect(e.pile).toHaveLength(5);
  });
});

describe('buying', () => {
  it('puts a die of a new type in the hand and sends the old hand die to the pile', () => {
    const g = new Game(newState(), high);
    g.state.pips = 1000;
    expect(g.buyDie(1)).toBe(true);
    expect(g.state.handTier).toBe(1);
    expect(g.state.pile[0][2]).toBe(1); // the old coin, as a Gold coin
    expect(g.buyDie(1)).toBe(true);
    expect(g.state.pile[1][0]).toBe(1);
  });

  it('raises the price with each purchase and refuses when too poor', () => {
    const g = new Game(newState(), high);
    g.state.pips = 2;
    const first = g.diePrice(0);
    expect(g.buyDie(0)).toBe(true);
    expect(g.diePrice(0)).toBeGreaterThan(first);
    expect(g.buyDie(0)).toBe(false);
  });

  it('the Roller rolls the table on their own once hired', () => {
    const g = new Game(newState(), high);
    g.tick(5);
    expect(g.state.pips).toBe(0);
    g.state.pips = HELPERS[0].hire;
    g.state.totalPips = 50;
    expect(g.hireHelper('roller')).toBe(true);
    g.tick(0.1);
    expect(g.state.pips).toBeCloseTo(1);
  });
});

describe('merging', () => {
  it('merges two dice into the next grade', () => {
    const g = new Game(newState(), high);
    g.state.pile[0][0] = 2;
    expect(g.mergeGrade(0, 0)).toBe(true);
    expect(g.state.pile[0]).toEqual([0, 1, 0]);
    expect(g.mergeGrade(0, 0)).toBe(false);
  });

  it('merges Flawless dice into the next die type', () => {
    const g = new Game(newState(), high);
    g.state.pile[0][2] = DICE[0].mergeNeed;
    expect(g.mergeUp(0)).toBe(true);
    expect(g.state.handTier).toBe(1);
    expect(g.state.pile[0][2]).toBe(1); // two used up, and the old hand coin joined the pile
  });

  it('merge all turns eight Copper coins into a d4, which then merges into the hand die', () => {
    const g = new Game(newState(), high);
    g.state.handTier = 1;
    g.state.handGrade = 0;
    g.state.pile[0][0] = 8;
    expect(g.mergeAll()).toBe(8);
    expect(g.state.pile[0]).toEqual([0, 0, 0]);
    expect(g.state.pile[1][0]).toBe(0);
    expect(g.state.handGrade).toBe(1);
  });

  it('the hand die climbs grades and then die types by merging with pile dice', () => {
    const g = new Game(newState(), high);
    g.state.handTier = 1;
    g.state.handGrade = 0;
    g.state.pile[1] = [1, 1, 1];
    expect(g.mergeHand()).toBe(true);
    expect(g.state.handGrade).toBe(1);
    expect(g.mergeHand()).toBe(true);
    expect(g.state.handGrade).toBe(2);
    expect(g.mergeHand()).toBe(true);
    expect(g.state.handTier).toBe(2);
    expect(g.state.handGrade).toBe(0);
    expect(g.state.pile[1]).toEqual([0, 0, 0]);
    expect(g.mergeHand()).toBe(false);
  });

  it('the main coin merges with a Gold coin into a d4', () => {
    const g = new Game(newState(), high);
    g.state.pile[0][2] = 1;
    expect(g.mergeHand()).toBe(true);
    expect(g.state.handTier).toBe(1);
  });

  it('a merge is worth about 1.5 times what went into it', () => {
    const g = new Game(newState(), high);
    expect(g.expectedDie(0, 1) / (2 * g.expectedDie(0, 0))).toBeCloseTo(1.5);
    for (let t = 0; t < DICE.length - 1; t++) {
      const ratio = g.expectedDie(t + 1, 0) / (DICE[t].mergeNeed * g.expectedDie(t, 2));
      expect(ratio).toBeGreaterThan(1.45);
    }
  });
});

describe('offline progress', () => {
  it('earns helper income for the time away, up to the cap', () => {
    const now = 1_000_000_000;
    const g = new Game(newState(now), high);
    g.state.helpers.roller = 1;
    const perSec = g.incomePerSecond();
    expect(perSec).toBeCloseTo(0.5);
    const hour = g.applyOffline(now + 3600_000)!;
    expect(hour.earned).toBeCloseTo(perSec * 3600);
    expect(hour.capped).toBe(false);
    g.state.lastSeen = now;
    const week = g.applyOffline(now + 7 * 24 * 3600_000)!;
    expect(week.capped).toBe(true);
    expect(week.seconds).toBe(BAL.offlineCapHours * 3600);
  });

  it('earns nothing offline without helpers', () => {
    const now = 1_000_000_000;
    const g = new Game(newState(now), high);
    expect(g.applyOffline(now + 3600_000)).toBeNull();
  });
});

describe('combos', () => {
  it('scores pairs, triples, straights and full houses on dice, not coins', () => {
    expect(scoreCombos([{ tier: 0, face: 1 }, { tier: 0, face: 1 }]).mult).toBe(1);
    const pair = scoreCombos([{ tier: 2, face: 3 }, { tier: 2, face: 3 }]);
    expect(pair.parts.map((p) => p.name)).toEqual(['Pair']);
    expect(pair.mult).toBeCloseTo(softCap(0.05));
    const straight = scoreCombos([2, 3, 4, 5].map((face) => ({ tier: 2, face })));
    expect(straight.parts[0].name).toBe('Straight of 4');
    expect(straight.mult).toBeCloseTo(softCap(0.4));
    const full = scoreCombos([2, 2, 2, 5, 5].map((face) => ({ tier: 2, face })));
    expect(full.parts.map((p) => p.name)).toEqual(['Pair', 'Triple', 'Full house']);
  });

  it('says which dice matched, so Tobble can point them out', () => {
    const rolled = [{ tier: 0, face: 1 }, ...[3, 3, 4, 5].map((face) => ({ tier: 2, face }))];
    expect(scoreCombos(rolled).groups).toEqual([[1, 2], [1, 3, 4]]);
    expect(scoreCombos([{ tier: 2, face: 1 }, { tier: 2, face: 6 }]).groups).toEqual([]);
  });
});

describe('goals', () => {
  it('always has a next goal, pays a reward when claimed, and moves on', () => {
    const g = new Game(newState(), high);
    const first = g.goalInfo();
    expect(first.text).toBe('Earn 10 Pips');
    expect(first.done).toBe(false);
    expect(g.claimGoal()).toBeNull();
    for (let i = 0; i < 100 && !g.goalInfo().done; i++) {
      g.tableCooldown = 0;
      g.rollTable(true);
    }
    expect(g.goalInfo().done).toBe(true);
    const before = g.state.pips;
    const reward = g.claimGoal()!;
    expect(reward.pips).toBeGreaterThan(0);
    expect(g.state.pips).toBeCloseTo(before + reward.pips);
    expect(g.state.goal).toBe(1);
    expect(g.goalInfo().text).toBe('Have 2 dice in your pile');
  });

  it('pile prices calm down again once the hand reaches a new die type', () => {
    const g = new Game(newState(), high);
    g.state.pips = 1e9;
    const fresh = g.diePrice(0);
    for (let i = 0; i < 5; i++) g.buyDie(0);
    expect(g.state.tierBuys).toBe(5);
    g.buyDie(1);
    expect(g.state.tierBuys).toBe(0);
    expect(g.diePrice(0)).toBeCloseTo(fresh * (DICE[0].priceGrowth ?? 1) ** 5, -1);
  });
});

describe('helpers', () => {
  it("records the low face Wren's charm rerolled away", () => {
    const state = newState();
    state.handTier = 2;
    state.handGrade = 0;
    state.helpers.charmer = 15;
    // Face 1, the charm triggers, the reroll lands on 6, then no bias and no lucky roll.
    const seq = [0, 0.1, 0.99];
    const g = new Game(state, () => seq.shift() ?? 0.99);
    const e = g.rollTable(true)!;
    expect(e.hand.face).toBe(6);
    expect(e.hand.charmed).toBe(1);
    const plain = new Game(newState(), high).rollTable(true)!;
    expect(plain.hand.charmed).toBeUndefined();
  });
});

describe('recast', () => {
  it('needs a d8, gives Embers, and keeps perks', () => {
    const g = new Game(newState(), high);
    expect(g.canRecast()).toBe(false);
    g.state.handTier = 3;
    g.state.runPips = 1e9;
    g.state.perks.friends = 1;
    expect(g.embersPreview()).toBe(1 + 5);
    expect(g.recast()).toBe(6);
    expect(g.state.handTier).toBe(0);
    expect(g.state.embers).toBe(6);
    expect(g.state.helpers.roller).toBe(1);
    expect(g.globalMult()).toBeCloseTo(1 + 6 * 0.02);
  });
});

describe('saves and formatting', () => {
  it('moves shelf dice from old saves into the pile', () => {
    const s = normalize({ version: 1, handTier: 2, tableRoller: true, pile: [[1, 0, 0], [0, 0, 0], [0, 0, 0]] });
    expect(s.pile[0][2]).toBe(1);
    expect(s.pile[1][0]).toBe(1);
    expect(s.pile[0][0]).toBe(1);
    expect(s.helpers.roller).toBe(1);
  });

  it('round-trips through export and import', () => {
    const g = new Game(newState(), high);
    g.state.pips = 1234;
    g.state.pile[1][2] = 5;
    const copy = importSave(exportSave(g.state))!;
    expect(copy.pips).toBe(1234);
    expect(copy.pile[1][2]).toBe(5);
  });

  it('repairs broken saves instead of crashing', () => {
    expect(importSave('not a save')).toBeNull();
    const s = normalize({ pips: -5, handTier: 99, pile: 'oops' });
    expect(s.pips).toBe(0);
    expect(s.handTier).toBe(DICE.length - 1);
    expect(s.pile[0][0]).toBe(0);
  });

  it('formats numbers in each mode', () => {
    expect(formatNumber(999)).toBe('999');
    expect(formatNumber(1500)).toBe('1.50K');
    expect(formatNumber(2_500_000)).toBe('2.50M');
    expect(formatNumber(1500, 'sci')).toBe('1.50e3');
    expect(formatNumber(1500, 'full')).toBe('1,500');
  });
});
