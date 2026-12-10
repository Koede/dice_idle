import { describe, expect, it } from 'vitest';
import { BAL, BILLS, THEMED_COINS, COIN_START_GRADE, DICE, GRADES, HELPERS, shareOf, tierOf } from '../src/core/data';
import { COMBO_CAP, scoreCombos } from '../src/core/combos';
import { Game, newState, topGrade } from '../src/core/game';
import { formatNumber } from '../src/core/format';
import { dieLabel, goalAt } from '../src/core/goals';
import { exportSave, importSave, normalize } from '../src/core/save';
import { BAGS, BAG_RULES, MYSTERY, RARITIES, chaseChance, themePoints } from '../src/core/bags';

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
    expect(g.expectedDie(0, COIN_START_GRADE)).toBeCloseTo(g.expectedDie(0, -1));
    // Small change pays 0.1, 0.3 and then Gold pays 1.
    expect([0, 1, 2].map((gr) => g.expectedDie(0, gr))).toEqual([0.05, 0.15, 0.5]);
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
    g.state.pips = 5000;
    expect(g.buyDie(1)).toBe(true);
    expect(g.state.handTier).toBe(1);
    expect(g.state.pile[0][COIN_START_GRADE]).toBe(1); // the old coin, as a Gold coin
    expect(g.buyDie(1)).toBe(true);
    expect(g.state.pile[1][0]).toBe(1);
  });

  it('the first few coins are cheaper, and the discount fades out', () => {
    const g = new Game(newState(), high);
    expect(g.coinPrice(0)).toBe(10); // 15 at full price
    g.state.pips = 1e6;
    let last = g.coinPrice(0);
    for (let i = 0; i < BAL.openingCoins; i++) {
      expect(g.buyCoin(0)).toBe(true);
      expect(g.coinPrice(0)).toBeGreaterThanOrEqual(last);
      last = g.coinPrice(0);
    }
    // After the opening coins the price is the plain shop price.
    expect(g.coinPrice(0)).toBe(Math.ceil(g.diePrice(0)));
  });

  it('raises the price with each purchase and refuses when too poor', () => {
    const g = new Game(newState(), high);
    g.state.bought[0] = BAL.openingCoins; // past the cheap opening coins
    g.state.pips = 150;
    const first = g.coinPrice(COIN_START_GRADE); // a Gold coin is worth 10 Copper, priced at 9 times a Copper (15 Pips)
    expect(first).toBe(135);
    expect(g.buyCoin(COIN_START_GRADE)).toBe(true);
    expect(g.coinPrice(COIN_START_GRADE)).toBeGreaterThan(first);
    expect(g.buyCoin(COIN_START_GRADE)).toBe(false);
    expect(g.state.pile[0][COIN_START_GRADE]).toBe(1);
    // Bigger coins are for sale in the coin stage: a Crown is 81 times a Copper.
    g.state.pips = 1e6;
    expect(g.buyCoin(4)).toBe(true);
    expect(g.state.pile[0][4]).toBe(1);
    // Once a d4 is in your hand the shop stops stocking coins.
    g.state.handTier = 1;
    expect(g.buyCoin(0)).toBe(false);
    expect(g.buyDie(0)).toBe(false);
    expect(g.canSeeDie(0)).toBe(false);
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
    expect(g.state.pile[0]).toEqual([0, 1, 0, 0, 0]);
    expect(g.mergeGrade(0, 0)).toBe(false);
  });

  it('merges top-grade dice into the next die type', () => {
    const g = new Game(newState(), high);
    g.state.pile[0][topGrade(0)] = DICE[0].mergeNeed;
    expect(g.mergeUp(0)).toBe(true);
    expect(g.state.handTier).toBe(1);
    expect(g.state.pile[0][topGrade(0)]).toBe(0); // the two Crowns were used up
    expect(g.state.pile[0][COIN_START_GRADE]).toBe(1); // and the old Gold hand coin joined the pile
  });

  it('merge all turns 32 Copper coins into a d4, which then merges into the hand die', () => {
    const g = new Game(newState(), high);
    g.state.handTier = 1;
    g.state.handGrade = 0;
    g.state.pile[0][0] = 32;
    // 16 + 8 + 4 + 2 coin merges, two Crowns into a d4, and that d4 into the hand.
    expect(g.mergeAll()).toBe(32);
    expect(g.state.pile[0]).toEqual([0, 0, 0, 0, 0]);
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

  it('the main coin climbs to Platinum and Crown, then becomes a d4', () => {
    const g = new Game(newState(), high);
    expect(g.state.handGrade).toBe(COIN_START_GRADE);
    g.state.pile[0] = [0, 0, 1, 1, 1];
    expect(g.mergeHand()).toBe(true);
    expect(dieLabel(g.state.handTier, g.state.handGrade)).toBe('Platinum coin');
    expect(g.mergeHand()).toBe(true);
    expect(dieLabel(g.state.handTier, g.state.handGrade)).toBe('Crown coin');
    expect(g.mergeHand()).toBe(true);
    expect(g.state.handTier).toBe(1);
    expect(g.state.handGrade).toBe(0);
  });

  it('a merge is worth about 1.5 times what went into it', () => {
    const g = new Game(newState(), high);
    expect(g.expectedDie(0, 1) / (2 * g.expectedDie(0, 0))).toBeCloseTo(1.5);
    for (let t = 0; t < DICE.length - 1; t++) {
      const ratio = g.expectedDie(t + 1, 0) / (DICE[t].mergeNeed * g.expectedDie(t, topGrade(t)));
      expect(ratio).toBeGreaterThan(1.45);
      expect(ratio).toBeLessThan(1.75);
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
    expect(reward.pips).toBe(0); // no goal bonuses in the coin stage
    expect(g.state.pips).toBeCloseTo(before);
    expect(g.state.goal).toBe(1);
    expect(g.goalInfo().text).toBe('Have 2 dice in your pile');
  });

  it('the shop follows one price: any purchase makes every pile die dearer, by its fair share', () => {
    const g = new Game(newState(), high);
    g.state.pips = 1e9;
    g.buyDie(1);
    expect(g.state.shopHeat).toBe(0);
    // 32 Copper coins merge into one d4, so a coin would cost a 32nd of a d4 (and is no longer sold).
    expect(shareOf(0, 1)).toBe(32);
    expect(g.canSeeDie(0)).toBe(false);
    expect(g.diePrice(1)).toBe(DICE[1].basePrice);
    g.buyDie(1);
    expect(g.state.shopHeat).toBeCloseTo(1);
    expect(g.diePrice(1)).toBe(Math.ceil(DICE[1].basePrice * DICE[1].priceGrowth!));
  });

  it('a new type of hand die settles the shop again', () => {
    const g = new Game(newState(), high);
    g.state.pips = 1e12;
    g.buyDie(1);
    for (let i = 0; i < 4; i++) g.buyDie(1);
    expect(g.state.shopHeat).toBeGreaterThan(0);
    g.buyDie(2);
    expect(g.state.handTier).toBe(2);
    expect(g.state.shopHeat).toBe(0);
    expect(g.diePrice(2)).toBe(DICE[2].basePrice);
    // A d4 now costs its share of a d6: 8 Rough d4 merge into one.
    expect(g.diePrice(1)).toBe(Math.ceil(DICE[2].basePrice / 8));
  });

  it("counts the Smith's refunds into the price of smaller dice", () => {
    const state = newState();
    state.handTier = tierOf('d10');
    state.handGrade = 0;
    const g = new Game(state, high);
    const plain = g.diePrice(tierOf('d8'));
    g.state.helpers.smith = 10;
    // With a 50% refund every merge needs fewer dice, so each small die is worth, and costs, more.
    expect(g.refundChance()).toBeCloseTo(0.5);
    expect(g.diePrice(tierOf('d8'))).toBeGreaterThan(plain * 2);
    expect(g.diePrice(tierOf('d10'))).toBe(DICE[tierOf('d10')].basePrice);
  });

  it('the shop stocks only the newest few types', () => {
    const state = newState();
    state.handTier = tierOf('d16');
    const g = new Game(state, high);
    g.state.pips = 1e30;
    expect(g.canSeeDie(tierOf('d20'))).toBe(true);
    expect(g.canSeeDie(tierOf('d8'))).toBe(true);
    expect(g.canSeeDie(tierOf('d6'))).toBe(false);
    expect(g.buyDie(tierOf('d6'))).toBe(false);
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

  it('moves die types from the shorter ladder to their new places', () => {
    const pile = [[0, 0, 2], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [5, 0, 0], [1, 2, 3], [4, 0, 0]];
    const s = normalize({ version: 2, handTier: 6, handGrade: 1, pile, bought: [0, 0, 0, 0, 0, 0, 7, 9], goal: 40, goalTarget: 5 });
    expect(DICE[s.handTier].id).toBe('d20');
    expect(s.handGrade).toBe(1);
    expect(s.pile[0]).toEqual([0, 0, 2, 0, 0]);
    expect(s.pile[tierOf('d12')]).toEqual([5, 0, 0]);
    expect(s.pile[tierOf('d16')]).toEqual([0, 0, 0]);
    expect(s.pile[tierOf('d20')]).toEqual([1, 2, 3]);
    expect(s.pile[tierOf('d100')]).toEqual([4, 0, 0]);
    expect(s.bought[tierOf('d20')]).toBe(7);
    expect(s.bought[tierOf('d100')]).toBe(9);
    // The goal carries on from the die in hand.
    const before = goalAt(s.goal - 1);
    expect(before).toEqual({ kind: 'hand', tier: s.handTier, grade: 1 });
    expect(s.version).toBe(6);
  });

  it('round-trips through export and import', () => {
    const g = new Game(newState(), high);
    g.state.pips = 1234;
    g.state.pile[1][2] = 5;
    const copy = importSave(exportSave(g.state))!;
    expect(copy.pips).toBe(1234);
    expect(copy.pile[1][2]).toBe(5);
  });

  it('folds the eight-coin saves of version 4 back into five coins', () => {
    const pile = [[10, 4, 2, 2, 1, 3, 1, 1], ...DICE.slice(1).map(() => [0, 0, 0])];
    const s = normalize({ version: 4, handTier: 0, handGrade: 5, pile });
    expect(s.handGrade).toBe(COIN_START_GRADE);
    expect(s.pile[0]).toEqual([14, 5, 3, 1, 1]);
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
    expect(formatNumber(2.5e36)).toBe('2.50UDc');
    expect(formatNumber(2.5e70)).toBe('2.50e70');
  });
});

describe('mystery bags', () => {
  /** An rng that replays a list of numbers over and over. */
  const seq = (...xs: number[]) => {
    let i = 0;
    return () => xs[i++ % xs.length];
  };
  /** Per die out of a bag the game draws: rarity, chaser, theme. */
  const die = (rarity: number, chase: number, theme: number) => [rarity, chase, theme];
  const atD6 = (rng: () => number) => {
    const state = newState();
    state.handTier = tierOf('d6');
    state.handGrade = 0;
    state.tokens = 1e9;
    return new Game(state, rng);
  };

  it('every bag has odds that add up to 1, and better bags have better odds', () => {
    for (const b of BAGS) expect(b.odds.reduce((a, x) => a + x, 0)).toBeCloseTo(1, 10);
    for (let r = 2; r < 5; r++) {
      expect(BAGS[1].odds[r]).toBeGreaterThan(BAGS[0].odds[r]);
      expect(BAGS[2].odds[r]).toBeGreaterThan(BAGS[1].odds[r]);
    }
    expect(MYSTERY.length).toBe(60);
  });

  it('a bag costs Tokens, gives a die, and the next one of its kind is dearer', () => {
    const g = atD6(seq(...die(0.1, 0.99, 0)));
    const price = g.bagCost('pouch');
    expect(price).toBe(300);
    const got = g.openBag('pouch')!;
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ outcome: 'new', chase: false, stars: 0 });
    expect(got[0].def.id).toBe('wood-d6');
    expect(g.state.tokens).toBe(1e9 - price);
    expect(g.state.mystery['wood-d6']).toEqual({ stars: 0, chase: false });
    expect(g.bagCost('pouch')).toBe(Math.ceil(300 * 1.15));
    expect(g.bagCost('bag')).toBe(5000);
  });

  it('cannot be opened without the Tokens, or before the d6', () => {
    const g = atD6(seq(0.1));
    g.state.tokens = 299;
    expect(g.openBag('pouch')).toBeNull();
    const early = new Game(newState(), seq(0.1));
    early.state.tokens = 1e9;
    expect(early.bagsUnlocked()).toBe(false);
    expect(early.openBag('pouch')).toBeNull();
  });

  it('keeps its promise: a Velvet bag holds an Uncommon or better, a satchel a Rare or better', () => {
    // Every roll would be a Common; the last die is lifted to the promised rarity.
    const g = atD6(seq(...die(0.01, 0.99, 0), ...die(0.01, 0.99, 0.2), ...die(0.01, 0.99, 0.4)));
    const velvet = g.openBag('bag')!;
    expect(velvet.map((r) => r.def.rarity)).toEqual([0, 0, 1]);
    const h = atD6(seq(0.01, 0.99, 0.5));
    const satchel = h.openBag('satchel')!;
    expect(satchel).toHaveLength(5);
    expect(Math.max(...satchel.map((r) => r.def.rarity))).toBe(2);
  });

  it('after 12 dice in a row below Rare the next die is Rare or better', () => {
    const g = atD6(seq(0.01, 0.99, 0.5));
    for (let i = 0; i < BAG_RULES.rarePity; i++) expect(g.openBag('pouch')![0].def.rarity).toBe(0);
    expect(g.state.bags.sinceRare).toBe(BAG_RULES.rarePity);
    expect(g.openBag('pouch')![0].def.rarity).toBe(2);
    expect(g.state.bags.sinceRare).toBe(0);
  });

  it('duplicates add stars up to five, then come back as Tokens', () => {
    const g = atD6(seq(0.01, 0.99, 0));
    expect(g.openBag('pouch')![0].outcome).toBe('new');
    g.state.bags.sinceRare = 0;
    for (let i = 1; i <= BAG_RULES.maxStars; i++) {
      g.state.bags.sinceRare = 0;
      const r = g.openBag('pouch')![0];
      expect(r.outcome).toBe('star');
      expect(r.stars).toBe(i);
    }
    g.state.bags.sinceRare = 0;
    const before = g.state.tokens;
    const price = g.bagCost('pouch');
    const r = g.openBag('pouch')![0];
    expect(r.outcome).toBe('tokens');
    expect(r.tokens).toBe(Math.round(price * RARITIES[0].refund));
    expect(g.state.tokens).toBe(before - price + r.tokens);
  });

  it('a chaser turns the die you own into a chaser, and the chance grows until one drops', () => {
    const g = atD6(seq(...die(0.01, 0.99, 0), ...die(0.01, 0, 0)));
    g.openBag('pouch');
    expect(chaseChance(BAGS[0], g.state.bags.sinceChase)).toBeCloseTo(0.011);
    const r = g.openBag('pouch')![0];
    expect(r).toMatchObject({ chase: true, outcome: 'chase' });
    expect(g.state.mystery['wood-d6'].chase).toBe(true);
    expect(g.state.bags.sinceChase).toBe(0);
  });

  it('a theme grows stronger with more of its dice, with steps at 2, 4 and 5', () => {
    const owned: Record<string, { stars: number; chase: boolean }> = {};
    const ids = MYSTERY.filter((m) => m.theme === 'wood').map((m) => m.id);
    const points = ids.map((id) => {
      owned[id] = { stars: 0, chase: false };
      return themePoints(owned, 'wood');
    });
    expect(points).toEqual([1, 3, 4, 7, 11]);
    owned[ids[0]].chase = true;
    expect(themePoints(owned, 'wood')).toBe(12);
    expect(themePoints(owned, 'bone')).toBe(0);
    // Wood: all dice pay 1% more per point.
    const g = atD6(seq(0.5));
    const plain = g.globalMult();
    g.state.mystery = owned;
    g.refreshSynergy();
    expect(g.globalMult()).toBeCloseTo(plain * 1.12);
  });

  it('each theme feeds its own bonus', () => {
    const g = atD6(seq(0.5));
    const base = { lucky: g.pLucky(), low: g.pLow(), bias: g.pBias(), price: g.diePrice(2) };
    for (const m of MYSTERY) g.state.mystery[m.id] = { stars: 0, chase: false };
    g.refreshSynergy();
    expect(g.pLucky()).toBeCloseTo(base.lucky + 11 * 0.0025);
    expect(g.pLow()).toBeCloseTo(base.low + 11 * 0.0075);
    expect(g.pBias()).toBeCloseTo(base.bias + 11 * 0.005);
    expect(g.diePrice(2)).toBe(Math.ceil(base.price * (1 - 11 * 0.005)));
    expect(g.themeBonus('candy')).toBeCloseTo(0.22);
  });

  it('a mystery die pays a share of what the hand die pays, more with stars and as a chaser', () => {
    const g = atD6(seq(0.5));
    g.state.mystery['bone-d12'] = { stars: 0, chase: false };
    g.refreshSynergy();
    // Bone adds a little luck to both, so compare like with like.
    const share = () => g.expectedMystery() / g.expectedHand();
    expect(share()).toBeCloseTo(RARITIES[2].share, 6);
    g.state.mystery['bone-d12'] = { stars: 5, chase: true };
    g.refreshSynergy();
    expect(share()).toBeCloseTo(RARITIES[2].share * 2 * 2, 6);
    // It follows the hand die up the ladder.
    g.state.handGrade = 2;
    expect(share()).toBeCloseTo(RARITIES[2].share * 4, 6);
  });

  it('mystery dice roll with the table but stay out of combos', () => {
    const state = newState();
    state.handTier = tierOf('d6');
    state.handGrade = 0;
    for (const m of MYSTERY) state.mystery[m.id] = { stars: 0, chase: false };
    // Every die lands on its top face: thirty matching faces would be a huge combo if they counted.
    const g = new Game(state, () => 0.999);
    const e = g.rollTable(true)!;
    expect(e.mystery).toHaveLength(MYSTERY.length);
    expect(e.mystery.map((m) => m.id)).toEqual(g.ownedMystery().map((m) => m.def.id));
    // The combo is the one the hand die makes alone.
    expect(e.combo.parts).toEqual(scoreCombos([{ tier: e.hand.tier, face: e.hand.face }], g.comboBoost()).parts);
    const paid = e.hand.payout + e.mystery.reduce((a, m) => a + m.payout, 0);
    expect(e.total).toBeCloseTo(paid * e.combo.mult);
  });

  it('the newer themes each change their own number', () => {
    const g = atD6(seq(0.5));
    g.state.mystery['wood-d6'] = { stars: 0, chase: false };
    const wood = g.ownedMystery()[0];
    const before = { lucky: g.luckyMult(), bag: g.bagCost('pouch'), up: g.upgradeCost('mult'), hire: g.helperCost('roller'), combo: g.comboBoost(), off: g.offlineCapHours(), unit: g.mysteryUnit(wood.def, wood.own) };
    for (const m of MYSTERY) if (['obsidian', 'ember', 'frost', 'moss', 'cheese', 'star'].includes(m.theme)) g.state.mystery[m.id] = { stars: 0, chase: false };
    g.refreshSynergy();
    // A full set is 5 dice + 3 set points = 8... plus the steps at 2 and 4: 5 + 1 + 2 + 3 = 11 points.
    expect(g.luckyMult()).toBeCloseTo(before.lucky + 11 * 0.05);
    expect(g.bagCost('pouch')).toBe(Math.ceil(BAGS[0].base * (1 - 0.11)));
    expect(g.upgradeCost('mult')).toBeLessThan(before.up);
    expect(g.helperCost('roller')).toBeLessThan(before.hire);
    expect(g.comboBoost()).toBeCloseTo(before.combo + 11 * 0.015);
    expect(g.offlineCapHours()).toBeCloseTo(before.off + 11 / 6);
    expect(g.mysteryUnit(wood.def, wood.own)).toBeCloseTo(before.unit * (1 + 11 * 0.03));
  });

  it('a goal pays a small share of what you earned on it, between a floor and a cap of seconds of income', () => {
    const g = atD6(seq(0.5));
    g.state.helpers.roller = 1;
    g.goalInfo();
    const perSecond = g.rollValue() / g.rollTime();
    // Done at once: a few seconds' worth.
    // (Rewards are rounded to two figures, so compare within 6%.)
    const near = (x: number, want: number) => expect(Math.abs(x / want - 1)).toBeLessThan(0.06);
    near(g.goalPips(), Math.max(3, BAL.goalMinSeconds * perSecond));
    // A fifth of what was earned meanwhile.
    g.state.runPips += 300 * perSecond;
    near(g.goalPips() / perSecond, Math.min(BAL.goalMaxSeconds, Math.max(BAL.goalMinSeconds, BAL.goalShare * 300)));
    // Never more than two minutes' worth, however long it took.
    g.state.runPips += 1e6 * perSecond;
    expect(g.goalPips() / perSecond).toBeLessThanOrEqual(BAL.goalMaxSeconds * 1.06);
    // Offline earnings do not count.
    const claimed = g.claimGoal();
    expect(claimed).not.toBeNull();
    g.state.lastSeen = Date.now() - 3600e3;
    g.applyOffline();
    expect(g.goalPips() / perSecond).toBeLessThanOrEqual(BAL.goalMinSeconds * 1.06);
  });

  it('a save keeps mystery dice and bag prices, and a Recast clears them', () => {
    const g = atD6(seq(0.01, 0.99, 0));
    g.openBag('pouch');
    g.openBag('pouch');
    g.state.handTier = BAL.recastTier;
    g.state.runPips = 1e12;
    expect(g.state.mystery['wood-d6']).toEqual({ stars: 1, chase: false });
    const back = importSave(exportSave(g.state))!;
    expect(back.mystery).toEqual(g.state.mystery);
    expect(back.bags).toEqual(g.state.bags);
    expect(g.recast()).toBeGreaterThan(0);
    expect(g.state.handTier).toBe(0);
    expect(g.state.mystery).toEqual({});
    expect(g.state.bags.bought.pouch).toBe(0);
    expect(g.bagCost('pouch')).toBe(BAGS[0].base);
    expect(g.themeBonus('wood')).toBe(0);
    expect(g.bagsUnlocked()).toBe(false);
    // Junk in a save is dropped.
    const odd = normalize({ ...g.state, mystery: { 'wood-d6': { stars: 99, chase: 1 }, nonsense: { stars: 1 } } });
    expect(odd.mystery).toEqual({ 'wood-d6': { stars: 5, chase: false } });
  });
});

describe('themed coins and bills', () => {
  it('sells themed coins in the coin stage, each dearer than the last', () => {
    const g = new Game(newState(), high);
    g.state.pips = 1e6;
    const first = g.themedPrice('elf');
    expect(g.buyThemed('elf')).toBe(true);
    expect(g.themedPrice('elf')).toBeGreaterThan(first);
    expect(g.state.coinCase.elf).toBe(1);
    expect(g.buyThemed('nope')).toBe(false);
    g.state.handTier = 1;
    expect(g.buyThemed('dragon')).toBe(false); // not sold once a d4 is in hand
  });

  it('each kind in the case lifts every payout, and its coins flip with the table', () => {
    const g = new Game(newState(), () => 0.01); // low rng: every themed coin lands heads
    const plain = g.globalMult();
    const heads = (id: string) => THEMED_COINS.find((c) => c.id === id)!.heads;
    g.state.coinCase.dragon = 2;
    g.state.coinCase.wizard = 1;
    expect(g.caseKinds()).toBe(2);
    expect(g.globalMult()).toBeCloseTo(plain * (1 + 2 * BAL.caseBonus));
    const worth = 2 * heads('dragon') + heads('wizard');
    const ev = g.rollTable(false)!;
    expect(ev.total).toBeGreaterThanOrEqual(worth * g.globalMult() - 1e-9);
    expect(g.expectedThemed()).toBeCloseTo(0.5 * worth * g.globalMult());
  });

  it('two coins of a kind merge into the next kind, worth about 1.5 times as much', () => {
    const g = new Game(newState(), high);
    g.state.coinCase.goblin = 5;
    expect(g.canMergeThemed('goblin')).toBe(true);
    expect(g.mergeThemed('goblin')).toBe(true);
    expect(g.state.coinCase.goblin).toBe(3);
    expect(g.state.coinCase.pixie).toBe(1);
    for (let i = 0; i < THEMED_COINS.length - 1; i++) {
      expect(THEMED_COINS[i + 1].heads / (BAL.gradeMergeNeed * THEMED_COINS[i].heads)).toBeGreaterThan(1.45);
    }
    // The last kind has nowhere to go, and merge all climbs the whole chain.
    g.state.coinCase.phoenix = 4;
    expect(g.canMergeThemed('phoenix')).toBe(false);
    g.state.coinCase = Object.fromEntries(THEMED_COINS.map((c) => [c.id, 0]));
    g.state.coinCase.goblin = 8;
    g.mergeAll();
    expect(g.state.coinCase.goblin).toBe(0);
    expect(g.state.coinCase.elf).toBe(1);
  });

  it('keeps the case through a Recast but spends the bills', () => {
    const g = new Game(newState(), high);
    g.state.coinCase.dwarf = 3;
    g.state.bills['5'] = 2;
    g.state.handTier = BAL.recastTier;
    g.state.runPips = 1e12;
    expect(g.recast()).toBeGreaterThan(0);
    expect(g.state.coinCase.dwarf).toBe(3);
    expect(g.state.bills['5']).toBe(0);
  });

  it('bills pay interest every second, including offline', () => {
    const now = 1_000_000_000;
    const g = new Game(newState(now), high);
    g.state.pips = 1e6;
    const price = g.billPrice(10);
    expect(g.buyBill(10)).toBe(true);
    expect(g.state.pips).toBe(1e6 - price);
    expect(g.billTotal()).toBe(10);
    const perSec = g.billIncome();
    expect(perSec).toBeCloseTo(10 * BAL.billRate);
    expect(g.incomePerSecond()).toBeCloseTo(perSec);
    const before = g.state.pips;
    g.tick(2);
    expect(g.state.pips).toBeCloseTo(before + perSec * 2);
    g.state.lastSeen = now;
    const away = g.applyOffline(now + 3600_000)!;
    expect(away.earned).toBeCloseTo(perSec * 3600);
    expect(g.buyBill(7)).toBe(false);
  });

  it('bigger bills cost less per dollar, and prices follow the hand die', () => {
    const g = new Game(newState(), high);
    expect(g.billPrice(100) / 100).toBeLessThan(g.billPrice(1));
    const coinPrice = g.billPrice(1);
    g.state.handTier = 1;
    expect(g.billPrice(1)).toBeGreaterThan(coinPrice);
    expect(BILLS.length).toBe(BAL.billBulkDiscount.length);
  });

  it('round-trips the case and the bills through a save', () => {
    const g = new Game(newState(), high);
    g.state.coinCase.phoenix = 2;
    g.state.bills['20'] = 3;
    const copy = importSave(exportSave(g.state))!;
    expect(copy.coinCase.phoenix).toBe(2);
    expect(copy.bills['20']).toBe(3);
    expect(Object.keys(copy.coinCase).length).toBe(THEMED_COINS.length);
  });
});
