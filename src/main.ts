import { chime, clack, setMuted, unlockAudio } from './audio';
import { formatDuration, formatNumber, type NumberFormat } from './core/format';
import { Game, newState } from './core/game';
import type { HelperId, PerkId, TokenUpgradeId, UpgradeId } from './core/data';
import { clearSave, exportSave, importSave, loadGame, saveGame } from './core/save';
import { TableScene } from './render/scene';
import { hintText, renderLeft, renderRight, renderTopbar } from './ui/panels';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const game = new Game(loadGame() ?? newState());
setMuted(game.state.settings.muted);

const stage = $('stage');
const scene = new TableScene($<HTMLCanvasElement>('scene'), game);
scene.setPhysics(game.state.settings.physics);
const popups = $('popups');
const modal = $('modal');
const fmt = (n: number) => formatNumber(n, game.state.settings.numberFormat);

// ---------- roll feedback ----------

game.onRoll = (e) => scene.showRoll(e);

function popup(text: string, cls: string, x: number, y: number): void {
  if (popups.childElementCount > 40) return;
  const el = document.createElement('div');
  el.className = `popup ${cls}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  popups.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}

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
  popup(`+${fmt(payout)}`, big ? 'big' : '', p.x, p.y);
  // Name the combos, but not on every fast automatic roll.
  const now = performance.now();
  if (event.combo.parts.length && (event.manual || now - lastComboPopup > 1200)) {
    lastComboPopup = now;
    const names = event.combo.parts.map((c) => c.name).join(' · ');
    popup(`${names}  ×${event.combo.mult.toFixed(2)}`, 'combo', p.x, p.y - 34);
    if (event.combo.mult >= 1.5) chime(990);
  }
  if (event.luckyCount && event.manual) popup(event.luckyCount > 1 ? `${event.luckyCount} lucky rolls!` : 'Lucky roll!', 'lucky', p.x, p.y + 30);
};

scene.onImpact = (strength) => clack(Math.min(0.22, 0.025 * strength));

// ---------- modal ----------

function showModal(html: string, onAction?: (action: string) => void): void {
  modal.innerHTML = `<div class="card">${html}</div>`;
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
     <p style="font-size:24px">+${fmt(report.earned)} Pips</p>
     <div class="buttons"><button data-modal="ok">Lovely</button></div>`,
  );
}

function replaceState(state: ReturnType<typeof newState>): void {
  game.state = state;
  game.tableCooldown = 0;
  setMuted(state.settings.muted);
  scene.setPhysics(state.settings.physics);
  saveGame(game.state);
}

// ---------- input ----------

function manualRoll(): void {
  unlockAudio();
  game.rollTable(true);
}

stage.addEventListener('click', manualRoll);
window.addEventListener('keydown', (ev) => {
  if (ev.code === 'Space' && !(ev.target instanceof HTMLTextAreaElement)) {
    ev.preventDefault();
    manualRoll();
  }
});

function handleAction(act: string, arg: string): void {
  let ok = true;
  switch (act) {
    case 'buy': ok = game.buyDie(Number(arg)); break;
    case 'upgrade': ok = game.buyUpgrade(arg as UpgradeId); break;
    case 'helper': ok = game.hireHelper(arg as HelperId); break;
    case 'token': ok = game.buyTokenUpgrade(arg as TokenUpgradeId); break;
    case 'perk': ok = game.buyPerk(arg as PerkId); break;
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
         <p>Your dice, Pips, Tokens, upgrades and helpers melt down, and you start again from the coin.</p>
         <p style="font-size:22px;color:#ff9a5a">+${fmt(gain)} Embers</p>
         <p>Embers buy permanent perks, and every Ember ever earned adds 2% to all payouts.</p>
         <div class="buttons"><button data-modal="recast">Recast</button><button data-modal="cancel">Not yet</button></div>`,
        (action) => {
          if (action !== 'recast') return;
          game.recast();
          saveGame(game.state);
          chime(440);
          drawUi(true);
        },
      );
      return;
    }
    case 'mute':
      game.state.settings.muted = !game.state.settings.muted;
      setMuted(game.state.settings.muted);
      break;
    case 'physics':
      game.state.settings.physics = !game.state.settings.physics;
      scene.setPhysics(game.state.settings.physics);
      saveGame(game.state);
      break;
    case 'stress': scene.setStressDice(Number(arg)); return;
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
  if (ok && act !== 'mute') chime(act.startsWith('merge') ? 880 : act === 'helper' ? 520 : 660);
  drawUi(true);
}

for (const id of ['left', 'right']) {
  const panel = $(id);
  // Panels redraw often (prices light up as Pips come in), so buttons act on
  // press rather than on release: a redraw between the two would eat the click.
  const act = (ev: Event) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (el && !(el as HTMLButtonElement).disabled) handleAction(el.dataset.act!, el.dataset.arg ?? '');
  };
  panel.addEventListener('pointerdown', (ev) => {
    if (ev.button === 0) act(ev);
  });
  // Keyboard presses (Enter or Space on a focused button) arrive as clicks with no pointer.
  panel.addEventListener('click', (ev) => {
    if (ev.detail === 0) act(ev);
  });
  panel.addEventListener('change', (ev) => {
    const el = ev.target as HTMLSelectElement;
    if (el.dataset.change === 'format') {
      game.state.settings.numberFormat = el.value as NumberFormat;
      drawUi(true);
    }
  });
}

// ---------- drawing the UI ----------

const cache: Record<string, string> = {};
function setHtml(id: string, html: string): void {
  if (cache[id] === html) return;
  cache[id] = html;
  $(id).innerHTML = html;
}

let fps = 60;
let lastUi = 0;
function drawUi(force = false): void {
  const now = performance.now();
  if (!force && now - lastUi < 200) return;
  lastUi = now;
  setHtml('topbar', renderTopbar(game));
  setHtml('left', renderLeft(game));
  // Do not rebuild the right panel while its dropdown is open.
  if (!(document.activeElement instanceof HTMLSelectElement)) {
    setHtml('right', renderRight(game, { fps, stressCount: scene.stressCount(), physicsMs: scene.physicsSimMs() }));
  }
  setHtml('hint', hintText(game));
}

// ---------- main loop ----------

let last = performance.now();
function frame(now: number): void {
  const elapsed = (now - last) / 1000;
  last = now;
  if (elapsed > 0) fps += (1 / elapsed - fps) * 0.05;
  if (elapsed > 5) {
    // The tab was hidden for a while: treat the gap as time away.
    showOffline();
  } else {
    game.tick(Math.min(elapsed, 0.25));
  }
  const rollTime = game.rollTime();
  $('cooldown-fill').style.width = `${(1 - game.tableCooldown / rollTime) * 100}%`;
  scene.render();
  drawUi();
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

// Handy for poking at the game from the browser console.
(window as unknown as { idleDie: unknown }).idleDie = { game, scene };
