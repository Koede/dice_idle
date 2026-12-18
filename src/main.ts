import { arpeggio, chime, clack, coin, fanfare, setMuted, unlockAudio } from './audio';
import { formatDuration, formatNumber, type NumberFormat } from './core/format';
import { Game, newState } from './core/game';
import type { HelperId, PerkId, TokenUpgradeId, UpgradeId } from './core/data';
import { clearSave, exportSave, importSave, loadGame, saveGame } from './core/save';
import { DICE } from './core/data';
import { dieLabel } from './core/goals';
import { TableScene } from './render/scene';
import { SETTINGS_TAB, dockHtml, hintText, renderHud, renderTabs, settingsHtml, toggleInfo, type TabId, type TabInfo } from './ui/panels';
import { collectionHtml, oddsHtml, revealCardHtml } from './ui/bags';
import { BAGS, type BagId, type BagReveal } from './core/bags';
import { createToss } from './ui/toss';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const game = new Game(loadGame() ?? newState());
setMuted(game.state.settings.muted);

const stage = $('stage');
const rollBtn = $('roll');
let rollReady = false;
const scene = new TableScene($<HTMLCanvasElement>('scene'), game);
scene.setPhysics(game.state.settings.physics);
scene.setFancy(game.state.settings.glow);
// Handy for poking at the game from the browser console. keepGlow stops the automatic glow switch-off.
const debug = { game, scene, keepGlow: false };
const popups = $('popups');
const modal = $('modal');
const fmt = (n: number) => formatNumber(n, game.state.settings.numberFormat);

// ---------- roll feedback ----------

game.onRoll = (e) => scene.showRoll(e);

function popup(text: string, cls: string, x: number, y: number, size?: number): void {
  if (popups.childElementCount > 40) return;
  const el = document.createElement('div');
  el.className = `popup ${cls}`;
  el.textContent = text;
  if (size) el.style.fontSize = `${size}px`;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  popups.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}

// ---------- cheers: banners, confetti and sparkles ----------

const fxLayer = $('fx');
const CONFETTI = ['#ffd27a', '#ff9ad5', '#9fe0ff', '#b6f27a', '#ffb070', '#c9a6ff'];

/** Paper bits that pop out of a point on the screen and drift down. */
function confetti(x: number, y: number, count: number, spread = 1, special = false): void {
  if (fxLayer.childElementCount > (special ? 300 : 120)) return;
  // Everyday cheers are a light sprinkle. Special dice from the bags get the full storm.
  if (!special) {
    count = Math.max(3, Math.round(count * 0.3));
    spread *= 0.7;
  }
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.className = 'confetti';
    const a = Math.random() * Math.PI * 2;
    const v = (60 + Math.random() * 160) * spread;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.background = CONFETTI[i % CONFETTI.length];
    el.style.setProperty('--dx', `${Math.cos(a) * v}px`);
    if (!special) el.classList.add('small');
    el.style.setProperty('--up', `${-Math.abs(Math.sin(a)) * v - 40}px`);
    el.style.setProperty('--dy', `${120 + Math.random() * 160}px`);
    el.style.setProperty('--r', `${Math.random() * 720 - 360}deg`);
    el.style.animationDuration = `${0.9 + Math.random() * 0.7}s`;
    el.addEventListener('animationend', () => el.remove());
    fxLayer.appendChild(el);
  }
}

/** Little gold glints around a button that was just pressed. */
function sparkleAt(el: Element | null, count = 8): void {
  if (!el) return;
  const r = el.getBoundingClientRect();
  for (let i = 0; i < count; i++) {
    const sp = document.createElement('div');
    sp.className = 'glint';
    sp.textContent = '✦';
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    sp.style.left = `${r.left + r.width / 2}px`;
    sp.style.top = `${r.top + r.height / 2}px`;
    sp.style.setProperty('--dx', `${Math.cos(a) * (r.width / 2 + 14)}px`);
    sp.style.setProperty('--dy', `${Math.sin(a) * (r.height / 2 + 14)}px`);
    sp.addEventListener('animationend', () => sp.remove());
    fxLayer.appendChild(sp);
  }
}

const banner = $('banner');
let bannerRank = 0;
let bannerUntil = 0;
/** A big message over the table. A bigger moment replaces a smaller one. */
function showBanner(title: string, sub: string, rank: number, cls = ''): void {
  const now = performance.now();
  if (now < bannerUntil && rank < bannerRank) return;
  bannerRank = rank;
  bannerUntil = now + 1500;
  banner.className = '';
  void banner.offsetWidth; // restart the animation
  banner.className = `show ${cls}`;
  banner.innerHTML = `<div class="title">${title}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`;
}

function stageCenter(): { x: number; y: number } {
  const r = stage.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height * 0.32 };
}

// Watch the hand die: a new type or grade is worth a cheer, whichever way it happened.
let seenTier = game.state.handTier;
let seenGrade = game.state.handGrade;
function watchHand(): void {
  const s = game.state;
  if (s.handTier === seenTier && s.handGrade === seenGrade) return;
  const up = s.handTier > seenTier || (s.handTier === seenTier && s.handGrade > seenGrade);
  const newType = s.handTier > seenTier;
  seenTier = s.handTier;
  seenGrade = s.handGrade;
  if (!up) return;
  const c = stageCenter();
  if (newType) {
    showBanner(`A ${DICE[s.handTier].name}!`, 'A new die type in your hand', 3, 'gold');
    fanfare();
    confetti(c.x, c.y, 70, 1.4);
    scene.celebrate('tier');
  } else {
    showBanner(dieLabel(s.handTier, s.handGrade), 'Your hand die got better', 2);
    arpeggio(3, 659);
    confetti(c.x, c.y, 24);
    scene.celebrate('grade');
  }
}

let lastRecord = 0;
let lastBigCombo = 0;
let avgPayout = 0;

game.onAutoMerge = () => scene.smithMerged();
scene.onSmith = (position, label) => {
  chime(780);
  const p = scene.project(position);
  popup(label, 'smith', p.x, p.y - 20);
};

scene.onHelperNote = (position, text, kind) => {
  const p = scene.project(position);
  if (kind === 'charm') {
    chime(1320, 0.05);
    popup(text, 'charm', p.x, p.y - 64);
  } else {
    chime(kind === 'bank' ? 1050 : 1240, 0.04);
    popup(text, kind, p.x, p.y);
  }
};

let lastComboPopup = 0;
scene.onLand = ({ position, payout, big, event }) => {
  clack(big ? 0.3 : 0.12);
  const p = scene.project(position);
  // Bigger than usual payouts get bigger numbers.
  avgPayout = avgPayout ? avgPayout * 0.9 + payout * 0.1 : payout;
  const ratio = avgPayout > 0 ? payout / avgPayout : 1;
  popup(`+${fmt(payout)}`, big ? 'big' : '', p.x, p.y, Math.min(26, 15 + 3 * Math.log2(Math.max(1, ratio))));
  if (payout > game.state.pips * 0.1) bumpPips();
  const t = performance.now();
  if (event.combo.mult >= 1.8 && t - lastBigCombo > 10_000) {
    lastBigCombo = t;
    showBanner(`Combo ×${event.combo.mult.toFixed(2)}!`, event.combo.parts.map((c) => c.name).join(' · '), 1, 'combo');
    arpeggio(4, 659, 0.06);
    scene.celebrate('combo');
  } else if (event.record && t - lastRecord > 20_000) {
    lastRecord = t;
    showBanner('New best roll!', `+${fmt(payout)}`, 0);
    arpeggio(2, 784, 0.06);
    scene.celebrate('record');
  }
  // Name the combos, but not on every fast automatic roll (a huge combo gets a banner instead).
  const now = performance.now();
  const hugeCombo = event.combo.mult >= 1.8 && now - lastBigCombo > 10_000;
  if (!hugeCombo && event.combo.parts.length && (event.manual || now - lastComboPopup > 1200)) {
    lastComboPopup = now;
    const names = event.combo.parts.map((c) => c.name).join(' · ');
    popup(`${names}  ×${event.combo.mult.toFixed(2)}`, 'combo', p.x, p.y - 34);
    if (event.combo.mult >= 1.5) chime(990);
  }
  if (event.luckyCount && event.manual) popup(event.luckyCount > 1 ? `${event.luckyCount} lucky rolls!` : 'Lucky roll!', 'lucky', p.x, p.y + 30);
};

scene.onTokens = (amount, position) => {
  const p = scene.project(position);
  chime(1480, 0.05);
  popup(`+${amount < 10 ? Number(amount.toFixed(1)) : fmt(Math.round(amount))} Tokens`, 'tokens', p.x, p.y - 30);
};

scene.onImpact = (strength) => clack(Math.min(0.22, 0.025 * strength));

// ---------- modal ----------

function showModal(html: string, onAction?: (action: string) => void, cls = ''): void {
  modal.innerHTML = `<div class="card ${cls}">${html}</div>`;
  modal.hidden = false;
  modal.onclick = (ev) => {
    const action = (ev.target as HTMLElement).closest<HTMLElement>('[data-modal]')?.dataset.modal;
    if (!action) return;
    modal.hidden = true;
    onAction?.(action);
  };
}

function showOffline(): void {
  const report = game.applyOffline();
  if (!report) return;
  showModal(
    `<h3>While you were away</h3>
     <p>Your helpers kept rolling for ${formatDuration(report.seconds)}${report.capped ? ' (the most they can cover)' : ''}.</p>
     <p style="font-size:24px">+${fmt(report.earned)} Credit</p>
     <div class="buttons"><button data-modal="ok">Lovely</button></div>`,
  );
}

function replaceState(state: ReturnType<typeof newState>): void {
  game.state = state;
  seenTier = state.handTier;
  seenGrade = state.handGrade;
  shownPips = state.pips;
  game.tableCooldown = 0;
  setMuted(state.settings.muted);
  scene.setPhysics(state.settings.physics);
  scene.setFancy(state.settings.glow);
  saveGame(game.state);
}

// ---------- mystery bags ----------

const bagLayer = document.createElement('div');
bagLayer.id = 'bagreveal';
bagLayer.hidden = true;
document.body.appendChild(bagLayer);
let bagTimers: number[] = [];

/** Opens a bag on screen: it shakes, bursts, and hands out its dice one card at a time. */
function revealBag(id: BagId, reveals: BagReveal[], bags = 1): void {
  const bag = BAGS.find((b) => b.id === id)!;
  bagTimers.forEach((t) => clearTimeout(t));
  bagTimers = [];
  bagLayer.hidden = false;
  bagLayer.className = '';
  bagLayer.innerHTML = `<div class="headline"></div>
    <div class="sackwrap"><div class="sack ${id}"><div class="neck"></div><div class="tie"></div></div><div class="bagname">${bag.name}${bags > 1 ? ` ×${bags}` : ''}</div></div>
    <div class="cards ${reveals.length > 6 ? 'many' : ''}"></div>
    <div class="foot"><span class="skip">Click to hurry</span><button hidden>Lovely</button></div>`;
  const cards = bagLayer.querySelector<HTMLElement>('.cards')!;
  const headline = bagLayer.querySelector<HTMLElement>('.headline')!;
  const done = bagLayer.querySelector<HTMLButtonElement>('button')!;
  const skip = bagLayer.querySelector<HTMLElement>('.skip')!;
  let shown = 0;
  let best = -1;
  const finish = () => {
    skip.hidden = true;
    done.hidden = false;
    saveGame(game.state);
  };
  const show = (quiet = false) => {
    const r = reveals[shown++];
    if (!r) return;
    cards.insertAdjacentHTML('beforeend', revealCardHtml(r, fmt));
    const el = cards.lastElementChild as HTMLElement;
    const box = el.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    // The better the die, the bigger the cheer. A chaser tops everything.
    const rank = r.chase ? 5 : r.def.rarity;
    if (rank > best && rank >= 2) {
      best = rank;
      headline.textContent = r.chase ? 'A chaser!' : `${['', '', 'Rare', 'Epic', 'Legendary'][r.def.rarity]}!`;
      headline.className = `headline show ${r.chase ? 'chase' : `r${r.def.rarity}`}`;
    }
    if (!quiet) {
      if (r.chase) {
        fanfare(0.1);
        confetti(x, y, 90, 1.5, true);
      } else if (r.def.rarity >= 4) {
        fanfare(0.09);
        confetti(x, y, 70, 1.3, true);
      } else if (r.def.rarity === 3) {
        arpeggio(4, 659, 0.07);
        confetti(x, y, 36, 1, true);
      } else if (r.def.rarity === 2) {
        arpeggio(3, 587, 0.06);
        confetti(x, y, 14, 0.8, true);
      } else {
        chime(620 + 120 * r.def.rarity, 0.07);
      }
    }
    if (shown >= reveals.length) finish();
  };
  // Shake, then burst, then one die at a time.
  clack(0.12);
  bagTimers.push(window.setTimeout(() => clack(0.16), 260));
  bagTimers.push(
    window.setTimeout(() => {
      bagLayer.classList.add('open');
      coin(0.08);
      const sack = bagLayer.querySelector('.sack')!.getBoundingClientRect();
      confetti(sack.left + sack.width / 2, sack.top + sack.height / 2, 18, 0.7, true);
    }, 720),
  );
  // A big haul is dealt out faster.
  const step = reveals.length > 6 ? 180 : 620;
  reveals.forEach((_, i) => bagTimers.push(window.setTimeout(() => show(), 980 + i * step)));
  bagLayer.onclick = (ev) => {
    if ((ev.target as HTMLElement).closest('button')) {
      bagLayer.hidden = true;
      scene.celebrate(best >= 3 ? 'special' : 'goal');
      drawUi(true);
      return;
    }
    // A click anywhere else deals out the rest at once.
    if (shown < reveals.length) {
      bagTimers.forEach((t) => clearTimeout(t));
      bagTimers = [];
      bagLayer.classList.add('open');
      while (shown < reveals.length) show(shown < reveals.length - 1);
    }
  };
}

// ---------- input ----------

function manualRoll(): void {
  unlockAudio();
  game.rollTable(true);
}

// Anything marked noroll (the settings button) is a control, not the table.
stage.addEventListener('click', (ev) => {
  if ((ev.target as HTMLElement).closest('.noroll')) return;
  // A press that closed a sheet makes the table grow under the finger: that click is not a roll.
  if (performance.now() - lastPress < 450) return;
  manualRoll();
});
window.addEventListener('keydown', (ev) => {
  if (ev.code === 'Space' && !toss.isOpen() && !(ev.target instanceof HTMLTextAreaElement)) {
    ev.preventDefault();
    manualRoll();
  }
});

const toss = createToss(game, {
  fmt,
  confetti: (x, y, count, spread) => confetti(x, y, count, spread, true),
  changed: () => {
    saveGame(game.state);
    drawUi(true);
  },
});

/** The most things one shift-click will buy, so a huge pile of Credit can't freeze the page. */
const BULK_CAP = 1000;
/** The most dice one shift-click on a bag will open, so the reveal stays readable. */
const BULK_BAG_DICE = 15;

/**
 * Buys with `buy` once, or, when shift is held, again and again until it fails (not enough
 * money, or the item is maxed). Each call pays the price of that moment, so the growing price
 * is summed correctly. Returns how many were bought.
 */
function buyRepeated(buy: () => boolean, bulk: boolean): number {
  let n = 0;
  while (n < (bulk ? BULK_CAP : 1) && buy()) n++;
  return n;
}

function handleAction(act: string, arg: string, el?: Element, bulk = false): void {
  let ok = true;
  switch (act) {
    // Stepping up to a bigger hand die is a one-off: shift-click buys just that one.
    case 'buy': ok = buyRepeated(() => game.buyDie(Number(arg)), bulk && Number(arg) <= game.state.handTier) > 0; break;
    case 'coin': ok = buyRepeated(() => game.buyCoin(Number(arg)), bulk) > 0; break;
    case 'bill': ok = buyRepeated(() => game.buyBill(Number(arg)), bulk) > 0; break;
    case 'upgrade': ok = buyRepeated(() => game.buyUpgrade(arg as UpgradeId), bulk) > 0; break;
    case 'helper': ok = buyRepeated(() => game.hireHelper(arg as HelperId), bulk) > 0; break;
    case 'token': ok = buyRepeated(() => game.buyTokenUpgrade(arg as TokenUpgradeId), bulk) > 0; break;
    case 'perk': ok = buyRepeated(() => game.buyPerk(arg as PerkId), bulk) > 0; break;
    case 'bag': {
      unlockAudio();
      const reveals: BagReveal[] = [];
      let opened = 0;
      for (;;) {
        const r = game.openBag(arg as BagId);
        if (!r) break;
        reveals.push(...r);
        opened++;
        if (!bulk || reveals.length >= BULK_BAG_DICE) break;
      }
      if (reveals.length) revealBag(arg as BagId, reveals, opened);
      drawUi(true);
      return;
    }
    case 'collection':
      showModal(collectionHtml(game), undefined, 'wide collection');
      return;
    case 'odds':
      showModal(oddsHtml(game, fmt), undefined, 'wide');
      return;
    case 'mergeGrade': {
      const [t, g] = arg.split(':').map(Number);
      ok = game.mergeGrade(t, g);
      break;
    }
    case 'mergeUp': ok = game.mergeUp(Number(arg)); break;
    case 'mergeHand': ok = game.mergeHand(); break;
    case 'mergeAll': ok = game.mergeAll() > 0; break;
    case 'autoMerge': game.state.autoMerge = !game.state.autoMerge; break;
    case 'recast': {
      const gain = game.embersPreview();
      showModal(
        `<h3>Recast?</h3>
         <p>Your dice (mystery dice too), Credit, Tokens, upgrades and helpers melt down, and you start again from the coin.</p>
         <p style="font-size:22px;color:#ff9a5a">+${fmt(gain)} Embers</p>
         <p>Embers buy permanent perks, and every Ember ever earned adds 2% to all payouts.</p>
         <div class="buttons"><button data-modal="recast">Recast</button><button data-modal="cancel">Not yet</button></div>`,
        (action) => {
          if (action !== 'recast') return;
          game.recast();
          seenTier = game.state.handTier;
          seenGrade = game.state.handGrade;
          shownPips = game.state.pips;
          saveGame(game.state);
          chime(440);
          drawUi(true);
        },
      );
      return;
    }
    case 'info': toggleInfo(arg); drawUi(true); return;
    case 'format':
      game.state.settings.numberFormat = arg as NumberFormat;
      break;
    case 'mute':
      game.state.settings.muted = !game.state.settings.muted;
      setMuted(game.state.settings.muted);
      break;
    case 'physics':
      game.state.settings.physics = !game.state.settings.physics;
      scene.setPhysics(game.state.settings.physics);
      saveGame(game.state);
      break;
    case 'glow':
      game.state.settings.glowPicked = true;
      game.state.settings.glow = !game.state.settings.glow;
      scene.setFancy(game.state.settings.glow);
      saveGame(game.state);
      break;
    case 'stress': scene.setStressDice(Number(arg)); return;
    case 'title':
      saveGame(game.state);
      location.reload();
      return;
    case 'export':
      showModal(
        `<h3>Export save</h3><p>Copy this text and keep it somewhere safe.</p>
         <textarea readonly>${exportSave(game.state)}</textarea>
         <div class="buttons"><button data-modal="ok">Done</button></div>`,
      );
      return;
    case 'import':
      showModal(
        `<h3>Import save</h3><p>Paste a save text. It replaces your current game.</p>
         <textarea id="import-text"></textarea>
         <div class="buttons"><button data-modal="load">Load</button><button data-modal="cancel">Cancel</button></div>`,
        (action) => {
          if (action !== 'load') return;
          const state = importSave($<HTMLTextAreaElement>('import-text').value);
          if (state) replaceState(state);
          else showModal(`<h3>That save could not be read</h3><div class="buttons"><button data-modal="ok">OK</button></div>`);
        },
      );
      return;
    case 'reset':
      showModal(
        `<h3>Start over?</h3><p>This erases your saved game.</p>
         <div class="buttons"><button data-modal="reset">Erase and restart</button><button data-modal="cancel">Keep playing</button></div>`,
        (action) => {
          if (action !== 'reset') return;
          clearSave();
          replaceState(newState());
        },
      );
      return;
  }
  if (ok && ['buy', 'upgrade', 'helper', 'token', 'perk'].includes(act)) {
    coin();
    if (act === 'helper') arpeggio(3, 523, 0.06);
    sparkleAt(el ?? null, act === 'helper' ? 12 : 8);
  } else if (ok && act.startsWith('merge')) {
    arpeggio(3, 784, 0.06);
    sparkleAt(el ?? null, 10);
  } else if (ok && act !== 'mute') chime(660);
  drawUi(true);
}

// ---------- the dock and its sheet ----------

/** The one sheet that is open, if any. The table stays the focus: nothing else is ever on screen. */
let openTab: TabId | null = null;
/** Tabs that appeared since the player last looked: they pulse until opened. */
const freshTabs = new Set<TabId>();
const knownTabs = new Set<TabId>(renderTabs(game).map((t) => t.id));
let tabs: TabInfo[] = [];

function toggleTab(id: string): void {
  unlockAudio();
  // The Toss tab opens its own full-screen game instead of a sheet.
  if (id === 'toss') {
    openTab = null;
    freshTabs.delete('toss');
    toss.open();
    drawUi(true);
    return;
  }
  const next = id === 'close' || id === openTab ? null : (id as TabId);
  openTab = next;
  if (next) freshTabs.delete(next);
  chime(next ? 700 : 520, 0.04);
  drawUi(true);
}

const sheet = $('sheet');
const dock = $('dock');
const hud = $('hud');
// Buttons act on press rather than on release: the sheet redraws often (prices light up as
// Credit come in), and a redraw between the two would eat the click.
let lastPress = 0;
const press = (ev: Event) => {
  lastPress = performance.now();
  const target = ev.target as HTMLElement;
  const tab = target.closest<HTMLElement>('[data-tab]');
  if (tab) return toggleTab(tab.dataset.tab!);
  const el = target.closest<HTMLElement>('[data-act]');
  // Shift-click buys everything you can afford of that item.
  if (el && !(el as HTMLButtonElement).disabled) handleAction(el.dataset.act!, el.dataset.arg ?? '', el, (ev as MouseEvent).shiftKey);
};
for (const panel of [sheet, dock, hud]) {
  panel.addEventListener('pointerdown', (ev) => {
    if (ev.button === 0) press(ev);
  });
  // Keyboard presses (Enter or Space on a focused button) arrive as clicks with no pointer.
  panel.addEventListener('click', (ev) => {
    if (ev.detail === 0) press(ev);
  });
}
window.addEventListener('keydown', (ev) => {
  if (ev.code === 'Escape' && openTab && modal.hidden) toggleTab('close');
});

// ---------- the Credit counter ----------

let shownPips = game.state.pips;
function updatePips(dt: number): void {
  const actual = game.state.pips;
  // Count up quickly towards the real number; drop straight down when spending.
  shownPips = actual < shownPips ? actual : shownPips + (actual - shownPips) * Math.min(1, dt * 10);
  if (Math.abs(actual - shownPips) < Math.max(0.005, actual * 1e-4)) shownPips = actual;
  const el = document.getElementById('pips-num');
  if (el) el.textContent = fmt(shownPips);
}
function bumpPips(): void {
  const el = document.querySelector('#hud .pips');
  if (!el) return;
  el.classList.remove('bump');
  void (el as HTMLElement).offsetWidth;
  el.classList.add('bump');
}

// ---------- drawing the UI ----------

const cache: Record<string, string> = {};
function setHtml(id: string, html: string): void {
  if (cache[id] === html) return;
  cache[id] = html;
  $(id).innerHTML = html;
}

let fps = 60;
let slowSince = 0;
/**
 * The glow is the costliest part of the picture. If the table stays choppy with
 * it on, switch it off once, unless the player has set the switch themselves.
 */
function watchSpeed(now: number): void {
  const set = game.state.settings;
  if (!set.glow || set.glowPicked || debug.keepGlow || document.hidden || fps >= 24) {
    slowSince = 0;
    return;
  }
  if (!slowSince) slowSince = now;
  if (now - slowSince < 8000) return;
  set.glow = false;
  scene.setFancy(false);
  saveGame(game.state);
  showBanner('Glow effects off', 'Switched off to keep the table smooth. Settings turns them back on.', 0);
}
let lastUi = 0;
function drawUi(force = false): void {
  const now = performance.now();
  if (!force && now - lastUi < 200) return;
  lastUi = now;
  const settings: TabInfo = { ...SETTINGS_TAB, label: '', ready: false, html: settingsHtml(game, { fps, stressCount: scene.stressCount(), physicsMs: scene.physicsSimMs() }) };
  tabs = renderTabs(game);
  // A tab seen for the first time pulses until it is opened.
  for (const t of tabs) {
    if (!knownTabs.has(t.id)) {
      knownTabs.add(t.id);
      freshTabs.add(t.id);
    }
  }
  const current = openTab === 'settings' ? settings : tabs.find((t) => t.id === openTab);
  if (openTab && !current) openTab = null; // for example after a Recast takes the tab away
  setHtml('hud', renderHud(game));
  setHtml('dock', dockHtml(tabs, openTab, freshTabs));
  sheet.hidden = !current;
  document.getElementById('app')!.classList.toggle('sheet-open', !!current);
  if (current) {
    $('sheet-title').textContent = current.title;
    setHtml('sheet-body', current.html);
  } else delete cache['sheet-body'];
  setHtml('hint', hintText(game));
}

// ---------- main loop ----------

let last = performance.now();
function frame(now: number): void {
  const elapsed = (now - last) / 1000;
  last = now;
  if (elapsed > 0) fps += (1 / elapsed - fps) * 0.05;
  watchSpeed(now);
  if (elapsed > 5) {
    // The tab was hidden for a while: treat the gap as time away.
    showOffline();
  } else {
    game.tick(Math.min(elapsed, 0.25));
  }
  const rollTime = game.rollTime();
  const ready = game.tableCooldown <= 0;
  rollBtn.style.setProperty('--p', ready ? '1' : String(1 - game.tableCooldown / rollTime));
  if (ready !== rollReady) rollBtn.classList.toggle('ready', (rollReady = ready));
  scene.render();
  drawUi();
  updatePips(Math.min(elapsed, 0.25));
  watchHand();
  requestAnimationFrame(frame);
}

showOffline();
drawUi(true);
requestAnimationFrame(frame);

setInterval(() => saveGame(game.state), 10_000);
window.addEventListener('beforeunload', () => saveGame(game.state));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveGame(game.state);
});

(window as unknown as { idleDie: unknown }).idleDie = debug;
