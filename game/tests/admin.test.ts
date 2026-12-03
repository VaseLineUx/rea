import { describe, expect, it } from 'vitest';
import { tickDay } from '../sim/world';
import { makeGame } from './helpers';

describe('mode admin', () => {
  it('chaque pouvoir fonctionne et marque la partie', () => {
    const g = makeGame('ADMIN');
    expect(g.state.admin).toBeUndefined();
    g.adminMoney(1000);
    expect(g.player.money).toBeGreaterThanOrEqual(1000);
    expect(g.state.admin!.used).toBe(true);
    const day = g.day; g.adminSkipDays(7); expect(g.day).toBe(day + 7);
    expect(g.adminTeleport('venise')).toBe(true);
    expect(g.player.location).toBe('venise');
    expect(g.adminVehicle('chariot')).toBe(true);
    const n = g.adminCargo('soie', 50);
    expect(n).toBe(50);
    expect(g.player.cargo.soie.cost).toBe(0);
    expect(g.adminCargo('pierres', 1_000_000)).toBeLessThan(1_000_000); // bornée par la place libre
    g.adminRevealAll();
    for (const c of g.data.cities) expect(g.knowledgeAge(c.id)).toBe(0);
  });

  it('voyages sans événements, arrivée immédiate', () => {
    const g = makeGame('ADMIN-EV');
    g.data.balance.travel.eventChanceBase = 1;
    g.player.money = 5000;
    g.adminSetNoEvents(true);
    expect(g.depart('londres', 'bruges-londres-mer')).toBe(true);
    let guard = 0;
    while (g.player.travel && guard++ < 100) expect(g.advanceTravelDay()).not.toBe('event');
    expect(g.player.location).toBe('londres');
    expect(g.depart('bruges', 'bruges-londres-mer')).toBe(true);
    expect(g.adminArriveNow()).toBe(true);
    expect(g.player.location).toBe('bruges');
  });

  it('une maison rivale ruinée fait faillite puis est remplacée', () => {
    const g = makeGame('ADMIN-RIV');
    const id = g.world.rivals[0].id;
    expect(g.adminRuinRival(id)).toBe(true);
    expect(g.world.rivals.find((r) => r.id === id)!.bankrupt).toBe(g.day);
    expect(g.world.activity.some((a) => a.rival === id && a.kind === 'bankrupt')).toBe(true);
    for (let d = 0; d <= g.data.balance.rivals.replaceAfterDays; d++) tickDay(g.ctx, g.world);
    expect(g.world.rivals.filter((r) => r.bankrupt === undefined).length).toBe(g.data.balance.rivals.count);
  });
});
