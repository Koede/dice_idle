import { describe, expect, it } from 'vitest';
import { BAL, DICE, GRADES } from '../src/core/data';
import { Game, newState } from '../src/core/game';
import { formatNumber } from '../src/core/format';
import { exportSave, importSave, normalize } from '../src/core/save';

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
    // hand coin 1, three Copper coins 0.1 each, one Silver coin 0.3, one Rough d4 4 x 6
    expect(e.total).toBeCloseTo(1 + 3 * 0.1 + 0.3 + 4 * DICE[1].tierMult * GRADES[0].mult);
    expect(e.pile).toHaveLength(5);
  });
});

describe('buying and the shelf', () => {
  it('puts the first die of a new type in the hand and retires the old one', () => {
    const g = new Game(newState(), high);
    g.state.pips = 1000;
    expect(g.buyDie(1)).toBe(true);
    expect(g.state.handTier).toBe(1);
    expect(g.pileCount()).toBe(0);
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

  it('only pays shelf income once the shelf helper is hired', () => {
    const g = new Game(newState(), high);
    g.state.handTier = 1;
    g.tick(5);
    expect(g.state.pips).toBe(0);
    g.state.pips = BAL.shelfHelperCost[0];
    expect(g.hireShelfHelper(0)).toBe(true);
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
    expect(g.state.pile[0][2]).toBe(0);
  });

  it('merge all turns eight Rough coins into one d4', () => {
    const g = new Game(newState(), high);
    g.state.handTier = 1;
    g.state.pile[0][0] = 8;
    expect(g.mergeAll()).toBe(7);
    expect(g.state.pile[0]).toEqual([0, 0, 0]);
    expect(g.state.pile[1][0]).toBe(1);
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
    g.state.tableRoller = true;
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

describe('saves and formatting', () => {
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
