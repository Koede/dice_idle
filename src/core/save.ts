import { DICE, HELPERS, PERKS, TOKEN_UPGRADES, UPGRADES, gradesFor } from './data';
import { newState, startGrade, type GameState } from './game';

const KEY = 'idle-die-save-v1';

type OldState = {
  pile?: number[][];
  bought?: number[];
  tierBuys?: number;
  shelfHelpers?: boolean[];
  tableRoller?: boolean;
  speedLvl?: number[];
  multLvl?: number;
};

/** Fills in anything missing so older or hand-edited saves still load. */
export function normalize(raw: unknown): GameState {
  const base = newState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<GameState> & OldState;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
  const int = (v: unknown, d = 0) => Math.floor(num(v, d));
  const s: GameState = {
    ...base,
    pips: num(r.pips, 0),
    totalPips: num(r.totalPips, 0),
    runPips: num(r.runPips, num(r.totalPips, 0)),
    tokens: num(r.tokens, 0),
    embers: int(r.embers),
    totalEmbers: int(r.totalEmbers),
    recasts: int(r.recasts),
    handTier: Math.min(int(r.handTier), DICE.length - 1),
    autoMerge: r.autoMerge === true,
    comboAvg: Math.max(1, num(r.comboAvg, 1)),
    bestCombo: Math.max(1, num(r.bestCombo, 1)),
    lowStreak: int(r.lowStreak),
    rolls: int(r.rolls),
    lastSeen: num(r.lastSeen, base.lastSeen),
    settings: { ...base.settings, ...(r.settings ?? {}) },
  };
  s.handGrade = Math.min(int(r.handGrade, startGrade(s.handTier)), gradesFor(s.handTier).length - 1);
  s.pile = DICE.map((_, t) => gradesFor(t).map((_, g) => int(r.pile?.[t]?.[g])));
  s.bought = DICE.map((_, t) => int(r.bought?.[t]));
  s.tierBuys = int(r.tierBuys);
  s.goal = int(r.goal);
  s.goalStart = num(r.goalStart, 0);
  s.goalTarget = num(r.goalTarget, 0);
  s.goalHit = r.goalHit === true;
  s.bestRoll = num(r.bestRoll, 0);
  const levels = <K extends string>(src: unknown, defs: readonly { id: K; max: number }[]) =>
    Object.fromEntries(defs.map((d) => [d.id, Math.min(d.max, int((src as Record<string, unknown> | undefined)?.[d.id]))])) as Record<K, number>;
  s.upgrades = levels(r.upgrades, UPGRADES);
  s.helpers = levels(r.helpers, HELPERS);
  s.tokenUps = levels(r.tokenUps, TOKEN_UPGRADES);
  s.perks = levels(r.perks, PERKS);

  // Saves from before version 2 had a side shelf: its dice join the pile.
  if (!r.version || r.version < 2) {
    for (let t = 0; t < s.handTier; t++) s.pile[t][startGrade(t)]++;
    if (r.tableRoller) s.helpers.roller = Math.max(1, s.helpers.roller);
    s.upgrades.speed = Math.min(25, Math.max(0, ...(r.speedLvl ?? [0]).map((v) => int(v))));
    s.upgrades.mult = Math.min(200, int(r.multLvl));
  }

  if (!['suffix', 'sci', 'full'].includes(s.settings.numberFormat)) s.settings.numberFormat = 'suffix';
  s.settings.muted = s.settings.muted === true;
  s.settings.physics = s.settings.physics === true;
  s.settings.glow = s.settings.glow !== false;
  s.settings.glowPicked = s.settings.glowPicked === true;
  return s;
}

export function saveGame(state: GameState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage can be full or blocked; the game keeps running without saving.
  }
}

export function loadGame(): GameState | null {
  try {
    const text = localStorage.getItem(KEY);
    return text ? normalize(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

export function exportSave(state: GameState): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(state))));
}

export function importSave(text: string): GameState | null {
  try {
    return normalize(JSON.parse(decodeURIComponent(escape(atob(text.trim())))));
  } catch {
    return null;
  }
}
