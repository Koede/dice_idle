// Small pictures for the run's HTML: dice and coins, crew portraits, relic objects, charms, pouches and bills.
// All drawn in code, so the game needs no image files.

import { HELPERS } from '../../core/data';
import { portraitUrl } from '../../render/portraits';
import { dieGlyph } from '../../ui/panels';
import { COINS, LADDER, THEME_RULES, facesOf, ladderTier, relicDef, type CharmId, type Item, type PouchId, type RelicId } from '../data';

const svg = (body: string, size: number) => `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
const INK = '#2b1a10';

const THEME_RING: Record<string, string> = { moss: '#6f9a4a', cheese: '#f4cc4c', star: '#5b63c9' };

export function itemName(it: Item): string {
  if (it.kind === 'coin') return it.token ? 'Token coin' : COINS[it.size].name;
  const theme = it.theme ? `${it.theme[0].toUpperCase()}${it.theme.slice(1)} ` : '';
  return `${theme}${LADDER[it.size]}`;
}

/** Short tags for a die's or coin's extras. */
export function itemTags(it: Item): string[] {
  const t: string[] = [];
  if (it.kind === 'coin') t.push(it.token ? 'Always links, +2 or +1 Chips' : `Heads links, +${COINS[it.size].chips} Chips`);
  if (it.loaded) t.push('No 1s');
  if (it.shaved) t.push(`Shaved ${it.shaved}`);
  if (it.gild) t.push(`+${it.gild} Chips`);
  if (it.theme) t.push(THEME_RULES[it.theme].text);
  return t;
}

/** Faces a die shows, as text: "1-6". */
export function faceRange(it: Item): string {
  const f = facesOf(it);
  return `${f[0]}-${f[f.length - 1]}`;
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
  helmet: `<path d="M8 24a12 12 0 0 1 24 0v4H8z" fill="#9aa3ad" stroke="${INK}" stroke-width="2"/><path d="M20 12v16" stroke="${INK}" stroke-width="2"/><rect x="6" y="27" width="28" height="5" rx="2" fill="#7a828c" stroke="${INK}" stroke-width="2"/>`,
  domino: `<rect x="12" y="5" width="16" height="30" rx="3" fill="#f3e6d0" stroke="${INK}" stroke-width="2"/><path d="M12 20h16" stroke="${INK}" stroke-width="2"/><g fill="${INK}"><circle cx="17" cy="10" r="1.8"/><circle cx="23" cy="15" r="1.8"/><circle cx="17" cy="25" r="1.8"/><circle cx="23" cy="25" r="1.8"/><circle cx="20" cy="30" r="1.8"/></g>`,
  mirror: `<ellipse cx="20" cy="16" rx="10" ry="12" fill="#cfe6f2" stroke="${INK}" stroke-width="2"/><path d="M15 10l6 4" stroke="#fff" stroke-width="2"/><rect x="18" y="27" width="4" height="9" fill="#8a6a3a" stroke="${INK}" stroke-width="1.5"/>`,
  prism: `<path d="M20 6l13 26H7z" fill="#bde3f0" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M4 20h10M26 18l10-4M26 22l10 0M26 26l10 4" stroke="#e05a5a" stroke-width="1.5"/><path d="M26 22l10 0" stroke="#5ab05a" stroke-width="1.5"/><path d="M26 26l10 4" stroke="#5a6ae0" stroke-width="1.5"/>`,
  penny: `<circle cx="20" cy="20" r="13" fill="#c8743a" stroke="${INK}" stroke-width="2"/><circle cx="20" cy="20" r="9" fill="none" stroke="#8a4a1a" stroke-width="1.5"/><path d="M20 14v12M16 18h8" stroke="#5a2a0a" stroke-width="2"/>`,
  twobill: `<rect x="4" y="11" width="32" height="18" rx="3" fill="#7fbf6a" stroke="#1f4a1a" stroke-width="2"/><text x="20" y="25" text-anchor="middle" font-size="12" font-weight="bold" fill="#1f4a1a">$2</text>`,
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
  shave: `<path d="M8 28l20-20 4 4-20 20z" fill="#c9ced6" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M8 28l4 4-6 2z" fill="#8a6a3a" stroke="${INK}" stroke-width="1.5"/>`,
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
