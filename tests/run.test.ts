import { describe, expect, it } from 'vitest';
import { COINS, HANDS, LADDER, RULES, type BossId, type Item, type RelicId } from '../src/run/data';
import { findHand } from '../src/run/hands';
import { Run, newRun, type TableDie } from '../src/run/run';
import { autoplay } from '../src/run/bot';
import { makeRng } from '../src/run/rng';
import { newMeta, settleRun, startRun, unlock } from '../src/run/meta';
import { parseRunSave, serializeRunSave } from '../src/run/save';

const D = (id: (typeof LADDER)[number], face: number, extra: Partial<Item> = {}): TableDie => ({ item: { uid: 900 + Math.floor(Math.random() * 1e6), kind: 'die', size: LADDER.indexOf(id), ...extra }, face });
const C = (denom: number, heads: boolean, extra: Partial<Item> = {}): TableDie => ({ item: { uid: 900 + Math.floor(Math.random() * 1e6), kind: 'coin', size: denom, ...extra }, face: heads ? 1 : 0 });

/** A run in its first round with this exact table. */
function table(dice: TableDie[], opts: { relics?: RelicId[]; boss?: BossId; money?: number } = {}): Run {
  const run = new Run(newRun(7));
  const s = run.state;
  if (opts.boss) {
    s.round = 2;
    s.boss = opts.boss;
  }
  s.relics = opts.relics ?? [];
  run.playRound();
  s.table = dice;
  if (opts.money !== undefined) s.money = opts.money;
  return run;
}
const all = (run: Run) => run.state.table.map((_, i) => i);
const f = (...faces: number[]) => faces.map((face) => ({ size: 1, face }));

describe('hand types', () => {
  it('finds each hand type, strongest first', () => {
    expect(findHand(f(3, 3, 3, 3, 3))!.id).toBe('five');
    expect(findHand(f(3, 3, 3, 3, 1))!.id).toBe('four');
    expect(findHand(f(2, 3, 4, 5, 6))!.id).toBe('longStraight');
    expect(findHand(f(2, 2, 5, 5, 5))!.id).toBe('fullHouse');
    expect(findHand(f(1, 1, 3, 5, 6))!.id).toBe('matched');
    expect(findHand([{ size: 1, face: 1 }, { size: 2, face: 2 }, { size: 1, face: 3 }, { size: 1, face: 4 }, { size: 1, face: 6 }])!.id).toBe('straight');
    expect(findHand(f(4, 4, 4, 1))!.id).toBe('triple');
    expect(findHand(f(4, 4, 1, 1))!.id).toBe('twoPair');
    expect(findHand(f(4, 4, 1))!.id).toBe('pair');
    expect(findHand(f(4, 6, 1))!.id).toBe('high');
    expect(findHand([])).toBeNull();
  });

  it('only the dice in the hand score', () => {
    const h = findHand(f(5, 2, 5, 6))!;
    expect(h.id).toBe('pair');
    expect(h.scoring).toEqual([0, 2]);
    expect(findHand(f(4, 6, 1))!.scoring).toEqual([1]);
  });

  it('counts pairs in the scoring dice', () => {
    expect(findHand(f(4, 4, 1, 1))!.pairs).toBe(2);
    expect(findHand(f(2, 2, 5, 5, 5))!.pairs).toBe(2);
    expect(findHand(f(4, 4))!.pairs).toBe(1);
  });

  it('every hand type has a definition', () => {
    expect(HANDS).toHaveLength(10);
  });
});

describe('scoring', () => {
  it('matches the design example: 5, 5, a 2 and a heads Dwarf nugget with Tobble scores 160', () => {
    const run = table([D('d6', 5), D('d6', 5), D('d6', 2), C(2, true)], { relics: ['tobble'] });
    const r = run.evaluate(all(run));
    expect(r.hand!.id).toBe('pair');
    expect(r.chips).toBe(20);
    expect(r.mult).toBe(8);
    expect(r.total).toBe(160);
  });

  it('coins never form hand types, and tails coins add nothing', () => {
    const run = table([C(1, true), C(1, true), C(0, false), D('d6', 4)]);
    const r = run.evaluate(all(run));
    expect(r.hand!.id).toBe('high');
    expect(r.chips).toBe(5 + 4);
    expect(r.mult).toBe(1 + COINS[1].mult * 2);
  });

  it('only coins scores nothing', () => {
    const run = table([C(4, true)]);
    expect(run.evaluate([0]).total).toBe(0);
  });

  it('the token coin pays on both faces', () => {
    const run = table([D('d6', 4), C(2, true, { token: true }), C(2, false, { token: true })]);
    expect(run.evaluate(all(run)).mult).toBe(1 + 2 + 1);
  });

  it('hand levels add Chips and Mult', () => {
    const run = table([D('d6', 3), D('d6', 3)]);
    run.state.levels.pair = 3;
    const r = run.evaluate(all(run));
    expect(r.chips).toBe(10 + 2 * 15 + 6);
    expect(r.mult).toBe(2 + 2 * 1);
  });

  it('gilded dice and themed dice add their extras', () => {
    const run = table([D('d6', 3, { gild: 5 }), D('d6', 3, { theme: 'moss' }), D('d6', 2, { theme: 'cheese' }), D('d6', 2)]);
    const r = run.evaluate(all(run));
    expect(r.hand!.id).toBe('twoPair');
    expect(r.chips).toBe(20 + 3 + 5 + 3 + 3 + 2 + 2);
    expect(r.cash).toBe(1);
  });

  it('a Star die sometimes multiplies Mult, never in a preview', () => {
    const run = table([D('d6', 3, { theme: 'star' }), D('d6', 3)]);
    expect(run.evaluate(all(run)).mult).toBe(2);
    const lucky = makeRng(1);
    lucky.next = () => 0;
    expect(run.evaluate(all(run), lucky).mult).toBe(3);
  });
});

describe('the round', () => {
  it('fills the table from the bag and draws without replacement', () => {
    const run = new Run(newRun(3));
    run.playRound();
    const s = run.state;
    expect(s.table).toHaveLength(RULES.tableSize);
    expect(s.draw).toHaveLength(s.bag.length - RULES.tableSize);
    expect(new Set(s.table.map((d) => d.item.uid)).size).toBe(RULES.tableSize);
    expect(s.scoresLeft).toBe(RULES.scores);
    expect(s.swapsLeft).toBe(RULES.swaps);
  });

  it('dice show a real face and coins show heads or tails', () => {
    const run = new Run(newRun(11));
    run.playRound();
    for (const d of run.state.table) {
      if (d.item.kind === 'coin') expect([0, 1]).toContain(d.face);
      else expect(d.face).toBeGreaterThanOrEqual(1);
    }
  });

  it('a swap sends dice to the discard and draws new ones', () => {
    const run = new Run(newRun(3));
    run.playRound();
    const s = run.state;
    const gone = [s.table[0].item.uid, s.table[1].item.uid];
    expect(run.swap([0, 1])).toHaveLength(2);
    expect(s.discard).toEqual(gone);
    expect(s.table).toHaveLength(RULES.tableSize);
    expect(s.swapsLeft).toBe(RULES.swaps - 1);
  });

  it('reshuffles the discard when the bag runs dry', () => {
    const run = new Run(newRun(3));
    run.playRound();
    const s = run.state;
    s.target = 1e9;
    for (let i = 0; i < 3; i++) run.swap([0, 1, 2, 3, 4]);
    expect(s.table).toHaveLength(RULES.tableSize);
    expect(s.draw.length + s.discard.length + s.table.length).toBe(s.bag.length);
  });

  it('refuses bad selections', () => {
    const run = new Run(newRun(3));
    run.playRound();
    expect(run.score([])).toBeNull();
    expect(run.score([0, 1, 2, 3, 4, 5])).toBeNull();
    expect(run.score([0, 0])).toBeNull();
    expect(run.score([99])).toBeNull();
  });

  it('clearing the target pays the reward, a dollar per Score left and interest', () => {
    const run = table([D('d6', 6), D('d6', 6), D('d6', 6), D('d6', 6), D('d6', 6)], { money: 12 });
    const r = run.score(all(run))!;
    expect(r.total).toBeGreaterThan(run.state.target);
    expect(run.state.phase).toBe('cashout');
    expect(run.state.cashout).toEqual({ reward: 3, scoresLeft: 3, interest: 2, bonus: 0, total: 8 });
    run.collect();
    expect(run.state.money).toBe(20);
    expect(run.state.phase).toBe('shop');
  });

  it('interest stops at $5, or $10 with Marlo', () => {
    const run = table([]);
    expect(run.interest(100)).toBe(5);
    run.state.relics = ['marlo'];
    expect(run.interest(100)).toBe(10);
    expect(run.interest(14)).toBe(2);
  });

  it('running out of Scores below the target ends the run', () => {
    const run = new Run(newRun(3));
    run.playRound();
    run.state.target = 1e9;
    for (let i = 0; i < RULES.scores; i++) run.score([0]);
    expect(run.state.phase).toBe('lost');
    expect(run.antesCleared()).toBe(0);
  });

  it('targets grow by Ante and round', () => {
    const run = new Run(newRun(3));
    expect(run.targetFor(0)).toBe(RULES.targets[0]);
    expect(run.targetFor(1)).toBe(RULES.targets[0] * RULES.bigMult);
    run.state.ante = 9;
    expect(run.anteBase()).toBeGreaterThan(RULES.targets[7]);
  });

  it('the same seed plays the same run', () => {
    const a = new Run(newRun(42));
    const b = new Run(newRun(42));
    expect(autoplay(a)).toEqual(autoplay(b));
    expect(a.state.money).toBe(b.state.money);
  });
});

describe('crew and relics', () => {
  it('Pip makes coins land heads more often', () => {
    const run = table([], { relics: ['pip'] });
    const coin: Item = { uid: 1, kind: 'coin', size: 0 };
    let heads = 0;
    for (let i = 0; i < 2000; i++) heads += run.rollItem(coin).face;
    expect(heads / 2000).toBeGreaterThan(0.65);
  });

  it('Wren rerolls a lowest face once', () => {
    const run = table([], { relics: ['wren'] });
    let charmed = 0;
    for (let i = 0; i < 500; i++) {
      const d = run.rollItem({ uid: 1, kind: 'die', size: 0 });
      if (d.charmed !== undefined) {
        charmed++;
        expect(d.charmed).toBe(1);
      }
    }
    expect(charmed).toBeGreaterThan(50);
  });

  it('Loaded oil: a die never rolls its lowest face', () => {
    const run = table([]);
    for (let i = 0; i < 300; i++) expect(run.rollItem({ uid: 1, kind: 'die', size: 0, loaded: true }).face).toBeGreaterThan(1);
  });

  it('Loaded Cup and Bigger table grow the table', () => {
    const run = table([], { relics: ['cup'] });
    run.state.deeds = ['table'];
    expect(run.tableSize()).toBe(RULES.tableSize + 2);
  });

  it('Snake Eyes adds Mult for each scoring 1', () => {
    const run = table([D('d6', 1), D('d6', 1)], { relics: ['snake'] });
    expect(run.evaluate(all(run)).mult).toBe(2 + 2 * RULES.snakeMult);
  });

  it('The Long Straw doubles Mult on straights only', () => {
    const run = table([D('d6', 1), D('d6', 2), D('d6', 3), D('d6', 4)], { relics: ['straw'] });
    expect(run.evaluate(all(run)).mult).toBe(8);
    const pair = table([D('d6', 1), D('d6', 1)], { relics: ['straw'] });
    expect(pair.evaluate(all(pair)).mult).toBe(2);
  });

  it('Tip Jar pays for tails coins', () => {
    const run = table([D('d6', 4), C(0, false), C(0, false)], { relics: ['tipjar'] });
    expect(run.evaluate(all(run)).cash).toBe(2);
  });

  it('Fat Wallet adds Mult for money held', () => {
    const run = table([D('d6', 4)], { relics: ['wallet'], money: 23 });
    expect(run.evaluate(all(run)).mult).toBe(1 + 4);
  });

  it('Silver Thimble multiplies for heads coins', () => {
    const run = table([D('d6', 4), C(0, true)], { relics: ['thimble'] });
    expect(run.evaluate(all(run)).mult).toBeCloseTo((1 + 1) * 1.2);
  });

  it('Dog-eared Ledger adds Chips for top faces', () => {
    const run = table([D('d6', 6), D('d6', 6)], { relics: ['scholar'] });
    expect(run.evaluate(all(run)).chips).toBe(10 + 12 + 2 * RULES.scholarChips);
  });

  it('Goblin Crown doubles Mult when 5 dice score', () => {
    const run = table([D('d6', 1), D('d6', 2), D('d6', 3), D('d6', 4), D('d6', 5)], { relics: ['crown'] });
    expect(run.evaluate(all(run)).mult).toBe(6 * 2);
  });

  it('the Sand Glass grows each round cleared', () => {
    const run = table([D('d6', 6), D('d6', 6), D('d6', 6), D('d6', 6), D('d6', 6)], { relics: ['hourglass'] });
    run.score(all(run));
    expect(run.state.relicState.hourglass).toBe(RULES.hourglassMult);
  });

  it('crew fire left to right, so order matters', () => {
    const a = table([D('d6', 1), D('d6', 2), D('d6', 3), D('d6', 4)], { relics: ['straw', 'wallet'], money: 10 });
    const b = table([D('d6', 1), D('d6', 2), D('d6', 3), D('d6', 4)], { relics: ['wallet', 'straw'], money: 10 });
    expect(a.evaluate(all(a)).mult).toBe(4 * 2 + 2);
    expect(b.evaluate(all(b)).mult).toBe((4 + 2) * 2);
    expect(b.moveRelic(1, 0)).toBe(true);
    expect(b.state.relics).toEqual(['straw', 'wallet']);
  });
});

describe('bosses', () => {
  it('The Pickpocket takes $1 per Score', () => {
    const run = table([D('d4', 1), D('d4', 2), D('d4', 3)], { boss: 'pickpocket', money: 5 });
    run.state.target = 1e9;
    run.score([0]);
    expect(run.state.money).toBe(4);
  });

  it('The Blank Mint: every coin lands tails', () => {
    const run = table([], { boss: 'mint', relics: ['pip'] });
    for (let i = 0; i < 100; i++) expect(run.rollItem({ uid: 1, kind: 'coin', size: 0 }).face).toBe(0);
  });

  it('The Manacle shrinks the table and The Stickler takes Swaps', () => {
    expect(table([], { boss: 'manacle' }).tableSize()).toBe(RULES.tableSize - 1);
    const st = table([], { boss: 'stickler' });
    expect(st.state.swapsLeft).toBe(0);
    expect(st.swap([0])).toBeNull();
  });

  it('The Dwarf King: d4 and d6 add no Chips', () => {
    const run = table([D('d6', 5), D('d6', 5)], { boss: 'dwarf' });
    expect(run.evaluate(all(run)).chips).toBe(10);
  });

  it('The Eye: a repeated hand type scores nothing', () => {
    const run = table([D('d6', 5), D('d6', 5), D('d6', 2), D('d6', 2), D('d6', 1)], { boss: 'eye' });
    run.state.target = 1e9;
    expect(run.score([0, 1])!.total).toBeGreaterThan(0);
    const again = run.evaluate([0, 1]);
    expect(again.blocked).toBeTruthy();
    expect(again.total).toBe(0);
  });

  it('The Arm lowers the level of the hand you Score', () => {
    const run = table([D('d6', 5), D('d6', 5), D('d6', 2)], { boss: 'arm' });
    run.state.target = 1e9;
    run.state.levels.pair = 3;
    run.score([0, 1]);
    expect(run.state.levels.pair).toBe(2);
  });

  it('The Hoard has a bigger target and pays more', () => {
    const run = table([D('d6', 6), D('d6', 6), D('d6', 6), D('d6', 6), D('d6', 6)], { boss: 'hoard' });
    expect(run.state.target).toBe(RULES.targets[0] * 3);
    run.score(all(run));
    expect(run.state.cashout!.bonus).toBe(RULES.hoardBonus);
  });

  it('The Hoard never shows up in the first Ante', () => {
    for (let seed = 0; seed < 60; seed++) expect(new Run(newRun(seed)).state.boss).not.toBe('hoard');
  });

  it('boss rules only apply in the boss round', () => {
    const run = new Run(newRun(5));
    run.state.boss = 'manacle';
    expect(run.tableSize()).toBe(RULES.tableSize);
  });
});

function inShop(money = 100, relics: RelicId[] = []): Run {
  const run = table([D('d6', 6), D('d6', 6), D('d6', 6), D('d6', 6), D('d6', 6)], { relics });
  run.score(all(run));
  run.collect();
  run.state.money = money;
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

  it('crew need a free chair', () => {
    const run = inShop(100, ['pip', 'marlo', 'wren', 'tobble', 'cup']);
    run.state.stall[0] = { offer: { kind: 'relic', id: 'straw' }, price: 7, sold: false };
    expect(run.buyStall(0)).toBe(false);
    run.sellRelic(0);
    expect(run.buyStall(0)).toBe(true);
  });

  it('selling pays half, plus $2 with Marlo', () => {
    const run = inShop(0, ['straw', 'marlo']);
    run.sellRelic(0);
    expect(run.state.money).toBe(3 + RULES.marloSellBonus);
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

  it('the Forge merges two matching dice into the next size', () => {
    const run = inShop(10);
    const [a, b] = run.state.bag.filter((x) => x.kind === 'die' && x.size === 0);
    const out = run.forge(a.uid, b.uid)!;
    expect(out.size).toBe(1);
    expect(run.state.money).toBe(10 - RULES.forgeCost);
    expect(run.state.bag.find((x) => x.uid === a.uid)).toBeUndefined();
  });

  it('the Forge will not merge different sizes; Old Marrow forges free with +3 Chips', () => {
    const run = inShop(0, ['marrow']);
    const d4 = run.state.bag.find((x) => x.kind === 'die' && x.size === 0)!;
    const d6 = run.state.bag.find((x) => x.kind === 'die' && x.size === 1)!;
    expect(run.canForge(d4.uid, d6.uid)).toBe(false);
    const [a, b] = run.state.bag.filter((x) => x.kind === 'die' && x.size === 0);
    expect(run.forge(a.uid, b.uid)!.gild).toBe(RULES.marrowChips);
  });

  it('coins forge up to the next denomination', () => {
    const run = inShop(10);
    const [a, b] = run.state.bag.filter((x) => x.kind === 'coin' && x.size === 1);
    expect(run.forge(a.uid, b.uid)!.size).toBe(2);
  });

  it('charms change the bag and the hand levels', () => {
    const run = inShop();
    const s = run.state;
    const die = s.bag.find((x) => x.kind === 'die')!;
    s.charms = [{ id: 'gild' }, { id: 'ledger', hand: 'triple' }];
    expect(run.useCharm(0, die.uid)).toBe(true);
    expect(die.gild).toBe(RULES.gildChips);
    expect(run.useCharm(0)).toBe(true);
    expect(s.levels.triple).toBe(2);
    s.charms = [{ id: 'melt' }, { id: 'duplicate' }, { id: 'recast' }];
    const n = s.bag.length;
    run.useCharm(0, die.uid);
    expect(s.bag).toHaveLength(n - 1);
    const other = s.bag[0];
    run.useCharm(0, other.uid);
    expect(s.bag).toHaveLength(n);
    const size = other.size;
    run.useCharm(0, other.uid);
    expect(other.size).toBe(size + 1);
  });

  it('a deed is permanent for the run', () => {
    const run = inShop();
    run.state.deedOffer = 'score';
    expect(run.buyDeed()).toBe(true);
    expect(run.buyDeed()).toBe(false);
    expect(run.scoresPerRound()).toBe(RULES.scores + 1);
  });

  it('Haggler makes the shop cheaper', () => {
    const run = inShop();
    run.state.deeds = ['haggle'];
    expect(run.offerPrice({ kind: 'relic', id: 'straw' })).toBe(5);
  });

  it('leaving the shop moves to the next round, and a new Ante after the boss', () => {
    const run = inShop();
    run.leaveShop();
    expect(run.state.phase).toBe('blind');
    expect(run.state.round).toBe(1);
    run.state.round = 2;
    run.state.phase = 'shop';
    run.leaveShop();
    expect(run.state.ante).toBe(2);
    expect(run.state.round).toBe(0);
  });
});

describe('whole runs', () => {
  it('the bot plays many seeds to the end without getting stuck', () => {
    let wins = 0;
    let furthest = 0;
    for (let seed = 0; seed < 40; seed++) {
      const run = new Run(newRun(seed));
      const r = autoplay(run);
      expect(['lost', 'won']).toContain(run.state.phase);
      furthest = Math.max(furthest, r.ante);
      if (r.won) wins++;
    }
    // A greedy bot should get past the first Antes but rarely win.
    expect(furthest).toBeGreaterThanOrEqual(5);
    expect(wins).toBeLessThan(20);
  });

  it('winning the last boss ends the run, and endless can follow', () => {
    const run = table([D('d6', 6), D('d6', 6), D('d6', 6), D('d6', 6), D('d6', 6)], { boss: 'mint' });
    run.state.ante = RULES.antes;
    run.state.target = 1;
    run.score(all(run));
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
    expect(run.relicPool()).not.toContain('thimble');
  });

  it('starting bags differ', () => {
    const meta = newMeta();
    meta.unlocked = ['purse', 'bone', 'banker'];
    const purse = new Run(startRun(meta, 'purse', 1));
    expect(purse.state.relics).toEqual(['pip']);
    const bone = new Run(startRun(meta, 'bone', 1));
    expect(bone.state.bag.filter((x) => x.kind === 'die').every((x) => x.size === 1)).toBe(true);
    expect(bone.scoresPerRound()).toBe(RULES.scores + 1);
    expect(new Run(startRun(meta, 'banker', 1)).state.money).toBe(RULES.startMoney + 10);
  });

  it('a save round-trips, and junk loads as a fresh save', () => {
    const meta = newMeta();
    meta.embers = 4;
    const run = new Run(newRun(5));
    run.playRound();
    const back = parseRunSave(serializeRunSave({ meta, run: run.state }));
    expect(back.meta.embers).toBe(4);
    expect(back.run).toEqual(run.state);
    // The restored run keeps rolling the same numbers.
    const a = new Run(back.run!);
    const b = new Run(JSON.parse(JSON.stringify(run.state)));
    expect(a.swap([0])).toEqual(b.swap([0]));
    expect(parseRunSave('nonsense').run).toBeNull();
    expect(parseRunSave(JSON.stringify({ meta: { version: 9 }, run: { version: 9 } })).meta.embers).toBe(0);
  });
});
