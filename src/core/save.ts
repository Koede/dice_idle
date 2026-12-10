import { BILLS, DICE, HELPERS, PERKS, THEMED_COINS, TOKEN_UPGRADES, UPGRADES, gradesFor, tierOf } from './data';
import { BAGS, BAG_RULES, MYSTERY, newBagState } from './bags';
import { GOALS } from './goals';
import { newState, startGrade, type GameState } from './game';

const KEY = 'idle-die-save-v1';

/** Die types in the order they had before save version 3. */
const OLD_LADDER = ['coin', 'd4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];

type OldState = {
  pile?: number[][];
  bought?: number[];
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
    version: base.version,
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
  // Saves from before version 3 had a shorter ladder (coin to d12, then d20, d100):
  // old die types move to their new places. Coin denominations kept their order.
  const old = !r.version || r.version < 3;
  const from = (t: number) => (old ? OLD_LADDER.indexOf(DICE[t].id) : t);
  if (old) s.handTier = Math.max(0, tierOf(OLD_LADDER[Math.min(int(r.handTier), OLD_LADDER.length - 1)]));
  s.handGrade = Math.min(int(r.handGrade, startGrade(s.handTier)), gradesFor(s.handTier).length - 1);
  s.pile = DICE.map((_, t) => gradesFor(t).map((_, g) => int(r.pile?.[from(t)]?.[g])));
  // Version 4 had eight coin denominations (Tin, Copper, Bronze, Silver, Nickel, Gold, Platinum, Crown); version 5 is
  // back to five, so those saves fold into Copper, Silver, Gold, Platinum, Crown.
  if (r.version === 4) {
    const grade = [0, 0, 1, 1, 1, 2, 3, 4];
    if (s.handTier === 0) s.handGrade = grade[Math.min(int(r.handGrade, 5), 7)];
    s.pile[0] = gradesFor(0).map(() => 0);
    (Array.isArray(r.pile?.[0]) ? r.pile[0] : []).forEach((n: unknown, g: number) => { if (g < 8) s.pile[0][grade[g]] += int(n); });
  }
  s.bought = DICE.map((_, t) => int(r.bought?.[from(t)]));
  // Older saves priced each type on its own; their shop starts fresh at the hand die's base price.
  s.shopHeat = old ? 0 : num(r.shopHeat, 0);
  s.goal = int(r.goal);
  s.goalStart = num(r.goalStart, 0);
  s.goalTarget = num(r.goalTarget, 0);
  if (old) {
    // The goal list changed with the ladder: pick up right after the goal for the die now in hand.
    const at = GOALS.findIndex((g) => g.kind === 'hand' && g.tier === s.handTier && g.grade === s.handGrade);
    s.goal = at >= 0 ? at + 1 : Math.min(s.goal, 2);
    s.goalTarget = 0;
  }
  s.goalHit = r.goalHit === true;
  s.goalFrom = Math.min(s.runPips, num(r.goalFrom, s.runPips));
  // Mystery dice: keep only dice that exist, with sane stars.
  s.mystery = {};
  const kept = (r.mystery ?? {}) as Record<string, { stars?: unknown; chase?: unknown } | undefined>;
  for (const m of MYSTERY) {
    const o = kept[m.id];
    if (o && typeof o === 'object') s.mystery[m.id] = { stars: Math.min(BAG_RULES.maxStars, int(o.stars)), chase: o.chase === true };
  }
  s.bags = newBagState();
  for (const b of BAGS) s.bags.bought[b.id] = int(r.bags?.bought?.[b.id]);
  s.bags.sinceRare = int(r.bags?.sinceRare);
  s.bags.sinceChase = int(r.bags?.sinceChase);
  s.bags.opened = int(r.bags?.opened);
  s.bestRoll = num(r.bestRoll, 0);
  s.coinCase = Object.fromEntries(THEMED_COINS.map((c) => [c.id, int((r.coinCase as Record<string, unknown> | undefined)?.[c.id])]));
  s.bills = Object.fromEntries(BILLS.map((b) => [String(b), int((r.bills as Record<string, unknown> | undefined)?.[String(b)])]));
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
