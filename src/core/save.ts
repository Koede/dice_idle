import { DICE, GRADES } from './data';
import { newState, type GameState } from './game';

const KEY = 'idle-die-save-v1';

/** Fills in anything missing so older or hand-edited saves still load. */
export function normalize(raw: unknown): GameState {
  const base = newState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<GameState>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
  const s: GameState = {
    ...base,
    pips: num(r.pips, 0),
    totalPips: num(r.totalPips, 0),
    handTier: Math.min(Math.floor(num(r.handTier, 0)), DICE.length - 1),
    tableRoller: r.tableRoller === true,
    multLvl: Math.floor(num(r.multLvl, 0)),
    rolls: Math.floor(num(r.rolls, 0)),
    lastSeen: num(r.lastSeen, base.lastSeen),
    settings: { ...base.settings, ...(r.settings ?? {}) },
  };
  s.pile = DICE.map((_, t) => GRADES.map((_, g) => Math.floor(num(r.pile?.[t]?.[g], 0))));
  s.bought = DICE.map((_, t) => Math.floor(num(r.bought?.[t], 0)));
  s.speedLvl = DICE.map((_, t) => Math.floor(num(r.speedLvl?.[t], 0)));
  s.shelfHelpers = DICE.map((_, t) => r.shelfHelpers?.[t] === true);
  if (!['suffix', 'sci', 'full'].includes(s.settings.numberFormat)) s.settings.numberFormat = 'suffix';
  s.settings.muted = s.settings.muted === true;
  s.settings.physics = s.settings.physics === true;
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
