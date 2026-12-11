import { Run, newRun } from '../src/run/run';
import { autoplay } from '../src/run/bot';
const N = Number(process.argv[2] ?? 300);
const hist: Record<number, number> = {};
let wins = 0;
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const run = new Run(newRun(1000 + i, 'plain', ['marrow','snake','wallet','thimble']));
  const r = autoplay(run);
  if (r.won) wins++;
  hist[r.ante] = (hist[r.ante] ?? 0) + 1;
}
console.log('runs', N, 'wins', wins, 'ante hist', hist, 'ms', Date.now() - t0);
