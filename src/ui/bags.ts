import {
  BAGS,
  BAG_RULES,
  MYSTERY,
  RARITIES,
  SET_STEPS,
  THEMES,
  chaseChance,
  themeCount,
  themePoints,
  type BagReveal,
  type MysteryDef,
} from '../core/bags';
import { DICE } from '../core/data';
import type { Game } from '../core/game';

// Everything the player sees of the mystery bags outside the 3D table:
// the bag shelf in the shop, the cards a bag reveals, the collection and the odds sheet.

const pct = (x: number, digits = 2) => `${Number((x * 100).toFixed(digits))}%`;

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount));
  return `rgb(${ch.join(',')})`;
}

const ngon = (n: number, r: number, turn = -90) =>
  Array.from({ length: n }, (_, i) => {
    const a = ((turn + (360 / n) * i) * Math.PI) / 180;
    return `${(32 + r * Math.cos(a)).toFixed(1)},${(32 + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');

/** Outline and facet lines of each shape, drawn in a 64 by 64 box. */
const SHAPES: Record<string, { outline: string; facets: string }> = {
  d6: { outline: '', facets: '' },
  d8: { outline: '32,3 59,32 32,61 5,32', facets: 'M5,32 L59,32 M32,3 L20,32 L32,61 M32,3 L44,32 L32,61' },
  d12: { outline: ngon(10, 29), facets: `M${ngon(5, 16).split(' ').join(' L')} Z` },
  d20: { outline: ngon(6, 29), facets: `M${ngon(3, 18).split(' ').join(' L')} Z M32,3 L32,14 M57.1,46.5 L47.6,41 M6.9,46.5 L16.4,41` },
  d30: { outline: ngon(12, 29), facets: 'M32,12 L46,32 L32,52 L18,32 Z M32,3 L32,12 M32,52 L32,61 M3,32 L18,32 M46,32 L61,32' },
};

/** A small picture of a mystery die. Unknown dice are a dark outline with a question mark. */
export function dieIcon(def: MysteryDef, opts: { known?: boolean; chase?: boolean; size?: number } = {}): string {
  const known = opts.known !== false;
  const size = opts.size ?? 56;
  const theme = THEMES.find((t) => t.id === def.theme)!;
  const id = DICE[def.tier].id;
  const fill = known ? theme.look.color : '#2a1f17';
  const edge = known ? shade(theme.look.color, -0.45) : '#5a4230';
  const ink = known ? theme.look.ink : '#7a6048';
  const alpha = known ? Math.max(0.75, theme.look.opacity) : 1;
  const shape = SHAPES[id];
  const body =
    id === 'd6'
      ? `<rect x="7" y="7" width="50" height="50" rx="11" fill="${fill}" stroke="${edge}" stroke-width="2.5" fill-opacity="${alpha}"/>`
      : `<polygon points="${shape.outline}" fill="${fill}" stroke="${edge}" stroke-width="2.5" stroke-linejoin="round" fill-opacity="${alpha}"/>
         <path d="${shape.facets}" fill="none" stroke="${edge}" stroke-opacity="0.45" stroke-width="1.4"/>`;
  const top = DICE[def.tier].faces[DICE[def.tier].faces.length - 1];
  let mark: string;
  if (!known) mark = `<text x="32" y="41" text-anchor="middle" font-size="26" font-weight="bold" fill="${ink}">?</text>`;
  else if (id === 'd6') mark = [[20, 20], [44, 20], [20, 32], [44, 32], [20, 44], [44, 44]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.6" fill="${ink}"/>`).join('');
  else mark = `<text x="32" y="${id === 'd8' ? 27 : 39}" text-anchor="middle" font-size="${id === 'd8' ? 15 : 18}" font-weight="bold" fill="${ink}">${top}</text>`;
  const gloss = known ? `<ellipse cx="24" cy="18" rx="13" ry="6" fill="#ffffff" opacity="${theme.look.roughness < 0.3 ? 0.35 : 0.14}"/>` : '';
  return `<svg class="dieicon${known && opts.chase ? ' chase' : ''}" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">${body}${gloss}${mark}</svg>`;
}

const stars = (n: number) => `<span class="stars">${'★'.repeat(n)}<span class="off">${'★'.repeat(BAG_RULES.maxStars - n)}</span></span>`;

/** A small sack, coloured by bag. */
function sackIcon(id: string): string {
  const fill = id === 'satchel' ? '#2f3a82' : id === 'bag' ? '#7a46a4' : '#b39d72';
  const tie = id === 'satchel' ? '#ffd27a' : id === 'bag' ? '#e2b23c' : '#6a4a30';
  return `<svg class="glyph" viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
    <path d="M15 6h10l-2.500 5c5 2.500 9 7 9 13.500C31.500 31 26.500 35 20 35S8.500 31 8.500 24.500C8.500 18 12.500 13.500 17.500 11L15 6z" fill="${fill}" stroke="rgba(20,10,5,.6)" stroke-width="2" stroke-linejoin="round"/>
    <rect x="14" y="9.500" width="12" height="3.500" rx="1.700" fill="${tie}"/><ellipse cx="15" cy="21" rx="4" ry="2.500" fill="#fff" opacity=".22"/></svg>`;
}

/** The bag shelf in the shop. */
export function bagShopHtml(game: Game, fmt: (n: number) => string): string {
  if (!game.bagsUnlocked()) return '';
  const s = game.state;
  const owned = Object.keys(s.mystery).length;
  let html = '';
  for (const b of BAGS) {
    const cost = game.bagCost(b.id);
    const can = s.tokens >= cost;
    html += `<button class="item bagbtn ${b.id} ${can ? 'can' : ''}" data-act="bag" data-arg="${b.id}" ${can ? '' : 'disabled'}>
      <span class="ico">${sackIcon(b.id)}</span><span class="txt"><b>${b.name}</b><small>${b.flavor}</small></span>
      <span class="price tok"><i class="g tok"></i>${fmt(cost)}</span></button>`;
  }
  html += `<p class="cap">Themed dice in five rarities, and now and then a shimmering chaser. They roll with your pile.</p>
    <div class="setrow save"><button data-act="collection">Collection ${owned}/${MYSTERY.length}</button><button data-act="odds">Odds</button></div>`;
  return html;
}

/** What a theme's set does for you right now, as one line. */
function themeLine(game: Game, id: (typeof THEMES)[number]['id']): string {
  const t = THEMES.find((x) => x.id === id)!;
  const points = themePoints(game.state.mystery, id);
  return points ? `${t.show(t.per * points)} <span class="pts">${points} ${points === 1 ? 'point' : 'points'}</span>` : `<span class="pts">${t.effect}</span>`;
}

/** One card of a bag reveal. */
export function revealCardHtml(r: BagReveal, fmt: (n: number) => string): string {
  const rar = RARITIES[r.def.rarity];
  let out: string;
  if (r.outcome === 'new') out = '<b>New!</b>';
  else if (r.outcome === 'chase') out = '<b>Now a chaser!</b>';
  else if (r.outcome === 'star') out = `Another one: ${stars(r.stars)}`;
  else out = `Full stars: +${fmt(r.tokens)} Tokens back`;
  return `<div class="mcard r${r.def.rarity}${r.chase ? ' chase' : ''}" style="--rar:${rar.color}">
    ${r.outcome === 'new' ? '<div class="tag">NEW</div>' : ''}
    ${dieIcon(r.def, { chase: r.chase, size: 84 })}
    <div class="name">${r.def.name}</div>
    <div class="rar">${rar.name}${r.chase ? ' · Chaser' : ''}</div>
    <div class="out">${out}</div>
  </div>`;
}

/** The collection: every theme's five dice, what you own, and what each set gives. */
export function collectionHtml(game: Game): string {
  const s = game.state;
  const shareOf = (def: MysteryDef) => {
    const own = s.mystery[def.id];
    const mult = own ? (1 + BAG_RULES.starBonus * own.stars) * (own.chase ? BAG_RULES.chaseMult : 1) : 1;
    return pct(RARITIES[def.rarity].share * mult);
  };
  let rows = '';
  for (const t of THEMES) {
    const count = themeCount(s.mystery, t.id);
    const next = SET_STEPS.find((st) => count < st.own);
    const cells = MYSTERY.filter((m) => m.theme === t.id)
      .map((m) => {
        const own = s.mystery[m.id];
        return `<div class="cell${own ? '' : ' unknown'}" style="--rar:${RARITIES[m.rarity].color}" title="${m.name} (${RARITIES[m.rarity].name})">
          ${dieIcon(m, { known: !!own, chase: own?.chase, size: 50 })}
          <div class="rar">${RARITIES[m.rarity].name}</div>
          ${own ? `${stars(own.stars)}<div class="pays">${own.chase ? 'Chaser · ' : ''}pays ${shareOf(m)}</div>` : '<div class="pays">not found yet</div>'}
        </div>`;
      })
      .join('');
    rows += `<div class="set">
      <div class="head"><b>${t.name}</b> <span class="count">${count}/5</span><div class="bonus">${themeLine(game, t.id)}</div>
      ${next ? `<div class="next">${next.own - count} more for a set bonus (+${next.points} ${next.points === 1 ? 'point' : 'points'})</div>` : '<div class="next done">Set complete</div>'}</div>
      <div class="cells">${cells}</div>
    </div>`;
  }
  const owned = Object.keys(s.mystery).length;
  const chasers = Object.values(s.mystery).filter((o) => o.chase).length;
  return `<h3>Mystery dice: ${owned} of ${MYSTERY.length} found, ${chasers} ${chasers === 1 ? 'chaser' : 'chasers'}</h3>
    <p class="note">Each die pays a share of what the die in your hand pays, every roll. A star adds ${pct(BAG_RULES.starBonus)} to that, and a chaser pays double.
    A theme gets 1 point per die and 1 more per chaser; owning ${SET_STEPS.map((x) => x.own).join(', ').replace(/, (\d+)$/, ' and all $1')} of a theme adds ${SET_STEPS.map((x) => x.points).join(', ').replace(/, (\d+)$/, ' and $1')} more.</p>
    ${rows}
    <div class="buttons"><button data-modal="ok">Close</button></div>`;
}

/** The odds sheet: every bag's chances, and the promises that bend them your way. */
export function oddsHtml(game: Game, fmt: (n: number) => string): string {
  const s = game.state;
  const head = `<tr><th>Bag</th><th>Dice</th>${RARITIES.map((r) => `<th style="color:${r.color}">${r.name}</th>`).join('')}<th>Chaser</th><th>Price now</th></tr>`;
  const body = BAGS.map(
    (b) => `<tr><td>${b.name}</td><td>${b.dice}</td>${b.odds.map((o) => `<td>${pct(o)}</td>`).join('')}<td>${pct(chaseChance(b, s.bags.sinceChase))}</td><td>${fmt(game.bagCost(b.id))} T</td></tr>`,
  ).join('');
  const left = Math.max(0, BAG_RULES.rarePity - s.bags.sinceRare);
  return `<h3>Bag odds</h3>
    <p class="note">The chance of each rarity for every die in a bag. The theme is always an even pick of the ${THEMES.length}.</p>
    <table class="odds">${head}${body}</table>
    <ul class="rules">
      <li><b>Promises.</b> ${BAGS.filter((b) => b.floor > 0).map((b) => `A ${b.name} always holds ${/^[AEIOU]/.test(RARITIES[b.floor].name) ? 'an' : 'a'} ${RARITIES[b.floor].name} or better.`).join(' ')}</li>
      <li><b>Rare streak.</b> After ${BAG_RULES.rarePity} dice in a row below Rare, the next die is Rare or better. ${left === 0 ? 'Your next die is one.' : `You are ${left} ${left === 1 ? 'die' : 'dice'} away at most.`}</li>
      <li><b>Chasers.</b> Any die can come as a chaser. Every die you open without one adds ${pct(BAG_RULES.chaseStep)} to the chance (the table shows it as it is now), and it starts again after a chaser. You have opened ${s.bags.sinceChase} since your last.</li>
      <li><b>Duplicates.</b> A die you already own gains a star, up to ${BAG_RULES.maxStars}. A chaser of a die you own turns yours into a chaser. At full stars the shop trades a duplicate back for Tokens.</li>
      <li><b>Prices.</b> Each bag of a kind makes the next of that kind dearer: ${BAGS.map((b) => `${b.name} ${pct(b.growth - 1)}`).join(', ')}.</li>
    </ul>
    <div class="buttons"><button data-modal="ok">Close</button></div>`;
}
