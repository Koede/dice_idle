// Run mode: the screens around the table. One overlay at a time (blind, cash out, shop, pouch, end, camp),
// the table and the Score / Swap buttons during a round, and the scoring show step by step.

import './run.css';
import { RunScene } from './scene';
import { bill, charmIcon, deedIcon, itemIcon, itemName, itemTags, pouchIcon, relicIcon } from './icons';
import { Run, roundName, type Offer, type ScoreResult, type Step } from '../run';
import { loadRunSave, storeRunSave, type RunSave } from '../save';
import { settleRun, startAvailable, startRun, unlock, unlockables } from '../meta';
import { DEEDS, HANDS, POUCHES, RULES, STARTS, bossDef, charmDef, handDef, relicDef, type RelicId, type StartId } from '../data';
import { arpeggio, chime, clack, coin, fanfare, setMuted, unlockAudio } from '../../audio';

const MUTE_KEY = 'idle-die-run-muted';

type Sub = null | { kind: 'bag' } | { kind: 'forge'; first: number | null } | { kind: 'charm'; index: number } | { kind: 'hands' } | { kind: 'rules' } | { kind: 'menu' };

const fmt = (n: number) => (n < 1e9 ? Math.floor(n).toLocaleString('en-US') : n.toExponential(2).replace('e+', 'e'));
const money = (n: number) => `<span class="money">$${n}</span>`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function startRunMode(): void {
  const save: RunSave = loadRunSave();
  let run: Run | null = save.run ? new Run(save.run) : null;
  let sel: number[] = [];
  let busy = false;
  let sub: Sub = null;
  let pickStart: StartId = 'plain';
  let lastEmbers = 0;
  let giveUpArmed = false;
  let shownScore = run?.state.roundScore ?? 0;
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  setMuted(muted);

  document.body.classList.add('run-mode');
  const root = document.createElement('div');
  root.id = 'run-app';
  root.innerHTML = `
    <div class="r-stage" id="r-stage">
      <canvas id="r-scene"></canvas>
      <div class="r-hud" id="r-hud"></div>
      <div class="r-crew" id="r-crew"></div>
      <div id="r-pops"></div>
      <div class="r-bottom" id="r-bottom"></div>
    </div>
    <div class="r-overlay" id="r-overlay" hidden></div>
    <div class="r-sub" id="r-sub" hidden></div>
    <div class="r-toast" id="r-toast"></div>`;
  document.body.appendChild(root);
  const $ = (id: string) => document.getElementById(id)!;
  const hud = $('r-hud');
  const crew = $('r-crew');
  const bottom = $('r-bottom');
  const overlay = $('r-overlay');
  const subEl = $('r-sub');
  const pops = $('r-pops');
  const toastEl = $('r-toast');
  const canvas = $('r-scene') as HTMLCanvasElement;
  const scene = new RunScene(canvas);
  (window as unknown as { idleDieRun: unknown }).idleDieRun = { get run() { return run; }, scene, save };

  function persist(): void {
    save.run = run ? run.state : null;
    storeRunSave(save);
  }

  function toast(text: string): void {
    toastEl.textContent = text;
    toastEl.classList.remove('show');
    void toastEl.offsetWidth;
    toastEl.classList.add('show');
  }

  function pop(text: string, cls: string, x: number, y: number): void {
    const el = document.createElement('div');
    el.className = `r-pop ${cls}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    pops.appendChild(el);
    el.addEventListener('animationend', () => el.remove());
  }

  // ---------- HUD, crew row and the bottom bar ----------

  function drawHud(): void {
    if (!run) {
      hud.innerHTML = '';
      return;
    }
    const s = run.state;
    const inRound = s.phase === 'round';
    const pct = Math.min(1, shownScore / Math.max(1, s.target));
    const boss = run.isBoss() ? bossDef(s.boss) : null;
    hud.innerHTML = `
      <div class="h-l">
        <div class="h-round">Ante ${s.ante}${s.endless ? '' : `/${RULES.antes}`} · ${roundName(s.round)}</div>
        ${inRound ? `<div class="h-score"><b id="h-score">${fmt(shownScore)}</b><span>/ ${fmt(s.target)}</span></div><div class="h-bar"><i style="width:${pct * 100}%"></i></div>` : ''}
        ${boss && inRound ? `<div class="h-boss"><b>${boss.name}</b> ${boss.text}</div>` : ''}
      </div>
      <div class="h-r">
        <span class="h-money">${bill(16)}<b>$${s.money}</b></span>
        <button class="h-menu" data-act="menu" aria-label="Menu">☰</button>
      </div>`;
  }

  function drawCrew(): void {
    if (!run || run.state.phase !== 'round') {
      crew.innerHTML = '';
      return;
    }
    const s = run.state;
    const slots = run.relicSlots();
    let html = '';
    for (let i = 0; i < slots; i++) {
      const id = s.relics[i];
      html += id
        ? `<button class="c-card" id="relic-${i}" data-act="relicInfo" data-arg="${id}" aria-label="${relicDef(id).name}">${relicIcon(id, 40)}${id === 'hourglass' && s.relicState.hourglass ? `<span class="c-n">+${s.relicState.hourglass}</span>` : ''}</button>`
        : `<span class="c-card empty"></span>`;
    }
    crew.innerHTML = html;
  }

  function previewHtml(r: ScoreResult | null): string {
    if (!run) return '';
    if (!r || sel.length === 0) {
      const first = save.meta.runs === 0 && run.state.ante === 1 && run.state.round === 0;
      return `<div class="p-hint">${first ? 'Tap up to 5 dice. Matching faces make hands; heads coins add Mult.' : 'Tap up to 5 dice to Score or Swap'}</div>`;
    }
    if (r.blocked) return `<div class="p-hint warn">${r.blocked}</div>`;
    if (!r.hand) return `<div class="p-hint warn">Coins alone make no hand. Add a die.</div>`;
    return `<div class="p-hand">${r.hand.name}${r.hand.level > 1 ? ` <small>Lv ${r.hand.level}</small>` : ''}</div>
      <div class="p-calc"><span class="p-chips" id="p-chips">${fmt(r.chips)}</span><i>×</i><span class="p-mult" id="p-mult">${r.mult}</span><i>=</i><b id="p-total">${fmt(r.total)}</b></div>`;
  }

  function drawBottom(): void {
    if (!run || run.state.phase !== 'round') {
      bottom.innerHTML = '';
      return;
    }
    const s = run.state;
    const r = sel.length ? run.evaluate(sel) : null;
    bottom.innerHTML = `
      <div class="r-preview" id="r-preview">${previewHtml(r)}</div>
      <div class="r-actions">
        <button class="b-swap" data-act="swap" ${busy || !sel.length || s.swapsLeft <= 0 ? 'disabled' : ''}><b>Swap</b><small>${s.swapsLeft} left</small></button>
        <button class="b-bag" data-act="bag" aria-label="Bag"><b>${s.draw.length}</b><small>in bag</small></button>
        <button class="b-score" data-act="score" ${busy || !sel.length ? 'disabled' : ''}><b>Score</b><small>${s.scoresLeft} left</small></button>
      </div>`;
  }

  // ---------- overlays ----------

  const btn = (act: string, label: string, opts: { arg?: string | number; cls?: string; off?: boolean } = {}) =>
    `<button class="o-btn ${opts.cls ?? ''}" data-act="${act}" ${opts.arg !== undefined ? `data-arg="${opts.arg}"` : ''} ${opts.off ? 'disabled' : ''}>${label}</button>`;

  function offerCard(o: Offer, price: number | null, act: string, arg: number, sold = false, canAfford = true, canTake = true): string {
    let icon = '';
    let name = '';
    let text = '';
    let kind = '';
    if (o.kind === 'relic') {
      const d = relicDef(o.id);
      icon = relicIcon(o.id, 52);
      name = d.name;
      text = d.text;
      kind = d.crew ? 'Crew' : 'Relic';
    } else if (o.kind === 'charm') {
      const d = charmDef(o.charm.id);
      icon = charmIcon(o.charm.id, 44);
      name = o.charm.id === 'ledger' ? `Ledger page: ${handDef(o.charm.hand ?? 'pair').name}` : d.name;
      text = o.charm.id === 'ledger' ? `Level up ${handDef(o.charm.hand ?? 'pair').name}` : d.text;
      kind = 'Charm';
    } else {
      icon = itemIcon(o.item, 46);
      name = itemName(o.item);
      text = o.item.kind === 'coin' ? itemTags(o.item).join(', ') : [`Faces 1 to ${o.item.size === 6 ? 100 : [4, 6, 8, 12, 20, 30][o.item.size]}`, ...itemTags(o.item)].join(', ');
      kind = o.item.kind === 'coin' ? 'Coin' : 'Die';
    }
    const label = sold ? 'Sold' : price === null ? 'Take' : `Buy $${price}`;
    const off = sold || !canAfford || !canTake;
    return `<div class="card ${sold ? 'sold' : ''}"><span class="k">${kind}</span><div class="ci">${icon}</div><b>${name}</b><small>${text}</small>${
      !canTake && !sold ? '<em>No room</em>' : ''
    }${btn(act, label, { arg, off, cls: 'buy' })}</div>`;
  }

  function blindHtml(): string {
    const r = run!;
    const s = r.state;
    const tiles = [0, 1, 2].map((round) => {
      const target = r.targetFor(round);
      const isBoss = round === 2;
      const boss = bossDef(s.boss);
      const state = round < s.round ? 'done' : round === s.round ? 'now' : 'later';
      return `<div class="tile ${state} ${isBoss ? 'boss' : ''}">
        <span class="t-name">${isBoss ? boss.name : roundName(round)}</span>
        <span class="t-target">${fmt(target)}</span>
        <small>${isBoss ? boss.text : `Score ${fmt(target)} to win`}</small>
        <span class="t-pay">${state === 'done' ? 'Cleared' : `Pays $${RULES.reward[round]}${isBoss && s.boss === 'hoard' ? ` + $${RULES.hoardBonus}` : ''}`}</span>
      </div>`;
    });
    return `<div class="o-panel">
      <h2>Ante ${s.ante}${s.endless ? ' (endless)' : ` of ${RULES.antes}`}</h2>
      <div class="tiles">${tiles.join('')}</div>
      ${charmsHtml()}
      <div class="o-row">${btn('bag', 'Bag')}${btn('hands', 'Hands')}${btn('play', `Play ${s.round === 2 ? 'the boss' : roundName(s.round)}`, { cls: 'primary' })}</div>
    </div>`;
  }

  function charmsHtml(): string {
    const s = run!.state;
    if (!s.charms.length) return '';
    return `<h3>Charms</h3><div class="list">${s.charms
      .map((c, i) => {
        const d = charmDef(c.id);
        const name = c.id === 'ledger' ? `Ledger page: ${handDef(c.hand ?? 'pair').name}` : d.name;
        return `<div class="line">${charmIcon(c.id, 30)}<span><b>${name}</b><small>${c.id === 'ledger' ? 'Level up this hand' : d.text}</small></span>${btn('useCharm', 'Use', { arg: i })}${btn('sellCharm', `Sell $${Math.max(1, Math.floor(d.price / 2))}`, { arg: i })}</div>`;
      })
      .join('')}</div>`;
  }

  function cashoutHtml(): string {
    const c = run!.state.cashout!;
    return `<div class="o-panel small">
      <h2>Round cleared</h2>
      <div class="cash">
        <div><span>${roundName(run!.state.round)}</span>${money(c.reward)}</div>
        ${c.scoresLeft ? `<div><span>Scores left</span>${money(c.scoresLeft)}</div>` : ''}
        ${c.interest ? `<div><span>Interest ($1 per $5)</span>${money(c.interest)}</div>` : ''}
        ${c.bonus ? `<div><span>Hoard bonus</span>${money(c.bonus)}</div>` : ''}
      </div>
      <div class="o-row">${btn('collect', `${bill(18)} Collect $${c.total}`, { cls: 'primary' })}</div>
    </div>`;
  }

  function shopHtml(): string {
    const r = run!;
    const s = r.state;
    const stall = s.stall.map((slot, i) => offerCard(slot.offer, slot.price, 'buyStall', i, slot.sold, s.money >= slot.price, r.canTake(slot.offer))).join('');
    const pouches = s.pouches
      .map((p, i) => {
        const d = POUCHES[p.id];
        const price = r.pouchPrice(p.id);
        return `<div class="card pouch ${p.sold ? 'sold' : ''}"><span class="k">Pouch</span><div class="ci">${pouchIcon(p.id, 52)}</div><b>${d.name}</b><small>${d.text}</small>${btn('buyPouch', p.sold ? 'Opened' : `Open $${price}`, { arg: i, off: p.sold || s.money < price, cls: 'buy' })}</div>`;
      })
      .join('');
    const deed = s.deedOffer ? DEEDS.find((d) => d.id === s.deedOffer)! : null;
    const deedCard = deed
      ? `<div class="card deed ${s.deedBought ? 'sold' : ''}"><span class="k">Deed</span><div class="ci">${deedIcon(52)}</div><b>${deed.name}</b><small>${deed.text}. Lasts the whole run.</small>${btn('buyDeed', s.deedBought ? 'Bought' : `Buy $${r.deedCost()}`, { off: s.deedBought || s.money < r.deedCost(), cls: 'buy' })}</div>`
      : '';
    const crewList = s.relics.length
      ? s.relics
          .map((id, i) => `<div class="line">${relicIcon(id, 36)}<span><b>${relicDef(id).name}</b><small>${relicDef(id).text}</small></span>
          ${i > 0 ? btn('moveRelic', '◀', { arg: i, cls: 'tiny' }) : ''}${btn('sellRelic', `Sell $${r.sellValue(id)}`, { arg: i })}</div>`)
          .join('')
      : '<p class="cap">No crew yet. Crew and relics fire left to right when you Score.</p>';
    return `<div class="o-panel wide">
      <div class="o-head"><h2>Shop</h2><span class="h-money">${bill(16)}<b>$${s.money}</b></span></div>
      <div class="cards">${stall}${deedCard}</div>
      <div class="cards">${pouches}</div>
      <div class="o-row">${btn('reroll', `Reroll $${r.rerollCost()}`, { off: s.money < r.rerollCost() })}${btn('forge', `Forge ${r.forgeCost() ? `$${r.forgeCost()}` : 'free'}`)}${btn('bag', `Bag (${s.bag.length})`)}${btn('hands', 'Hands')}</div>
      <h3>Crew and relics <small>${s.relics.length}/${r.relicSlots()}</small></h3>
      <div class="list">${crewList}</div>
      ${charmsHtml()}
      <div class="o-row sticky">${btn('leave', `Next: ${s.round === 2 ? `Ante ${s.ante + 1}` : roundName(s.round + 1)} ▶`, { cls: 'primary' })}</div>
    </div>`;
  }

  function pouchHtml(): string {
    const r = run!;
    const p = r.state.pouch!;
    return `<div class="o-panel wide">
      <h2>${POUCHES[p.id].name}</h2><p class="cap">Pick one</p>
      <div class="cards">${p.choices.map((o, i) => offerCard(o, null, 'pickPouch', i, false, true, r.canTake(o))).join('')}</div>
      <div class="o-row">${btn('pickPouch', 'Skip', { arg: -1 })}</div>
    </div>`;
  }

  function endHtml(): string {
    const r = run!;
    const s = r.state;
    const won = s.phase === 'won';
    const best = s.stats.bestHand ? handDef(s.stats.bestHand).name : '';
    return `<div class="o-panel small end ${won ? 'won' : ''}">
      <h2>${won ? 'You beat the last boss!' : 'Out of Scores'}</h2>
      <p class="cap">${won ? `All ${RULES.antes} Antes cleared.` : `The ${run!.isBoss() ? bossDef(s.boss).name : roundName(s.round)} of Ante ${s.ante} wanted ${fmt(s.target)}. You had ${fmt(s.roundScore)}.`}</p>
      <div class="cash">
        <div><span>Best Score</span><b>${fmt(s.stats.best)}${best ? ` <small>${best}</small>` : ''}</b></div>
        <div><span>Embers earned</span><b class="emb">+${lastEmbers}</b></div>
      </div>
      <div class="o-row">${won ? btn('endless', 'Keep going (endless)') : ''}${btn('newRun', 'New run', { cls: 'primary' })}</div>
    </div>`;
  }

  function campHtml(): string {
    const m = save.meta;
    const starts = STARTS.map((st) => {
      const open = startAvailable(m, st.id);
      const on = pickStart === st.id && open;
      return `<button class="start ${on ? 'on' : ''} ${open ? '' : 'locked'}" data-act="${open ? 'pickStart' : 'unlock'}" data-arg="${st.id}" ${!open && m.embers < st.unlock ? 'disabled' : ''}>
        <b>${st.name}</b><small>${st.text}</small>${open ? '' : `<em>Unlock: ${st.unlock} Embers</em>`}</button>`;
    }).join('');
    const relics = unlockables()
      .filter((u) => u.kind === 'relic')
      .map((u) => {
        const has = m.unlocked.includes(u.id);
        return `<div class="line">${relicIcon(u.id as RelicId, 32)}<span><b>${u.name}</b><small>${u.text}</small></span>${has ? '<em class="ok">In the shop</em>' : btn('unlock', `${u.cost} Embers`, { arg: u.id, off: m.embers < u.cost })}</div>`;
      })
      .join('');
    return `<div class="o-panel wide">
      <div class="o-head"><h2>Run mode</h2><span class="emb-chip"><i class="g emb"></i>${m.embers} Embers</span></div>
      <p class="cap">Beat ${RULES.antes} Antes of rising targets. Each Ante has a Small Purse, a Big Purse and a Boss with its own rule. Runs earn Embers, which unlock new crew and bags.${m.runs ? ` Runs: ${m.runs}, wins: ${m.wins}, best Ante: ${m.bestAnte}.` : ''}</p>
      <h3>Starting bag</h3>
      <div class="starts">${starts}</div>
      <h3>Unlock crew and relics</h3>
      <div class="list">${relics}</div>
      <div class="o-row sticky">${btn('rules', 'How to play')}${btn('title', 'Title')}${btn('begin', 'Start run', { cls: 'primary' })}</div>
    </div>`;
  }

  function drawOverlay(): void {
    let html = '';
    if (!run) html = campHtml();
    else {
      const p = run.state.phase;
      if (p === 'blind') html = blindHtml();
      else if (p === 'cashout' && !busy) html = cashoutHtml();
      else if (p === 'shop') html = shopHtml();
      else if (p === 'pouch') html = pouchHtml();
      else if ((p === 'lost' || p === 'won') && !busy) html = endHtml();
    }
    overlay.hidden = !html;
    const scroll = overlay.firstElementChild?.scrollTop ?? 0;
    overlay.innerHTML = html;
    if (overlay.firstElementChild) overlay.firstElementChild.scrollTop = scroll;
  }

  // ---------- sub-screens: bag, forge, charm target, hands, rules, menu ----------

  function bagHtml(mode: Sub): string {
    const r = run!;
    const s = r.state;
    const items = [...s.bag].sort((a, b) => (a.kind === b.kind ? b.size - a.size : a.kind === 'die' ? -1 : 1));
    let head = 'Your bag';
    let note = `${s.bag.length} dice and coins. ${s.phase === 'round' ? `${s.draw.length} still to draw this round.` : 'The bag is shuffled at the start of each round.'}`;
    if (mode?.kind === 'forge') {
      head = 'Forge';
      note = `Pick two of the same to merge them into the next size up${r.forgeCost() ? ` for $${r.forgeCost()}` : ''}. Themed dice and token coins do not merge.`;
    }
    if (mode?.kind === 'charm') {
      const c = s.charms[mode.index];
      head = charmDef(c.id).name;
      note = `${charmDef(c.id).text}. Pick one.`;
    }
    const inDraw = new Set(s.draw);
    const tiles = items
      .map((it) => {
        const first = mode?.kind === 'forge' && mode.first === it.uid;
        const dim = s.phase === 'round' && !inDraw.has(it.uid);
        let ok = true;
        if (mode?.kind === 'forge') ok = mode.first === null ? !it.token && !it.theme && it.size < r.maxSize(it) : mode.first === it.uid || r.canForge(mode.first, it.uid);
        if (mode?.kind === 'charm') ok = charmDef(s.charms[mode.index].id).target !== 'die' || it.kind === 'die';
        const act = mode?.kind === 'forge' || mode?.kind === 'charm' ? 'bagPick' : '';
        return `<button class="b-tile ${first ? 'on' : ''} ${dim ? 'dim' : ''}" ${act ? `data-act="${act}" data-arg="${it.uid}"` : ''} ${act && !ok ? 'disabled' : ''}>
          ${itemIcon(it, 40)}<b>${itemName(it)}</b><small>${itemTags(it).join(' · ')}</small></button>`;
      })
      .join('');
    return `<div class="o-panel wide"><div class="o-head"><h2>${head}</h2>${btn('closeSub', '✕', { cls: 'x' })}</div><p class="cap">${note}</p><div class="b-grid">${tiles}</div></div>`;
  }

  function handsHtml(): string {
    const s = run?.state;
    return `<div class="o-panel"><div class="o-head"><h2>Hands</h2>${btn('closeSub', '✕', { cls: 'x' })}</div>
      <p class="cap">The best hand in the dice you pick scores. Only the dice in the hand add their faces as Chips. Ledger pages level hands up.</p>
      <table class="hands">${HANDS.map((h) => {
        const lv = s?.levels[h.id] ?? 1;
        return `<tr><td><b>${h.name}</b>${lv > 1 ? ` <small>Lv ${lv}</small>` : ''}<br><small>${h.needs}</small></td><td class="hc"><span class="p-chips">${h.chips + h.levelChips * (lv - 1)}</span>×<span class="p-mult">${h.mult + h.levelMult * (lv - 1)}</span></td></tr>`;
      }).join('')}</table></div>`;
  }

  function rulesHtml(): string {
    return `<div class="o-panel"><div class="o-head"><h2>How to play</h2>${btn('closeSub', '✕', { cls: 'x' })}</div>
      <ul class="rules">
        <li>Each round, dice and coins come out of your bag already rolled. Tap up to 5 of them.</li>
        <li><b>Score</b> them: the best hand among them sets the base <span class="p-chips">Chips</span> × <span class="p-mult">Mult</span>. Dice in the hand add their faces as Chips. Heads coins add Mult.</li>
        <li><b>Swap</b> them instead to throw them back and draw new ones.</li>
        <li>Reach the target before your Scores run out. Every third round is a Boss with its own rule.</li>
        <li>Rounds pay bills. You also earn $1 interest for every $5 you hold, up to $5.</li>
        <li>In the shop, hire crew and buy relics (they fire left to right), dice, coins, charms and pouches. The Forge merges two matching dice into a bigger one.</li>
        <li>Clear ${RULES.antes} Antes to win. Every run earns Embers to unlock more.</li>
      </ul></div>`;
  }

  function menuHtml(): string {
    return `<div class="o-panel small"><div class="o-head"><h2>Menu</h2>${btn('closeSub', '✕', { cls: 'x' })}</div>
      <div class="menu">
        ${run ? btn('bag', 'Bag') + btn('hands', 'Hands') : ''}
        ${btn('rules', 'How to play')}
        ${btn('mute', muted ? 'Sound: off' : 'Sound: on')}
        ${run && run.state.phase !== 'lost' && run.state.phase !== 'won' ? btn('giveUp', giveUpArmed ? 'Tap again to give up this run' : 'Give up this run', { cls: 'danger' }) : ''}
        ${btn('title', 'Title screen')}
      </div></div>`;
  }

  function drawSub(): void {
    let html = '';
    if (sub?.kind === 'bag' || sub?.kind === 'forge' || sub?.kind === 'charm') html = run ? bagHtml(sub) : '';
    else if (sub?.kind === 'hands') html = handsHtml();
    else if (sub?.kind === 'rules') html = rulesHtml();
    else if (sub?.kind === 'menu') html = menuHtml();
    subEl.hidden = !html;
    subEl.innerHTML = html;
  }

  function draw(): void {
    drawHud();
    drawCrew();
    drawBottom();
    drawOverlay();
    drawSub();
    scene.setSelected(sel);
  }

  // ---------- the scoring show ----------

  function stepPop(step: Step): void {
    const text = step.text;
    const cls = step.xmult ? 'xmult' : step.mult ? 'mult' : step.cash ? 'cash' : 'chips';
    if (step.kind === 'relic' && step.index === undefined) {
      const i = run!.state.relics.indexOf(step.relic!);
      const card = document.getElementById(`relic-${i}`);
      if (card) {
        card.classList.remove('fire');
        void card.offsetWidth;
        card.classList.add('fire');
        const b = card.getBoundingClientRect();
        const st = $('r-stage').getBoundingClientRect();
        pop(text, cls, b.left - st.left + b.width / 2, b.bottom - st.top + 14);
      }
      return;
    }
    if (step.index !== undefined) {
      scene.bump(step.index);
      const at = scene.screenOf(step.index);
      if (at) pop(text, cls, at.x, at.y);
    }
  }

  async function scoreShow(r: ScoreResult, before: number): Promise<void> {
    const preview = document.getElementById('r-preview');
    if (preview && r.hand) preview.innerHTML = previewHtml({ ...r, chips: 0, mult: 0, total: 0 });
    const chipsEl = () => document.getElementById('p-chips');
    const multEl = () => document.getElementById('p-mult');
    const totalEl = () => document.getElementById('p-total');
    if (totalEl()) totalEl()!.textContent = '';
    let chips = 0;
    let mult = 0;
    const per = Math.max(110, Math.min(260, 2400 / Math.max(1, r.steps.length)));
    let pitch = 520;
    for (const step of r.steps) {
      if (step.kind === 'hand') {
        chips = step.chips ?? 0;
        mult = step.mult ?? 0;
      } else {
        chips += step.chips ?? 0;
        mult += step.mult ?? 0;
        if (step.xmult) mult *= step.xmult;
        stepPop(step);
      }
      if (chipsEl()) chipsEl()!.textContent = fmt(chips);
      if (multEl()) multEl()!.textContent = String(Math.round(mult * 100) / 100);
      if (step.cash) coin(0.06);
      else chime((pitch = Math.min(pitch * 1.06, 1500)), 0.07);
      await wait(per);
    }
    if (r.blocked || !r.hand) {
      toast(r.blocked ?? 'No hand: nothing scored');
      await wait(500);
    } else {
      if (totalEl()) totalEl()!.textContent = fmt(r.total);
      const big = r.total >= run!.state.target * 0.5;
      if (big) scene.shakeCamera(0.18, 0.35);
      arpeggio(big ? 4 : 3, 523, 0.07);
      await wait(380);
    }
    // Count the round score up.
    const after = run!.state.phase === 'round' ? run!.state.roundScore : before + r.total;
    const t0 = performance.now();
    await new Promise<void>((res) => {
      const tick = () => {
        const t = Math.min(1, (performance.now() - t0) / 450);
        shownScore = before + (after - before) * (1 - (1 - t) ** 3);
        const el = document.getElementById('h-score');
        if (el) el.textContent = fmt(shownScore);
        const bar = hud.querySelector<HTMLElement>('.h-bar i');
        if (bar) bar.style.width = `${Math.min(1, shownScore / run!.state.target) * 100}%`;
        if (t < 1) requestAnimationFrame(tick);
        else res();
      };
      tick();
    });
  }

  async function doScore(): Promise<void> {
    if (!run || busy || !sel.length || run.state.phase !== 'round') return;
    busy = true;
    const before = run.state.roundScore;
    const target = run.state.target;
    const picked = [...sel];
    drawBottom();
    const r = run.score(picked);
    if (!r) {
      busy = false;
      draw();
      return;
    }
    // The HUD shows the round as it was until the count-up.
    const phase: string = run.state.phase;
    drawHud();
    const el = document.getElementById('h-score');
    if (el) el.textContent = fmt(before);
    if (phase !== 'round') {
      // The table was cleared; the show still needs the round's numbers on screen.
      hud.querySelector('.h-l')!.innerHTML = `<div class="h-round">Ante ${run.state.ante} · ${roundName(run.state.round)}</div><div class="h-score"><b id="h-score">${fmt(before)}</b><span>/ ${fmt(target)}</span></div><div class="h-bar"><i style="width:${(before / target) * 100}%"></i></div>`;
    }
    await scoreShow(r, before);
    sel = [];
    persist();
    if (phase === 'round') {
      const d = scene.sync(run.state.table);
      clack(0.15);
      shownScore = run.state.roundScore;
      busy = false;
      draw();
      await wait(d * 1000);
      return;
    }
    scene.sync([]);
    shownScore = 0;
    if (phase === 'cashout') {
      fanfare(0.08);
      toast('Target reached!');
      await wait(700);
    } else {
      if (phase === 'lost' || phase === 'won') lastEmbers = settleRun(save.meta, run);
      persist();
      await wait(600);
    }
    busy = false;
    draw();
  }

  async function doSwap(): Promise<void> {
    if (!run || busy || !sel.length) return;
    const fresh = run.swap(sel);
    if (!fresh) return;
    busy = true;
    sel = [];
    const d = scene.sync(run.state.table);
    clack(0.18);
    persist();
    draw();
    await wait(d * 1000);
    busy = false;
    draw();
  }

  async function startRound(): Promise<void> {
    if (!run || !run.playRound()) return;
    sel = [];
    shownScore = 0;
    scene.clear();
    persist();
    busy = true;
    draw();
    const d = scene.sync(run.state.table);
    clack(0.2);
    await wait(d * 1000);
    busy = false;
    draw();
  }

  // ---------- input ----------

  function toggle(i: number): void {
    if (!run || run.state.phase !== 'round' || busy || i < 0) return;
    const k = sel.indexOf(i);
    if (k >= 0) sel.splice(k, 1);
    else if (sel.length < RULES.maxSelect) sel.push(i);
    else {
      toast(`Up to ${RULES.maxSelect} at a time`);
      return;
    }
    clack(0.08);
    scene.setSelected(sel);
    drawBottom();
  }

  canvas.addEventListener('pointerup', (e) => {
    unlockAudio();
    const b = canvas.getBoundingClientRect();
    toggle(scene.pick(e.clientX - b.left, e.clientY - b.top));
  });

  window.addEventListener('keydown', (e) => {
    if (!run || run.state.phase !== 'round' || sub) return;
    const n = Number(e.key);
    if (n >= 1 && n <= 9) toggle(n - 1);
    else if (e.key === 'Enter') void doScore();
    else if (e.key.toLowerCase() === 's') void doSwap();
  });

  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!el || (el as HTMLButtonElement).disabled) return;
    unlockAudio();
    const act = el.dataset.act!;
    const arg = el.dataset.arg ?? '';
    const num = Number(arg);
    if (act !== 'giveUp') giveUpArmed = false;
    let ok = true;
    let sound: 'buy' | 'none' = 'none';
    switch (act) {
      case 'score': void doScore(); return;
      case 'swap': void doSwap(); return;
      case 'play': void startRound(); return;
      case 'menu': sub = { kind: 'menu' }; break;
      case 'bag': sub = { kind: 'bag' }; break;
      case 'hands': sub = { kind: 'hands' }; break;
      case 'rules': sub = { kind: 'rules' }; break;
      case 'forge': sub = { kind: 'forge', first: null }; break;
      case 'closeSub': sub = null; break;
      case 'relicInfo': {
        const d = relicDef(arg as RelicId);
        toast(`${d.name}: ${d.text}`);
        return;
      }
      case 'collect': ok = !!run?.collect(); sound = 'buy'; if (run?.state.phase === 'won') lastEmbers = settleRun(save.meta, run); break;
      case 'buyStall': ok = !!run?.buyStall(num); sound = 'buy'; break;
      case 'buyPouch': ok = !!run?.buyPouch(num); sound = 'buy'; break;
      case 'pickPouch': ok = !!run?.pickPouch(num); if (num >= 0) sound = 'buy'; break;
      case 'buyDeed': ok = !!run?.buyDeed(); sound = 'buy'; break;
      case 'reroll': ok = !!run?.reroll(); break;
      case 'sellRelic': ok = !!run?.sellRelic(num); sound = 'buy'; break;
      case 'moveRelic': ok = !!run?.moveRelic(num, num - 1); break;
      case 'sellCharm': ok = !!run?.sellCharm(num); sound = 'buy'; break;
      case 'useCharm': {
        const c = run!.state.charms[num];
        if (charmDef(c.id).target === 'none') {
          ok = run!.useCharm(num);
          if (ok) toast(`${handDef(c.hand ?? 'pair').name} is now level ${run!.state.levels[c.hand ?? 'pair']}`);
        } else sub = { kind: 'charm', index: num };
        break;
      }
      case 'bagPick': {
        if (!run) return;
        if (sub?.kind === 'forge') {
          if (sub.first === null) sub.first = num;
          else if (sub.first === num) sub.first = null;
          else {
            const out = run.forge(sub.first, num);
            ok = !!out;
            if (out) {
              toast(`Forged a ${itemName(out)}`);
              sound = 'buy';
            }
            sub.first = null;
          }
        } else if (sub?.kind === 'charm') {
          const c = run.state.charms[sub.index];
          ok = run.useCharm(sub.index, num);
          if (ok) {
            toast(`${charmDef(c.id).name} used`);
            sound = 'buy';
            sub = null;
          } else toast('That will not work on this one');
        }
        break;
      }
      case 'leave': ok = !!run?.leaveShop(); break;
      case 'endless': ok = !!run?.continueEndless(); break;
      case 'newRun': run = null; sub = null; break;
      case 'pickStart': pickStart = arg as StartId; break;
      case 'unlock':
        ok = unlock(save.meta, arg);
        if (ok) {
          toast('Unlocked!');
          fanfare(0.06);
          if (STARTS.some((s) => s.id === arg)) pickStart = arg as StartId;
        }
        break;
      case 'begin':
        run = new Run(startRun(save.meta, pickStart));
        shownScore = 0;
        sub = null;
        break;
      case 'giveUp':
        if (!giveUpArmed) {
          giveUpArmed = true;
          break;
        }
        giveUpArmed = false;
        if (run) {
          run.state.phase = 'lost';
          scene.clear();
          lastEmbers = settleRun(save.meta, run);
        }
        sub = null;
        break;
      case 'mute':
        muted = !muted;
        setMuted(muted);
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
        break;
      case 'title':
        persist();
        location.href = location.pathname;
        return;
    }
    if (!ok) clack(0.06);
    else if (sound === 'buy') coin(0.07);
    persist();
    draw();
  });

  // ---------- start ----------

  if (run && run.state.phase === 'round') scene.sync(run.state.table, { instant: true });
  draw();

  const frame = () => {
    scene.render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.addEventListener('beforeunload', persist);
}
