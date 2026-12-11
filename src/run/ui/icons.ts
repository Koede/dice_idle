// Small pictures for the run's HTML: dice and coins, crew portraits, relic objects, charms, pouches and bills.
// All drawn in code, so the game needs no image files.

import { HELPERS } from '../../core/data';
import { portraitUrl } from '../../render/portraits';
import { dieGlyph } from '../../ui/panels';
import { COINS, LADDER, ladderTier, relicDef, type CharmId, type Item, type PouchId, type RelicId } from '../data';

const svg = (body: string, size: number) => `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
const INK = '#2b1a10';

const THEME_RING: Record<string, string> = { moss: '#6f9a4a', cheese: '#f4cc4c', star: '#5b63c9' };

export function itemName(it: Item): string {
  if (it.kind === 'coin') return it.token ? 'Token coin' : COINS[it.size].name;
  const theme = it.theme ? `${it.theme[0].toUpperCase()}${it.theme.slice(1)} ` : '';
  return `${theme}${LADDER[it.size]}`;
}

/** Short tags for a die's extras. */
export function itemTags(it: Item): string[] {
  const t: string[] = [];
  if (it.kind === 'coin') t.push(it.token ? 'Heads +2, tails +1 Mult' : `Heads +${COINS[it.size].mult} Mult`);
  if (it.loaded) t.push('Loaded');
  if (it.gild) t.push(`+${it.gild} Chips`);
  if (it.theme === 'moss') t.push('+3 Chips');
  if (it.theme === 'cheese') t.push('+$1');
  if (it.theme === 'star') t.push('Lucky x1.5');
  return t;
}

export function itemIcon(it: Item, size = 34): string {
  if (it.kind === 'coin' && it.token) {
    return svg(`<circle cx="20" cy="20" r="15" fill="#d9a83a" stroke="${INK}" stroke-width="2"/><circle cx="20" cy="20" r="11" fill="none" stroke="#7a5310" stroke-width="1.5" stroke-dasharray="2 2"/><text x="20" y="25" text-anchor="middle" font-size="14" font-weight="bold" fill="#5a3a06">2</text>`, size);
  }
  const g = it.kind === 'coin' ? dieGlyph(0, it.size, size) : dieGlyph(ladderTier(it.size), 0, size);
  if (it.theme) return `<span class="themed" style="--ring:${THEME_RING[it.theme]}">${g}</span>`;
  return g;
}

const RELIC_ART: Partial<Record<RelicId, string>> = {
  cup: `<path d="M11 9h18l-3 20h-12z" fill="#b5651d" stroke="${INK}" stroke-width="2"/><rect x="14" y="29" width="12" height="4" rx="1" fill="#8a4a14" stroke="${INK}" stroke-width="2"/><circle cx="20" cy="15" r="2.5" fill="#f3e6d0"/>`,
  snake: `<path d="M8 30c6 0 6-8 12-8s6 8 12 0-2-14-8-12" fill="none" stroke="#5f9a3a" stroke-width="5" stroke-linecap="round"/><circle cx="25" cy="10" r="1.6" fill="${INK}"/>`,
  straw: `<path d="M12 33L28 7" stroke="#e8c77a" stroke-width="6" stroke-linecap="round"/><path d="M12 33L28 7" stroke="${INK}" stroke-width="1" stroke-dasharray="3 3"/>`,
  tipjar: `<path d="M12 12h16v18a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4z" fill="#bfe3dc" stroke="${INK}" stroke-width="2"/><rect x="11" y="8" width="18" height="5" rx="1" fill="#8a5a1c" stroke="${INK}" stroke-width="2"/><text x="20" y="28" text-anchor="middle" font-size="12" font-weight="bold" fill="#2f6b3a">$</text>`,
  wallet: `<rect x="7" y="11" width="26" height="19" rx="4" fill="#7a4a2a" stroke="${INK}" stroke-width="2"/><rect x="10" y="7" width="20" height="8" rx="1" fill="#7fbf6a" stroke="${INK}" stroke-width="1.5"/><rect x="25" y="18" width="8" height="6" rx="2" fill="#d9a83a" stroke="${INK}" stroke-width="1.5"/>`,
  thimble: `<path d="M12 31V18a8 8 0 0 1 16 0v13z" fill="#c9ced6" stroke="${INK}" stroke-width="2"/><g fill="#8b929c"><circle cx="17" cy="20" r="1.2"/><circle cx="23" cy="20" r="1.2"/><circle cx="20" cy="25" r="1.2"/><circle cx="16" cy="27" r="1.2"/><circle cx="24" cy="27" r="1.2"/></g><rect x="10" y="30" width="20" height="4" rx="1.5" fill="#aab0b9" stroke="${INK}" stroke-width="2"/>`,
  scholar: `<path d="M7 10h12v22H7z" fill="#c8553d" stroke="${INK}" stroke-width="2"/><path d="M21 10h12v22H21z" fill="#e7d3ae" stroke="${INK}" stroke-width="2"/><path d="M33 10l-5 5" stroke="${INK}" stroke-width="2"/>`,
  hourglass: `<path d="M12 7h16M12 33h16M14 7c0 9 12 9 12 13s-12 4-12 13M26 7c0 9-12 9-12 13" fill="none" stroke="${INK}" stroke-width="2"/><path d="M15 31c1-5 9-5 10 0z" fill="#e8c77a"/><path d="M16 11h8c-1 3-7 3-8 0z" fill="#e8c77a"/>`,
  crown: `<path d="M7 28l2-16 7 8 4-11 4 11 7-8 2 16z" fill="#d9a83a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><circle cx="20" cy="22" r="2.5" fill="#5f9a3a"/>`,
};

export function relicIcon(id: RelicId, size = 44): string {
  const def = relicDef(id);
  if (def.crew) {
    const h = HELPERS.find((x) => x.id === def.crew)!;
    return `<img class="portrait" src="${portraitUrl(h)}" width="${size}" height="${size}" alt="" />`;
  }
  return `<span class="relic-obj">${svg(RELIC_ART[id] ?? '', size)}</span>`;
}

const CHARM_ART: Record<CharmId, string> = {
  oil: `<path d="M16 6h8v6l5 6v14a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V18l5-6z" fill="#e0b84a" stroke="${INK}" stroke-width="2"/><path d="M13 24h14" stroke="${INK}" stroke-width="1.5"/>`,
  melt: `<path d="M20 5c6 8 10 12 10 19a10 10 0 0 1-20 0c0-5 4-8 5-13 2 3 3 5 5 6 0-4-1-8 0-12z" fill="#ff8a3a" stroke="${INK}" stroke-width="2"/>`,
  duplicate: `<rect x="7" y="7" width="17" height="17" rx="4" fill="#f3e6d0" stroke="${INK}" stroke-width="2"/><rect x="16" y="16" width="17" height="17" rx="4" fill="#f3e6d0" stroke="${INK}" stroke-width="2"/>`,
  recast: `<path d="M20 6l10 12h-6v14h-8V18h-6z" fill="#8fd18a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`,
  gild: `<path d="M20 4l4 11 11 1-9 7 3 11-9-6-9 6 3-11-9-7 11-1z" fill="#f2c14e" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`,
  ledger: `<path d="M9 6h17l5 5v23H9z" fill="#efe0bf" stroke="${INK}" stroke-width="2"/><path d="M13 15h14M13 20h14M13 25h10" stroke="#8a6a3a" stroke-width="2"/>`,
};

export const charmIcon = (id: CharmId, size = 36) => `<span class="charm-obj">${svg(CHARM_ART[id], size)}</span>`;

const POUCH_COLOR: Record<PouchId, string> = { dice: '#7a5ab0', charm: '#3d7fa0', crew: '#b0503d' };
export const pouchIcon = (id: PouchId, size = 44) =>
  svg(`<path d="M12 14c-4 6-6 12-4 17 2 4 22 4 24 0 2-5 0-11-4-17z" fill="${POUCH_COLOR[id]}" stroke="${INK}" stroke-width="2"/><path d="M13 14c3-3 11-3 14 0" fill="none" stroke="#e8c77a" stroke-width="3"/><path d="M15 9l5 5 5-5" fill="none" stroke="${INK}" stroke-width="2"/><text x="20" y="28" text-anchor="middle" font-size="10" font-weight="bold" fill="#fff">?</text>`, size);

export const deedIcon = (size = 44) =>
  svg(`<rect x="9" y="7" width="22" height="26" rx="2" fill="#efe0bf" stroke="${INK}" stroke-width="2"/><path d="M13 13h14M13 18h14M13 23h8" stroke="#8a6a3a" stroke-width="2"/><circle cx="26" cy="28" r="5" fill="#c8553d" stroke="${INK}" stroke-width="1.5"/>`, size);

/** A dollar bill for money amounts. */
export const bill = (size = 22) =>
  `<svg class="bill" viewBox="0 0 40 22" width="${Math.round(size * 1.8)}" height="${size}" aria-hidden="true"><rect x="1" y="1" width="38" height="20" rx="3" fill="#7fbf6a" stroke="#1f4a1a" stroke-width="2"/><circle cx="20" cy="11" r="6" fill="#a9dd93" stroke="#1f4a1a" stroke-width="1.5"/><text x="20" y="15" text-anchor="middle" font-size="10" font-weight="bold" fill="#1f4a1a">$</text></svg>`;
