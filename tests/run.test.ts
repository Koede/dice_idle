import { describe, expect, it } from 'vitest';
import { COINS, LADDER, RULES, facesOf, type BossId, type DieId, type Item, type RelicId } from '../src/run/data';
import { linkChance, resolveRow, rowOdds, slotFaces, throwRow, type Landing, type RowCtx, type RowSpec } from '../src/run/row';
import { Run, newRun } from '../src/run/run';
import { autoplay } from '../src/run/bot';
import { makeRng } from '../src/run/rng';
import { newMeta, settleRun, startRun, unlock } from '../src/run/meta';
import { parseRunSave, serializeRunSave } from '../src/run/save';

let uid = 1000;
const D = (size: DieId, extra: Partial<Item> = {}): Item => ({ uid: uid++, kind: 'die', size: LADDER.indexOf(size), ...extra });
const C = (denom: number, extra: Partial<Item> = {}): Item => ({ uid: uid++, kind: 'coin', size: denom, ...extra });

/** A row with exactly these dice (no empty slots unless null is given). */
const row = (slots: (Item | null)[], gaps: Item[][] = []): RowSpec => ({
  slots,
  gaps: Array.from({ length: slots.length - 1 }, (_, g) => gaps[g] ?? []),
});
const ctx = (o: Partial<RowCtx> = {}): RowCtx => ({ relics: [], boss: null, marks: {}, money: 0, chainLevels: {}, hole: -1, ...o });
const land = (faces: (number | null)[], coins: boolean[][] = [], shine: boolean[] = []): Landing => ({
  faces,
  shine: faces.map((_, i) => shine[i] ?? false),
  coins: Array.from({ length: faces.length - 1 }, (_, g) => coins[g] ?? []),
  wren: null,
});
const score = (spec: RowSpec, faces: (number | null)[], c: Partial<RowCtx> = {}, coins: boolean[][] = []) =>
  resolveRow(spec, land(faces, coins), ctx(c));

describe('links and chains', () => {
  it('two dice link when their faces are 2 or less apart, and 1s never link', () => {
    expect(linkChance(facesOf({ size: 0 }), facesOf({ size: 0 }))).toBeCloseTo(9 / 16);
    expect(linkChance(facesOf({ size: 1 }), facesOf({ size: 1 }))).toBeCloseTo(19 / 36);
  });

  it('linked dice form one chain: faces times the chain Mult', () => {
    const r = score(row([D('d6'), D('d6'), D('d6')]), [3, 4, 6]);
    expect(r.chains).toHaveLength(1);
    expect(r.chains[0].chips).toBe(13);
    expect(r.chains[0].mult).toBe(4);
    expect(r.total).toBe(52);
    expect(r.longest).toBe(3);
  });

  it('faces 3 or more apart stay as lone dice', () => {
    const r = score(row([D('d6'), D('d6')]), [2, 5]);
    expect(r.chains.map((c) => c.slots.length)).toEqual([1, 1]);
    expect(r.seams[0].cut).toBe('apart');
    expect(r.total).toBe(7);
  });

  it('a 1 is a dud: it scores nothing and cuts both of its gaps', () => {
    const r = score(row([D('d6'), D('d6'), D('d6')]), [2, 1, 2]);
    expect(r.duds).toEqual([false, true, false]);
    expect(r.seams.map((s) => s.cut)).toEqual(['dud', 'dud']);
    expect(r.bust).toBe(false);
    expect(r.total).toBe(4);
  });

  it('two duds in one throw is a Bust and scores nothing; the Iron Helmet needs three', () => {
    const spec = row([D('d6'), D('d6'), D('d6'), D('d6')]);
    const r = score(spec, [1, 4, 4, 1]);
    expect(r.bust).toBe(true);
    expect(r.total).toBe(0);
    expect(r.longest).toBe(0);
    const h = score(spec, [1, 4, 4, 1], { relics: ['helmet'] });
    expect(h.bust).toBe(false);
    expect(h.total).toBe(8 * 2 * 2);
  });

  it('each empty slot gives every chain of 2 or more +1 Mult, but a hole does not, and lone dice do not', () => {
    const spec = row([D('d6'), D('d6'), null, null, null]);
    expect(score(spec, [4, 5, null, null, null]).total).toBe(9 * (2 + 3));
    expect(score(spec, [4, 5, null, null, null], { hole: 2 }).total).toBe(9 * (2 + 2));
    expect(score(row([D('d6'), null, null]), [4, null, null]).total).toBe(4);
  });

  it('the whole row in one chain of 4 or more is a Clean sweep: x2 for the throw', () => {
    const r = score(row([D('d6'), D('d6'), D('d6'), D('d8')]), [3, 5, 3, 5]);
    expect(r.sweep).toBe(true);
    expect(r.total).toBe(16 * 7 * 2);
    expect(score(row([D('d6'), D('d6'), D('d6')]), [3, 5, 3]).sweep).toBe(false);
  });
});

describe('coins', () => {
  it('a heads coin links far-apart dice, adds its Chips, and makes a Bridge', () => {
    const spec = row([D('d6'), D('d6')], [[C(1)]]);
    const r = score(spec, [2, 6], {}, [[true]]);
    expect(r.seams[0].why).toBe('coin');
    expect(r.chains[0].combos).toContain('bridge');
    expect(r.chains[0].chips).toBe(2 + 6 + COINS[1].chips);
    expect(r.chains[0].mult).toBe(2 + RULES.bridgeMult);
    expect(score(spec, [2, 6], {}, [[false]]).total).toBe(8);
  });

  it('a stack of coins links if any one lands heads', () => {
    const spec = row([D('d6'), D('d6')], [[C(0), C(0), C(0)]]);
    expect(score(spec, [2, 6], {}, [[false, false, true]]).seams[0].linked).toBe(true);
    expect(score(spec, [2, 6], {}, [[false, false, false]]).seams[0].linked).toBe(false);
  });

  it('the token coin always links: 2 Chips on heads, 1 on tails', () => {
    const spec = row([D('d6'), D('d6')], [[C(2, { token: true })]]);
    const r = score(spec, [2, 6], {}, [[false]]);
    expect(r.seams[0].linked).toBe(true);
    expect(r.chains[0].chips).toBe(9);
  });

  it('a heads coin next to a dud adds nothing', () => {
    const r = score(row([D('d6'), D('d6')], [[C(4)]]), [1, 6], {}, [[true]]);
    expect(r.seams[0].linked).toBe(false);
    expect(r.total).toBe(6);
  });
});

describe('the felt', () => {
  it('the Gold slot counts its face twice', () => {
    expect(score(row([D('d6')]), [5], { marks: { gold: 0 } }).total).toBe(10);
  });

  it('a Lantern gap always links and a Thorn gap never does', () => {
    expect(score(row([D('d6'), D('d6')]), [2, 6], { marks: { lantern: 0 } }).seams[0].why).toBe('lantern');
    expect(score(row([D('d6'), D('d6')]), [3, 3], { marks: { thorn: 0 } }).seams[0].cut).toBe('thorn');
  });
});

describe('combos', () => {
  it('Twins: every face matches, x2 (x3 with the Silver Mirror)', () => {
    const spec = row([D('d6'), D('d6'), D('d6')]);
    expect(score(spec, [4, 4, 4]).chains[0].combos).toEqual(['twins']);
    expect(score(spec, [4, 4, 4]).total).toBe(12 * 4 * 2);
    expect(score(spec, [4, 4, 4], { relics: ['mirror'] }).total).toBe(12 * 4 * 3);
  });

  it('Stair: faces step by one, 3 or more dice, x2 (x3 with the Long Straw)', () => {
    const spec = row([D('d6'), D('d6'), D('d6')]);
    expect(score(spec, [5, 4, 3]).chains[0].combos).toEqual(['stair']);
    expect(score(spec, [3, 4, 5]).total).toBe(12 * 4 * 2);
    expect(score(spec, [3, 4, 5], { relics: ['straw'] }).total).toBe(12 * 4 * 3);
    expect(score(row([D('d6'), D('d6')]), [3, 4]).chains[0].combos).toEqual([]);
  });

  it('Rainbow: every die a different size, x1.5; the Glass Prism lowers it to 2 dice at x2', () => {
    const r = score(row([D('d4'), D('d6'), D('d8')]), [3, 5, 3]);
    expect(r.chains[0].combos).toEqual(['rainbow']);
    expect(r.total).toBe(Math.floor(11 * 4 * 1.5));
    const p = score(row([D('d4'), D('d6')]), [3, 5], { relics: ['prism'] });
    expect(p.chains[0].combos).toEqual(['rainbow']);
    expect(p.total).toBe(8 * 2 * 2);
  });

  it('Tobble gives +3 Mult per combo; the Domino Box +4 for chains of 3 or more', () => {
    const spec = row([D('d6'), D('d6'), D('d6')]);
    expect(score(spec, [4, 4, 4], { relics: ['tobble'] }).total).toBe(12 * (4 + 3) * 2);
    expect(score(spec, [3, 5, 3], { relics: ['domino'] }).total).toBe(11 * 8);
  });

  it('Ledger pages add Mult for one chain length; the Fat Wallet adds Mult for money', () => {
    const spec = row([D('d6'), D('d6')]);
    expect(score(spec, [3, 5], { chainLevels: { 2: 2 } }).total).toBe(8 * 4);
    expect(score(spec, [3, 5], { relics: ['wallet'], money: 12 }).total).toBe(8 * 4);
  });
});

describe('bosses and relics', () => {
  it('the Viper makes 2s duds', () => {
    expect(score(row([D('d6'), D('d6')]), [2, 3], { boss: 'viper' }).duds).toEqual([true, false]);
  });

  it('the Giant takes the Chips from d12 and bigger', () => {
    expect(score(row([D('d12'), D('d6')]), [7, 6], { boss: 'giant' }).total).toBe(6 * 2);
  });

  it('the Miser pays nothing for chains under 3', () => {
    const spec = row([D('d6'), D('d6'), D('d6'), D('d6')]);
    expect(score(spec, [3, 3, 6, 2], { boss: 'miser' }).total).toBe(0);
    expect(score(spec, [3, 4, 6, 6], { boss: 'miser' }).total).toBeGreaterThan(0);
  });

  it('the Blank Mint makes every coin land tails', () => {
    const spec = row([D('d6'), D('d6')], [[C(0), C(0)]]);
    const l = throwRow(spec, ctx({ boss: 'mint' }), makeRng(3));
    expect(l.coins[0]).toEqual([false, false]);
  });

  it('the Snake Charm turns a 1 into a wild link', () => {
    const r = score(row([D('d6'), D('d6'), D('d6')]), [6, 1, 6], { relics: ['snake'] });
    expect(r.duds).toEqual([false, false, false]);
    expect(r.chains).toHaveLength(1);
    expect(r.seams[0].why).toBe('snake');
    // A 1 still counts toward a Bust.
    expect(score(row([D('d6'), D('d6'), D('d6')]), [1, 4, 1], { relics: ['snake'] }).bust).toBe(true);
  });

  it('Wren keeps the smallest die in the row from rolling a 1', () => {
    const spec = row([D('d8'), D('d4'), D('d6')]);
    expect(slotFaces(spec, ctx({ relics: ['wren'] }), 1)).toEqual([2, 3, 4]);
    expect(slotFaces(spec, ctx({ relics: ['wren'] }), 2)).toContain(1);
    expect(slotFaces(spec, ctx(), 1)).toContain(1);
  });

  it('Cheese dice pay $1 a link; the Tip Jar pays $1 a tails coin', () => {
    const spec = row([D('d6', { theme: 'cheese' }), D('d6')], [[C(0)]]);
    expect(score(spec, [3, 4], { relics: ['tipjar'] }, [[false]]).cash).toBe(2);
  });

  it('Moss dice reach 3 apart', () => {
    expect(score(row([D('d6', { theme: 'moss' }), D('d6')]), [2, 5]).seams[0].why).toBe('moss');
  });
});

describe('odds', () => {
  it('two d4s bust 1 time in 16', () => {
    const o = rowOdds(row([D('d4'), D('d4')]), ctx(), makeRng(1), 40000);
    expect(o.bust).toBeCloseTo(1 / 16, 2);
  });

  it('more dice: a bigger payout but a bigger chance to Bust', () => {
    const three = rowOdds(row([D('d6'), D('d6'), D('d6'), null, null]), ctx(), makeRng(2), 8000, 60);
    const five = rowOdds(row([D('d6'), D('d6'), D('d6'), D('d6'), D('d6')]), ctx(), makeRng(2), 8000, 60);
    expect(five.bust).toBeGreaterThan(three.bust * 2);
    expect(five.mean).toBeGreaterThan(three.mean);
    expect(five.high).toBeGreaterThan(three.high);
  });

  it('looking at the odds never changes what the throw will do', () => {
    const run = new Run(newRun(11));
    run.playRound();
    const dice = run.state.hand.filter((u) => run.item(u)!.kind === 'die').slice(0, 3);
    dice.forEach((u) => run.place(u));
    const twin = new Run(JSON.parse(JSON.stringify(run.state)));
    run.odds(500);
    expect(run.state.rng).toBe(twin.state.rng);
    expect(run.throwRow()!.result).toEqual(twin.throwRow()!.result);
  });
});

/** A run at a fresh table. */
function atTable(seed = 1, setup: (r: Run) => void = () => {}): Run {
  const run = new Run(newRun(seed));
  setup(run);
  run.playRound();
  return run;
}
const handDice = (run: Run) => run.state.hand.filter((u) => run.item(u)!.kind === 'die');
const handCoins = (run: Run) => run.state.hand.filter((u) => run.item(u)!.kind === 'coin');

describe('the table', () => {
  it('starts with a full hand, an empty row and 4 throws', () => {
    const run = atTable();
    const s = run.state;
    expect(s.hand).toHaveLength(RULES.hand);
    expect(s.row).toEqual([null, null, null, null, null]);
    expect(s.gaps).toHaveLength(4);
    expect(s.throwsLeft).toBe(RULES.throws);
    expect(s.draw.length + s.hand.length).toBe(s.bag.length);
  });

  it('tapping a die fills the next free slot; a coin needs a gap with dice on both sides', () => {
    const run = atTable(3, (r) => r.state.bag.push({ uid: 999, kind: 'coin', size: 0 }, { uid: 998, kind: 'coin', size: 0 }));
    const s = run.state;
    // Make sure there is a coin in the hand.
    if (!handCoins(run).length) s.hand[0] = 999;
    const coin = handCoins(run)[0];
    expect(run.place(coin)).toBe(false);
    const [a, b] = handDice(run);
    expect(run.place(a)).toBe(true);
    expect(run.place(b)).toBe(true);
    expect(s.row.slice(0, 2)).toEqual([a, b]);
    expect(run.place(coin)).toBe(true);
    expect(s.gaps[0]).toEqual([coin]);
    // Taking a die off sends its coins back too.
    expect(run.unplace(a)).toBe(true);
    expect(s.gaps[0]).toEqual([]);
    expect(s.hand).toContain(coin);
  });

  it('rearranging: dice move or swap between slots, a hand die can replace one, coins hop between gaps', () => {
    const run = atTable(3, (r) => r.state.bag.push({ uid: 999, kind: 'coin', size: 0 }, { uid: 998, kind: 'coin', size: 0 }));
    const s = run.state;
    s.hand = [...handDice(run), 999, 998];
    const [a, b, c, d] = handDice(run);
    run.place(a);
    run.place(b);
    run.place(c);
    run.place(999, 0);
    expect(s.gaps[0]).toEqual([999]);
    // Move a coin to another open gap; it can't go to a gap that isn't open.
    expect(run.moveCoin(999, 1)).toBe(true);
    expect(s.gaps).toEqual([[], [999], [], []]);
    expect(run.moveCoin(999, 3)).toBe(false);
    expect(run.moveCoin(999, 1)).toBe(false);
    // Swap two dice in the row: coins stay.
    expect(run.moveDie(0, 2)).toBe(true);
    expect(s.row.slice(0, 3)).toEqual([c, b, a]);
    expect(s.gaps[1]).toEqual([999]);
    // Move a die to an empty slot: the coins that lost a neighbor come back to the hand.
    expect(run.moveDie(2, 4)).toBe(true);
    expect(s.row).toEqual([c, b, null, null, a]);
    expect(s.gaps[1]).toEqual([]);
    expect(s.hand).toContain(999);
    // A die from the hand replaces the one in a slot; the old one goes to the hand.
    const before = run.piecesHeld();
    expect(run.swapInDie(d, 0)).toBe(true);
    expect(s.row[0]).toBe(d);
    expect(s.hand).toContain(c);
    expect(s.hand).not.toContain(d);
    expect(run.piecesHeld()).toBe(before);
    expect(run.swapInDie(c, 3)).toBe(false); // empty slot: use place
    expect(run.swapInDie(a, 0)).toBe(false); // not in the hand
  });

  it('a throw holds at most 6 pieces, unless the Coin sack frees the coins', () => {
    const run = atTable(4, (r) => {
      r.state.bag = [...Array(5)].map((_, i) => ({ uid: 500 + i, kind: 'die', size: 1 }) as Item).concat([...Array(5)].map((_, i) => ({ uid: 600 + i, kind: 'coin', size: 0 }) as Item));
    });
    const s = run.state;
    s.hand = [500, 501, 502, 503, 504, 600, 601];
    s.draw = [602, 603, 604];
    for (const u of [500, 501, 502, 503, 504]) run.place(u);
    expect(run.place(600)).toBe(true);
    expect(run.place(601)).toBe(false);
    expect(run.piecesUsed()).toBe(6);
    s.deeds.push('sack');
    expect(run.place(601)).toBe(true);
    expect(run.stackCap()).toBe(RULES.stackCap);
  });

  it('thrown pieces are spent and the hand refills from the bag without a reshuffle', () => {
    const run = atTable(5);
    const s = run.state;
    const thrown = handDice(run).slice(0, 4);
    thrown.forEach((u) => run.place(u));
    const drawBefore = s.draw.length;
    s.target = 1e9;
    const out = run.throwRow(land([3, 3, 3, 3, null]))!;
    expect(out.result.total).toBeGreaterThan(0);
    expect(s.spent).toEqual(thrown);
    expect(s.hand).toHaveLength(RULES.hand);
    expect(s.draw.length).toBe(drawBefore - 4);
    expect(s.throwsLeft).toBe(RULES.throws - 1);
    thrown.forEach((u) => expect(s.hand).not.toContain(u));
  });

  it('a Bust knocks a quarter off the Credit already at this table', () => {
    const run = atTable(6);
    const s = run.state;
    s.target = 1e9;
    s.roundScore = 100;
    handDice(run).slice(0, 3).forEach((u) => run.place(u));
    const out = run.throwRow(land([1, 1, 4, null, null]))!;
    expect(out.result.bust).toBe(true);
    expect(out.lost).toBe(25);
    expect(s.roundScore).toBe(75);
  });

  it('reaching the target pays out; running out of throws ends the run', () => {
    const run = atTable(7);
    const s = run.state;
    s.target = 1;
    handDice(run).slice(0, 2).forEach((u) => run.place(u));
    run.throwRow(land([4, 4, null, null, null]));
    expect(s.phase).toBe('cashout');
    expect(s.cashout!.throwsLeft).toBe((RULES.throws - 1) * RULES.perThrowLeft);
    expect(run.collect()).toBe(true);
    expect(s.phase).toBe('shop');

    const lose = atTable(8);
    lose.state.target = 1e9;
    lose.state.throwsLeft = 1;
    handDice(lose).slice(0, 1).forEach((u) => lose.place(u));
    lose.throwRow(land([4, null, null, null, null]));
    expect(lose.state.phase).toBe('lost');
  });

  it('the Gap boss makes the middle slot a hole', () => {
    const run = atTable(9, (r) => {
      r.state.round = 2;
      r.state.boss = 'gap';
    });
    const dice = handDice(run);
    for (const u of dice.slice(0, 4)) run.place(u);
    expect(run.state.row[2]).toBeNull();
    expect(run.place(dice[0], 2)).toBe(false);
  });

  it('felt marks never sit on the hole', () => {
    for (let seed = 0; seed < 40; seed++) {
      const run = atTable(seed, (r) => {
        r.state.round = 2;
        r.state.boss = 'gap';
      });
      const m = run.state.marks;
      expect(m.gold).not.toBe(2);
      expect([1, 2]).not.toContain(m.lantern);
      expect([1, 2]).not.toContain(m.thorn);
    }
  });
});

describe('a hand with no dice', () => {
  it('never starts a table stuck with only coins, and a coin-only hand pulls a die from the bag', () => {
    const bag: Item[] = [...Array(8)].map((_, i) => ({ uid: 700 + i, kind: 'coin', size: 0 }) as Item);
    bag.push(...[...Array(3)].map((_, i) => ({ uid: 800 + i, kind: 'die', size: 1 }) as Item));
    for (let seed = 0; seed < 60; seed++) {
      const run = new Run(newRun(seed));
      run.state.bag = bag.map((x) => ({ ...x }));
      run.playRound();
      expect(run.state.phase).toBe('table');
      expect(handDice(run).length).toBeGreaterThan(0);
      expect(run.state.hand.length + run.state.draw.length).toBe(11);
    }
    const run = new Run(newRun(3));
    run.state.bag = bag.map((x) => ({ ...x }));
    run.playRound();
    const s = run.state;
    s.marks = {};
    s.target = 1e9;
    // Throw dice one at a time: the table goes on while any die is left.
    for (let k = 0; k < 3; k++) {
      expect(s.phase).toBe('table');
      run.place(handDice(run)[0]);
      run.throwRow(land([4, null, null, null, null]));
    }
    expect(s.phase).toBe('lost');
    expect(s.throwsLeft).toBe(1);
  });
});

describe('Calls', () => {
  const ready = (seed: number, money = 20, relics: RelicId[] = []) => {
    const run = atTable(seed, (r) => {
      r.state.money = money;
      r.state.relics = relics;
    });
    run.state.target = 1e9;
    run.state.marks = {};
    handDice(run).slice(0, 4).forEach((u) => run.place(u));
    return run;
  };

  it('a won Call pays the stake back plus its odds', () => {
    const run = ready(10);
    expect(run.makeCall(2, 4)).toBe(true);
    expect(run.state.money).toBe(18);
    const out = run.throwRow(land([3, 4, 4, 5, null]))!;
    expect(out.call!.won).toBe(true);
    expect(run.state.money).toBe(18 + 2 * (1 + RULES.callPays[4]));
  });

  it('a lost Call keeps the stake, unless the Two-Dollar Bill saves it once per table', () => {
    const run = ready(11);
    run.makeCall(2, 3);
    run.throwRow(land([2, 6, 2, 6, null]));
    expect(run.state.money).toBe(18);
    const saved = ready(12, 20, ['twobill']);
    saved.makeCall(2, 3);
    expect(saved.throwRow(land([2, 6, 2, 6, null]))!.call!.saved).toBe(true);
    expect(saved.state.money).toBe(20);
    // Once per Ante: the next table of the same Ante gets no refund.
    expect(saved.state.twobillUsed).toBe(true);
  });

  it('a Bust loses the Call; one Call per table; a capped stake per Ante; Marlo pays one more', () => {
    const run = ready(13);
    expect(run.makeCall(RULES.callLimit + 1, 3)).toBe(false);
    run.makeCall(2, 3);
    expect(run.makeCall(1, 3)).toBe(false);
    expect(run.throwRow(land([1, 1, 4, 4, null]))!.call!.won).toBe(false);
    handDice(run).slice(0, 2).forEach((u) => run.place(u));
    expect(run.makeCall(1, 3)).toBe(false);
    const marlo = ready(14, 20, ['marlo']);
    expect(marlo.callPays(3)).toBe(RULES.callPays[3] + 1);
  });

  it('a Call can be taken back before the throw', () => {
    const run = ready(15);
    run.makeCall(3, 5);
    expect(run.cancelCall()).toBe(true);
    expect(run.state.money).toBe(20);
    expect(run.makeCall(3, 5)).toBe(true);
  });
});

/** A run in the shop with this much money and these relics. */
function inShop(money = 100, relics: RelicId[] = []): Run {
  const run = new Run(newRun(21));
  const s = run.state;
  s.relics = relics;
  s.money = money;
  s.phase = 'cashout';
  s.cashout = { reward: 0, throwsLeft: 0, interest: 0, bonus: 0, total: 0 };
  run.collect();
  return run;
}

describe('the shop', () => {
  it('offers three stall slots, two pouches and a deed', () => {
    const run = inShop();
    expect(run.state.stall).toHaveLength(RULES.stallSlots);
    expect(run.state.pouches).toHaveLength(RULES.pouchSlots);
    expect(run.state.deedOffer).not.toBeNull();
  });

  it('buying takes money and adds the item', () => {
    const run = inShop();
    const s = run.state;
    s.stall[0] = { offer: { kind: 'item', item: { uid: 0, kind: 'die', size: 3 } }, price: 6, sold: false };
    const before = s.bag.length;
    expect(run.buyStall(0)).toBe(true);
    expect(s.money).toBe(94);
    expect(s.bag).toHaveLength(before + 1);
    expect(run.buyStall(0)).toBe(false);
  });

  it('crew need a free seat', () => {
    const run = inShop(100, ['pip', 'marlo', 'wren', 'tobble', 'cup']);
    run.state.stall[0] = { offer: { kind: 'relic', id: 'straw' }, price: 6, sold: false };
    expect(run.buyStall(0)).toBe(false);
    run.sellRelic(0);
    expect(run.buyStall(0)).toBe(true);
  });

  it('rerolling costs more each time', () => {
    const run = inShop(10);
    expect(run.rerollCost()).toBe(3);
    run.reroll();
    expect(run.rerollCost()).toBe(4);
    expect(run.state.money).toBe(7);
  });

  it('a pouch opens a pick of choices', () => {
    const run = inShop();
    run.state.pouches[0] = { id: 'dice', sold: false };
    const bag = run.state.bag.length;
    expect(run.buyPouch(0)).toBe(true);
    expect(run.state.phase).toBe('pouch');
    expect(run.state.pouch!.choices).toHaveLength(3);
    expect(run.pickPouch(1)).toBe(true);
    expect(run.state.bag).toHaveLength(bag + 1);
    expect(run.state.phase).toBe('shop');
  });

  it('the Forge merges two matching dice; Old Marrow forges free with +3 Chips', () => {
    const run = inShop(10);
    const [a, b] = run.state.bag.filter((x) => x.kind === 'die' && x.size === 0);
    expect(run.forge(a.uid, b.uid)!.size).toBe(1);
    expect(run.state.money).toBe(10 - RULES.forgeCost);
    const free = inShop(0, ['marrow']);
    const d4 = free.state.bag.find((x) => x.kind === 'die' && x.size === 0)!;
    const d6 = free.state.bag.find((x) => x.kind === 'die' && x.size === 1)!;
    expect(free.canForge(d4.uid, d6.uid)).toBe(false);
    const [c, d] = free.state.bag.filter((x) => x.kind === 'die' && x.size === 0);
    expect(free.forge(c.uid, d.uid)!.gild).toBe(RULES.marrowChips);
  });

  it('charms change dice and chain levels', () => {
    const run = inShop();
    const s = run.state;
    const die = s.bag.find((x) => x.kind === 'die' && x.size === 1)!;
    s.charms = [{ id: 'oil' }, { id: 'shave' }, { id: 'gild' }];
    run.useCharm(0, die.uid);
    run.useCharm(0, die.uid);
    run.useCharm(0, die.uid);
    expect(facesOf(die)).toEqual([2, 3, 4, 5]);
    expect(die.gild).toBe(RULES.gildChips);
    s.charms = [{ id: 'ledger', len: 3 }, { id: 'melt' }, { id: 'duplicate' }];
    run.useCharm(0);
    expect(s.chainLevels[3]).toBe(1);
    const n = s.bag.length;
    run.useCharm(0, die.uid);
    expect(s.bag).toHaveLength(n - 1);
    run.useCharm(0, s.bag[0].uid);
    expect(s.bag).toHaveLength(n);
  });

  it('deeds: a longer row, an extra throw, the Coin sack', () => {
    const run = inShop();
    run.state.deedOffer = 'row';
    expect(run.buyDeed()).toBe(true);
    expect(run.buyDeed()).toBe(false);
    expect(run.rowSlots()).toBe(RULES.rowSlots + 1);
    run.state.deeds.push('throw');
    expect(run.throwsPerTable()).toBe(RULES.throws + 1);
    expect(run.sack()).toBe(false);
    run.state.deeds.push('sack');
    expect(run.sack()).toBe(true);
  });

  it('Haggler makes the shop cheaper', () => {
    const run = inShop();
    run.state.deeds = ['haggle'];
    expect(run.offerPrice({ kind: 'relic', id: 'straw' })).toBe(5);
  });

  it('leaving the shop moves to the next table, and a new Ante after the boss', () => {
    const run = inShop();
    run.leaveShop();
    expect(run.state.phase).toBe('blind');
    expect(run.state.round).toBe(1);
    run.state.round = 2;
    run.state.phase = 'shop';
    run.state.callStaked = 4;
    run.leaveShop();
    expect(run.state.ante).toBe(2);
    expect(run.state.round).toBe(0);
    expect(run.state.callStaked).toBe(0);
  });

  it('the Hoard and the Miser never show up in the first Ante', () => {
    const seen = new Set<BossId>();
    for (let seed = 0; seed < 300; seed++) seen.add(new Run(newRun(seed)).state.boss);
    expect(seen.has('hoard')).toBe(false);
    expect(seen.has('miser')).toBe(false);
    expect(seen.size).toBeGreaterThanOrEqual(4);
  });
});

describe('whole runs', () => {
  it('the bot plays many seeds to the end without getting stuck', () => {
    let furthest = 0;
    let wins = 0;
    for (let seed = 0; seed < 30; seed++) {
      const run = new Run(newRun(seed));
      const r = autoplay(run);
      expect(['lost', 'won']).toContain(run.state.phase);
      furthest = Math.max(furthest, r.ante);
      if (r.won) wins++;
    }
    expect(furthest).toBeGreaterThanOrEqual(4);
    expect(wins).toBeLessThan(15);
  });

  it('the same seed plays the same run', () => {
    const a = new Run(newRun(77));
    const b = new Run(newRun(77));
    autoplay(a);
    autoplay(b);
    expect(a.state).toEqual(b.state);
  });

  it('winning the last boss ends the run, and endless can follow', () => {
    const run = atTable(16);
    run.state.ante = RULES.antes;
    run.state.round = 2;
    run.state.target = 1;
    handDice(run).slice(0, 1).forEach((u) => run.place(u));
    run.throwRow(land([4, null, null, null, null]));
    run.collect();
    expect(run.state.phase).toBe('won');
    expect(run.continueEndless()).toBe(true);
    expect(run.state.phase).toBe('shop');
  });
});

describe('meta and save', () => {
  it('a finished run pays Embers once', () => {
    const meta = newMeta();
    const run = new Run(startRun(meta, 'plain', 9));
    autoplay(run);
    const e = settleRun(meta, run);
    expect(e).toBe(run.antesCleared() + (run.state.phase === 'won' ? RULES.winEmbers : 0));
    expect(meta.embers).toBe(e);
    expect(settleRun(meta, run)).toBe(0);
    expect(meta.runs).toBe(1);
  });

  it('Embers unlock relics into the shop and new starting bags', () => {
    const meta = newMeta();
    meta.embers = 10;
    expect(unlock(meta, 'snake')).toBe(true);
    expect(meta.embers).toBe(8);
    expect(unlock(meta, 'snake')).toBe(false);
    const run = new Run(startRun(meta, 'bone', 1));
    expect(run.state.start).toBe('plain');
    expect(run.relicPool()).toContain('snake');
    expect(run.relicPool()).not.toContain('prism');
  });

  it('starting bags differ', () => {
    const meta = newMeta();
    meta.unlocked = ['purse', 'bone', 'banker'];
    const purse = new Run(startRun(meta, 'purse', 1));
    expect(purse.state.relics).toEqual(['pip']);
    expect(purse.sack()).toBe(true);
    const bone = new Run(startRun(meta, 'bone', 1));
    expect(bone.state.bag.filter((x) => x.kind === 'die').every((x) => x.size === 1)).toBe(true);
    expect(new Run(startRun(meta, 'banker', 1)).state.money).toBe(RULES.startMoney + 10);
  });

  it('a save round-trips mid-table and keeps throwing the same numbers', () => {
    const meta = newMeta();
    meta.embers = 4;
    const run = new Run(newRun(5));
    run.playRound();
    handDice(run).slice(0, 3).forEach((u) => run.place(u));
    const back = parseRunSave(serializeRunSave({ meta, run: run.state }));
    expect(back.meta.embers).toBe(4);
    expect(back.run).toEqual(run.state);
    const a = new Run(back.run!);
    const b = new Run(JSON.parse(JSON.stringify(run.state)));
    expect(a.throwRow()).toEqual(b.throwRow());
    expect(parseRunSave('nonsense').run).toBeNull();
    // The first Run mode's save keeps its Embers but drops its old run.
    const old = parseRunSave(JSON.stringify({ meta: { ...newMeta(), embers: 7 }, run: { version: 1, bag: [], table: [] } }));
    expect(old.meta.embers).toBe(7);
    expect(old.run).toBeNull();
    expect(parseRunSave(JSON.stringify({ meta: { version: 9 }, run: { version: 1, bag: [], table: [] } })).run).toBeNull();
  });
});
