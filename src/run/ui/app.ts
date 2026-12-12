// Run mode: the screens around the table. One overlay at a time (blind, cash out, shop, pouch, end, camp),
// and at the table: your hand, the row, the odds, a Call, and the Throw button. Then fate decides.

import './run.css';
import { RunScene } from './scene';
import { bill, charmIcon, deedIcon, faceRange, itemIcon, itemName, itemTags, pouchIcon, relicIcon } from './icons';
import { Run, roundName, type Offer, type ThrowOutcome } from '../run';
import { loadRunSave, storeRunSave, type RunSave } from '../save';
import { settleRun, startAvailable, startRun, unlock, unlockables } from '../meta';
import { CHAIN_MULT, COINS, COMBOS, DEEDS, MARKS, POUCHES, RULES, STARTS, bossDef, charmDef, comboDef, relicDef, type Charm, type Item, type RelicId, type StartId } from '../data';
import type { Odds } from '../row';
import { arpeggio, chime, clack, coin, fanfare, setMuted, unlockAudio } from '../../audio';

const MUTE_KEY = 'idle-die-run-muted';

type Sub = null | { kind: 'bag' } | { kind: 'forge'; first: number | null } | { kind: 'charm'; index: number } | { kind: 'combos' } | { kind: 'rules' } | { kind: 'menu' };

const fmt = (n: number) => (n < 1e9 ? Math.floor(n).toLocaleString('en-US') : n.toExponential(2).replace('e+', 'e'));
const pct = (p: number) => (p > 0 && p < 0.01 ? '<1%' : p > 0.99 && p < 1 ? '>99%' : `${Math.round(p * 100)}%`);
const money = (n: number) => `<span class="money">$${n}</span>`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function charmName(c: Charm): string {
  return c.id === 'ledger' ? `Ledger page: ${c.len ?? 2}-chains` : charmDef(c.id).name;
}
export function charmText(c: Charm): string {
  return c.id === 'ledger' ? `+1 Mult for chains of ${c.len ?? 2}` : charmDef(c.id).text;
}

export function startRunMode(): void {
  const save: RunSave = loadRunSave();
  let run: Run | null = save.run ? new Run(save.run) : null;
  let busy = false;
  let sub: Sub = null;
  let pickStart: StartId = 'plain';
  let lastEmbers = 0;
  let giveUpArmed = false;
  let callOpen = false;
  let callStake = 1;
  let shownScore = run?.state.roundScore ?? 0;
  let odds: Odds | null = null;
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
      <div id="r-gaps"></div>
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
  const gapsEl = $('r-gaps');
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

  function pop(html: string, cls: string, x: number, y: number): void {
    const el = document.createElement('div');
    el.className = `r-pop ${cls}`;
    el.innerHTML = html;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    pops.appendChild(el);
    el.addEventListener('animationend', () => el.remove());
  }

  const atTable = () => !!run && run.state.phase === 'table';
  const fog = () => !!run && run.bossRule() === 'fog';

  function refreshOdds(): void {
    odds = atTable() && run!.diceOnRow() > 0 ? run!.odds(300) : null;
  }

  // ---------- HUD, crew row, gap labels and the bottom ----------

  function drawHud(): void {
    if (!run) {
      hud.innerHTML = '';
      return;
    }
    const s = run.state;
    const inTable = s.phase === 'table' || busy;
    const fill = Math.min(1, shownScore / Math.max(1, s.target));
    const boss = run.isBoss() ? bossDef(s.boss) : null;
    const marks = (['gold', 'lantern', 'thorn'] as const).filter((m) => s.marks[m] !== undefined).map((m) => `<span class="mk ${m}">${MARKS[m].name}</span>`).join('');
    hud.innerHTML = `
      <div class="h-l">
        <div class="h-round">Ante ${s.ante}${s.endless ? '' : `/${RULES.antes}`} · ${roundName(s.round)}</div>
        ${inTable ? `<div class="h-score"><b id="h-score">${fmt(shownScore)}</b><span>/ ${fmt(s.target)}</span></div><div class="h-bar"><i style="width:${fill * 100}%"></i></div>
        <div class="h-meta"><span class="h-throws">${'●'.repeat(s.throwsLeft)}${'○'.repeat(Math.max(0, run.throwsPerTable() - s.throwsLeft))} <small>throws</small></span>${marks}</div>` : ''}
        ${boss && inTable ? `<div class="h-boss"><b>${boss.name}</b> ${boss.text}</div>` : ''}
      </div>
      <div class="h-r">
        <span class="h-money">${bill(16)}<b>$${s.money}</b></span>
        <button class="h-menu" data-act="menu" aria-label="Menu">☰</button>
      </div>`;
  }

  function drawCrew(): void {
    if (!run || (run.state.phase !== 'table' && !busy)) {
      crew.innerHTML = '';
      return;
    }
    const s = run.state;
    let html = '';
    for (let i = 0; i < run.relicSlots(); i++) {
      const id = s.relics[i];
      html += id
        ? `<button class="c-card" id="relic-${id}" data-act="relicInfo" data-arg="${id}" aria-label="${relicDef(id).name}">${relicIcon(id, 40)}</button>`
        : `<span class="c-card empty"></span>`;
    }
    crew.innerHTML = html;
  }

  /** Labels over each gap: the chance it links (before a throw). */
  function drawGaps(): void {
    if (!atTable() || busy || !odds) {
      gapsEl.innerHTML = '';
      return;
    }
    const s = run!.state;
    gapsEl.innerHTML = s.gaps
      .map((_, g) => {
        if (s.row[g] === null || s.row[g + 1] === null) return '';
        const at = scene.gapScreen(g);
        const p = odds!.gaps[g];
        const cls = p >= 0.6 ? 'hi' : p >= 0.35 ? 'mid' : 'lo';
        return `<span class="g-lab ${cls}" style="left:${at.x}px;top:${at.y}px">${fog() ? '?' : pct(p)}</span>`;
      })
      .join('');
  }

  function oddsHtml(): string {
    const r = run!;
    if (!r.diceOnRow()) {
      const first = save.meta.runs === 0 && r.state.ante === 1 && r.state.round === 0 && r.state.throwsLeft === r.throwsPerTable();
      return `<div class="p-hint">${first ? 'Tap or drag dice into the row. Faces 2 or less apart link into chains. Two 1s is a Bust.' : 'Pick the dice for this throw'}</div>`;
    }
    if (fog()) return `<div class="odds fog"><span>The Fog hides the odds</span></div>`;
    const o = odds!;
    const need = r.need();
    const combos = (Object.entries(o.combos) as [keyof typeof o.combos, number][])
      .filter(([, p]) => p >= 0.01)
      .sort((a, b) => b[1] - a[1])
      .map(([id, p]) => `<span class="cb">${comboDef(id).name} ${pct(p)}</span>`)
      .join('');
    const bustCls = o.bust >= 0.2 ? 'bad' : o.bust >= 0.1 ? 'warn' : '';
    return `<div class="odds">
        <span class="o-stat ${bustCls}"><b>${pct(o.bust)}</b><small>Bust</small></span>
        <span class="o-stat"><b>${fmt(o.mean)}</b><small>Average</small></span>
        <span class="o-stat"><b>${fmt(o.high)}</b><small>Good throw</small></span>
        <span class="o-stat clear"><b>${pct(o.clear)}</b><small>Clears ${fmt(need)}</small></span>
      </div>${combos ? `<div class="combos">${combos}</div>` : ''}`;
  }

  function callHtml(): string {
    const r = run!;
    const s = r.state;
    if (s.call) {
      const win = s.call.stake * (1 + r.callPays(s.call.need));
      return `<div class="call on"><span>Call: a chain of ${s.call.need}+ pays <b>$${win}</b></span><button class="o-btn tiny" data-act="cancelCall">Take back $${s.call.stake}</button></div>`;
    }
    if (s.callMade || r.callRoom() < 1 || !r.diceOnRow()) return '';
    if (!callOpen) return `<div class="call"><button class="o-btn tiny" data-act="openCall">${bill(12)} Make a Call</button></div>`;
    callStake = Math.max(1, Math.min(callStake, r.callRoom()));
    const opts = [3, 4, 5]
      .map((need) => {
        const p = odds && !fog() ? pct(odds.longest[need] ?? 0) : '?';
        const pay = callStake * (1 + r.callPays(need));
        return `<button class="o-btn tiny" data-act="makeCall" data-arg="${need}" ${need > r.diceOnRow() ? 'disabled' : ''}>${need}+ chain<small>${p} · wins $${pay}</small></button>`;
      })
      .join('');
    return `<div class="call open"><span class="stake"><button class="o-btn tiny" data-act="stake" data-arg="-1">−</button><b>$${callStake}</b><button class="o-btn tiny" data-act="stake" data-arg="1">+</button></span>${opts}<button class="o-btn tiny x" data-act="closeCall">✕</button></div>`;
  }

  function handHtml(): string {
    const r = run!;
    const s = r.state;
    const tiles = s.hand
      .map((u) => r.item(u)!)
      .sort((a, b) => (a.kind === b.kind ? a.size - b.size || a.uid - b.uid : a.kind === 'die' ? -1 : 1))
      .map((it, k) => `<button class="h-tile ${it.kind}" data-act="place" data-arg="${it.uid}" title="${itemName(it)}${itemTags(it).length ? ': ' + itemTags(it).join(', ') : ''}">
          ${itemIcon(it, 36)}<small>${it.kind === 'die' ? itemName(it) : it.token ? 'token' : `+${COINS[it.size].chips}`}</small>${k < 9 ? `<i>${k + 1}</i>` : ''}</button>`)
      .join('');
    const used = r.piecesUsed();
    return `<div class="r-handbar"><span class="pieces">${used}/${r.piecesLimit()} pieces${r.sack() ? ' · coins free' : ''}</span><span class="bagn">${s.draw.length} in bag</span></div>
      <div class="r-hand">${tiles || '<span class="p-hint">Hand is empty</span>'}</div>`;
  }

  function drawBottom(): void {
    if (!atTable()) {
      bottom.innerHTML = '';
      drawGaps();
      return;
    }
    const r = run!;
    const s = r.state;
    bottom.innerHTML = `
      <div class="r-preview" id="r-preview">${busy ? '' : oddsHtml()}</div>
      ${busy ? '' : callHtml()}
      <div class="r-actions">
        <button class="b-clear" data-act="clearRow" ${busy || !r.diceOnRow() ? 'disabled' : ''}><b>Clear</b><small>row</small></button>
        <button class="b-score" data-act="throw" ${busy || !r.canThrow() ? 'disabled' : ''}><b>Throw</b><small>${r.diceOnRow()} dice · ${s.throwsLeft} left</small></button>
      </div>
      ${busy ? '' : handHtml()}`;
    drawGaps();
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
      icon = charmIcon(o.charm.id, 44);
      name = charmName(o.charm);
      text = charmText(o.charm);
      kind = 'Charm';
    } else {
      icon = itemIcon(o.item, 46);
      name = itemName(o.item);
      text = o.item.kind === 'coin' ? itemTags(o.item).join(', ') : [`Faces ${faceRange(o.item)}`, ...itemTags(o.item)].join(', ');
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
        <small>${isBoss ? boss.text : `Reach ${fmt(target)} Credit`}</small>
        <span class="t-pay">${state === 'done' ? 'Cleared' : `Pays $${RULES.reward[round]}${isBoss && s.boss === 'hoard' ? ` + $${RULES.hoardBonus}` : ''}`}</span>
      </div>`;
    });
    return `<div class="o-panel">
      <h2>Ante ${s.ante}${s.endless ? ' (endless)' : ` of ${RULES.antes}`}</h2>
      <div class="tiles">${tiles.join('')}</div>
      ${charmsHtml()}
      <div class="o-row">${btn('bag', 'Bag')}${btn('combos', 'Chains and combos')}${btn('play', `Play the ${s.round === 2 ? 'boss' : roundName(s.round)}`, { cls: 'primary' })}</div>
    </div>`;
  }

  function charmsHtml(): string {
    const s = run!.state;
    if (!s.charms.length) return '';
    return `<h3>Charms</h3><div class="list">${s.charms
      .map((c, i) => {
        const d = charmDef(c.id);
        return `<div class="line">${charmIcon(c.id, 30)}<span><b>${charmName(c)}</b><small>${charmText(c)}</small></span>${btn('useCharm', 'Use', { arg: i })}${btn('sellCharm', `Sell $${Math.max(1, Math.floor(d.price / 2))}`, { arg: i })}</div>`;
      })
      .join('')}</div>`;
  }

  function cashoutHtml(): string {
    const c = run!.state.cashout!;
    return `<div class="o-panel small">
      <h2>Table cleared</h2>
      <div class="cash">
        <div><span>${roundName(run!.state.round)}</span>${money(c.reward)}</div>
        ${c.throwsLeft ? `<div><span>Throws left</span>${money(c.throwsLeft)}</div>` : ''}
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
      : '<p class="cap">No crew yet.</p>';
    return `<div class="o-panel wide">
      <div class="o-head"><h2>Shop</h2><span class="h-money">${bill(16)}<b>$${s.money}</b></span></div>
      <div class="cards">${stall}${deedCard}</div>
      <div class="cards">${pouches}</div>
      <div class="o-row">${btn('reroll', `Reroll $${r.rerollCost()}`, { off: s.money < r.rerollCost() })}${btn('forge', `Forge ${r.forgeCost() ? `$${r.forgeCost()}` : 'free'}`)}${btn('bag', `Bag (${s.bag.length})`)}${btn('combos', 'Combos')}</div>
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
    const where = r.isBoss() ? bossDef(s.boss).name : roundName(s.round);
    return `<div class="o-panel small end ${won ? 'won' : ''}">
      <h2>${won ? 'You beat the last boss!' : 'Out of luck'}</h2>
      <p class="cap">${won ? `All ${RULES.antes} Antes cleared.` : `The ${where} of Ante ${s.ante} wanted ${fmt(s.target)} Credit. You had ${fmt(s.roundScore)}.`}</p>
      <div class="cash">
        <div><span>Best throw</span><b>${fmt(s.stats.best)}</b></div>
        <div><span>Longest chain</span><b>${s.stats.longest}</b></div>
        <div><span>Busts</span><b>${s.stats.busts} of ${s.stats.throws} throws</b></div>
        ${s.stats.calls ? `<div><span>Calls won</span><b>${s.stats.callsWon} of ${s.stats.calls}</b></div>` : ''}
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
      <div class="o-head"><h2>Rattle Row</h2><span class="emb-chip"><i class="g emb"></i>${m.embers} Embers</span></div>
      <p class="cap">Pick which dice to throw, then let fate decide. Faces that land close together link into chains, and long chains multiply. Clear ${RULES.antes} Antes of rising targets.${m.runs ? ` Runs: ${m.runs}, wins: ${m.wins}, best Ante: ${m.bestAnte}.` : ''}</p>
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
    else if (!busy) {
      const p = run.state.phase;
      if (p === 'blind') html = blindHtml();
      else if (p === 'cashout') html = cashoutHtml();
      else if (p === 'shop') html = shopHtml();
      else if (p === 'pouch') html = pouchHtml();
      else if (p === 'lost' || p === 'won') html = endHtml();
    }
    overlay.hidden = !html;
    const scroll = overlay.firstElementChild?.scrollTop ?? 0;
    overlay.innerHTML = html;
    if (overlay.firstElementChild) overlay.firstElementChild.scrollTop = scroll;
  }

  // ---------- sub-screens: bag, forge, charm target, combos, rules, menu ----------

  function bagHtml(mode: Sub): string {
    const r = run!;
    const s = r.state;
    const items = [...s.bag].sort((a, b) => (a.kind === b.kind ? b.size - a.size : a.kind === 'die' ? -1 : 1));
    let head = 'Your bag';
    let note = `${s.bag.length} dice and coins. ${s.phase === 'table' ? `${s.draw.length} still to draw at this table. Thrown pieces come back next table.` : 'The bag is shuffled at the start of each table.'}`;
    if (mode?.kind === 'forge') {
      head = 'Forge';
      note = `Pick two of the same to merge them into the next size up${r.forgeCost() ? ` for $${r.forgeCost()}` : ''}. Bigger dice rarely roll a 1, but link less often.`;
    }
    if (mode?.kind === 'charm') {
      const c = s.charms[mode.index];
      head = charmName(c);
      note = `${charmText(c)}. Pick one.`;
    }
    const inDraw = new Set(s.draw);
    const tiles = items
      .map((it) => {
        const first = mode?.kind === 'forge' && mode.first === it.uid;
        const dim = s.phase === 'table' && !inDraw.has(it.uid);
        let ok = true;
        if (mode?.kind === 'forge') ok = mode.first === null ? !it.token && !it.theme && it.size < r.maxSize(it) : mode.first === it.uid || r.canForge(mode.first, it.uid);
        if (mode?.kind === 'charm') ok = charmDef(s.charms[mode.index].id).target !== 'die' || it.kind === 'die';
        const act = mode?.kind === 'forge' || mode?.kind === 'charm' ? 'bagPick' : '';
        const sub = it.kind === 'die' ? [`${faceRange(it)}`, ...itemTags(it)] : itemTags(it);
        return `<button class="b-tile ${first ? 'on' : ''} ${dim ? 'dim' : ''}" ${act ? `data-act="${act}" data-arg="${it.uid}"` : ''} ${act && !ok ? 'disabled' : ''}>
          ${itemIcon(it, 40)}<b>${itemName(it)}</b><small>${sub.join(' · ')}</small></button>`;
      })
      .join('');
    return `<div class="o-panel wide"><div class="o-head"><h2>${head}</h2>${btn('closeSub', '✕', { cls: 'x' })}</div><p class="cap">${note}</p><div class="b-grid">${tiles}</div></div>`;
  }

  function combosHtml(): string {
    const s = run?.state;
    const rows = [1, 2, 3, 4, 5, 6]
      .map((len) => {
        const lv = s?.chainLevels[len] ?? 0;
        return `<tr><td><b>${len === 1 ? 'Lone die' : `Chain of ${len}`}</b>${lv ? ` <small>+${lv} Ledger</small>` : ''}</td><td class="hc"><span class="p-mult">×${CHAIN_MULT[len - 1] + lv}</span></td></tr>`;
      })
      .join('');
    const combos = COMBOS.map((c) => `<tr><td><b>${c.name}</b><br><small>${c.text}</small></td></tr>`).join('');
    return `<div class="o-panel"><div class="o-head"><h2>Chains and combos</h2>${btn('closeSub', '✕', { cls: 'x' })}</div>
      <p class="cap">A chain scores its faces and heads coins (<span class="p-chips">Chips</span>) times its <span class="p-mult">Mult</span>. Each empty slot gives every chain of 2 or more +1 Mult.</p>
      <table class="hands">${rows}</table>
      <h3>Combos</h3>
      <table class="hands">${combos}</table></div>`;
  }

  function rulesHtml(): string {
    return `<div class="o-panel"><div class="o-head"><h2>How to play</h2>${btn('closeSub', '✕', { cls: 'x' })}</div>
      <ul class="rules">
        <li>Tap dice from your hand to put them in the row, or drag them onto a slot. Tap a coin, or drag it, to rest it on a gap between two dice. Drag pieces already on the row to move or swap them, or drag one back to your hand. One throw holds up to ${RULES.pieces} pieces.</li>
        <li><b>Throw</b>, and fate decides. Dice next to each other link when their faces land ${RULES.reach} or less apart, or when a coin on their gap lands heads.</li>
        <li>Linked dice make a chain. A chain scores its faces plus heads coins, times its Mult. Longer chains multiply far more. Twins, Stairs, Rainbows, Bridges and Clean sweeps multiply again.</li>
        <li>A 1 is a dud: it scores nothing and breaks both links. <b>Two duds is a Bust</b>: the throw scores nothing and you lose a quarter of this table's Credit.</li>
        <li>More dice means bigger chains but a bigger chance to Bust. Thrown dice are used up until the next table, and each empty slot gives every chain of 2 or more +1 Mult, so a short row can be the smart play.</li>
        <li>Make a <b>Call</b> once a table: bet bills that your longest chain will reach 3, 4 or 5.</li>
        <li>Reach the target before your throws run out. Every third table is a Boss with its own rule. Clear ${RULES.antes} Antes to win.</li>
        <li>Tables pay bills, plus $1 interest for every $5 you hold. Spend them on crew, relics, dice, coins, charms and deeds. The Forge merges two matching dice into a bigger one.</li>
      </ul></div>`;
  }

  function menuHtml(): string {
    return `<div class="o-panel small"><div class="o-head"><h2>Menu</h2>${btn('closeSub', '✕', { cls: 'x' })}</div>
      <div class="menu">
        ${run ? btn('bag', 'Bag') + btn('combos', 'Chains and combos') : ''}
        ${btn('rules', 'How to play')}
        ${btn('mute', muted ? 'Sound: off' : 'Sound: on')}
        ${run && run.state.phase !== 'lost' && run.state.phase !== 'won' ? btn('giveUp', giveUpArmed ? 'Tap again to give up this run' : 'Give up this run', { cls: 'danger' }) : ''}
        ${btn('title', 'Title screen')}
      </div></div>`;
  }

  function drawSub(): void {
    let html = '';
    if (sub?.kind === 'bag' || sub?.kind === 'forge' || sub?.kind === 'charm') html = run ? bagHtml(sub) : '';
    else if (sub?.kind === 'combos') html = combosHtml();
    else if (sub?.kind === 'rules') html = rulesHtml();
    else if (sub?.kind === 'menu') html = menuHtml();
    subEl.hidden = !html;
    subEl.innerHTML = html;
  }

  function syncScene(instant = false): void {
    if (!atTable()) return;
    const spec = run!.spec();
    scene.syncRow(spec.slots, spec.gaps, instant);
  }

  function draw(): void {
    drawHud();
    drawCrew();
    drawBottom();
    drawOverlay();
    drawSub();
  }

  // ---------- the throw ----------

  function relicFlash(id: RelicId): void {
    const card = document.getElementById(`relic-${id}`);
    if (!card) return;
    card.classList.remove('fire');
    void card.offsetWidth;
    card.classList.add('fire');
  }

  async function throwShow(out: ThrowOutcome, before: number): Promise<void> {
    const r = out.result;
    const s = run!.state;
    scene.showLinks(null);
    const t = scene.throwAll(out.slots, r.landing.faces, out.gaps, r.landing.coins);
    clack(0.22);
    await wait(t * 1000 + 120);
    // Duds first.
    r.duds.forEach((d, i) => {
      if (!d) return;
      const at = scene.slotScreen(i);
      pop('Dud', 'dud', at.x, at.y);
    });
    if (r.dudCount) {
      clack(0.12);
      await wait(300);
    }
    if (r.bust) {
      scene.shakeCamera(0.3, 0.45);
      const mid = scene.slotScreen(Math.floor(out.slots.length / 2), 2);
      pop(`BUST${out.lost ? `<small>−${fmt(out.lost)}</small>` : ''}`, 'bust', mid.x, mid.y);
      clack(0.25);
      await wait(1100);
    } else {
      // Links, left to right.
      for (let g = 0; g < r.seams.length; g++) {
        const seam = r.seams[g];
        if (seam.cut === 'empty') continue;
        scene.showLinks(r.seams, g + 1);
        const at = scene.gapScreen(g);
        if (seam.linked) {
          chime(440 + g * 90, 0.06);
          const why = seam.why === 'coin' ? 'Coin' : seam.why === 'lantern' ? 'Lantern' : seam.why === 'star' ? 'Star' : seam.why === 'snake' ? 'Snake' : 'Link';
          pop(why, 'link', at.x, at.y);
          if (seam.why === 'snake') relicFlash('snake');
        } else if (seam.cut !== 'dud') pop('✕', 'cut', at.x, at.y);
        await wait(140);
      }
      scene.showLinks(r.seams);
      // Chains: show each one's math.
      let pitch = 520;
      for (const c of r.chains) {
        const mid = c.slots[Math.floor((c.slots.length - 1) / 2)];
        const at = c.slots.length % 2 === 0 ? (() => {
          const a = scene.slotScreen(c.slots[c.slots.length / 2 - 1], 1.5);
          const b = scene.slotScreen(c.slots[c.slots.length / 2], 1.5);
          return { x: (a.x + b.x) / 2, y: a.y };
        })() : scene.slotScreen(mid, 1.5);
        for (const i of c.slots) scene.bump(out.slots[i]!);
        const combos = c.combos.map((id) => comboDef(id).name).join(' + ');
        const label = c.blocked ? 'Miser: 0' : `${c.slots.length > 1 ? `${c.slots.length}-chain ` : ''}<b>${fmt(c.chips)}×${Math.round(c.mult * 10) / 10}</b> = ${fmt(c.credit)}`;
        pop(`${combos ? `<em>${combos}</em>` : ''}${label}`, c.slots.length >= 3 ? 'chain big' : 'chain', at.x, at.y);
        if (c.combos.length && s.relics.includes('tobble')) relicFlash('tobble');
        chime((pitch = Math.min(pitch * 1.12, 1500)), 0.08);
        await wait(c.slots.length >= 3 || c.combos.length ? 650 : 330);
      }
      if (r.sweep) {
        const mid = scene.slotScreen(Math.floor(out.slots.length / 2), 2.4);
        pop('Clean sweep ×2', 'sweep', mid.x, mid.y);
        scene.shakeCamera(0.2, 0.4);
        fanfare(0.06);
        await wait(700);
      }
      const big = r.total >= s.target * 0.5 || r.longest >= 4;
      if (big) scene.shakeCamera(0.18, 0.35);
      arpeggio(big ? 4 : 3, 523, 0.07);
    }
    const moneyEl = hud.querySelector('.h-money b');
    if (moneyEl) moneyEl.textContent = `$${s.money}`;
    if (r.cash) {
      coin(0.06);
      toast(`+$${r.cash}`);
    }
    if (out.call) {
      await wait(250);
      if (out.call.won) {
        coin(0.08);
        toast(`Call won! +$${out.call.paid}`);
      } else toast(out.call.saved ? 'Call lost, but the Two-Dollar Bill gives the stake back' : `Call lost (needed a chain of ${out.call.need})`);
      await wait(400);
    }
    // Count the table score up (or down after a Bust).
    const after = before + r.total - out.lost;
    const t0 = performance.now();
    await new Promise<void>((res) => {
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0) / 500);
        shownScore = before + (after - before) * (1 - (1 - k) ** 3);
        const el = document.getElementById('h-score');
        if (el) el.textContent = fmt(shownScore);
        const bar = hud.querySelector<HTMLElement>('.h-bar i');
        if (bar) bar.style.width = `${Math.min(1, shownScore / s.target) * 100}%`;
        if (k < 1) requestAnimationFrame(tick);
        else res();
      };
      tick();
    });
    await wait(450);
    scene.showLinks(null);
    scene.sweep();
    clack(0.1);
    await wait(350);
  }

  async function doThrow(): Promise<void> {
    if (!run || busy || !run.canThrow()) return;
    busy = true;
    callOpen = false;
    const before = run.state.roundScore;
    const target = run.state.target;
    const ante = run.state.ante;
    const round = run.state.round;
    const out = run.throwRow();
    if (!out) {
      busy = false;
      draw();
      return;
    }
    const phase: string = run.state.phase;
    const moneyAfter = run.state.money;
    if (phase === 'lost' || phase === 'won') lastEmbers = settleRun(save.meta, run);
    persist();
    drawHud();
    // Hold the money back until the show reveals the throw's cash and the Call.
    const moneyEl = hud.querySelector('.h-money b');
    if (moneyEl) moneyEl.textContent = `$${moneyAfter - out.result.cash - (out.call?.paid ?? 0)}`;
    const el = document.getElementById('h-score');
    if (el) el.textContent = fmt(before);
    if (phase !== 'table') {
      // The table is over; keep its numbers on screen for the show.
      hud.querySelector('.h-l')!.innerHTML = `<div class="h-round">Ante ${ante} · ${roundName(round)}</div><div class="h-score"><b id="h-score">${fmt(before)}</b><span>/ ${fmt(target)}</span></div><div class="h-bar"><i style="width:${(before / target) * 100}%"></i></div>`;
    }
    drawCrew();
    drawBottom();
    await throwShow(out, before);
    shownScore = run.state.roundScore;
    if (phase === 'cashout') {
      fanfare(0.08);
      toast('Target reached!');
      await wait(700);
      scene.clear();
    } else if (phase === 'lost' || phase === 'won') {
      await wait(500);
      scene.clear();
    }
    busy = false;
    refreshOdds();
    draw();
  }

  async function startTable(): Promise<void> {
    if (!run || !run.playRound()) return;
    shownScore = 0;
    callOpen = false;
    scene.clear();
    scene.setFelt(run.rowSlots(), run.state.marks, run.hole());
    persist();
    refreshOdds();
    draw();
    clack(0.2);
    const notes = [run.isBoss() ? `${bossDef(run.state.boss).name}: ${bossDef(run.state.boss).text}` : ''];
    for (const m of ['gold', 'lantern', 'thorn'] as const) if (run.state.marks[m] !== undefined) notes.push(`${MARKS[m].name}: ${MARKS[m].text}`);
    const text = notes.filter(Boolean).join('. ');
    if (text) toast(text);
  }

  // ---------- input ----------

  function afterRowChange(): void {
    refreshOdds();
    syncScene();
    drawBottom();
  }

  function placeItem(uid: number, at?: number): void {
    if (!atTable() || busy || !run) return;
    const it = run.item(uid);
    if (!it) return;
    if (it.kind === 'die' && at !== undefined && at === run.hole()) {
      toast('The hole takes nothing');
      clack(0.05);
      return;
    }
    if (run.place(uid, at)) {
      clack(0.08);
      afterRowChange();
      return;
    }
    // Say why not.
    if (it.kind === 'coin') {
      const open = run.state.gaps.some((_, g) => run!.gapOpen(g));
      toast(!open ? 'A coin rests on a gap between two dice' : at !== undefined && !run.gapOpen(at) ? 'That gap is not open' : `One throw holds ${run.piecesLimit()} pieces`);
    } else toast(run.diceOnRow() >= run.state.row.filter((_, i) => i !== run!.hole()).length ? 'The row is full' : `One throw holds ${run.piecesLimit()} pieces`);
    clack(0.05);
  }

  // ---------- drag and drop ----------
  // Drag a die or coin from the hand onto a slot or gap, move or swap pieces already on the row, or drag one
  // back down to the hand. A tap still works: the hand tile fills the next free spot, a placed piece comes back.

  type DropTarget = { kind: 'slot' | 'gap'; index: number; ok: boolean } | { kind: 'out' } | { kind: 'none' };
  interface Drag {
    uid: number;
    item: Item;
    from: 'hand' | 'slot' | 'gap';
    pointerId: number;
    startX: number;
    startY: number;
    touch: boolean;
    active: boolean;
    tile: HTMLElement | null;
  }
  let drag: Drag | null = null;
  let suppressClick = false;
  const ghost = document.createElement('div');
  ghost.className = 'r-ghost';
  ghost.hidden = true;
  root.appendChild(ghost);

  const hotPoint = (d: Drag, e: PointerEvent) => ({ x: e.clientX, y: e.clientY - (d.touch ? 44 : 0) });

  function canDrop(d: Drag, t: { kind: 'slot' | 'gap'; index: number }): boolean {
    const r = run!;
    const s = r.state;
    if (t.kind === 'slot') {
      if (t.index === r.hole()) return false;
      if (d.from === 'slot') return true;
      if (s.row[t.index] !== null) return true; // swaps with the die there
      return r.diceOnRow() < r.piecesLimit() && r.piecesUsed() < r.piecesLimit();
    }
    if (d.from === 'gap') return s.gaps[t.index].includes(d.uid) || r.gapOpen(t.index);
    return r.gapOpen(t.index) && (r.sack() || r.piecesUsed() < r.piecesLimit());
  }

  function dropTarget(d: Drag, cx: number, cy: number): DropTarget {
    const b = canvas.getBoundingClientRect();
    const x = cx - b.left;
    const y = cy - b.top;
    if (d.item.kind === 'die') {
      const i = scene.pickSlot(x, y);
      if (i >= 0) return { kind: 'slot', index: i, ok: canDrop(d, { kind: 'slot', index: i }) };
    } else {
      const g = scene.pickGap(x, y);
      if (g >= 0) return { kind: 'gap', index: g, ok: canDrop(d, { kind: 'gap', index: g }) };
    }
    const hand = bottom.querySelector<HTMLElement>('.r-handbar');
    if (d.from !== 'hand' && hand && cy >= hand.getBoundingClientRect().top - 12) return { kind: 'out' };
    return { kind: 'none' };
  }

  function showDrag(d: Drag, e: PointerEvent): void {
    const h = hotPoint(d, e);
    ghost.style.transform = `translate(${h.x}px, ${h.y}px) translate(-50%, -50%) scale(1.25)`;
    const t = dropTarget(d, h.x, h.y);
    scene.setDrop(t.kind === 'slot' || t.kind === 'gap' ? t : null);
    bottom.classList.toggle('out-over', t.kind === 'out');
  }

  function endDrag(): void {
    if (!drag) return;
    drag.tile?.classList.remove('drag-src');
    if (drag.active && drag.from !== 'hand') scene.setHeld(drag.uid, false);
    ghost.hidden = true;
    scene.setDrop(null);
    bottom.classList.remove('dragging', 'out-over');
    drag = null;
  }

  function beginDrag(e: PointerEvent, uid: number, from: Drag['from'], tile: HTMLElement | null): void {
    const item = run!.item(uid);
    if (!item || e.button > 0) return;
    unlockAudio();
    drag = { uid, item, from, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, touch: e.pointerType !== 'mouse', active: false, tile };
  }

  function activateDrag(d: Drag): void {
    d.active = true;
    ghost.innerHTML = itemIcon(d.item, 46);
    ghost.hidden = false;
    if (d.from === 'hand') d.tile?.classList.add('drag-src');
    else {
      scene.setHeld(d.uid, true);
      bottom.classList.add('dragging');
    }
  }

  function drop(d: Drag, t: DropTarget): void {
    const r = run!;
    const s = r.state;
    if (t.kind === 'none') return;
    if (t.kind === 'out') {
      if (r.unplace(d.uid)) {
        clack(0.06);
        afterRowChange();
      }
      return;
    }
    if (!t.ok) {
      if (d.from === 'hand') placeItem(d.uid, t.index);
      else clack(0.05);
      return;
    }
    let done = false;
    if (t.kind === 'slot') {
      if (d.from === 'hand') {
        if (s.row[t.index] === null) return placeItem(d.uid, t.index);
        done = r.swapInDie(d.uid, t.index);
      } else done = r.moveDie(s.row.indexOf(d.uid), t.index);
    } else if (d.from === 'hand') return placeItem(d.uid, t.index);
    else done = r.moveCoin(d.uid, t.index);
    if (done) {
      clack(0.08);
      afterRowChange();
    }
  }

  root.addEventListener('pointerdown', (e) => {
    if (!atTable() || busy || !run || sub || drag) return;
    const target = e.target as HTMLElement;
    const tile = target.closest<HTMLElement>('.h-tile');
    if (tile) return beginDrag(e, Number(tile.dataset.arg), 'hand', tile);
    if (target === canvas) {
      const b = canvas.getBoundingClientRect();
      const uid = scene.pick(e.clientX - b.left, e.clientY - b.top);
      if (uid < 0) return;
      const from = run.state.row.includes(uid) ? 'slot' : run.state.gaps.some((g) => g.includes(uid)) ? 'gap' : null;
      if (from) beginDrag(e, uid, from, null);
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      const slop = drag.touch ? 9 : 5;
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < slop) return;
      activateDrag(drag);
    }
    showDrag(drag, e);
  });

  window.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    const h = hotPoint(d, e);
    const t = d.active ? dropTarget(d, h.x, h.y) : null;
    endDrag();
    if (!atTable() || busy || !run) return;
    if (d.active) {
      suppressClick = true;
      setTimeout(() => (suppressClick = false), 0);
      drop(d, t!);
    } else if (d.from !== 'hand' && run.unplace(d.uid)) {
      // A tap on a placed piece takes it back.
      clack(0.06);
      afterRowChange();
    }
  });

  window.addEventListener('pointercancel', (e) => {
    if (drag && e.pointerId === drag.pointerId) endDrag();
  });
  root.addEventListener('dragstart', (e) => e.preventDefault());
  root.addEventListener('click', (e) => {
    if (suppressClick) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drag) return endDrag();
    if (!atTable() || sub || busy || !run) return;
    const n = Number(e.key);
    if (n >= 1 && n <= 9) {
      const tiles = bottom.querySelectorAll<HTMLElement>('.h-tile');
      const t = tiles[n - 1];
      if (t) placeItem(Number(t.dataset.arg));
    } else if (e.key === 'Enter') void doThrow();
    else if (e.key === 'Backspace') {
      run.clearRow();
      afterRowChange();
    }
  });

  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!el || (el as HTMLButtonElement).disabled) return;
    unlockAudio();
    const act = el.dataset.act!;
    const arg = el.dataset.arg ?? '';
    const num = Number(arg);
    if (busy && ['menu', 'giveUp', 'title', 'bag', 'combos', 'rules'].includes(act)) return;
    if (act !== 'giveUp') giveUpArmed = false;
    let ok = true;
    let sound: 'buy' | 'none' = 'none';
    switch (act) {
      case 'place': placeItem(num); return;
      case 'throw': void doThrow(); return;
      case 'clearRow': run?.clearRow(); afterRowChange(); return;
      case 'openCall': callOpen = true; drawBottom(); return;
      case 'closeCall': callOpen = false; drawBottom(); return;
      case 'stake': callStake = Math.max(1, Math.min(run?.callRoom() ?? 1, callStake + num)); drawBottom(); return;
      case 'makeCall':
        if (run?.makeCall(callStake, num)) {
          coin(0.06);
          callOpen = false;
          refreshOdds();
          drawHud();
          drawBottom();
        }
        return;
      case 'cancelCall': run?.cancelCall(); refreshOdds(); drawHud(); drawBottom(); return;
      case 'play': void startTable(); return;
      case 'menu': sub = { kind: 'menu' }; break;
      case 'bag': sub = { kind: 'bag' }; break;
      case 'combos': sub = { kind: 'combos' }; break;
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
          if (ok) toast(`Chains of ${c.len ?? 2} now get +${run!.state.chainLevels[c.len ?? 2]} Mult`);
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
            toast(`${charmName(c)} used`);
            sound = 'buy';
            sub = null;
          } else toast('That will not work on this one');
        }
        break;
      }
      case 'leave': ok = !!run?.leaveShop(); break;
      case 'endless': ok = !!run?.continueEndless(); break;
      case 'newRun': run = null; sub = null; scene.clear(); break;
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

  if (run && (run.state.phase === 'lost' || run.state.phase === 'won') && !run.state.rewarded) {
    lastEmbers = settleRun(save.meta, run);
    persist();
  }
  if (run && run.state.phase === 'table') {
    scene.setFelt(run.rowSlots(), run.state.marks, run.hole());
    syncScene(true);
    refreshOdds();
  }
  draw();

  let lastW = 0;
  let lastH = 0;
  const frame = () => {
    scene.render();
    // Keep the gap labels on their gaps when the window changes size.
    if (canvas.clientWidth !== lastW || canvas.clientHeight !== lastH) {
      lastW = canvas.clientWidth;
      lastH = canvas.clientHeight;
      drawGaps();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.addEventListener('beforeunload', persist);
}
