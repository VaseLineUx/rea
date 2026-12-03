import { describe, expect, it } from 'vitest';
import { quoteBuy, quoteSell, refPrice, maxBuyable } from '../sim/economy';
import { tickDay } from '../sim/world';
import { makeCtx, makeGame } from './helpers';

const P = { elasticity: 0.9, priceFloor: 0.35, priceCeiling: 3, spread: 0.08 };

describe('formules de prix', () => {
  it('le prix reste dans [plancher, plafond] et jamais négatif', () => {
    for (const s of [-50, 0, 0.001, 1, 10, 100, 1e6]) {
      const p = refPrice(10, s, 100, P);
      expect(p).toBeGreaterThanOrEqual(10 * P.priceFloor - 1e-9);
      expect(p).toBeLessThanOrEqual(10 * P.priceCeiling + 1e-9);
    }
  });
  it('la courbe est douce et décroissante avec le stock', () => {
    let prev = Infinity;
    for (let s = 1; s < 400; s++) {
      const p = refPrice(10, s, 100, P);
      expect(p).toBeLessThanOrEqual(prev + 1e-9);
      if (prev !== Infinity) expect(prev - p).toBeLessThan(10 * 0.1); // pas de saut brutal
      prev = p;
    }
  });
  it('acheter puis revendre au même endroit fait toujours perdre', () => {
    for (const stock of [5, 50, 100, 300]) for (const qty of [1, 5, 20, 60]) {
      if (qty > stock) continue;
      const b = quoteBuy(42, stock, 100, qty, P);
      const s = quoteSell(42, stock - qty, 100, 0, qty, P);
      expect(s.total).toBeLessThan(b.total);
    }
  });
  it('maxBuyable respecte argent, place et stock', () => {
    const n = maxBuyable(10, 50, 100, 120, 30, P);
    expect(quoteBuy(10, 50, 100, n, P).total).toBeLessThanOrEqual(120);
    expect(n).toBeLessThanOrEqual(30);
    expect(maxBuyable(10, 3.7, 100, 1e9, 1e9, P)).toBe(3);
  });
});

describe('simulation du monde', () => {
  it('aucun stock ni prix négatif sur 5 ans', () => {
    const g = makeGame('LONG');
    for (let d = 0; d < 365 * 5; d++) tickDay(g.ctx, g.world);
    for (const c of g.data.cities) for (const good of g.ctx.goods) {
      expect(g.world.cities[c.id].stock[good.id]).toBeGreaterThanOrEqual(0);
      const p = g.ctx.refPriceOf(g.world, c.id, good.id);
      expect(Number.isFinite(p) && p > 0).toBe(true);
    }
  });
  it('les prix ne restent pas collés au plafond ou au plancher', () => {
    const g = makeGame('EQ');
    // Avec 37 villes, quelques produits lointains (épices à Novgorod) touchent le plafond : c'est voulu,
    // mais ils doivent rester l'exception pour que les prix gardent un sens.
    let ceil = 0, floor = 0, n = 0;
    for (let d = 0; d < 365; d++) {
      tickDay(g.ctx, g.world);
      if (d % 30) continue;
      for (const c of g.data.cities) for (const good of g.ctx.goods) {
        const r = g.ctx.refPriceOf(g.world, c.id, good.id) / good.base;
        n++; if (r >= g.ctx.priceParams.priceCeiling - 0.05) ceil++; if (r <= 0.36) floor++;
      }
    }
    expect(ceil / n).toBeLessThan(0.08);
    expect(floor / n).toBeLessThan(0.03);
  });
  it('le carême fait monter le hareng', () => {
    const g = makeGame('LENT');
    // 2 février 1350 → carême du 10 février au 27 mars : on avance jusqu'au 20 mars.
    const before = g.ctx.refPriceOf(g.world, 'paris', 'hareng');
    for (let d = 0; d < 46; d++) tickDay(g.ctx, g.world);
    expect(g.ctx.refPriceOf(g.world, 'paris', 'hareng')).toBeGreaterThan(before * 1.2);
  });
  it('une pénurie de laine à Gand fait monter le drap des semaines plus tard', () => {
    const ctx = makeCtx();
    const a = makeGame('CHAIN'); const b = makeGame('CHAIN');
    // Embargo sur la laine anglaise (comme en 1336) : plus de laine en Flandre ni à Londres.
    for (const id of ['gand', 'bruges', 'anvers', 'londres']) {
      b.world.cities[id].stock.laine = 0;
      b.ctx.data.cities.find((c) => c.id === id)!.market.laine.prod = 0;
    }
    for (let d = 0; d < 7; d++) { tickDay(a.ctx, a.world); tickDay(b.ctx, b.world); }
    const early = b.ctx.refPriceOf(b.world, 'gand', 'drap') / a.ctx.refPriceOf(a.world, 'gand', 'drap');
    for (let d = 0; d < 21; d++) { tickDay(a.ctx, a.world); tickDay(b.ctx, b.world); }
    const late = b.ctx.refPriceOf(b.world, 'gand', 'drap') / a.ctx.refPriceOf(a.world, 'gand', 'drap');
    expect(late).toBeGreaterThan(early);
    expect(late).toBeGreaterThan(1.15);
    expect(ctx).toBeTruthy();
  });
});
