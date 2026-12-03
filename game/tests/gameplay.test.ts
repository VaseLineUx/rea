import { describe, expect, it } from 'vitest';
import { baseData, validateData } from '../core/data';
import { makeGame } from './helpers';

describe('données', () => {
  it('les données de base sont valides', () => {
    expect(validateData(baseData())).toEqual([]);
  });
});

describe('commerce', () => {
  it("pas d'argent infini : acheter-vendre en boucle ruine", () => {
    const g = makeGame('LOOP');
    const start = g.player.money;
    for (let i = 0; i < 50; i++) for (const good of g.ctx.goods) {
      const n = g.maxBuy(good.id);
      if (n > 0) { g.buy(good.id, n); g.sell(good.id, g.maxSell(good.id)); }
    }
    expect(g.player.money).toBeLessThan(start);
  });
  it("l'aperçu correspond exactement à la transaction", () => {
    const g = makeGame('QUOTE');
    const q = g.quoteBuy('sel', 7);
    const before = g.player.money;
    g.buy('sel', 7);
    expect(before - g.player.money).toBe(q.total);
    const s = g.quoteSell('sel', 7);
    const b2 = g.player.money;
    g.sell('sel', 7);
    expect(g.player.money - b2).toBe(s.total);
  });
  it('la capacité de la charrette est respectée', () => {
    const g = makeGame('CAP');
    g.player.money = 1e6;
    g.buy('ble', g.maxBuy('ble'));
    expect(g.cargoWeight()).toBeLessThanOrEqual(g.capacity());
    expect(g.maxBuy('sel')).toBe(0);
  });
});

describe('voyage', () => {
  it('un voyage complet arrive à destination et coûte ce qui était annoncé (sans incident)', () => {
    const g = makeGame('TRIP');
    g.data.balance.travel.eventChanceBase = 0; g.data.balance.travel.eventChancePerDanger = 0;
    const plan = g.planTrip('gand')!;
    const before = g.player.money;
    expect(g.depart('gand')).toBe(true);
    let n = 0;
    while (g.player.travel) { g.advanceTravelDay(); n++; }
    expect(n).toBe(plan.days);
    expect(g.player.location).toBe('gand');
    expect(before - g.player.money).toBe(plan.cost);
  });
  it('les événements se résolvent et respectent les conditions', () => {
    const g = makeGame('EVENTS');
    g.data.balance.travel.eventChanceBase = 1;
    let events = 0;
    for (let trip = 0; trip < 30; trip++) {
      const dest = g.routesFrom(g.player.location!).map((r) => (r.a === g.player.location ? r.b : r.a))[0];
      g.player.money = Math.max(g.player.money, 200);
      g.depart(dest);
      while (g.player.travel) {
        if (g.advanceTravelDay() === 'event') {
          events++;
          for (const v of g.choiceViews()) if (!v.available) expect(v.lockReason).toBeTruthy();
          const c = g.choiceViews().find((v) => v.available)!;
          expect(g.chooseEventOption(c.choice.id)).not.toBeNull();
        }
      }
    }
    expect(events).toBeGreaterThan(10);
    expect(g.player.money).toBeGreaterThanOrEqual(0);
  });
  it("les denrées périssables se gâtent pendant le voyage", () => {
    const g = makeGame('ROT');
    g.data.balance.travel.eventChanceBase = 0; g.data.balance.travel.eventChancePerDanger = 0;
    g.player.money = 1000;
    g.buy('hareng', 20);
    g.depart('anvers'); while (g.player.travel) g.advanceTravelDay();
    g.depart('gand'); while (g.player.travel) g.advanceTravelDay();
    g.depart('bruges'); while (g.player.travel) g.advanceTravelDay();
    expect(g.cargoQty('hareng')).toBeLessThan(26);
  });
  it('le conseiller propose des affaires rentables', () => {
    const g = makeGame('ADV');
    const deals = g.advisor();
    for (const d of deals) expect(d.profit).toBeGreaterThan(0);
  });
});

describe('événements sans blocage', () => {
  it("un événement tiré a toujours au moins un choix jouable (charrette vide, bourse vide)", () => {
    const g = makeGame('NOLOCK');
    g.data.balance.travel.eventChanceBase = 1;
    for (const k of Object.keys(g.player.cargo)) delete g.player.cargo[k];
    for (let trip = 0; trip < 60; trip++) {
      g.player.money = g.planTrip(g.neighbours(g.player.location!)[0])!.cost + 60; // de quoi partir, pas de quoi payer les imprévus
      const here = g.player.location!;
      const n = g.neighbours(here).filter((c) => g.planTrip(c)?.open);
      const dest = n[trip % 2 ? 0 : n.length - 1];
      g.player.money = g.planTrip(dest)!.cost + 5;
      expect(g.depart(dest)).toBe(true);
      g.player.money = 0;
      while (g.player.travel) {
        if (g.advanceTravelDay() === 'event') {
          const c = g.choiceViews().find((v) => v.available);
          expect(c, g.currentEvent()!.id).toBeTruthy();
          g.chooseEventOption(c!.choice.id);
        }
      }
    }
  });
});
