// Bot runs for tuning: npx tsx scripts/sim-run.ts 200
import { Run, newRun } from '../src/run/run';
import { autoplay } from '../src/run/bot';
const N = Number(process.argv[2] ?? 200);
const hist: Record<number, number> = {};
let wins = 0;
let busts = 0, throws = 0, calls = 0, callsWon = 0, longest = 0;
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const run = new Run(newRun(1000 + i, 'plain', ['marrow', 'snake', 'wallet', 'prism']));
  const r = autoplay(run);
  const st = run.state.stats;
  busts += st.busts; throws += st.throws; calls += st.calls; callsWon += st.callsWon; longest += st.longest;
  if (r.won) wins++;
  const key = r.won ? 7 : r.ante;
  hist[key] = (hist[key] ?? 0) + 1;
}
console.log('runs', N, 'wins', wins, 'ended at ante (7 = won)', hist);
console.log('bust rate', (busts / throws).toFixed(3), 'calls won', `${callsWon}/${calls}`, 'avg longest', (longest / N).toFixed(2), 'ms', Date.now() - t0);
