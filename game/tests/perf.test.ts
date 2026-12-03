import { describe, expect, it } from 'vitest';
import { baseData, type GameData } from '../core/data';
import { createWorld, SimContext, tickDay } from '../sim/world';

/** Le vrai monde (37 villes, 27 marchandises, routes, rivaux) complété à 40 villes. */
function bigData(): GameData {
  const d = baseData();
  const extra = ['paris', 'venise', 'lubeck'].map((id) => {
    const src = d.cities.find((c) => c.id === id)!;
    return { ...src, id: `${id}_bis`, lon: src.lon + 0.5, lat: src.lat + 0.3, fairs: [], origin: undefined, market: {} };
  });
  const routes = extra.map((c, i) => ({ ...d.routes[i], id: `bis-${i}`, a: c.id.replace('_bis', ''), b: c.id, type: 'land' as const, km: 60, path: [] }));
  return { ...d, cities: [...d.cities, ...extra], routes: [...d.routes, ...routes] };
}

describe('performance', () => {
  it('40 villes × 27 marchandises × 365 jours (avec les rivaux) en moins de 2 secondes', () => {
    const ctx = new SimContext(bigData());
    expect(ctx.data.cities.length).toBe(40);
    const w = createWorld(ctx, 'PERF', 0);
    const t0 = performance.now();
    for (let d = 0; d < 365; d++) tickDay(ctx, w);
    const ms = performance.now() - t0;
    console.log(`simulation 40×27×365 : ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(2000);
  });
});
