import { describe, expect, it } from 'vitest';
import { Game, newState } from '../src/core/game';
import { TOSS, isHighFace, normalizeToss, secondsToCharge } from '../src/core/toss';
import { normalize } from '../src/core/save';
import { tierOf } from '../src/core/data';

/** A game whose coin always comes up heads (rng near 1) or tails (rng 0). */
const heads = () => new Game(newState(1000), () => 0.99);
const tails = () => new Game(newState(1000), () => 0);

describe('toss: faces', () => {
  it('counts the top half as high', () => {
    expect(isHighFace(0, 1)).toBe(true);
    expect(isHighFace(0, 0)).toBe(false);
    const d6 = tierOf('d6');
    expect([1, 2, 3, 4, 5, 6].filter((f) => isHighFace(d6, f))).toEqual([4, 5, 6]);
    const d10 = tierOf('d10');
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((f) => isHighFace(d10, f))).toEqual([5, 6, 7, 8, 9]);
  });
});

describe('toss: charges', () => {
  it('starts full and spends one per toss', () => {
    const g = heads();
    expect(g.tossNow(1000).charges).toBe(TOSS.maxCharges);
    g.toss('high', 1000);
    expect(g.state.toss.charges).toBe(TOSS.maxCharges - 1);
  });

  it('refills over time up to the cap, and never goes backwards with the clock', () => {
    const g = heads();
    g.toss('low', 1000);
    expect(secondsToCharge(g.state.toss)).toBeCloseTo(TOSS.refillSeconds);
    g.tossNow(1000 + TOSS.refillSeconds * 1000);
    expect(g.state.toss.charges).toBeCloseTo(TOSS.maxCharges);
    g.tossNow(1000 + 1e9);
    expect(g.state.toss.charges).toBe(TOSS.maxCharges);
    g.tossNow(5); // the clock went back
    expect(g.state.toss.charges).toBe(TOSS.maxCharges);
  });

  it('refuses a toss when no charge is left', () => {
    const g = heads();
    g.state.toss.charges = 0.9;
    expect(g.toss('high', g.state.toss.at)).toBeNull();
    expect(g.state.toss.charges).toBeCloseTo(0.9);
  });
});

describe('toss: pot and streak', () => {
  it('a hit starts the pot at one table roll, and each hit multiplies it', () => {
    const g = heads();
    const base = g.tossBase();
    const a = g.toss('high', 1000)!;
    expect(a.hit).toBe(true);
    expect(a.pot).toBeCloseTo(base);
    const b = g.toss('high', 1000)!;
    expect(b.streak).toBe(2);
    expect(b.pot).toBeCloseTo(base * TOSS.growth);
    expect(g.state.pips).toBe(0); // nothing is paid until you bank
  });

  it('banking pays the pot and ends the streak', () => {
    const g = heads();
    g.toss('high', 1000);
    g.toss('high', 1000);
    const pot = g.state.toss.pot;
    expect(g.bankToss()).toBeCloseTo(pot);
    expect(g.state.pips).toBeCloseTo(pot);
    expect(g.state.totalPips).toBeCloseTo(pot);
    expect(g.state.toss.streak).toBe(0);
    expect(g.bankToss()).toBe(0);
  });

  it('a miss loses the pot but pays a small consolation', () => {
    const g = heads();
    g.toss('high', 1000);
    const pot = g.state.toss.pot;
    const r = g.toss('low', 1000)!; // the coin is heads, so low misses
    expect(r.hit).toBe(false);
    expect(r.lost).toBeCloseTo(pot);
    expect(r.paid).toBeCloseTo(g.tossBase() * TOSS.missShare);
    expect(g.state.pips).toBeCloseTo(r.paid);
    expect(g.state.toss.pot).toBe(0);
    expect(g.state.toss.streak).toBe(0);
  });

  it('a streak of maxStreak banks itself', () => {
    const g = heads();
    const base = g.tossBase();
    let last = null;
    for (let i = 0; i < TOSS.maxStreak; i++) last = g.toss('high', 1000)!;
    expect(last!.banked).toBe(true);
    expect(last!.paid).toBeCloseTo(base * TOSS.growth ** (TOSS.maxStreak - 1));
    expect(g.state.pips).toBeCloseTo(last!.paid);
    expect(g.state.toss.streak).toBe(0);
    expect(g.state.toss.best).toBe(TOSS.maxStreak);
  });

  it('tails calls match a tails coin', () => {
    const g = tails();
    expect(g.toss('low', 1000)!.hit).toBe(true);
    expect(g.toss('high', 1000)!.hit).toBe(false);
  });

  it('tosses the hand die, so a d6 pays on 4 to 6 for a high call', () => {
    const g = new Game(newState(1000), () => 0.99);
    g.state.handTier = tierOf('d6');
    g.state.handGrade = 0;
    const r = g.toss('high', 1000)!;
    expect(r.face).toBe(6);
    expect(r.hit).toBe(true);
  });

  it('is roughly fair', () => {
    const g = new Game(newState(1000));
    let hits = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      g.state.toss.charges = 1;
      if (g.toss('high', g.state.toss.at)!.hit) hits++;
    }
    expect(hits / n).toBeGreaterThan(0.46);
    expect(hits / n).toBeLessThan(0.54);
  });

  it('is worth about a table roll as the game grows', () => {
    const g = heads();
    g.state.upgrades.mult = 10;
    expect(g.tossBase()).toBeGreaterThanOrEqual(g.rollValue());
    expect(g.tossBase()).toBeGreaterThanOrEqual(1);
  });
});

describe('toss: unlock and saving', () => {
  it('shows up after a few table rolls', () => {
    const g = heads();
    expect(g.tossUnlocked()).toBe(false);
    g.state.rolls = TOSS.unlockRolls;
    expect(g.tossUnlocked()).toBe(true);
  });

  it('survives saving and loading, and cleans up bad data', () => {
    const g = heads();
    g.toss('high', 1000);
    const back = normalize(JSON.parse(JSON.stringify(g.state)));
    expect(back.toss.streak).toBe(1);
    expect(back.toss.pot).toBeCloseTo(g.state.toss.pot);
    expect(normalize({}).toss.charges).toBe(TOSS.maxCharges);
    const bad = normalizeToss({ charges: 99, streak: 50, pot: -3, at: 'x', best: 'y' }, 5000);
    expect(bad.charges).toBe(TOSS.maxCharges);
    expect(bad.streak).toBeLessThan(TOSS.maxStreak);
    expect(bad.pot).toBeGreaterThanOrEqual(0);
    expect(bad.best).toBe(0);
  });

  it('is kept through a Recast', () => {
    const g = heads();
    g.state.toss.best = 4;
    g.state.handTier = tierOf('d100');
    g.state.pips = 1e30;
    g.state.totalPips = 1e30;
    g.recast();
    expect(g.state.toss.best).toBe(4);
  });
});
