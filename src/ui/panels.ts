import { BAL, BILLS, COIN_START_GRADE, DICE, HELPERS, PERKS, TOKEN_UPGRADES, UPGRADES, dieLabel, gradeName, gradesFor, isCoin } from '../core/data';
import { formatNumber } from '../core/format';
import { topGrade, type Game } from '../core/game';
import { TOSS } from '../core/toss';
import { portraitUrl } from '../render/portraits';
import { bagShopHtml } from './bags';

// The screen is the table. Everything else lives behind a small dock of icons, and an icon
// only appears once it is useful, so the player learns by doing (design doc, section 21).
// This file turns game state into the HTML of the HUD, the dock and one sheet at a time.

export interface UiExtras {
  fps: number;
  physicsMs: number;
  stressCount: number;
}

/** The stress test is a developer tool: it only shows with ?debug in the address. */
const DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');

export type TabId = 'shop' | 'helpers' | 'merge' | 'upgrades' | 'bags' | 'toss' | 'recast' | 'settings';

export interface TabInfo {
  id: TabId;
  label: string;
  title: string;
  html: string;
  /** Something in here can be bought or done right now. */
  ready: boolean;
}

// ---------- small pictures ----------

const svg = (body: string, size = 26) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICON: Record<TabId, string> = {
  shop: svg('<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>'),
  helpers: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>'),
  merge: svg('<path d="M3 5l7 7-7 7M21 5l-7 7 7 7"/>'),
  upgrades: svg('<path d="M5 11l7-7 7 7M5 19l7-7 7 7"/>'),
  bags: svg('<path d="M9 3h6l-1.5 3c3 1.5 5.5 4.5 5.5 8.5C19 18.5 16 21 12 21s-7-2.5-7-6.5C5 10.5 7.5 7.5 10.5 6L9 3z"/><path d="M9.5 9.5h5"/>'),
  toss: svg('<circle cx="12" cy="16" r="5.5"/><circle cx="12" cy="16" r="2.2"/><path d="M12 2.5v6M9.3 5.2L12 2.5l2.7 2.7"/>'),
  recast: svg('<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>'),
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
};

const SHAPE_FILL = ['#e2d3ad', '#bfe0f5', '#ffd27a'];
const COIN_FILL = ['#b87b45', '#cfd6dc', '#e8b93f', '#8fd4ff', '#ff8a5c'];

const ngonPoints = (n: number, r: number, turn = -90) =>
  Array.from({ length: n }, (_, i) => {
    const a = ((turn + (360 / n) * i) * Math.PI) / 180;
    return `${(20 + r * Math.cos(a)).toFixed(1)},${(20 + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');

/** A little die or coin picture for lists. Shape follows the number of faces; colour follows the grade. */
export function dieGlyph(tier: number, grade = 0, size = 34, label?: string): string {
  const def = DICE[tier];
  const coin = isCoin(tier);
  const fill = coin ? COIN_FILL[Math.min(grade, COIN_FILL.length - 1)] : SHAPE_FILL[Math.min(grade, SHAPE_FILL.length - 1)];
  const edge = 'rgba(30,18,10,0.7)';
  let body: string;
  let mark = '';
  if (coin) {
    body = `<circle cx="20" cy="20" r="15" fill="${fill}" stroke="${edge}" stroke-width="2"/><circle cx="20" cy="20" r="10" fill="none" stroke="${edge}" stroke-opacity="0.35" stroke-width="1.5"/>`;
    if (label) mark = `<text x="20" y="26" text-anchor="middle" font-size="17" font-weight="bold" fill="rgba(30,18,10,0.8)">${label}</text>`;
  } else {
    const n = def.faces.length;
    const points = n <= 4 ? '20,4 36,33 4,33' : n <= 6 ? '' : n <= 8 ? '20,3 36,20 20,37 4,20' : ngonPoints(n <= 12 ? 6 : 8, 16.5);
    body = points
      ? `<polygon points="${points}" fill="${fill}" stroke="${edge}" stroke-width="2" stroke-linejoin="round"/>`
      : `<rect x="5" y="5" width="30" height="30" rx="7" fill="${fill}" stroke="${edge}" stroke-width="2"/>`;
    const text = label ?? def.id.slice(1);
    mark = `<text x="20" y="${n <= 4 ? 28 : 25}" text-anchor="middle" font-size="${label !== undefined ? (text.length > 2 ? 12 : 16) : def.id.length > 3 ? 11 : 13}" font-weight="bold" fill="rgba(30,18,10,0.85)">${text}</text>`;
  }
  const gloss = `<ellipse cx="14" cy="12" rx="7" ry="3" fill="#fff" opacity="0.28"/>`;
  return `<svg class="glyph" viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true">${body}${gloss}${mark}</svg>`;
}

type Cur = 'pip' | 'tok' | 'emb';
const CUR_NAME: Record<Cur, string> = { pip: 'Credit', tok: 'Tokens', emb: 'Embers' };

interface ItemOpts {
  act: string;
  arg: number | string;
  title: string;
  sub?: string;
  badge?: string;
  ico?: string;
  cost: number;
  have: number;
  fmt: (n: number) => string;
  cur?: Cur;
  cls?: string;
  prefix?: string;
}

/** One thing to buy: a picture, a name, a line of small print and a price. */
function item(o: ItemOpts): string {
  const cur = o.cur ?? 'pip';
  const can = o.have >= o.cost;
  return `<button class="item ${can ? 'can' : ''} ${o.cls ?? ''}" data-act="${o.act}" data-arg="${o.arg}" ${can ? '' : 'disabled'} aria-label="${o.title}, ${o.fmt(o.cost)} ${CUR_NAME[cur]}">
    ${o.ico ? `<span class="ico">${o.ico}</span>` : ''}
    <span class="txt"><b>${o.title}${o.badge ? `<span class="lv">${o.badge}</span>` : ''}</b>${o.sub ? `<small>${o.sub}</small>` : ''}</span>
    <span class="price ${cur}"><i class="g ${cur}"></i>${o.prefix ?? ''}${o.fmt(o.cost)}</span></button>`;
}

const maxed = (name: string) => `<div class="maxed">${name} <span>max</span></div>`;
const section = (title: string) => `<h3 class="sec">${title}</h3>`;
const caption = (text: string) => `<p class="cap">${text}</p>`;

// ---------- the HUD ----------

export function renderHud(game: Game): string {
  const s = game.state;
  const fmt = (n: number) => formatNumber(n, s.settings.numberFormat);
  const rate = game.incomePerSecond();
  const hasTokens = s.tokens > 0 || Object.values(s.tokenUps).some((v) => v > 0);
  return `
    <div class="hud-l"><div class="pips"><i class="g pip big"></i><span id="pips-num"></span></div>${rate > 0 ? `<div class="rate">+${fmt(rate)}/s</div>` : ''}</div>
    <div class="hud-r">
      ${hasTokens ? `<span class="chip tok"><i class="g tok"></i>${fmt(Math.floor(s.tokens))}</span>` : ''}
      ${s.totalEmbers > 0 ? `<span class="chip emb"><i class="g emb"></i>${fmt(s.embers)}</span>` : ''}
      <button class="gear noroll" data-tab="settings" aria-label="Settings">${ICON.settings}</button>
    </div>`;
}

// ---------- the dock ----------

export function dockHtml(tabs: TabInfo[], open: TabId | null, fresh: ReadonlySet<TabId>): string {
  return tabs
    .map(
      (t) => `<button class="tab ${open === t.id ? 'on' : ''} ${fresh.has(t.id) ? 'fresh' : ''}" data-tab="${t.id}" aria-label="${t.title}">
        <span class="ti">${ICON[t.id]}</span><span class="tl">${t.label}</span>${t.ready && open !== t.id ? '<i class="dot"></i>' : ''}</button>`,
    )
    .join('');
}

/** Shown on screens with a mouse; touch screens have no shift key. */
const BULK_HINT = '<p class="cap bulkhint">Shift-click a price to buy as many as you can afford.</p>';

// Buttons that count as "something to do here" for the dot on a tab.
const ACTIONABLE = /<button[^>]*data-act="(buy|coin|bill|upgrade|helper|token|perk|bag|mergeGrade|mergeUp|mergeHand|recast)"[^>]*>/g;
function hasAction(html: string): boolean {
  for (const m of html.matchAll(ACTIONABLE)) if (!/\bdisabled\b/.test(m[0])) return true;
  return false;
}

/** The Toss tab gets its dot when the tosses are full (use them before they go to waste) or a pot is waiting. */
function tossReady(game: Game): boolean {
  return game.tossUnlocked() && (game.tossNow().charges >= TOSS.maxCharges || game.state.toss.pot > 0);
}

/** The tabs that have something to show right now. The player sees a tab only once it is useful. */
export function renderTabs(game: Game): TabInfo[] {
  const s = game.state;
  const fmt = (n: number) => formatNumber(n, s.settings.numberFormat);
  const defs: [TabId, string, string, string][] = [
    ['shop', 'Shop', 'Shop', shopHtml(game, fmt)],
    ['helpers', 'Helpers', 'Helpers', helpersHtml(game, fmt)],
    ['merge', 'Merge', 'Merge dice', mergingHtml(game)],
    ['upgrades', 'Upgrades', 'Upgrades', upgradesHtml(game, fmt)],
    ['bags', 'Bags', 'Mystery bags', bagShopHtml(game, fmt)],
    // The Toss tab opens its own full-screen game (see ui/toss.ts), so it has no sheet text.
    ['toss', 'Toss', 'Toss', game.tossUnlocked() ? '<p class="cap">Opens the toss game.</p>' : ''],
    ['recast', 'Recast', 'Recast', recastHtml(game, fmt)],
  ];
  return defs
    .filter(([, , , html]) => html)
    .map(([id, label, title, html]) => ({ id, label, title, html: id === 'merge' || id === 'toss' ? html : html + BULK_HINT, ready: id === 'toss' ? tossReady(game) : hasAction(html) }));
}

// ---------- the sheets ----------

function shopHtml(game: Game, fmt: (n: number) => string): string {
  const s = game.state;
  const shop: string[] = [];
  const next = s.handTier + 1;
  // Shop items appear as you get near their price: within twice your Pips. Coins and dice follow the same rule.
  const near = (cost: number) => cost <= Math.max(s.pips, 1) * 2;
  if (next < DICE.length && (s.totalPips >= 8 || !game.inCoinStage()) && near(game.diePrice(next))) {
    shop.push(item({ act: 'buy', arg: next, ico: dieGlyph(next, 0, 38), title: DICE[next].name, sub: 'Goes in your hand', cost: game.diePrice(next), have: s.pips, fmt }));
  }
  // Extra dice for the pile are available from the very first coins.
  const pileOpen = !game.inCoinStage() || s.totalPips >= 1 || game.pileCount() > 0;
  if (pileOpen) {
    // Coins stay for sale at every hand die: every denomination, bigger ones appearing as you can near them.
    const coin = DICE[0].grades!;
    for (let g = 0; g < coin.length; g++) {
      if (g > 0 && !near(game.coinPrice(g))) break;
      shop.push(item({ act: 'coin', arg: g, ico: dieGlyph(0, g, 38), title: coin[g].name, sub: `Heads pays ${coin[g].mult}`, cost: game.coinPrice(g), have: s.pips, fmt }));
    }
    if (!game.inCoinStage()) {
      for (let t = s.handTier; t >= 1; t--) {
        if (!game.canSeeDie(t)) break;
        if (!near(game.diePrice(t))) continue;
        shop.push(item({ act: 'buy', arg: t, ico: dieGlyph(t, 0, 38), title: DICE[t].name, sub: 'Rough, joins the pile', cost: game.diePrice(t), have: s.pips, fmt }));
      }
    }
  }
  let html = shop.length ? shop.join('') + caption('Everything you own rolls together.') : '';

  if (game.bankOpen() || game.billTotal() > 0) {
    html += section("Marlo's Bank");
    for (const b of BILLS) {
      const have = s.bills[String(b)] ?? 0;
      if (game.billPrice(b) > Math.max(s.pips, 1) * 6 && have === 0) continue;
      html += item({ act: 'bill', arg: b, title: `${b}-mark note`, badge: have ? `×${have}` : '', cost: game.billPrice(b), have: s.pips, fmt, cls: 'slim' });
    }
    html += caption(`Notes aren't rolled. They pay ${fmt(game.billIncome())} Credit a second, and ${Math.round(BAL.billOfflineShare * 100)}% of that while you're away.`);
  }
  return html;
}

function upgradesHtml(game: Game, fmt: (n: number) => string): string {
  const s = game.state;
  let html = '';
  const ups: string[] = [];
  if (s.totalPips >= 5) {
    for (const u of UPGRADES) {
      const lvl = s.upgrades[u.id];
      if (s.handTier < u.unlockTier && lvl === 0) continue;
      if (u.id === 'mult' && s.totalPips < 12 && lvl === 0) continue;
      ups.push(lvl >= u.max ? maxed(u.name) : item({ act: 'upgrade', arg: u.id, title: u.name, badge: `Lv ${lvl}`, sub: u.text, cost: game.upgradeCost(u.id), have: s.pips, fmt }));
    }
  }
  if (ups.length) html += ups.join('') + caption(`Table roll ${game.rollTime().toFixed(2)}s · payouts ×${fmt(game.globalMult())}`);

  if (s.tokens > 0 || Object.values(s.tokenUps).some((v) => v > 0)) {
    html += section('Token shop');
    for (const u of TOKEN_UPGRADES) {
      const lvl = s.tokenUps[u.id];
      html += lvl >= u.max ? maxed(u.name) : item({ act: 'token', arg: u.id, title: u.name, badge: `Lv ${lvl}`, sub: u.text, cost: game.tokenCost(u.id), have: s.tokens, fmt, cur: 'tok' });
    }
    html += caption(`The token coin pays ${BAL.tokenFaceHeads} on heads, ${BAL.tokenFaceTails} on tails. Combos pay extra (lately ×${s.comboAvg.toFixed(2)}).`);
  }
  return html;
}

/** Helpers whose small print is unfolded. */
const unfolded = new Set<string>();
export function toggleInfo(id: string): void {
  if (!unfolded.delete(id)) unfolded.add(id);
}

function helpersHtml(game: Game, fmt: (n: number) => string): string {
  const s = game.state;
  let html = '';
  for (const h of HELPERS) {
    if (!game.helperVisible(h.id)) continue;
    const lvl = s.helpers[h.id];
    const sentences = h.text.split('. ');
    const open = unfolded.has(h.id);
    const action =
      lvl >= h.max
        ? maxed('Fully trained')
        : item({ act: 'helper', arg: h.id, title: lvl === 0 ? 'Hire' : 'Train', badge: lvl ? `Lv ${lvl} → ${lvl + 1}` : '', cost: game.helperCost(h.id), have: s.pips, fmt, cls: 'slim' });
    html += `<div class="hcard">
      <img src="${portraitUrl(h)}" alt="${h.name} the ${h.role}">
      <div class="hbody">
        <div class="who"><b>${h.name}</b><span>${h.role}</span>${lvl ? `<span class="lv">Lv ${lvl}</span>` : ''}</div>
        <div class="effect">${sentences[0].replace(/\.$/, '')}.${sentences.length > 1 ? ` <button class="more" data-act="info" data-arg="${h.id}">${open ? 'less' : 'more'}</button>` : ''}</div>
        ${open ? `<div class="effect more-text"><i>${h.flavor}</i> ${sentences.slice(1).join('. ')}</div>` : ''}
      </div>
      <div class="hbuy">${action}</div></div>`;
  }
  return html;
}

function mergingHtml(game: Game): string {
  const s = game.state;
  if (game.pileCount() === 0 && game.inCoinStage()) return '';
  let any = game.canMergeHand();
  let rows = '';
  // The hand die first: it merges with pile dice of the same type.
  const need = game.handMergeNeed();
  const target = need.up
    ? s.handTier < DICE.length - 1
      ? `a ${DICE[s.handTier + 1].name}`
      : ''
    : gradeName(s.handTier, s.handGrade + 1);
  rows += `<div class="mrow hand"><span class="ico">${dieGlyph(s.handTier, s.handGrade)}</span><span class="txt"><b>${dieLabel(s.handTier, s.handGrade)}</b><small>In your hand</small></span>${
    target
      ? `<button class="mbtn" data-act="mergeHand" ${game.canMergeHand() ? '' : 'disabled'}>+${need.count} ${dieLabel(s.handTier, need.grade)} → ${target}</button>`
      : ''
  }</div>`;
  for (let t = DICE.length - 1; t >= 0; t--) {
    const counts = s.pile[t];
    if (counts.every((c) => c === 0)) continue;
    for (let g = 0; g < gradesFor(t).length; g++) {
      if (counts[g] === 0) continue;
      let button = '';
      if (g < topGrade(t)) {
        const ok = game.canMergeGrade(t, g);
        any ||= ok;
        button = `<button class="mbtn" data-act="mergeGrade" data-arg="${t}:${g}" ${ok ? '' : 'disabled'}>${BAL.gradeMergeNeed} → ${gradeName(t, g + 1)}</button>`;
      } else if (t < DICE.length - 1) {
        const ok = game.canMergeUp(t);
        any ||= ok;
        button = `<button class="mbtn" data-act="mergeUp" data-arg="${t}" ${ok ? '' : 'disabled'}>${DICE[t].mergeNeed} → ${DICE[t + 1].name}</button>`;
      }
      rows += `<div class="mrow"><span class="ico">${dieGlyph(t, g)}</span><span class="txt"><b>${dieLabel(t, g)}</b></span><span class="num">×${counts[g]}</span>${button}</div>`;
    }
  }
  let html = `<button class="item slim ${any ? 'can' : ''}" data-act="mergeAll" ${any ? '' : 'disabled'}><span class="txt"><b>Merge everything possible</b></span></button>` + rows;
  if (s.helpers.smith > 0) {
    html += `<div class="setrow"><span>Auto-merge (Old Marrow)</span><button class="toggle ${s.autoMerge ? 'on' : ''}" data-act="autoMerge">${s.autoMerge ? 'On' : 'Off'}</button></div>`;
  }
  const total = game.pileCount();
  if (total > BAL.maxVisiblePileDice) html += caption(`${total} dice in the pile. The ${BAL.maxVisiblePileDice} best are shown; all of them roll.`);
  return html;
}

function recastHtml(game: Game, fmt: (n: number) => string): string {
  const s = game.state;
  let html = '';
  if (game.canRecast() || s.totalEmbers > 0) {
    const preview = game.embersPreview();
    html += game.canRecast()
      ? `<button class="item can recast" data-act="recast"><span class="ico">${ICON.recast}</span><span class="txt"><b>Recast now</b><small>Melt it all down. Keep Embers and perks.</small></span><span class="price emb"><i class="g emb"></i>+${fmt(preview)}</span></button>`
      : caption(`Reach a ${DICE[BAL.recastTier].name} to Recast: melt everything down and start again with permanent Embers.`);
  }
  if (s.totalEmbers > 0) {
    html += section('Ember perks');
    for (const p of PERKS) {
      const lvl = s.perks[p.id];
      html += lvl >= p.max ? maxed(p.name) : item({ act: 'perk', arg: p.id, title: p.name, badge: `Lv ${lvl}`, sub: p.text, cost: game.perkCost(p.id), have: s.embers, fmt, cur: 'emb' });
    }
  }
  return html;
}

export function settingsHtml(game: Game, extras: UiExtras): string {
  const s = game.state;
  const toggle = (act: string, on: boolean) => `<button class="toggle ${on ? 'on' : ''}" data-act="${act}">${on ? 'On' : 'Off'}</button>`;
  const fmtBtn = (v: string, label: string) => `<button class="${s.settings.numberFormat === v ? 'on' : ''}" data-act="format" data-arg="${v}">${label}</button>`;
  return `
    <div class="setrow"><span>Numbers</span><div class="seg">${fmtBtn('suffix', '1.2K')}${fmtBtn('sci', '1.2e3')}${fmtBtn('full', '1,200')}</div></div>
    <div class="setrow"><span>Table physics</span>${toggle('physics', s.settings.physics)}</div>
    <div class="setrow"><span>Glow effects</span>${toggle('glow', s.settings.glow)}</div>
    <div class="setrow"><span>Sound</span>${toggle('mute', !s.settings.muted)}</div>
    <div class="setrow save"><button data-act="title">Title screen</button><button data-act="export">Export save</button><button data-act="import">Import save</button><button class="danger" data-act="reset">Reset</button></div>
    ${
      DEBUG
        ? `${section('Stress test')}
    <div class="setrow save">
      <button data-act="stress" data-arg="25">25</button><button data-act="stress" data-arg="100">100</button><button data-act="stress" data-arg="300">300</button><button data-act="stress" data-arg="1000">1000</button><button data-act="stress" data-arg="0">Clear</button>
    </div>
    <div class="setrow"><span>${extras.stressCount} test dice</span><span><b>${extras.fps.toFixed(0)}</b> fps</span></div>
    ${s.settings.physics ? `<div class="setrow"><span>Last physics throw</span><span><b>${extras.physicsMs.toFixed(0)}</b> ms</span></div>` : ''}`
        : ''
    }`;
}

export const SETTINGS_TAB: Pick<TabInfo, 'id' | 'title'> = { id: 'settings', title: 'Settings' };

// ---------- the line of advice above the roll button ----------

export function hintText(game: Game): string {
  const s = game.state;
  if (game.inCoinStage()) {
    if (s.rolls < 3) return 'Tap the table to flip your coin. Heads pays 1.';
    if (s.pips >= game.diePrice(1)) return 'You can afford a d4. Open the Shop.';
    if (game.pileCount() === 0 && s.pips >= game.diePrice(0)) return 'Buy Goblin groats in the Shop. They flip together.';
    if (game.canMergeHand()) return 'A pile coin can merge into yours. Open Merge.';
    if (game.canMergeGrade(0, 0)) {
      return s.handGrade <= COIN_START_GRADE
        ? 'Merge 2 groats into a penny, 2 pennies into a nugget. A nugget upgrades your own coin.'
        : 'Keep merging: a Wizard moon, then a Dragon scale, then a d4.';
    }
    return '';
  }
  if (!s.helpers.roller) return 'Hire Pip the Roller to roll the table for you.';
  if (game.canMergeHand()) return 'Your hand die can merge with a pile die. Open Merge.';
  if (s.handTier >= 1 && s.bestCombo <= 1 && s.rolls < 200) return 'Matching faces make combos. Combos pay more and earn Tokens.';
  if (game.canRecast() && s.recasts === 0) return 'You can Recast now. It starts over with permanent Embers.';
  return '';
}
