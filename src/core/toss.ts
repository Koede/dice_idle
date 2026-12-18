// The Toss side game: flip your hand die for a small bonus. Call high or low, swipe up to throw it.
// Hits grow a pot you may bank at any time; a miss loses the pot. Tosses are limited by charges that refill slowly.

import { DICE } from './data';

export interface TossState {
  /** Tosses ready to throw. Fractional while one is refilling. */
  charges: number;
  /** When `charges` was last brought up to date (ms). */
  at: number;
  /** The pot you are building, in Credit. 0 when there is no streak. */
  pot: number;
  /** Hits in a row. */
  streak: number;
  /** Longest streak ever. */
  best: number;
}

export const TOSS = {
  /** Most tosses you can store. */
  maxCharges: 6,
  /** Seconds for one toss to refill. */
  refillSeconds: 5,
  /** Each hit in a row multiplies the pot by this. */
  growth: 2.2,
  /** A streak this long banks itself. */
  maxStreak: 6,
  /** A miss still pays this share of a table roll. */
  missShare: 0.1,
  /** Table rolls before the Toss tab shows up. */
  unlockRolls: 12,
};

export type TossCall = 'high' | 'low';

export function newTossState(now = Date.now()): TossState {
  return { charges: TOSS.maxCharges, at: now, pot: 0, streak: 0, best: 0 };
}

/** Brings charges up to date. Never goes backwards if the clock does. */
export function refillToss(t: TossState, now = Date.now()): void {
  if (t.charges >= TOSS.maxCharges) {
    t.charges = TOSS.maxCharges;
    t.at = now;
    return;
  }
  const gained = Math.max(0, now - t.at) / 1000 / TOSS.refillSeconds;
  t.charges = Math.min(TOSS.maxCharges, t.charges + gained);
  t.at = now;
}

/** Seconds until the next charge, or 0 if full. */
export function secondsToCharge(t: TossState): number {
  if (t.charges >= TOSS.maxCharges) return 0;
  return (1 - (t.charges % 1)) * TOSS.refillSeconds;
}

/** Whether a face counts as high: above the middle of the die. A coin's heads is high. */
export function isHighFace(tier: number, face: number): boolean {
  const faces = DICE[tier].faces;
  const avg = faces.reduce((a, f) => a + f, 0) / faces.length;
  return face > avg;
}

/** Clean up a saved toss state. */
export function normalizeToss(raw: unknown, now = Date.now()): TossState {
  const base = newTossState(now);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<TossState>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
  const streak = Math.min(TOSS.maxStreak - 1, Math.floor(num(r.streak, 0)));
  return {
    charges: Math.min(TOSS.maxCharges, num(r.charges, base.charges)),
    at: Math.min(now, num(r.at, now)),
    pot: streak > 0 ? num(r.pot, 0) : 0,
    streak,
    best: Math.floor(num(r.best, 0)),
  };
}
