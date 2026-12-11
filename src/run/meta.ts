// What carries over between runs: Embers, unlocks and records. Saved apart from the idle game.

import { RELICS, STARTS, RULES, type StartId } from './data';
import { Run, newRun, type RunState } from './run';

export interface Meta {
  version: 1;
  embers: number;
  unlocked: string[];
  runs: number;
  wins: number;
  bestAnte: number;
  bestScore: number;
}

export const newMeta = (): Meta => ({ version: 1, embers: 0, unlocked: [], runs: 0, wins: 0, bestAnte: 0, bestScore: 0 });

/** Everything that can be unlocked with Embers, cheapest first. */
export function unlockables(): { id: string; name: string; text: string; cost: number; kind: 'relic' | 'start' }[] {
  return [
    ...RELICS.filter((r) => r.unlock > 0).map((r) => ({ id: r.id, name: r.name, text: r.text, cost: r.unlock, kind: 'relic' as const })),
    ...STARTS.filter((s) => s.unlock > 0).map((s) => ({ id: s.id, name: s.name, text: s.text, cost: s.unlock, kind: 'start' as const })),
  ].sort((a, b) => a.cost - b.cost);
}

export function unlock(meta: Meta, id: string): boolean {
  const u = unlockables().find((x) => x.id === id);
  if (!u || meta.unlocked.includes(id) || meta.embers < u.cost) return false;
  meta.embers -= u.cost;
  meta.unlocked.push(id);
  return true;
}

export function startAvailable(meta: Meta, id: StartId): boolean {
  const s = STARTS.find((x) => x.id === id);
  return !!s && (s.unlock === 0 || meta.unlocked.includes(id));
}

export function startRun(meta: Meta, start: StartId = 'plain', seed?: number): RunState {
  return newRun(seed, startAvailable(meta, start) ? start : 'plain', meta.unlocked);
}

/** Embers a run earns: one per Ante cleared, more for a win. */
export function embersFor(run: Run): number {
  const s = run.state;
  return run.antesCleared() + (s.phase === 'won' || s.endless ? RULES.winEmbers : 0);
}

/** Pays out a finished run (lost or won) once. Returns the Embers earned. */
export function settleRun(meta: Meta, run: Run): number {
  const s = run.state;
  if (s.rewarded || (s.phase !== 'lost' && s.phase !== 'won')) return 0;
  const e = embersFor(run);
  s.rewarded = true;
  meta.embers += e;
  meta.runs++;
  if (s.phase === 'won') meta.wins++;
  meta.bestAnte = Math.max(meta.bestAnte, run.antesCleared());
  meta.bestScore = Math.max(meta.bestScore, s.stats.best);
  return e;
}
