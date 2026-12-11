// The title screen: pick Run mode (the roguelike) or the idle game.
// Each mode's code only runs once it is picked. Add ?mode=run or ?mode=idle to skip the title.

import './title.css';
import { loadRunSave } from './run/save';

const title = document.getElementById('title')!;
const params = new URLSearchParams(location.search);

async function start(mode: 'run' | 'idle'): Promise<void> {
  title.hidden = true;
  if (mode === 'idle') {
    document.getElementById('app')!.hidden = false;
    await import('./main');
  } else {
    const m = await import('./run/ui/app');
    m.startRunMode();
  }
}

function showTitle(): void {
  const save = loadRunSave();
  const run = save.run && save.run.phase !== 'lost' && save.run.phase !== 'won' ? save.run : null;
  title.innerHTML = `
    <div class="t-wrap">
      <h1 class="t-logo">Idle <span>Dice</span></h1>
      <p class="t-sub">Pick how you want to play</p>
      <div class="t-modes">
        <button class="t-mode run" data-mode="run">
          <span class="t-badge">New</span>
          <b>Run</b>
          <small>Draw dice and coins, pick your best hand, and beat each target. Shop for crew between rounds.</small>
          <em>${run ? `Continue: Ante ${run.ante}` : save.meta.runs ? `Best: Ante ${save.meta.bestAnte}` : 'A roguelike'}</em>
        </button>
        <button class="t-mode idle" data-mode="idle">
          <b>Idle</b>
          <small>Flip a coin, roll a pile of dice, merge them up and hire helpers. It keeps going while you are away.</small>
          <em>The cozy one</em>
        </button>
      </div>
    </div>`;
  title.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => b.addEventListener('click', () => void start(b.dataset.mode as 'run' | 'idle')));
}

const mode = params.get('mode');
if (mode === 'run' || mode === 'idle') void start(mode);
else showTitle();
