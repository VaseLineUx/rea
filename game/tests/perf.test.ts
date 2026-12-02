import { describe, expect, it } from 'vitest';
import { baseData, type GameData } from '../core/data';
import { createWorld, SimContext, tickDay } from '../sim/world';

/** Monde synthétique de 40 villes × 24 marchandises, pour la cible de performance. */
function bigData(): GameData {
  const d = baseData();
  const goods = [];
  for (let i = 0; i < 24; i++) goods.push({ ...d.goods[i % d.goods.length], id: `g${i}` });
  const cities = [];
  for (let c = 0; c < 40; c++) {
    const src = d.cities[c % d.cities.length];
    const market: Record<string, { prod: number; cons: number }> = {};
    goods.forEach((g, i) => { market[g.id] = { ...src.market[d.goods[i % d.goods.length].id] }; });
    cities.push({ ...src, id: `c${c}`, market, recipes: [], fairs: [] });
  }
  return { ...d, goods, cities, routes: [] };
}

describe('performance', () => {
  it('40 villes × 24 marchandises × 365 jours en moins de 2 secondes', () => {
    const ctx = new SimContext(bigData());
    const w = createWorld(ctx, 'PERF', 0);
    const t0 = performance.now();
    for (let d = 0; d < 365; d++) tickDay(ctx, w);
    const ms = performance.now() - t0;
    console.log(`simulation 40×24×365 : ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(2000);
  });
});
