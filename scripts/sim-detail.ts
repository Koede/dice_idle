import { Run, newRun } from '../src/run/run';
import { playRoundStep, shop } from '../src/run/bot';
const N = Number(process.argv[2] ?? 200);
const per: Record<string, number[]> = {};
const deaths: Record<string, number> = {};
for (let i = 0; i < N; i++) {
  const run = new Run(newRun(1000 + i, 'plain', ['marrow','snake','wallet','thimble']));
  const s = run.state;
  for (let k = 0; k < 4000; k++) {
    if (s.phase === 'blind') run.playRound();
    else if (s.phase === 'round') { const before = s.roundScore; const sl = s.scoresLeft; playRoundStep(run); if (s.scoresLeft < sl || s.phase !== 'round') (per[s.ante] ??= []).push(s.phase==='round'? s.roundScore - before : NaN); }
    else if (s.phase === 'cashout') run.collect();
    else if (s.phase === 'shop') { shop(run); run.leaveShop(); }
    else if (s.phase === 'pouch') run.pickPouch(-1);
    else { deaths[`${s.ante}.${s.round}`] = (deaths[`${s.ante}.${s.round}`] ?? 0) + 1; break; }
  }
}
for (const [a, l] of Object.entries(per)) { const v = l.filter(Number.isFinite).sort((x,y)=>x-y); console.log('ante', a, 'n', v.length, 'median', v[v.length>>1], 'p90', v[Math.floor(v.length*0.9)]); }
console.log(deaths);
