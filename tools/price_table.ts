/** Affiche les prix de référence (en multiple du prix de base) de chaque ville, moyennés sur un an. */
import { baseData } from '../game/core/data';
import { createWorld, SimContext, tickDay } from '../game/sim/world';

const ctx = new SimContext(baseData());
const w = createWorld(ctx, process.argv[2] ?? 'TABLE');
const sum: Record<string, Record<string, number>> = {};
const days = 365;
for (let d = 0; d < days; d++) {
  tickDay(ctx, w);
  for (const c of ctx.data.cities) for (const g of ctx.goods) {
    (sum[c.id] ??= {})[g.id] = (sum[c.id][g.id] ?? 0) + ctx.refPriceOf(w, c.id, g.id) / g.base / days;
  }
}
console.log('ville     ' + ctx.goods.map((g) => g.id.padStart(7)).join(''));
for (const c of ctx.data.cities) console.log(c.id.padEnd(10) + ctx.goods.map((g) => sum[c.id][g.id].toFixed(2).padStart(7)).join(''));
