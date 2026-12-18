// The Toss side game: swipe up to throw your hand die, call high or low, build a pot and bank it.
// The rules live in core/toss.ts and Game.toss(); this file is the throwing, the flying and the landing.

import { arpeggio, chime, clack, coin, fanfare, unlockAudio } from '../audio';
import { DICE, isCoin } from '../core/data';
import type { Game, TossResult } from '../core/game';
import { TOSS, isHighFace, secondsToCharge, type TossCall } from '../core/toss';
import { dieGlyph } from './panels';

export interface TossHooks {
  fmt: (n: number) => string;
  /** Paper bits over the screen at a point. */
  confetti: (x: number, y: number, count: number, spread?: number) => void;
  /** Called after anything that changes the game, so the HUD and save can catch up. */
  changed: () => void;
}

export interface TossGame {
  open(): void;
  close(): void;
  isOpen(): boolean;
}

const HEADS = '♛';
const TAILS = '☾';

/** The label on a face: a crown or a moon for the coin, the number for a die. */
function faceLabel(tier: number, face: number): string {
  return isCoin(tier) ? (face > 0 ? HEADS : TAILS) : String(face);
}

/** The names of the two calls, for example Heads and Tails, or High 4–6 and Low 1–3. */
export function callLabels(tier: number): Record<TossCall, string> {
  if (isCoin(tier)) return { high: 'Heads', low: 'Tails' };
  const faces = DICE[tier].faces;
  const range = (xs: number[]) => (xs[0] === xs[xs.length - 1] ? `${xs[0]}` : `${xs[0]}–${xs[xs.length - 1]}`);
  return {
    high: `High <small>${range(faces.filter((f) => isHighFace(tier, f)))}</small>`,
    low: `Low <small>${range(faces.filter((f) => !isHighFace(tier, f)))}</small>`,
  };
}

/** How hard a swipe was, from 0 (a flick of the wrist) to 1 (all the way up, fast). */
export function swipePower(distance: number, speed: number, padHeight: number): number {
  const byDistance = Math.min(1, distance / (padHeight * 0.6));
  const bySpeed = Math.min(1, Math.max(0, (speed - 0.25) / 1.6));
  return Math.max(0, Math.min(1, 0.4 * byDistance + 0.6 * bySpeed));
}

/** A swipe counts as a toss when it goes mostly upward for a good thumb's length. */
export function isTossSwipe(dx: number, dy: number): boolean {
  return dy >= 44 && dy > Math.abs(dx) * 0.8;
}

export function createToss(game: Game, hooks: TossHooks): TossGame {
  const root = document.createElement('div');
  root.id = 'toss';
  root.hidden = true;
  root.innerHTML = `
    <div class="toss-card" role="dialog" aria-label="Toss">
      <header class="toss-head"><h2>Toss</h2><span class="toss-charges" aria-live="polite"></span><button class="x" data-toss="close" aria-label="Close">✕</button></header>
      <div class="toss-pad" tabindex="0" aria-label="Swipe up to toss. Space also tosses.">
        <div class="toss-pot"></div>
        <div class="toss-msg"></div>
        <div class="toss-die"><div class="toss-spin"></div></div>
        <div class="toss-guide"><i></i><span>Swipe up to toss</span></div>
      </div>
      <div class="toss-calls"></div>
      <button class="toss-bank" data-toss="bank"></button>
    </div>`;
  document.body.appendChild(root);

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const pad = $('.toss-pad');
  const dieEl = $('.toss-die');
  const spin = $('.toss-spin');
  const msg = $('.toss-msg');
  const potEl = $('.toss-pot');
  const chargesEl = $('.toss-charges');
  const callsEl = $('.toss-calls');
  const bankBtn = $<HTMLButtonElement>('.toss-bank');
  const guide = $('.toss-guide');

  let call: TossCall = 'high';
  let busy = false;
  let opened = false;
  let timer = 0;
  let flightTimer = 0;
  let drag: { id: number; x0: number; y0: number; marks: { t: number; y: number }[] } | null = null;
  let say = 'Call it, then swipe up';
  /** The pot and streak as the player sees them. They lag the game while a toss is in the air, so the result is not spoiled. */
  const shown = { pot: 0, streak: 0, best: 0 };
  const syncShown = () => {
    const t = game.state.toss;
    shown.pot = t.pot;
    shown.streak = t.streak;
    shown.best = t.best;
  };

  const tier = () => game.state.handTier;
  const restGlyph = () => dieGlyph(tier(), game.state.handGrade, 132);
  const glyph = (face: number) => dieGlyph(tier(), game.state.handGrade, 132, faceLabel(tier(), face));
  const randomFace = () => {
    const faces = DICE[tier()].faces;
    return faces[Math.floor(Math.random() * faces.length)];
  };

  /** Everything that is text and buttons. The throwing area is left alone. */
  function render(): void {
    const t = game.tossNow();
    const full = Math.floor(t.charges + 1e-9);
    const part = t.charges - full;
    chargesEl.innerHTML =
      Array.from({ length: TOSS.maxCharges }, (_, i) => `<i class="${i < full ? 'on' : i === full && part > 0 ? 'part' : ''}" style="--f:${i === full ? part : 0}"></i>`).join('') +
      (t.charges < TOSS.maxCharges ? `<span>${Math.ceil(secondsToCharge(t))}s</span>` : '');
    const labels = callLabels(tier());
    const sig = `${tier()}|${call}|${busy}`;
    if (callsEl.dataset.sig !== sig) {
      callsEl.dataset.sig = sig;
      callsEl.innerHTML = (['high', 'low'] as TossCall[])
        .map((c) => `<button class="toss-call ${call === c ? 'on' : ''}" data-toss="call" data-call="${c}" ${busy ? 'disabled' : ''}>${labels[c]}</button>`)
        .join('');
    }
    const pot = shown.pot;
    potEl.innerHTML = pot > 0 ? `<b>Pot ${hooks.fmt(pot)}</b><small>Streak ${shown.streak} · a hit makes it ×${TOSS.growth}</small>` : `<small>${shown.best > 0 ? `Best streak ${shown.best} · ` : ''}Streak ${TOSS.maxStreak} banks itself</small>`;
    // The button keeps its place when there is no pot, so the throwing area never jumps.
    bankBtn.style.visibility = pot > 0 ? 'visible' : 'hidden';
    bankBtn.disabled = busy || pot <= 0;
    bankBtn.textContent = `Bank +${hooks.fmt(pot)}`;
    msg.textContent = say;
    guide.hidden = busy || !!drag;
  }

  function setSay(text: string, cls = ''): void {
    say = text;
    msg.className = `toss-msg ${cls}`;
    msg.textContent = text;
  }

  function showRest(): void {
    spin.innerHTML = restGlyph();
  }

  // ---------- throwing ----------

  function launch(power: number, fromY = 0): void {
    if (busy) return;
    unlockAudio();
    const result = game.toss(call);
    if (!result) {
      setSay(`Out of tosses. Next in ${Math.ceil(secondsToCharge(game.tossNow()))}s`, 'bad');
      snapBack(fromY);
      render();
      return;
    }
    busy = true;
    hooks.changed();
    setSay('');
    render();
    fly(result, power, fromY);
  }

  function fly(result: TossResult, power: number, fromY: number): void {
    const H = pad.clientHeight || 360;
    const rise = H * (0.42 + 0.3 * power);
    const dur = (reduced() ? 500 : 950) + 450 * power;
    const turns = 2 + Math.round(power * 3);
    clack(0.1);
    // Faces flicker by while it spins.
    flightTimer = window.setInterval(() => {
      spin.innerHTML = glyph(randomFace());
    }, 85);
    const up = dieEl.animate(
      [
        { transform: `translateY(${fromY}px) scale(1)`, offset: 0 },
        { transform: `translateY(${-rise}px) scale(0.78)`, offset: 0.52, easing: 'cubic-bezier(0.55, 0, 0.9, 0.6)' },
        { transform: 'translateY(0) scale(1)', offset: 1 },
      ],
      { duration: dur, easing: 'cubic-bezier(0.15, 0.6, 0.35, 1)', fill: 'forwards' },
    );
    spin.animate(
      [
        { transform: 'rotateX(0deg) rotateZ(0deg)' },
        { transform: `rotateX(${turns * 360}deg) rotateZ(${(result.face % 2 ? 1 : -1) * 40}deg)`, offset: 0.9 },
        { transform: `rotateX(${turns * 360}deg) rotateZ(0deg)` },
      ],
      { duration: dur, easing: 'cubic-bezier(0.2, 0.5, 0.4, 1)', fill: 'forwards' },
    );
    up.onfinish = () => land(result);
    up.oncancel = () => land(result);
  }

  function land(result: TossResult): void {
    clearInterval(flightTimer);
    dieEl.getAnimations().forEach((a) => a.cancel());
    spin.getAnimations().forEach((a) => a.cancel());
    spin.innerHTML = glyph(result.face);
    dieEl.animate(
      [{ transform: 'scale(1.18, 0.86)' }, { transform: 'scale(0.96, 1.05)', offset: 0.55 }, { transform: 'scale(1)' }],
      { duration: 280, easing: 'ease-out' },
    );
    clack(0.28);
    busy = false;
    syncShown();
    const name = isCoin(tier()) ? (result.face > 0 ? 'Heads' : 'Tails') : `Rolled ${result.face}`;
    const box = dieEl.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    if (result.banked) {
      setSay(`${name}! Streak of ${result.streak} banked +${hooks.fmt(result.paid)}`, 'jackpot');
      fanfare(0.1);
      hooks.confetti(cx, cy, 90, 1.5);
    } else if (result.hit) {
      setSay(`${name}! Streak ${result.streak}`, 'good');
      arpeggio(Math.min(5, 2 + result.streak), 523 + 40 * result.streak, 0.06);
      hooks.confetti(cx, cy, 8 + result.streak * 6, 0.8);
    } else {
      setSay(result.lost > 0 ? `${name}. Missed, pot lost` : `${name}. Missed${result.paid > 0 ? ` +${hooks.fmt(result.paid)}` : ''}`, 'bad');
      chime(300, 0.06);
    }
    hooks.changed();
    render();
  }

  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  function snapBack(fromY: number): void {
    dieEl.getAnimations().forEach((a) => a.cancel());
    dieEl.style.transform = '';
    if (fromY !== 0) dieEl.animate([{ transform: `translateY(${fromY}px)` }, { transform: 'translateY(0)' }], { duration: 160, easing: 'ease-out' });
  }

  // ---------- the swipe ----------

  pad.addEventListener('pointerdown', (ev) => {
    if (busy || drag || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    pad.setPointerCapture(ev.pointerId);
    drag = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, marks: [{ t: performance.now(), y: ev.clientY }] };
    guide.hidden = true;
  });
  pad.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    drag.marks.push({ t: performance.now(), y: ev.clientY });
    if (drag.marks.length > 8) drag.marks.shift();
    // The die rides with the finger, but only upward.
    const dy = Math.min(0, Math.max(-pad.clientHeight * 0.6, ev.clientY - drag.y0));
    dieEl.style.transform = `translateY(${dy}px)`;
    spin.style.transform = `rotateX(${dy * 1.2}deg)`;
  });
  const end = (ev: PointerEvent, cancelled: boolean) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    spin.style.transform = '';
    const dx = ev.clientX - d.x0;
    const dy = d.y0 - ev.clientY;
    const now = performance.now();
    const recent = d.marks.filter((m) => now - m.t < 120);
    const first = recent[0] ?? d.marks[0];
    const speed = Math.max(0, (first.y - ev.clientY) / Math.max(16, now - first.t));
    const fromY = Math.min(0, ev.clientY - d.y0);
    if (!cancelled && isTossSwipe(dx, dy)) {
      dieEl.style.transform = '';
      launch(swipePower(dy, speed, pad.clientHeight), fromY);
    } else {
      snapBack(fromY);
      if (!cancelled && Math.hypot(dx, dy) > 4) setSay('Swipe up to toss', '');
      else if (!cancelled) setSay('Swipe up, do not tap', '');
      render();
    }
  };
  pad.addEventListener('pointerup', (ev) => end(ev, false));
  pad.addEventListener('pointercancel', (ev) => end(ev, true));
  // Keyboard users, and mouse users who would rather not drag: Space or Up throws.
  window.addEventListener('keydown', (ev) => {
    if (!opened) return;
    if (ev.code === 'Escape') {
      ev.preventDefault();
      api.close();
    } else if (ev.code === 'Space' || ev.code === 'ArrowUp' || ev.code === 'Enter') {
      if ((ev.target as HTMLElement | null)?.closest?.('button')) return;
      ev.preventDefault();
      launch(0.6);
    } else if (ev.code === 'ArrowLeft' || ev.code === 'ArrowRight') {
      if (!busy) setCall(ev.code === 'ArrowLeft' ? 'high' : 'low');
    }
  });

  function setCall(c: TossCall): void {
    call = c;
    chime(c === 'high' ? 700 : 560, 0.04);
    render();
  }

  function bank(): void {
    if (busy) return;
    const got = game.bankToss();
    if (got <= 0) return;
    coin();
    arpeggio(3, 659, 0.07);
    const box = bankBtn.getBoundingClientRect();
    hooks.confetti(box.left + box.width / 2, box.top, 24, 1);
    syncShown();
    setSay(`Banked +${hooks.fmt(got)}`, 'good');
    hooks.changed();
    render();
  }

  // Buttons act on press so a redraw can't eat the click.
  root.addEventListener('pointerdown', (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-toss]');
    if (ev.target === root) return void api.close();
    if (!el || (el as HTMLButtonElement).disabled) return;
    unlockAudio();
    const act = el.dataset.toss;
    if (act === 'close') api.close();
    else if (act === 'bank') bank();
    else if (act === 'call') setCall(el.dataset.call as TossCall);
  });

  const api: TossGame = {
    open() {
      opened = true;
      root.hidden = false;
      busy = false;
      drag = null;
      syncShown();
      setSay(game.state.toss.pot > 0 ? 'Toss again, or bank your pot' : 'Call it, then swipe up');
      showRest();
      callsEl.dataset.sig = '';
      render();
      timer = window.setInterval(render, 250);
      chime(700, 0.05);
    },
    close() {
      if (!opened) return;
      opened = false;
      root.hidden = true;
      clearInterval(timer);
      clearInterval(flightTimer);
      dieEl.getAnimations().forEach((a) => a.cancel());
      spin.getAnimations().forEach((a) => a.cancel());
      busy = false;
      hooks.changed();
    },
    isOpen: () => opened,
  };
  return api;
}
