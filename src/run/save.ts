// Run mode keeps its own save, apart from the idle game's.

import { newMeta, type Meta } from './meta';
import type { RunState } from './run';

const KEY = 'idle-die-run-v1';

export interface RunSave {
  meta: Meta;
  run: RunState | null;
}

/** Reads a save, falling back to a fresh one for anything missing or unknown. */
export function parseRunSave(text: string | null): RunSave {
  const fresh: RunSave = { meta: newMeta(), run: null };
  if (!text) return fresh;
  try {
    const raw = JSON.parse(text) as Partial<RunSave>;
    const m = raw.meta;
    const meta: Meta =
      m && m.version === 1
        ? {
            ...newMeta(),
            embers: Number(m.embers) || 0,
            unlocked: Array.isArray(m.unlocked) ? m.unlocked.filter((x) => typeof x === 'string') : [],
            runs: Number(m.runs) || 0,
            wins: Number(m.wins) || 0,
            bestAnte: Number(m.bestAnte) || 0,
            bestScore: Number(m.bestScore) || 0,
          }
        : newMeta();
    const r = raw.run;
    // A run from another version is dropped rather than half-loaded.
    const run = r && r.version === 1 && Array.isArray(r.bag) && Array.isArray(r.table) ? { ...r, relicState: r.relicState ?? {} } : null;
    return { meta, run };
  } catch {
    return fresh;
  }
}

export const serializeRunSave = (save: RunSave) => JSON.stringify(save);

export function loadRunSave(): RunSave {
  try {
    return parseRunSave(localStorage.getItem(KEY));
  } catch {
    return parseRunSave(null);
  }
}

export function storeRunSave(save: RunSave): void {
  try {
    localStorage.setItem(KEY, serializeRunSave(save));
  } catch {
    // Private mode or full storage: the run still plays, it just will not be kept.
  }
}
