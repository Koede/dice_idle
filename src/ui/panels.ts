import { BAL, DICE, GRADES, gradeName } from '../core/data';
import { formatNumber } from '../core/format';
import type { Game } from '../core/game';

// Side panels are plain HTML. Sections appear only once they are useful,
// so the player learns by doing (design doc, section 21).

export interface UiExtras {
  fps: number;
  physicsMs: number;
  stressCount: number;
}

function buyButton(act: string, arg: number | string, label: string, cost: number, pips: number, fmt: (n: number) => string): string {
  const disabled = pips < cost ? 'disabled' : '';
  return `<button class="wide" data-act="${act}" data-arg="${arg}" ${disabled}><span>${label}</span><span class="cost">${fmt(cost)}</span></button>`;
}

export function renderTopbar(game: Game): string {
  const s = game.state;
  const fmt = (n: number) => formatNumber(n, s.settings.numberFormat);
  const rate = game.incomePerSecond();
  return `
    <span class="title">Idle Die</span>
    <span class="pips">${fmt(s.pips)} Pips</span>
    <span class="rate">${rate > 0 ? `${fmt(rate)} per second from helpers` : ''}</span>
    <span class="spacer"></span>
    <span class="rate">Prototype M0</span>`;
}

export function renderLeft(game: Game): string {
  const s = game.state;
  const fmt = (n: number) => formatNumber(n, s.settings.numberFormat);
  let html = '';

  // ----- Shop -----
  const shop: string[] = [];
  const next = s.handTier + 1;
  if (next < DICE.length && (s.totalPips >= 8 || s.handTier > 0)) {
    shop.push(buyButton('buy', next, `Buy a ${DICE[next].name} (new hand die)`, game.diePrice(next), s.pips, fmt));
  }
  // Extra dice for the pile are available from the very first coins.
  const pileOpen = s.handTier > 0 || s.totalPips >= 3 || game.pileCount() > 0;
  if (pileOpen) {
    for (let t = s.handTier; t >= 0; t--) {
      const label = t === 0 ? 'Copper coin (heads pays 0.1)' : `Rough ${DICE[t].name} for the pile`;
      shop.push(buyButton('buy', t, label, game.diePrice(t), s.pips, fmt));
    }
  }
  if (shop.length) {
    html += `<h2>Shop</h2>${shop.join('')}`;
    if (pileOpen) html += `<p class="note">Every die you own rolls together with the one in your hand.</p>`;
  }

  // ----- Upgrades -----
  const ups: string[] = [];
  if (s.totalPips >= 5 || s.speedLvl.some((l) => l > 0)) {
    for (let t = 0; t <= s.handTier; t++) {
      if (s.speedLvl[t] >= BAL.speedMaxLevel) {
        ups.push(`<div class="hired">${DICE[t].name} speed: max</div>`);
      } else {
        ups.push(buyButton('speed', t, `Faster ${DICE[t].name} (lvl ${s.speedLvl[t]}, ${game.rollTime(t).toFixed(2)}s)`, game.speedCost(t), s.pips, fmt));
      }
    }
  }
  if (s.totalPips >= 12 || s.multLvl > 0) {
    ups.push(buyButton('mult', 0, `Payout ×${game.globalMult().toFixed(2)} → ×${(game.globalMult() + BAL.multStep).toFixed(2)}`, game.multCost(), s.pips, fmt));
  }
  if (ups.length) html += `<h2>Upgrades</h2>${ups.join('')}`;

  if (!html) html = `<p class="note">Flip the coin to earn Pips. New things will appear here as you go.</p>`;
  return html;
}

export function renderRight(game: Game, extras: UiExtras): string {
  const s = game.state;
  const fmt = (n: number) => formatNumber(n, s.settings.numberFormat);
  let html = '';

  // ----- Helpers -----
  if (s.handTier > 0) {
    html += `<h2>Helpers</h2>`;
    for (let t = 0; t < s.handTier; t++) {
      html += s.shelfHelpers[t]
        ? `<div class="hired">✓ Someone is rolling the ${DICE[t].name} on the shelf</div>`
        : buyButton('hireShelf', t, `Hire someone to roll the ${DICE[t].name} on the shelf`, BAL.shelfHelperCost[t], s.pips, fmt);
    }
    html += s.tableRoller
      ? `<div class="hired">✓ A roller is working the table</div>`
      : buyButton('hireTable', 0, 'Hire a roller for the table', BAL.tableRollerCost, s.pips, fmt);
  }

  // ----- Merging -----
  if (game.pileCount() > 0) {
    html += `<h2>Merging</h2>`;
    for (let t = DICE.length - 1; t >= 0; t--) {
      const counts = s.pile[t];
      if (counts.every((c) => c === 0)) continue;
      for (let g = 0; g < GRADES.length; g++) {
        if (counts[g] === 0) continue;
        let button = '';
        if (g < GRADES.length - 1) {
          button = `<button class="small" data-act="mergeGrade" data-arg="${t}:${g}" ${game.canMergeGrade(t, g) ? '' : 'disabled'}>${BAL.gradeMergeNeed} → 1 ${gradeName(t, g + 1)}</button>`;
        } else if (t < DICE.length - 1) {
          button = `<button class="small" data-act="mergeUp" data-arg="${t}" ${game.canMergeUp(t) ? '' : 'disabled'}>${DICE[t].mergeNeed} → 1 ${DICE[t + 1].name}</button>`;
        }
        html += `<div class="row"><span>${gradeName(t, g)} ${DICE[t].name} <span class="count">× ${counts[g]}</span></span>${button}</div>`;
      }
    }
    html += `<button class="wide" data-act="mergeAll"><span>Merge everything possible</span></button>`;
    const total = game.pileCount();
    if (total > BAL.maxVisiblePileDice) {
      html += `<p class="note">${total} dice in the pile. The ${BAL.maxVisiblePileDice} best are shown; all of them roll.</p>`;
    }
  }

  // ----- Settings and tools -----
  html += `<h2>Settings</h2>
    <div class="row"><span>Numbers</span>
      <select data-change="format">
        <option value="suffix" ${s.settings.numberFormat === 'suffix' ? 'selected' : ''}>1.2K, 3.4M</option>
        <option value="sci" ${s.settings.numberFormat === 'sci' ? 'selected' : ''}>1.20e3</option>
        <option value="full" ${s.settings.numberFormat === 'full' ? 'selected' : ''}>1,200</option>
      </select></div>
    <div class="row"><span>Table physics</span><button class="small" data-act="physics">${s.settings.physics ? 'On' : 'Off'}</button></div>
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
    if (game.canMergeGrade(0, 0)) return '2 Copper make a Silver, 2 Silver make a Gold, and 2 Gold make a d4.';
    return '';
  }
  if (!s.shelfHelpers[0]) return 'Your coin is resting on the shelf. Hire someone to flip it.';
  if (game.pileCount() === 0) return 'Buy dice for the pile. They all roll with your hand die.';
  if (!s.tableRoller && s.rolls < 400) return 'Click to roll, or hire a roller for the table';
  return '';
}
