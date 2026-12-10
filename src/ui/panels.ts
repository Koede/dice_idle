import { BAL, BILLS, COIN_START_GRADE, DICE, HELPERS, PERKS, THEMED_COINS, TOKEN_UPGRADES, UPGRADES, gradeName, gradesFor } from '../core/data';
import { formatNumber } from '../core/format';
import { topGrade, type Game } from '../core/game';
import { portraitUrl } from '../render/portraits';
import { bagShopHtml } from './bags';

// Side panels are plain HTML. Sections appear only once they are useful,
// so the player learns by doing (design doc, section 21).

export interface UiExtras {
  fps: number;
  physicsMs: number;
  stressCount: number;
}

function buyButton(act: string, arg: number | string, label: string, cost: number, have: number, fmt: (n: number) => string, unit = ''): string {
  const disabled = have < cost ? 'disabled' : '';
  return `<button class="wide" data-act="${act}" data-arg="${arg}" ${disabled}><span>${label}</span><span class="cost">${fmt(cost)}${unit}</span></button>`;
}

const dieName = (tier: number, grade: number) =>
  tier === 0 ? `${gradeName(0, grade)} coin` : `${gradeName(tier, grade)} ${DICE[tier].name}`;

export function renderTopbar(game: Game): string {
  const s = game.state;
  const fmt = (n: number) => formatNumber(n, s.settings.numberFormat);
  const rate = game.incomePerSecond();
  return `
    <span class="title">Idle Die</span>
    <span class="pips"><span id="pips-num"></span> Pips</span>
    ${s.tokens > 0 || Object.values(s.tokenUps).some((v) => v > 0) ? `<span class="cur tokens">${fmt(Math.floor(s.tokens))} Tokens</span>` : ''}
    ${s.totalEmbers > 0 ? `<span class="cur embers">${fmt(s.embers)} Embers</span>` : ''}
    <span class="rate">${rate > 0 ? `${fmt(rate)} per second from helpers` : ''}</span>
    <span class="spacer"></span>
    <span class="rate">Prototype M1</span>`;
}

export function renderLeft(game: Game): string {
  const s = game.state;
  const fmt = (n: number) => formatNumber(n, s.settings.numberFormat);
  let html = '';

  // ----- Shop -----
  const shop: string[] = [];
  const next = s.handTier + 1;
  if (next < DICE.length && (s.totalPips >= 8 || s.handTier > 0)) {
    shop.push(buyButton('buy', next, `Buy a ${DICE[next].name} for your hand`, game.diePrice(next), s.pips, fmt));
  }
  // Extra dice for the pile are available from the very first coins.
  const pileOpen = s.handTier > 0 || s.totalPips >= 1 || game.pileCount() > 0;
  if (pileOpen) {
    if (s.handTier === 0) {
      // Coin stage: every denomination is for sale, bigger ones appearing as you can near them.
      const coin = DICE[0].grades!;
      for (let g = 0; g < coin.length; g++) {
        if (g > 0 && game.coinPrice(g) > Math.max(s.pips, 1) * 4) break;
        shop.push(buyButton('coin', g, `${coin[g].name} coin (heads pays ${coin[g].mult})`, game.coinPrice(g), s.pips, fmt));
      }
    } else {
      for (let t = s.handTier; t >= 1; t--) {
        if (!game.canSeeDie(t)) break;
        shop.push(buyButton('buy', t, `Rough ${DICE[t].name} for the pile`, game.diePrice(t), s.pips, fmt));
      }
    }
  }
  if (shop.length) {
    html += `<h2>Shop</h2>${shop.join('')}`;
    if (pileOpen) html += `<p class="note">Every die you own rolls with the one in your hand. A new hand die sends your old one to the pile. The shop gets dearer as you buy, and settles again when a new type of die reaches your hand. A small die costs its fair share of a big one, so merging up never loses value.</p>`;
  }

  // ----- Coin case -----
  const owned = THEMED_COINS.filter((c) => (s.coinCase[c.id] ?? 0) > 0);
  if ((game.canBuyThemed() && s.totalPips >= 20) || owned.length > 0) {
    html += `<h2>Coin case</h2>`;
    if (game.canBuyThemed()) {
      for (const c of THEMED_COINS) {
        const have = s.coinCase[c.id] ?? 0;
        if (game.themedPrice(c.id) > Math.max(s.pips, 1) * 6 && have === 0) continue;
        html += buyButton('themed', c.id, `${c.name} <span class="count">× ${have}</span><br><small>${c.glyph} heads pays ${c.heads}</small>`, game.themedPrice(c.id), s.pips, fmt);
        if (have >= 2) html += `<div class="row"><span class="count">${have} ${c.name}</span><button class="small" data-act="mergeThemed" data-arg="${c.id}" ${game.canMergeThemed(c.id) ? '' : 'disabled'}>${BAL.gradeMergeNeed} → 1 ${THEMED_COINS[THEMED_COINS.findIndex((x) => x.id === c.id) + 1]?.name ?? 'nothing'}</button></div>`;
      }
    } else {
      html += owned
        .map((c) => {
          const next = THEMED_COINS[THEMED_COINS.findIndex((x) => x.id === c.id) + 1];
          const merge = next ? `<button class="small" data-act="mergeThemed" data-arg="${c.id}" ${game.canMergeThemed(c.id) ? '' : 'disabled'}>${BAL.gradeMergeNeed} → 1 ${next.name}</button>` : '';
          return `<div class="row"><span>${c.name} <span class="count">× ${s.coinCase[c.id]}</span></span>${merge}</div>`;
        })
        .join('');
    }
    html += `<p class="note">${game.caseKinds()} of ${THEMED_COINS.length} kinds collected: every payout is ${(BAL.caseBonus * game.caseKinds() * 100).toFixed(0)}% higher (${(BAL.caseBonus * 100).toFixed(0)}% per kind). They lie in the pile and flip with the table. Two of a kind merge into the next kind up, which pays about 1.5 times as much. The case keeps its place after a Recast. They are sold while a coin is in your hand.</p>`;
  }

  // ----- Bank -----
  if (s.totalPips >= 60 || game.billTotal() > 0) {
    html += `<h2>Bank</h2>`;
    for (const b of BILLS) {
      const have = s.bills[String(b)] ?? 0;
      if (game.billPrice(b) > Math.max(s.pips, 1) * 6 && have === 0) continue;
      html += buyButton('bill', b, `$${b} bill <span class="count">× ${have}</span>`, game.billPrice(b), s.pips, fmt);
    }
    html += `<p class="note">Bills are not rolled. $${game.billTotal()} held pays ${fmt(game.billIncome())} Pips a second in interest, even while you are away. A Recast spends them.</p>`;
  }

  // ----- Upgrades -----
  const ups: string[] = [];
  if (s.totalPips >= 5) {
    for (const u of UPGRADES) {
      const lvl = s.upgrades[u.id];
      if (s.handTier < u.unlockTier && lvl === 0) continue;
      if (u.id === 'mult' && s.totalPips < 12 && lvl === 0) continue;
      const label = `${u.name} <span class="count">lvl ${lvl}</span><br><small>${u.text}</small>`;
      ups.push(lvl >= u.max ? `<div class="hired">${u.name}: max</div>` : buyButton('upgrade', u.id, label, game.upgradeCost(u.id), s.pips, fmt));
    }
  }
  if (ups.length) html += `<h2>Upgrades</h2><p class="note">Table roll: ${game.rollTime().toFixed(2)}s · payouts ×${fmt(game.globalMult())}</p>${ups.join('')}`;

  // ----- Token shop -----
  if (s.tokens > 0 || Object.values(s.tokenUps).some((v) => v > 0)) {
    html += `<h2>Token shop</h2><p class="note">Combos earn Tokens. Average combo bonus lately: ×${s.comboAvg.toFixed(2)}.</p>`;
    for (const u of TOKEN_UPGRADES) {
      const lvl = s.tokenUps[u.id];
      const label = `${u.name} <span class="count">lvl ${lvl}</span><br><small>${u.text}</small>`;
      html += lvl >= u.max ? `<div class="hired">${u.name}: max</div>` : buyButton('token', u.id, label, game.tokenCost(u.id), s.tokens, fmt, ' T');
    }
  }

  // ----- Mystery bags -----
  html += bagShopHtml(game, fmt);

  if (!html) html = `<p class="note">Flip the coin to earn Pips. New things will appear here as you go.</p>`;
  return html;
}

function helpersHtml(game: Game, fmt: (n: number) => string): string {
  const s = game.state;
  let html = '';
  for (const h of HELPERS) {
    if (!game.helperVisible(h.id)) continue;
    const lvl = s.helpers[h.id];
    const action =
      lvl >= h.max
        ? `<div class="hired">Fully trained</div>`
        : buyButton('helper', h.id, lvl === 0 ? `Hire ${h.name}` : `Train ${h.name} (lvl ${lvl} → ${lvl + 1})`, game.helperCost(h.id), s.pips, fmt);
    html += `<div class="helper">
      <img src="${portraitUrl(h)}" alt="${h.name} the ${h.role}">
      <div><div class="who"><b>${h.name}</b> the ${h.role}${lvl ? ` · lvl ${lvl}` : ''}</div>
      <div class="flavor">${h.flavor}</div>
      <div class="effect">${h.text}</div>${action}</div></div>`;
  }
  const next = HELPERS.find((h) => !game.helperVisible(h.id));
  if (next) html += `<p class="note">Someone new turns up when you reach a ${DICE[next.unlockTier].name}.</p>`;
  return html ? `<h2>Helpers</h2>${html}` : '';
}

function mergingHtml(game: Game): string {
  const s = game.state;
  if (game.pileCount() === 0 && s.handTier === 0) return '';
  let html = `<h2>Merging</h2>`;
  // The hand die first: it merges with pile dice of the same type.
  const need = game.handMergeNeed();
  const target = need.up
    ? s.handTier < DICE.length - 1
      ? `a ${DICE[s.handTier + 1].name} in hand`
      : ''
    : gradeName(s.handTier, s.handGrade + 1);
  const handLabel = `In hand: ${dieName(s.handTier, s.handGrade)}`;
  html += `<div class="row handrow"><span>${handLabel}</span>${
    target
      ? `<button class="small" data-act="mergeHand" ${game.canMergeHand() ? '' : 'disabled'}>+${need.count} ${dieName(s.handTier, need.grade)} → ${target}</button>`
      : ''
  }</div>`;
  for (let t = DICE.length - 1; t >= 0; t--) {
    const counts = s.pile[t];
    if (counts.every((c) => c === 0)) continue;
    for (let g = 0; g < gradesFor(t).length; g++) {
      if (counts[g] === 0) continue;
      let button = '';
      if (g < topGrade(t)) {
        button = `<button class="small" data-act="mergeGrade" data-arg="${t}:${g}" ${game.canMergeGrade(t, g) ? '' : 'disabled'}>${BAL.gradeMergeNeed} → 1 ${gradeName(t, g + 1)}</button>`;
      } else if (t < DICE.length - 1) {
        button = `<button class="small" data-act="mergeUp" data-arg="${t}" ${game.canMergeUp(t) ? '' : 'disabled'}>${DICE[t].mergeNeed} → 1 ${DICE[t + 1].name}</button>`;
      }
      html += `<div class="row"><span>${dieName(t, g)} <span class="count">× ${counts[g]}</span></span>${button}</div>`;
    }
  }
  html += `<button class="wide" data-act="mergeAll"><span>Merge everything possible</span></button>`;
  if (s.helpers.smith > 0) {
    html += `<div class="row"><span>Auto-merge (Old Marrow)</span><button class="small" data-act="autoMerge">${s.autoMerge ? 'On' : 'Off'}</button></div>`;
  }
  const total = game.pileCount();
  if (total > BAL.maxVisiblePileDice) {
    html += `<p class="note">${total} dice in the pile. The ${BAL.maxVisiblePileDice} best are shown; all of them roll.</p>`;
  }
  return html;
}

function recastHtml(game: Game, fmt: (n: number) => string): string {
  const s = game.state;
  let html = '';
  if (game.canRecast() || s.totalEmbers > 0) {
    const preview = game.embersPreview();
    html += `<h2>Recast</h2><div class="recast">
      <p class="note">Melt everything down and start again from the coin. You keep Embers and their perks. Every Ember you ever earn also adds ${Math.round(2)}% to all payouts.</p>
      ${
        game.canRecast()
          ? `<button class="wide" data-act="recast"><span>Recast now</span><span class="cost">+${fmt(preview)} Embers</span></button>`
          : `<p class="note">Reach a ${DICE[BAL.recastTier].name} to Recast.</p>`
      }</div>`;
  }
  if (s.totalEmbers > 0) {
    html += `<h2>Ember perks</h2>`;
    for (const p of PERKS) {
      const lvl = s.perks[p.id];
      const label = `${p.name} <span class="count">lvl ${lvl}</span><br><small>${p.text}</small>`;
      html += lvl >= p.max ? `<div class="hired">${p.name}: max</div>` : buyButton('perk', p.id, label, game.perkCost(p.id), s.embers, fmt, ' E');
    }
  }
  return html;
}

export function renderRight(game: Game, extras: UiExtras): string {
  const s = game.state;
  const fmt = (n: number) => formatNumber(n, s.settings.numberFormat);
  let html = helpersHtml(game, fmt) + mergingHtml(game) + recastHtml(game, fmt);

  // ----- Settings and tools -----
  html += `<h2>Settings</h2>
    <div class="row"><span>Numbers</span>
      <select data-change="format">
        <option value="suffix" ${s.settings.numberFormat === 'suffix' ? 'selected' : ''}>1.2K, 3.4M</option>
        <option value="sci" ${s.settings.numberFormat === 'sci' ? 'selected' : ''}>1.20e3</option>
        <option value="full" ${s.settings.numberFormat === 'full' ? 'selected' : ''}>1,200</option>
      </select></div>
    <div class="row"><span>Table physics</span><button class="small" data-act="physics">${s.settings.physics ? 'On' : 'Off'}</button></div>
    <div class="row"><span>Glow effects</span><button class="small" data-act="glow">${s.settings.glow ? 'On' : 'Off'}</button></div>
    <div class="row"><span>Sound</span><button class="small" data-act="mute">${s.settings.muted ? 'Off' : 'On'}</button></div>
    <div class="row"><button class="small" data-act="export">Export save</button><button class="small" data-act="import">Import save</button><button class="small" data-act="reset">Reset</button></div>
    <h2>Stress test</h2>
    <p class="note">Spawns extra tumbling dice to find how many this device can draw smoothly.</p>
    <div class="row">
      <button class="small" data-act="stress" data-arg="25">25</button>
      <button class="small" data-act="stress" data-arg="100">100</button>
      <button class="small" data-act="stress" data-arg="300">300</button>
      <button class="small" data-act="stress" data-arg="1000">1000</button>
      <button class="small" data-act="stress" data-arg="0">Clear</button>
    </div>
    <div class="row"><span>${extras.stressCount} test dice</span><span><b>${extras.fps.toFixed(0)}</b> frames per second</span></div>
    ${s.settings.physics ? `<div class="row"><span>Last physics throw</span><span><b>${extras.physicsMs.toFixed(0)}</b> ms to simulate</span></div>` : ''}`;
  return html;
}

export function hintText(game: Game): string {
  const s = game.state;
  if (s.handTier === 0) {
    if (s.rolls < 3) return 'Click the table to flip your coin. Heads pays 1, tails pays 0.';
    if (s.pips >= game.diePrice(1)) return 'You can afford a d4. Look in the shop.';
    if (game.pileCount() === 0 && s.pips >= game.diePrice(0)) return 'You can buy copper coins. They all flip together.';
    if (game.canMergeHand()) return 'A pile coin can merge into your own coin. Look under Merging.';
    if (game.canMergeGrade(0, 0)) {
      return s.handGrade <= COIN_START_GRADE
        ? '2 Copper make a Silver, 2 Silver make a Gold. A Gold coin turns your own coin into Platinum.'
        : 'Keep merging: a Platinum coin turns yours into a Crown, and a Crown coin turns it into a d4.';
    }
    return '';
  }
  if (!s.helpers.roller) return 'Hire Pip the Roller to roll the table for you.';
  if (game.canMergeHand()) return 'Your hand die can merge with a pile die. Look under Merging.';
  if (s.handTier >= 1 && s.tokens === 0 && s.rolls < 200) return 'Matching faces make combos. Combos pay more and earn Tokens.';
  if (game.canRecast() && s.recasts === 0) return 'You can Recast now. It starts over with permanent Embers.';
  return '';
}
