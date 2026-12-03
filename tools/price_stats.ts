/** Statistiques rapides de l'économie : part des prix au plafond / au plancher, dispersion. */
import { baseData } from '../game/core/data';
import { createWorld, SimContext, tickDay } from '../game/sim/world';

const ctx = new SimContext(baseData());
const w = createWorld(ctx, process.argv[2] ?? 'STATS');
let ceil = 0, floor = 0, n = 0;
const byGood: Record<string, number[]> = {};
for (let d = 0; d < 365; d++) {
  tickDay(ctx, w);
  if (d % 30 !== 29) continue;
  for (const c of ctx.data.cities) for (const g of ctx.goods) {
    const r = ctx.refPriceOf(w, c.id, g.id) / g.base;
    n++; if (r >= ctx.priceParams.priceCeiling - 0.05) ceil++; if (r <= 0.36) floor++;
    (byGood[g.id] ??= []).push(r);
  }
}
console.log(`plafond ${(100 * ceil / n).toFixed(0)} % · plancher ${(100 * floor / n).toFixed(0)} %`);
for (const [g, v] of Object.entries(byGood)) {
  v.sort((a, b) => a - b);
  const q = (p: number) => v[Math.floor(p * (v.length - 1))].toFixed(2);
  console.log(g.padEnd(10), q(0.1), q(0.5), q(0.9));
}
const rivals = w.rivals.map((r) => `${r.house}:${Math.round(r.money)}${r.bankrupt !== undefined ? '✗' : ''}/${r.trades}`).join(' ');
console.log('rivaux', rivals);
