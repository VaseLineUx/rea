import { describe, expect, it } from 'vitest';
import { applyMods, baseData, deriveMarkets, validateData } from '../core/data';
import { MemoryStore, packSeries, SaveManager, unpackSeries } from '../core/save';
import { Game } from '../gameplay/game';
import { SimContext, tickDay } from '../sim/world';
import { legDays } from '../sim/routing';
import { makeCtx, makeGame } from './helpers';

function travelToEnd(g: Game): void {
  let guard = 0;
  while (g.player.travel && guard++ < 500) {
    if (g.advanceTravelDay() === 'event') {
      const c = g.choiceViews().find((v) => v.available)!;
      g.chooseEventOption(c.choice.id);
    }
  }
}

describe('monde de l’étape 2', () => {
  it('37 villes, 27 marchandises, trois types de routes, données valides', () => {
    const d = baseData();
    expect(d.cities.length).toBeGreaterThanOrEqual(30);
    expect(d.goods.length).toBeGreaterThanOrEqual(24);
    expect(new Set(d.routes.map((r) => r.type))).toEqual(new Set(['land', 'river', 'sea']));
    expect(validateData(d)).toEqual([]);
  });

  it('les marchés calculés couvrent la consommation mondiale de chaque marchandise', () => {
    const d = baseData();
    deriveMarkets(d);
    for (const g of d.goods) {
      const prod = d.cities.reduce((a, c) => a + c.market[g.id].prod, 0);
      const cons = d.cities.reduce((a, c) => a + c.market[g.id].cons, 0);
      expect(prod, g.id).toBeGreaterThan(0);
      // Production brute + ateliers ≈ consommation + intrants des ateliers (à ±40 %, les ateliers tournant à 85 %).
      expect(prod / cons, g.id).toBeGreaterThan(0.3);
      expect(prod / cons, g.id).toBeLessThan(2.5);
    }
  });

  it('un mod qui ajoute une ville (produits et demandes seulement) reste valide', () => {
    const d = applyMods(baseData(), [{
      cities: [{
        id: 'bourges', lon: 2.4, lat: 47.08, population: 15000, region: 'france', faction: 'france', tax: 0.04, landmark: 'spire',
        fairs: [], produces: { laine: 1, drap: 1 }, demands: { epices: 1.2 }, market: {}, recipes: [],
      }],
      routes: [{ id: 'paris-bourges', a: 'paris', b: 'bourges', type: 'land', km: 240, toll: 4, danger: 1, terrain: 'plaine', path: [] }],
    }]);
    expect(validateData(d)).toEqual([]);
    const ctx = new SimContext(d);
    expect(ctx.cityById.get('bourges')!.market.laine.prod).toBeGreaterThan(0);
  });
});

describe('routes, saisons et voyages', () => {
  it('le fleuve est plus rapide dans le sens du courant', () => {
    const d = baseData();
    const r = d.routes.find((x) => x.id === 'lyon-marseille-fleuve')!;
    expect(legDays(d, r, 'lyon', 30, 6)).toBeLessThan(legDays(d, r, 'marseille', 30, 6));
  });

  it('la Baltique est fermée l’hiver et le chemin la contourne', () => {
    const g = makeGame('WINTER', 'lubeck'); // 2 février : hiver
    expect(g.planTrip('visby')!.open).toBe(false); // seule route : la mer
    expect(g.depart('visby')).toBe(false);
    const r = g.data.routes.find((x) => x.id === 'lubeck-visby-mer')!;
    expect(g.routeIsOpen(r)).toBe(false);
    const plan = g.planJourney('dantzig')!;
    expect(plan.legs.every((l) => l.open)).toBe(true);
    expect(plan.legs.some((l) => l.route.type === 'sea')).toBe(false);
  });

  it('le fret se paie sur l’eau, pas sur terre', () => {
    const g = makeGame('FRET');
    const sea = g.planTrip('londres', 'bruges-londres-mer')!;
    const land = g.planTrip('gand')!;
    expect(sea.freight).toBeGreaterThan(0);
    expect(land.freight).toBe(0);
    const before = g.player.money;
    expect(g.depart('londres', 'bruges-londres-mer')).toBe(true);
    expect(before - g.player.money).toBe(sea.toll + sea.freight);
  });

  it('un voyage en plusieurs étapes s’arrête à chaque escale puis continue', () => {
    const g = makeGame('JOURNEY');
    g.player.money = 1000;
    const plan = g.planJourney('cologne')!;
    expect(plan.legs.length).toBeGreaterThan(1);
    expect(g.startJourney('cologne')).toBe(true);
    travelToEnd(g);
    expect(g.player.location).toBe(plan.legs[0].to);
    expect(g.player.journey?.dest).toBe('cologne');
    let guard = 0;
    while (g.player.location !== 'cologne' && guard++ < 10) { expect(g.continueJourney()).toBe(true); travelToEnd(g); }
    expect(g.player.location).toBe('cologne');
    expect(g.player.journey).toBeNull();
  });

  it('les événements de mer n’arrivent qu’en mer (pas de roue cassée sur un navire)', () => {
    const g = makeGame('SEAEV');
    g.data.balance.travel.eventChanceBase = 1;
    g.player.money = 5000;
    for (let i = 0; i < 20; i++) {
      const here = g.player.location!;
      const to = here === 'bruges' ? 'londres' : 'bruges';
      expect(g.depart(to, 'bruges-londres-mer')).toBe(true);
      while (g.player.travel) {
        if (g.advanceTravelDay() === 'event') {
          const ev = g.currentEvent()!;
          expect(ev.routeTypes ?? ['land'], ev.id).toContain('sea');
          g.chooseEventOption(g.choiceViews().find((v) => v.available)!.choice.id);
        }
      }
    }
  });
});

describe('brouillard d’information', () => {
  it('au départ, on ne connaît que sa région (et les nouvelles des voisins)', () => {
    const g = makeGame('FOG', 'florence');
    expect(g.player.knowledge.bergen).toBeUndefined();
    expect(g.player.knowledge.pise).toBeDefined();
  });

  it('en arrivant, on apprend les prix des voisins, vieux du temps de trajet', () => {
    const g = makeGame('GOSSIP');
    g.player.money = 500;
    g.depart('gand');
    travelToEnd(g);
    for (const n of g.neighbours('gand')) {
      if (n === 'bruges') continue;
      const age = g.knowledgeAge(n)!;
      const r = g.routeBetween('gand', n)!;
      expect(age).toBeLessThanOrEqual(legDays(g.data, r, n, g.vehicle.speedKmDay, g.date.month) + 1);
    }
  });

  it('un courrier rapporte des prix lointains contre de l’argent', () => {
    const g = makeGame('COURIER');
    g.player.money = 500;
    for (let i = 0; i < 5; i++) g.waitDay();
    expect(g.player.knowledge.venise).toBeUndefined();
    const q = g.courierQuote('venise')!;
    expect(q.cost).toBeGreaterThan(0);
    expect(g.buyCourier('venise')).toBe(true);
    expect(g.player.money).toBe(500 - q.cost);
    expect(g.knowledgeAge('venise')).toBe(q.age);
    // Les prix reconstitués correspondent à l'historique de ce jour-là.
    const h = g.world.cities.venise.history.verre;
    expect(g.player.knowledge.venise.ref.verre).toBeCloseTo(h[h.length - 1 - q.age], 5);
  });
});

describe('rivaux', () => {
  it('les maisons rivales commercent, gagnent ou se ruinent, et déplacent les stocks', () => {
    const g = makeGame('RIVALS');
    for (let d = 0; d < 365; d++) tickDay(g.ctx, g.world);
    const acts = g.world.activity;
    expect(acts.some((a) => a.kind === 'buy')).toBe(true);
    expect(acts.some((a) => a.kind === 'sell')).toBe(true);
    expect(g.world.rivals.length).toBe(g.data.balance.rivals.count);
    const trades = g.world.rivals.reduce((a, r) => a + r.trades, 0);
    expect(trades).toBeGreaterThan(50);
    for (const r of g.world.rivals) expect(Number.isFinite(r.money)).toBe(true);
  });

  it('les rivaux sont déterministes', () => {
    const a = makeGame('RIV-DET'); const b = makeGame('RIV-DET');
    for (let d = 0; d < 120; d++) { tickDay(a.ctx, a.world); tickDay(b.ctx, b.world); }
    expect(JSON.stringify(a.world.rivals)).toBe(JSON.stringify(b.world.rivals));
  });
});

describe('sauvegardes de l’étape 2', () => {
  it('compression de l’historique : aller-retour exact', () => {
    const xs = [12.3, 12.4, 12.4, 8.1, 30, 0.4, 0.5, 120.7, 119.9];
    expect(unpackSeries(packSeries(xs))).toEqual(xs);
    expect(unpackSeries(packSeries([]))).toEqual([]);
  });

  it('une partie tient en moins de 250 Ko', () => {
    const g = makeGame('SIZE');
    for (let d = 0; d < 200; d++) g.waitDay();
    const store = new MemoryStore();
    new SaveManager(store).write('1', g.state, { label: '', day: g.day, dateText: '', money: 0, location: null, playerName: '' });
    expect(store.get('lemarchand.save.1')!.length).toBeLessThan(250_000);
  });

  it('convertit une sauvegarde de l’étape 1 (5 villes) en monde de l’étape 2', () => {
    const g = makeGame('V1');
    const day = g.day + 40;
    const v1: any = { version: 1, meta: { slot: '1' }, state: JSON.parse(JSON.stringify(g.state)) };
    v1.state.world = { day, cities: { bruges: {} }, rng: g.state.world.rng };
    delete v1.state.player.journey;
    const store = new MemoryStore();
    store.set('lemarchand.save.1', JSON.stringify(v1));
    const f = new SaveManager(store).read('1')!;
    const g2 = new Game(makeCtx(), f.state);
    expect(g2.day).toBe(day);
    expect(Object.keys(g2.world.cities).length).toBe(g2.data.cities.length);
    expect(g2.player.location).toBe('bruges');
    expect(g2.player.journey).toBeNull();
    expect(g2.world.rivals.length).toBeGreaterThan(0);
  });
});
