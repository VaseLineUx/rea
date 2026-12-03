/**
 * La partie : relie le monde simulé, le joueur, le voyage et les événements.
 * Aucune dépendance à l'affichage. L'interface écoute `bus` et appelle les actions.
 */
import { EventBus } from '../core/eventbus';
import { Rng } from '../core/rng';
import { daysUntilLent, isLent, type GameDate } from '../core/calendar';
import type { EventChoice, EventEffects, GameData, RouteDef, TravelEventDef, VehicleDef } from '../core/data';
import { createWorld, fairActive, SimContext, tickDay, type WorldState } from '../sim/world';
import { logActivity, type RivalActivity } from '../sim/rivals';
import { legCost, legDays, otherEnd, routeDanger, routeOpen, shortestPath, type Path } from '../sim/routing';
import { buyUnitPrice, maxBuyable, quoteBuy, quoteSell, sellUnitPrice, type Quote } from '../sim/economy';
import type {
  CargoLot, Difficulty, EffectSummary, GameState, JournalEntry, JournalKind, KnownMarket, PlayerState, TravelState,
} from './state';

export interface GameEvents extends Record<string, unknown> {
  trade: { kind: 'buy' | 'sell'; good: string; qty: number; total: number; profit?: number };
  depart: { from: string; to: string; days: number };
  day: { day: number };
  travelEvent: { eventId: string };
  eventResolved: { eventId: string; outcomeId: string; summary: EffectSummary };
  arrive: { city: string };
  milestone: { id: string };
  vehicle: { id: string };
  change: Record<string, never>;
  journal: JournalEntry;
}

export interface NewGameOptions {
  name: string;
  origin: string;
  seed: string;
  difficulty: Difficulty;
}

export interface MarketRow {
  good: string;
  stock: number;
  ideal: number;
  ratio: number;
  ref: number;
  buy: number;
  sell: number;
  /** Variation du prix de référence sur 7 jours (en écus). */
  trend: number;
  cargo: number;
  avgCost: number;
  best: { city: string; sell: number; age: number } | null;
  /** Gain estimé par unité vers la meilleure vente connue (avant frais de route). */
  estUnitProfit: number | null;
}

export interface PriceReason { key: string; params?: Record<string, string | number>; dir: 1 | -1 | 0 }

export interface TripPlan {
  route: RouteDef;
  from: string;
  to: string;
  days: number;
  upkeep: number;
  toll: number;
  freight: number;
  cost: number;
  open: boolean;
  danger: number;
  affordable: boolean;
  /** Probabilité d'au moins un incident sur le trajet. */
  incidentChance: number;
  spoil: Record<string, number>;
}

/** Un voyage en plusieurs étapes vers une ville lointaine. */
export interface JourneyPlan {
  dest: string;
  legs: TripPlan[];
  days: number;
  cost: number;
  incidentChance: number;
  spoil: Record<string, number>;
  /** On peut payer la première étape (les suivantes se paient en route). */
  affordable: boolean;
  /** On peut payer tout le voyage avec l'argent actuel. */
  affordableAll: boolean;
}

export interface Deal {
  good: string;
  from: string;
  to: string;
  qty: number;
  buyTotal: number;
  sellTotal: number;
  costs: number;
  profit: number;
  margin: number;
  days: number;
  age: number;
}

export interface ChoiceView {
  choice: EventChoice;
  available: boolean;
  lockReason?: { key: string; params?: Record<string, string | number> };
}

const JOURNAL_MAX = 400;

export class Game {
  readonly bus = new EventBus<GameEvents>();
  readonly ctx: SimContext;
  state: GameState;
  private rng: Rng;

  constructor(ctx: SimContext, state: GameState) {
    this.ctx = ctx;
    this.state = state;
    this.rng = new Rng(state.rng);
    Game.repair(ctx, state);
  }

  /** Remet une partie chargée en état de marche (monde converti, villes ou routes retirées par un mod). */
  static repair(ctx: SimContext, state: GameState): void {
    if (state.rebuildWorldAtDay !== undefined || !state.world) {
      const target = state.rebuildWorldAtDay ?? 0;
      const world = createWorld(ctx, state.seed, 60);
      while (world.day < target) tickDay(ctx, world);
      state.world = world;
      delete state.rebuildWorldAtDay;
    }
    const w = state.world;
    w.rivals ??= [];
    w.activity ??= [];
    const p = state.player;
    p.journey ??= null;
    for (const c of Object.keys(p.knowledge)) if (!ctx.cityById.has(c)) delete p.knowledge[c];
    if (p.location && !ctx.cityById.has(p.location)) p.location = p.origin;
    if (p.travel && !ctx.data.routes.some((r) => r.id === p.travel!.routeId)) {
      p.location = ctx.cityById.has(p.travel.from) ? p.travel.from : p.origin;
      p.travel = null;
    }
  }

  // ------------------------------------------------------------------ création

  static newGame(ctx: SimContext, opts: NewGameOptions): Game {
    const b = ctx.data.balance;
    const rng = new Rng(`player:${opts.seed}`);
    const world = createWorld(ctx, opts.seed, 60);
    const origin = ctx.cityById.get(opts.origin)!;
    // Connaissances initiales : des relevés anciens des villes de sa région (ce qu'on a entendu dire).
    const knowledge: Record<string, KnownMarket> = {};
    for (const c of ctx.data.cities) {
      if (c.id === opts.origin) continue;
      if (b.knowledge.homeRegionOnly && c.region !== origin.region) continue;
      knowledge[c.id] = snapshotFromHistory(ctx, world, c.id, rng.int(b.knowledge.initialAgeMin, b.knowledge.initialAgeMax));
    }
    const startVehicle = ctx.data.vehicles.find((v) => v.price === 0)!;
    const cargo: Record<string, CargoLot> = {};
    for (const [g, q] of Object.entries(origin.origin?.startCargo ?? {})) {
      cargo[g] = { qty: q, cost: Math.round(q * ctx.refPriceOf(world, origin.id, g)), rot: 0 };
    }
    const player: PlayerState = {
      name: opts.name,
      origin: opts.origin,
      money: b.startMoney[opts.difficulty],
      vehicle: startVehicle.id,
      cargo,
      location: opts.origin,
      travel: null,
      journey: null,
      knowledge,
      visited: [opts.origin],
      milestones: [],
      stats: { totalProfit: 0, bestSale: 0, trips: 0, daysTraveled: 0, goodsTraded: {} },
    };
    const state: GameState = {
      seed: opts.seed,
      difficulty: opts.difficulty,
      advisorEnabled: opts.difficulty !== 'usurier',
      world,
      player,
      rng: rng.getState(),
      journal: [],
      flags: {},
    };
    const game = new Game(ctx, state);
    game.refreshKnowledge();
    game.hearGossip(opts.origin);
    game.log('systeme', 'journal.start', { name: opts.name, city: `city.${opts.origin}` });
    return game;
  }

  // ------------------------------------------------------------------ accès

  get data(): GameData { return this.ctx.data; }
  get world(): WorldState { return this.state.world; }
  get player(): PlayerState { return this.state.player; }
  get day(): number { return this.state.world.day; }
  get date(): GameDate { return this.ctx.dateOf(this.day); }
  get vehicle(): VehicleDef { return this.data.vehicles.find((v) => v.id === this.player.vehicle)!; }

  cargoWeight(): number {
    let w = 0;
    for (const [g, lot] of Object.entries(this.player.cargo)) w += lot.qty * this.ctx.goodById.get(g)!.weight;
    return w;
  }
  capacity(): number { return this.vehicle.capacity; }
  freeSpace(): number { return Math.max(0, this.capacity() - this.cargoWeight()); }
  cargoQty(good: string): number { return this.player.cargo[good]?.qty ?? 0; }
  hasCargo(): boolean { return Object.values(this.player.cargo).some((l) => l.qty > 0); }

  /** Fortune nette : argent + cargaison au prix local (ou de base) + revente du véhicule. */
  netWorth(): number {
    let v = this.player.money;
    const loc = this.player.location;
    for (const [g, lot] of Object.entries(this.player.cargo)) {
      const price = loc ? this.ctx.refPriceOf(this.world, loc, g) : this.ctx.goodById.get(g)!.base;
      v += lot.qty * price;
    }
    v += this.vehicle.price * this.data.balance.vehicleResale;
    return Math.round(v);
  }

  // ------------------------------------------------------------------ marché

  private marketArgs(city: string, good: string) {
    const g = this.ctx.goodById.get(good)!;
    return { base: g.base, stock: this.world.cities[city].stock[good], ideal: this.ctx.idealOf(city, good) };
  }

  quoteBuy(good: string, qty: number, city = this.player.location!): Quote {
    const a = this.marketArgs(city, good);
    return quoteBuy(a.base, a.stock, a.ideal, qty, this.ctx.priceParams);
  }

  quoteSell(good: string, qty: number, city = this.player.location!): Quote {
    const a = this.marketArgs(city, good);
    return quoteSell(a.base, a.stock, a.ideal, this.ctx.cityById.get(city)!.tax, qty, this.ctx.priceParams);
  }

  maxBuy(good: string, budget = this.player.money): number {
    const city = this.player.location;
    if (!city) return 0;
    const a = this.marketArgs(city, good);
    const w = this.ctx.goodById.get(good)!.weight;
    return maxBuyable(a.base, a.stock, a.ideal, Math.max(0, budget), this.freeSpace() / w + 1e-9, this.ctx.priceParams);
  }

  /** Prix du voyage le moins cher au départ d'ici (pour avertir avant de tout dépenser). */
  cheapestTripCost(): number {
    const loc = this.player.location;
    if (!loc) return 0;
    let best = Infinity;
    for (const r of this.routesFrom(loc)) {
      const p = this.planLeg(r.id);
      if (p && p.open) best = Math.min(best, p.cost);
    }
    return Number.isFinite(best) ? best : 0;
  }

  maxSell(good: string): number { return this.player.location ? Math.floor(this.cargoQty(good)) : 0; }

  buy(good: string, qty: number): Quote | null {
    const city = this.player.location;
    qty = Math.floor(qty);
    if (!city || qty <= 0 || qty > this.maxBuy(good)) return null;
    const q = this.quoteBuy(good, qty);
    if (q.total > this.player.money) return null;
    this.player.money -= q.total;
    this.world.cities[city].stock[good] -= qty;
    const lot = (this.player.cargo[good] ??= { qty: 0, cost: 0, rot: 0 });
    lot.qty += qty; lot.cost += q.total;
    this.player.stats.goodsTraded[good] = (this.player.stats.goodsTraded[good] ?? 0) + qty;
    this.refreshKnowledge();
    this.log('commerce', 'journal.buy', { qty, good: `good.${good}`, total: q.total, city: `city.${city}` });
    this.bus.emit('trade', { kind: 'buy', good, qty, total: q.total });
    this.afterAction();
    return q;
  }

  sell(good: string, qty: number): (Quote & { profit: number }) | null {
    const city = this.player.location;
    qty = Math.floor(qty);
    const lot = this.player.cargo[good];
    if (!city || !lot || qty <= 0 || qty > lot.qty) return null;
    const q = this.quoteSell(good, qty);
    const costPart = (lot.cost / lot.qty) * qty;
    const profit = Math.round(q.total - costPart);
    this.player.money += q.total;
    this.world.cities[city].stock[good] += qty;
    lot.cost -= costPart; lot.qty -= qty;
    if (lot.qty <= 0) delete this.player.cargo[good];
    this.player.stats.totalProfit += profit;
    this.player.stats.bestSale = Math.max(this.player.stats.bestSale, profit);
    this.player.stats.goodsTraded[good] = (this.player.stats.goodsTraded[good] ?? 0) + qty;
    this.refreshKnowledge();
    this.log('commerce', 'journal.sell', { qty, good: `good.${good}`, total: q.total, profit, city: `city.${city}` });
    this.bus.emit('trade', { kind: 'sell', good, qty, total: q.total, profit });
    this.checkMilestones(profit);
    this.afterAction();
    return { ...q, profit };
  }

  marketRows(city = this.player.location!): MarketRow[] {
    const st = this.world.cities[city];
    return this.ctx.goods.map((g) => {
      const a = this.marketArgs(city, g.id);
      const ref = this.ctx.refPriceOf(this.world, city, g.id);
      const hist = st.history[g.id];
      const weekAgo = hist.length > 7 ? hist[hist.length - 8] : hist[0] ?? ref;
      const lot = this.player.cargo[g.id];
      const buy = buyUnitPrice(a.base, a.stock, a.ideal, this.ctx.priceParams);
      const best = this.bestKnownSell(g.id, city);
      return {
        good: g.id,
        stock: a.stock,
        ideal: a.ideal,
        ratio: a.stock / a.ideal,
        ref,
        buy,
        sell: sellUnitPrice(a.base, a.stock, a.ideal, this.ctx.cityById.get(city)!.tax, this.ctx.priceParams),
        trend: ref - weekAgo,
        cargo: lot?.qty ?? 0,
        avgCost: lot && lot.qty > 0 ? lot.cost / lot.qty : 0,
        best,
        estUnitProfit: best ? best.sell - buy : null,
      };
    });
  }

  /** Meilleur prix de vente connu ailleurs (selon les connaissances du joueur). */
  bestKnownSell(good: string, except: string | null): { city: string; sell: number; age: number } | null {
    let best: { city: string; sell: number; age: number } | null = null;
    for (const [city, k] of Object.entries(this.player.knowledge)) {
      if (city === except) continue;
      const s = k.sell[good];
      if (s !== undefined && (!best || s > best.sell)) best = { city, sell: s, age: this.day - k.day };
    }
    return best;
  }

  /** Pourquoi ce prix ? Des raisons lisibles pour l'infobulle (pilier 1). */
  explainPrice(city: string, good: string): PriceReason[] {
    const reasons: PriceReason[] = [];
    const ratio = this.world.cities[city].stock[good] / this.ctx.idealOf(city, good);
    const pct = Math.round(ratio * 100);
    if (ratio < 0.5) reasons.push({ key: 'why.stock_very_low', params: { pct }, dir: 1 });
    else if (ratio < 0.85) reasons.push({ key: 'why.stock_low', params: { pct }, dir: 1 });
    else if (ratio > 1.8) reasons.push({ key: 'why.stock_very_high', params: { pct }, dir: -1 });
    else if (ratio > 1.2) reasons.push({ key: 'why.stock_high', params: { pct }, dir: -1 });
    else reasons.push({ key: 'why.stock_normal', params: { pct }, dir: 0 });
    const d = this.ctx.demandFactors(city, good, this.date);
    if (d.lent > 1) reasons.push({ key: 'why.lent', params: { x: fmtX(d.lent) }, dir: 1 });
    if (d.fair > 1) reasons.push({ key: 'why.fair', params: { fair: `fair.${d.fairId}`, x: fmtX(d.fair) }, dir: 1 });
    const s = this.ctx.seasonFactor(good, this.date);
    if (s >= 1.2) reasons.push({ key: 'why.season_high', params: { x: fmtX(s) }, dir: -1 });
    else if (s <= 0.8) reasons.push({ key: 'why.season_low', params: { x: fmtX(s) }, dir: 1 });
    const sh = this.world.cities[city].shock[good];
    if (sh > 0.15) reasons.push({ key: 'why.shock_up', dir: -1 });
    else if (sh < -0.15) reasons.push({ key: 'why.shock_down', dir: 1 });
    // Chaînes de production : un atelier qui manque de matière première.
    const cdef = this.ctx.cityById.get(city)!;
    for (const cr of cdef.recipes) {
      const r = this.data.recipes.find((x) => x.id === cr.id)!;
      if (!r.outputs[good]) continue;
      for (const inp of Object.keys(r.inputs)) {
        const lvl = this.world.cities[city].stock[inp] / this.ctx.idealOf(city, inp);
        if (lvl < 0.7) reasons.push({ key: 'why.input_short', params: { recipe: `recipe.${r.id}`, input: `good.${inp}` }, dir: 1 });
      }
    }
    const tax = this.ctx.cityById.get(city)!.tax;
    reasons.push({ key: 'why.tax', params: { pct: Math.round(tax * 100) }, dir: 0 });
    return reasons;
  }

  // ------------------------------------------------------------------ connaissances

  refreshKnowledge(): void {
    const loc = this.player.location;
    if (loc) this.player.knowledge[loc] = snapshotMarket(this.ctx, this.world, loc);
  }

  /**
   * Nouvelles du port ou du marché : en arrivant quelque part, on apprend les prix des villes voisines,
   * tels qu'ils étaient quand les voyageurs en sont partis (âge = durée du trajet).
   */
  hearGossip(city: string): string[] {
    const learned: string[] = [];
    const month = this.date.month;
    for (const r of this.routesFrom(city)) {
      const other = otherEnd(r, city);
      if (other === this.player.location && this.player.location !== city) continue;
      const age = legDays(this.data, r, other, this.vehicle.speedKmDay, month);
      const known = this.player.knowledge[other];
      if (known && this.day - known.day <= age) continue;
      this.player.knowledge[other] = snapshotFromHistory(this.ctx, this.world, other, age);
      learned.push(other);
    }
    return learned;
  }

  /** Prix d'un courrier (ou d'un pigeon) pour avoir des nouvelles d'une ville. */
  courierQuote(city: string): { cost: number; age: number } | null {
    const from = this.player.location;
    if (!from || city === from) return null;
    const p = this.pathDays(city, from);
    if (!p) return null;
    const k = this.data.balance.knowledge;
    // Les nouvelles voyagent à cheval : moitié moins vite que l'eau, mais sans charge.
    const age = Math.max(1, Math.round(p.days * 0.6));
    return { cost: Math.round(k.courierBase + k.courierPerDay * p.days), age };
  }

  buyCourier(city: string): boolean {
    const q = this.courierQuote(city);
    if (!q || q.cost > this.player.money) return false;
    const known = this.player.knowledge[city];
    if (known && this.day - known.day <= q.age) return false;
    this.player.money -= q.cost;
    this.player.knowledge[city] = snapshotFromHistory(this.ctx, this.world, city, q.age);
    this.log('commerce', 'journal.courier', { city: `city.${city}`, n: q.cost, age: q.age });
    this.afterAction();
    return true;
  }

  knowledgeAge(city: string): number | null {
    const k = this.player.knowledge[city];
    return k ? this.day - k.day : null;
  }

  // ------------------------------------------------------------------ voyage

  routesFrom(city: string): RouteDef[] { return this.ctx.routesOf(city); }

  route(id: string): RouteDef | undefined { return this.data.routes.find((r) => r.id === id); }

  /** Route la plus rapide (ouverte si possible) entre deux villes voisines. */
  routeBetween(a: string, b: string): RouteDef | undefined {
    const rs = this.routesFrom(a).filter((r) => otherEnd(r, a) === b);
    const month = this.date.month;
    rs.sort((x, y) => Number(routeOpen(this.data, y, month)) - Number(routeOpen(this.data, x, month))
      || legDays(this.data, x, a, this.vehicle.speedKmDay, month) - legDays(this.data, y, a, this.vehicle.speedKmDay, month));
    return rs[0];
  }

  /** Villes voisines (une étape). */
  neighbours(city: string): string[] {
    return [...new Set(this.routesFrom(city).map((r) => otherEnd(r, city)))];
  }

  travelDays(route: RouteDef, from = this.player.location ?? route.a, startDay = this.day): number {
    return legDays(this.data, route, from, this.vehicle.speedKmDay, this.ctx.dateOf(startDay).month);
  }

  routeIsOpen(route: RouteDef, day = this.day): boolean { return routeOpen(this.data, route, this.ctx.dateOf(day).month); }

  dangerOf(route: RouteDef, day = this.day): number { return routeDanger(this.data, route, this.ctx.dateOf(day).month); }

  dailyIncidentChance(route: RouteDef, day = this.day): number {
    const t = this.data.balance.travel;
    return Math.min(0.9, t.eventChanceBase + t.eventChancePerDanger * this.dangerOf(route, day));
  }

  private spoilFor(days: number): Record<string, number> {
    const spoil: Record<string, number> = {};
    for (const [g, lot] of Object.entries(this.player.cargo)) {
      const sp = this.ctx.goodById.get(g)!.spoilPerDay;
      if (sp > 0 && lot.qty > 0) {
        const n = Math.floor(lot.rot + lot.qty * (1 - Math.pow(1 - sp, days)));
        if (n > 0) spoil[g] = n;
      }
    }
    return spoil;
  }

  /** Une étape précise (par identifiant de route) depuis une ville. */
  planLeg(routeId: string, from = this.player.location ?? '', startDay = this.day): TripPlan | null {
    const route = this.route(routeId);
    if (!route || (route.a !== from && route.b !== from)) return null;
    const days = this.travelDays(route, from, startDay);
    const c = legCost(this.data, route, days, this.vehicle.upkeepPerDay, this.cargoWeight());
    const p = this.dailyIncidentChance(route, startDay);
    const maxEv = this.data.balance.travel.maxEventsPerTrip;
    return {
      route, from, to: otherEnd(route, from), days, upkeep: c.upkeep, toll: c.toll, freight: c.freight, cost: c.total,
      open: this.routeIsOpen(route, startDay), danger: this.dangerOf(route, startDay),
      affordable: this.player.money >= c.total,
      incidentChance: maxEv > 0 ? 1 - Math.pow(1 - p, days) : 0,
      spoil: this.spoilFor(days),
    };
  }

  /** Étape vers une ville voisine (route la plus rapide, ou celle demandée). */
  planTrip(to: string, routeId?: string): TripPlan | null {
    const from = this.player.location;
    if (!from) return null;
    const route = routeId ? this.route(routeId) : this.routeBetween(from, to);
    if (!route || otherEnd(route, from) !== to) return null;
    return this.planLeg(route.id, from);
  }

  private findPath(from: string, to: string, weight = this.cargoWeight()): Path | null {
    return shortestPath(this.data, from, to, {
      landSpeed: this.vehicle.speedKmDay, upkeepPerDay: this.vehicle.upkeepPerDay, weight, month: this.date.month,
    }, (c) => this.routesFrom(c));
  }

  /** Voyage complet vers n'importe quelle ville (plusieurs étapes si besoin). */
  planJourney(dest: string): JourneyPlan | null {
    const from = this.player.location;
    if (!from || from === dest) return null;
    const path = this.findPath(from, dest);
    if (!path) return null;
    let day = this.day;
    const legs: TripPlan[] = [];
    let noIncident = 1;
    for (const l of path.legs) {
      const p = this.planLeg(l.route.id, l.from, day)!;
      legs.push(p);
      noIncident *= 1 - p.incidentChance;
      day += p.days;
    }
    const days = legs.reduce((a, l) => a + l.days, 0);
    const cost = legs.reduce((a, l) => a + l.cost, 0);
    return {
      dest, legs, days, cost, incidentChance: 1 - noIncident, spoil: this.spoilFor(days),
      affordable: legs[0].affordable, affordableAll: this.player.money >= cost,
    };
  }

  /** Partir pour une étape. `routeId` permet de choisir entre la route et le fleuve. */
  depart(to: string, routeId?: string, keepJourney = false): boolean {
    const plan = this.planTrip(to, routeId);
    if (!plan || !plan.open || !plan.affordable || this.player.travel) return false;
    const from = this.player.location!;
    if (!keepJourney) this.player.journey = null;
    this.player.money -= plan.toll + plan.freight;
    this.player.travel = {
      routeId: plan.route.id, from, to, days: plan.days, elapsed: 0, eventsFired: 0, event: null,
    };
    this.player.location = null;
    this.log('voyage', 'journal.depart', { from: `city.${from}`, to: `city.${to}`, days: plan.days });
    this.bus.emit('depart', { from, to, days: plan.days });
    this.bus.emit('change', {});
    return true;
  }

  /** Partir pour une ville lointaine : le voyage s'arrête à chaque étape (on peut y commercer). */
  startJourney(dest: string): boolean {
    const plan = this.planJourney(dest);
    if (!plan || !plan.affordable) return false;
    if (plan.legs.length === 1) return this.depart(dest, plan.legs[0].route.id);
    this.player.journey = { dest };
    return this.depart(plan.legs[0].to, plan.legs[0].route.id, true);
  }

  /** Étape suivante d'un voyage en cours (chemin recalculé : une mer a pu fermer). */
  continueJourney(): boolean {
    const j = this.player.journey;
    if (!j || !this.player.location) return false;
    if (j.dest === this.player.location) { this.player.journey = null; return false; }
    const plan = this.planJourney(j.dest);
    if (!plan || !plan.affordable) return false;
    return this.depart(plan.legs[0].to, plan.legs[0].route.id, true);
  }

  cancelJourney(): void {
    this.player.journey = null;
    this.bus.emit('change', {});
  }

  /** Avance d'un jour pendant le voyage. Renvoie 'event' si un événement attend une décision. */
  advanceTravelDay(): 'moving' | 'event' | 'arrived' | 'idle' {
    const tr = this.player.travel;
    if (!tr) return 'idle';
    if (tr.event && !tr.event.result) return 'event';
    if (tr.event?.result) tr.event = null;
    this.passDay();
    tr.elapsed++;
    this.player.stats.daysTraveled++;
    this.player.money = Math.max(0, this.player.money - this.vehicle.upkeepPerDay);
    this.spoilCargo(1);
    const route = this.route(tr.routeId)!;
    if (tr.elapsed < tr.days && tr.eventsFired < this.data.balance.travel.maxEventsPerTrip && !this.state.admin?.noEvents) {
      if (this.rng.chance(this.dailyIncidentChance(route))) {
        const ev = this.pickTravelEvent(route);
        if (ev) {
          tr.event = { eventId: ev.id };
          tr.eventsFired++;
          this.state.rng = this.rng.getState();
          this.bus.emit('travelEvent', { eventId: ev.id });
          this.bus.emit('change', {});
          return 'event';
        }
      }
    }
    this.state.rng = this.rng.getState();
    if (tr.elapsed >= tr.days) { this.arrive(); return 'arrived'; }
    this.bus.emit('change', {});
    return 'moving';
  }

  /** Fraction du trajet effectuée (pour l'animation). */
  travelProgress(): number {
    const tr = this.player.travel;
    return tr ? Math.min(1, tr.elapsed / tr.days) : 0;
  }

  private pickTravelEvent(route: RouteDef): TravelEventDef | undefined {
    const month = this.date.month;
    const danger = this.dangerOf(route);
    const pool = this.data.events.filter((e) => danger >= e.dangerMin && (!e.months || e.months.includes(month))
      && (e.routeTypes ?? ['land']).includes(route.type)
      && e.choices.some((c) => this.choiceAvailable(c).available));
    return this.rng.weighted(pool, (e) => e.weight);
  }

  /** Un choix est-il jouable dans l'état actuel ? (Un événement sans choix jouable n'est jamais tiré.) */
  choiceAvailable(choice: EventChoice): { available: boolean; lockReason?: { key: string; params?: Record<string, string | number> } } {
    const r = choice.requires;
    if (r?.money !== undefined && this.player.money < r.money) return { available: false, lockReason: { key: 'event.lock.money', params: { n: r.money } } };
    if (r?.cargo && !this.hasCargo()) return { available: false, lockReason: { key: 'event.lock.cargo' } };
    if (r?.space !== undefined && this.freeSpace() < r.space) return { available: false, lockReason: { key: 'event.lock.space', params: { n: r.space } } };
    return { available: true };
  }

  currentEvent(): TravelEventDef | null {
    const ev = this.player.travel?.event;
    return ev ? this.data.events.find((e) => e.id === ev.eventId) ?? null : null;
  }

  choiceViews(): ChoiceView[] {
    const ev = this.currentEvent();
    if (!ev) return [];
    return ev.choices.map((choice) => ({ choice, ...this.choiceAvailable(choice) }));
  }

  chooseEventOption(choiceId: string): EffectSummary | null {
    const tr = this.player.travel;
    const ev = this.currentEvent();
    if (!tr || !ev || !tr.event || tr.event.result) return null;
    const view = this.choiceViews().find((c) => c.choice.id === choiceId);
    if (!view || !view.available) return null;
    const outcome = this.rng.weighted(view.choice.outcomes, (o) => o.p)!;
    const summary = this.applyEffects(outcome.effects, tr);
    tr.event.result = { choiceId, outcomeId: outcome.id, summary };
    this.state.rng = this.rng.getState();
    this.log('evenement', `event.${ev.id}.out.${outcome.id}`, {});
    this.bus.emit('eventResolved', { eventId: ev.id, outcomeId: outcome.id, summary });
    this.bus.emit('change', {});
    return summary;
  }

  private applyEffects(e: EventEffects, tr: TravelState): EffectSummary {
    const s: EffectSummary = { money: 0, days: 0, lost: {}, gained: {} };
    const pay = (n: number) => {
      const before = this.player.money;
      this.player.money = Math.max(0, this.player.money + n);
      s.money += this.player.money - before;
    };
    if (e.money) pay(e.money);
    if (e.moneyPct) pay(-Math.max(e.moneyMin ?? 0, Math.round(this.player.money * -e.moneyPct)));
    if (e.moneyRange) pay(this.rng.int(e.moneyRange[0], e.moneyRange[1]));
    if (e.cargoValuePct) {
      let value = 0;
      for (const [g, lot] of Object.entries(this.player.cargo)) value += lot.qty * this.ctx.goodById.get(g)!.base;
      pay(-Math.max(1, Math.round(value * -e.cargoValuePct)));
    }
    if (e.cargoLossPct) {
      let any = false;
      for (const [g, lot] of Object.entries(this.player.cargo)) {
        const n = Math.min(lot.qty, Math.round(lot.qty * e.cargoLossPct));
        if (n > 0) { this.removeUnits(g, n); s.lost[g] = n; any = true; }
      }
      if (!any) {
        const g = Object.keys(this.player.cargo).find((k) => this.player.cargo[k].qty > 0);
        if (g) { this.removeUnits(g, 1); s.lost[g] = 1; }
      }
    }
    if (e.buyGood) {
      const g = this.ctx.goodById.get(e.buyGood.good)!;
      const price = Math.round(g.base * e.buyGood.priceFactor * e.buyGood.qty);
      pay(-price);
      if (!e.buyGood.fake) {
        const lot = (this.player.cargo[g.id] ??= { qty: 0, cost: 0, rot: 0 });
        lot.qty += e.buyGood.qty; lot.cost += price;
        s.gained[g.id] = e.buyGood.qty;
      }
    }
    if (e.days) { tr.days += e.days; s.days += e.days; }
    if (e.reveal) {
      let city = tr.to;
      if (e.reveal === 'random') {
        const options = this.data.cities.map((c) => c.id).filter((c) => c !== tr.from);
        city = this.rng.pick(options);
      }
      this.player.knowledge[city] = snapshotMarket(this.ctx, this.world, city);
      s.revealed = city;
    }
    return s;
  }

  /** Retire des unités en conservant le coût moyen. */
  private removeUnits(good: string, n: number): void {
    const lot = this.player.cargo[good];
    if (!lot) return;
    const k = Math.min(n, lot.qty);
    lot.cost -= (lot.cost / lot.qty) * k;
    lot.qty -= k;
    if (lot.qty <= 0) delete this.player.cargo[good];
  }

  private spoilCargo(days: number): void {
    for (const [g, lot] of Object.entries(this.player.cargo)) {
      const sp = this.ctx.goodById.get(g)!.spoilPerDay;
      if (!sp) continue;
      lot.rot += lot.qty * (1 - Math.pow(1 - sp, days));
      const whole = Math.floor(lot.rot);
      if (whole > 0) {
        lot.rot -= whole;
        // La pourriture garde le coût total : le coût moyen monte, la perte se voit au moment de vendre.
        lot.qty = Math.max(0, lot.qty - whole);
        if (lot.qty === 0) delete this.player.cargo[g];
      }
    }
  }

  private arrive(): void {
    const tr = this.player.travel!;
    this.player.location = tr.to;
    this.player.travel = null;
    this.player.stats.trips++;
    if (!this.player.visited.includes(tr.to)) this.player.visited.push(tr.to);
    if (this.player.journey?.dest === tr.to) this.player.journey = null;
    this.refreshKnowledge();
    this.hearGossip(tr.to);
    this.log('voyage', 'journal.arrive', { city: `city.${tr.to}` });
    this.checkMilestones();
    this.bus.emit('arrive', { city: tr.to });
    this.bus.emit('change', {});
  }

  /** En ville : laisser passer un jour (les prix bougent). */
  waitDay(): void {
    if (!this.player.location) return;
    this.passDay();
    this.refreshKnowledge();
    this.bus.emit('change', {});
  }

  /** En ville : travailler une journée comme portefaix (évite de rester bloqué sans le sou). */
  workDay(): number {
    if (!this.player.location) return 0;
    const pay = 4;
    this.passDay();
    this.player.money += pay;
    this.refreshKnowledge();
    this.log('systeme', 'journal.work', { n: pay });
    this.bus.emit('change', {});
    return pay;
  }

  private passDay(): void {
    tickDay(this.ctx, this.world);
    this.bus.emit('day', { day: this.day });
  }

  // ------------------------------------------------------------------ mode admin
  // Pouvoirs de triche, utilisables sur téléphone via l'onglet Admin (Réglages → Mode admin).
  // Chacun marque la partie (state.admin.used) : les jalons et statistiques restent honnêtes à lire.

  private adminMark(): { used: boolean; noEvents: boolean } {
    this.state.admin ??= { used: false, noEvents: false };
    if (!this.state.admin.used) {
      this.state.admin.used = true;
      this.log('systeme', 'journal.admin', {});
    }
    return this.state.admin;
  }

  adminMoney(n: number): void {
    this.adminMark();
    this.player.money = Math.max(0, this.player.money + n);
    this.bus.emit('change', {});
  }

  /** Avancer le temps de n jours (en ville) ; en voyage, le temps passe sur la route. */
  adminSkipDays(n: number): void {
    this.adminMark();
    for (let i = 0; i < n; i++) {
      if (this.player.location) this.waitDay();
      else if (this.player.travel) { const tr = this.player.travel; if (tr.event) tr.event = null; this.advanceTravelDay(); }
    }
    this.bus.emit('change', {});
  }

  /** Aller dans une ville sur-le-champ (voyage en cours annulé, cargaison conservée). */
  adminTeleport(city: string): boolean {
    if (!this.ctx.cityById.has(city)) return false;
    this.adminMark();
    this.player.travel = null;
    this.player.journey = null;
    this.player.location = city;
    if (!this.player.visited.includes(city)) this.player.visited.push(city);
    this.refreshKnowledge();
    this.hearGossip(city);
    this.bus.emit('arrive', { city });
    this.bus.emit('change', {});
    return true;
  }

  /** Terminer le voyage en cours tout de suite. */
  adminArriveNow(): boolean {
    const tr = this.player.travel;
    if (!tr) return false;
    this.adminMark();
    tr.event = null;
    tr.elapsed = tr.days;
    this.arrive();
    return true;
  }

  /** Changer de véhicule sans payer (la cargaison doit tenir). */
  adminVehicle(id: string): boolean {
    const v = this.data.vehicles.find((x) => x.id === id);
    if (!v || v.capacity < this.cargoWeight()) return false;
    this.adminMark();
    this.player.vehicle = id;
    this.bus.emit('vehicle', { id });
    this.bus.emit('change', {});
    return true;
  }

  /** Ajouter des marchandises gratuites, dans la limite de la place libre. Renvoie la quantité ajoutée. */
  adminCargo(good: string, qty: number): number {
    const g = this.ctx.goodById.get(good);
    if (!g) return 0;
    const n = Math.min(qty, Math.floor(this.freeSpace() / g.weight));
    if (n <= 0) return 0;
    this.adminMark();
    const lot = (this.player.cargo[good] ??= { qty: 0, cost: 0, rot: 0 });
    lot.qty += n;
    this.bus.emit('change', {});
    return n;
  }

  /** Connaître les prix du jour de toutes les villes. */
  adminRevealAll(): void {
    this.adminMark();
    for (const c of this.data.cities) this.player.knowledge[c.id] = snapshotFromHistory(this.ctx, this.world, c.id, 0);
    this.bus.emit('change', {});
  }

  adminSetNoEvents(on: boolean): void {
    this.adminMark().noEvents = on;
    if (on && this.player.travel?.event && !this.player.travel.event.result) this.player.travel.event = null;
    this.bus.emit('change', {});
  }

  /** Ruiner une maison rivale sur-le-champ (elle est remplacée après le délai habituel). */
  adminRuinRival(id: string): boolean {
    const r = this.world.rivals.find((x) => x.id === id && x.bankrupt === undefined);
    if (!r) return false;
    this.adminMark();
    if (r.leg) { r.location = r.leg.to; r.leg = null; }
    r.money = 0;
    r.cargo = null;
    r.dest = null;
    r.bankrupt = this.world.day;
    logActivity(this.ctx, this.world, { day: this.world.day, rival: r.id, house: r.house, city: r.location ?? r.home, good: '', qty: 0, kind: 'bankrupt' });
    this.bus.emit('change', {});
    return true;
  }

  // ------------------------------------------------------------------ véhicules

  canBuyVehicle(id: string): { ok: boolean; reason?: string; net: number } {
    const v = this.data.vehicles.find((x) => x.id === id)!;
    const net = v.price - Math.round(this.vehicle.price * this.data.balance.vehicleResale);
    if (!this.player.location) return { ok: false, reason: 'stable.lock.travel', net };
    if (v.id === this.player.vehicle) return { ok: false, reason: 'stable.lock.owned', net };
    if (v.capacity < this.cargoWeight()) return { ok: false, reason: 'stable.lock.capacity', net };
    if (net > this.player.money) return { ok: false, reason: 'stable.lock.money', net };
    return { ok: true, net };
  }

  buyVehicle(id: string): boolean {
    const c = this.canBuyVehicle(id);
    if (!c.ok) return false;
    this.player.money -= c.net;
    this.player.vehicle = id;
    this.log('commerce', 'journal.vehicle', { vehicle: `vehicle.${id}`, n: c.net });
    this.bus.emit('vehicle', { id });
    this.checkMilestones();
    this.afterAction();
    return true;
  }

  // ------------------------------------------------------------------ conseiller

  /** Plus court chemin entre deux villes : jours et coût total (nourriture, péages, fret pour un véhicule plein). */
  pathDays(from: string, to: string): { days: number; toll: number; cost: number } | null {
    const p = this.findPath(from, to, this.capacity());
    if (!p) return null;
    return { days: p.days, toll: p.cost, cost: p.cost };
  }

  /** Les meilleures affaires connues depuis la ville actuelle (pilier 1, aide aux débutants). */
  advisor(limit = this.data.balance.advisorCount): Deal[] {
    const from = this.player.location;
    if (!from) return [];
    const deals: Deal[] = [];
    const pp = this.ctx.priceParams;
    const paths = new Map<string, { days: number; cost: number } | null>();
    for (const to of Object.keys(this.player.knowledge)) if (to !== from) paths.set(to, this.pathDays(from, to));
    for (const g of this.ctx.goods) {
      const a = this.marketArgs(from, g.id);
      // Coût cumulé d'achat de 1..N unités (une seule passe, réutilisée pour toutes les destinations).
      const qAll = this.maxBuy(g.id);
      if (qAll <= 0) continue;
      const buyCum = new Float64Array(qAll + 1);
      for (let i = 0; i < qAll; i++) buyCum[i + 1] = buyCum[i] + buyUnitPrice(a.base, a.stock - i, a.ideal, pp);
      for (const [to, path] of paths) {
        if (!path) continue;
        const k = this.player.knowledge[to];
        // On garde toujours de quoi payer la route (nourriture + péages).
        const costs = path.cost;
        const budget = this.player.money - costs;
        let qmax = 0;
        while (qmax < qAll && Math.ceil(buyCum[qmax + 1] - 1e-9) <= budget) qmax++;
        if (qmax <= 0) continue;
        const keep = Math.pow(1 - g.spoilPerDay, path.days);
        const tax = this.ctx.cityById.get(to)!.tax;
        const ideal = this.ctx.idealOf(to, g.id);
        // Rendements décroissants : on cherche la quantité qui rapporte le plus, pas la plus grande.
        let best: { qty: number; buy: number; sell: number; profit: number } | null = null;
        let sellCum = 0; let sold = 0;
        for (let q = 1; q <= qmax; q++) {
          const kept = Math.floor(q * keep);
          while (sold < kept) { sellCum += sellUnitPrice(g.base, k.stock[g.id] + sold, ideal, tax, pp); sold++; }
          if (kept <= 0) continue;
          const buyT = Math.ceil(buyCum[q] - 1e-9), sellT = Math.floor(sellCum + 1e-9);
          const p = sellT - buyT;
          if (!best || p > best.profit) best = { qty: q, buy: buyT, sell: sellT, profit: p };
        }
        if (!best) continue;
        const profit = best.sell - best.buy - costs;
        if (profit <= 0) continue;
        deals.push({
          good: g.id, from, to, qty: best.qty, buyTotal: best.buy, sellTotal: best.sell, costs, profit,
          margin: profit / (best.buy + costs), days: path.days, age: this.day - k.day,
        });
      }
    }
    deals.sort((a, b) => b.profit / Math.max(1, b.days) - a.profit / Math.max(1, a.days));
    // Une seule suggestion par marchandise.
    const seen = new Set<string>();
    return deals.filter((d) => (seen.has(d.good) ? false : (seen.add(d.good), true))).slice(0, limit);
  }

  // ------------------------------------------------------------------ nouvelles

  /** Nouvelles connues de tous : carême, foires à venir, pénuries locales. */
  news(): { key: string; params?: Record<string, string | number> }[] {
    const out: { key: string; params?: Record<string, string | number> }[] = [];
    const d = this.date;
    if (isLent(d)) out.push({ key: 'news.lent_now' });
    else {
      const n = daysUntilLent(d);
      if (n <= 60) out.push({ key: 'news.lent_soon', params: { n } });
    }
    for (const c of this.data.cities) {
      for (const f of c.fairs) {
        if (fairActive(f.month, f.day, f.length, d)) {
          out.push({ key: 'news.fair_now', params: { fair: `fair.${f.id}`, city: `city.${c.id}` } });
          continue;
        }
        const n = daysUntilDate(this, f.month, f.day);
        if (n <= 45) out.push({ key: 'news.fair_soon', params: { fair: `fair.${f.id}`, city: `city.${c.id}`, n } });
      }
    }
    const loc = this.player.location;
    if (loc) {
      // Les trois pénuries et les trois surplus les plus marqués seulement.
      const ratios = this.ctx.goods.map((g) => ({ g: g.id, r: this.world.cities[loc].stock[g.id] / this.ctx.idealOf(loc, g.id) }));
      for (const x of ratios.filter((x) => x.r < 0.45).sort((a, b) => a.r - b.r).slice(0, 3)) out.push({ key: 'news.shortage', params: { good: `good.${x.g}` } });
      for (const x of ratios.filter((x) => x.r > 2).sort((a, b) => b.r - a.r).slice(0, 3)) out.push({ key: 'news.glut', params: { good: `good.${x.g}` } });
    }
    const t = this.data.balance.travel;
    if (t.winterMonths.includes(d.month)) out.push({ key: 'news.winter_roads' });
    if (t.closedMonths.includes(d.month)) out.push({ key: 'news.baltic_closed' });
    else if (t.closedMonths.includes(this.ctx.dateOf(this.day + 30).month)) out.push({ key: 'news.baltic_closing' });
    return out;
  }

  /** Ce qu'on raconte des rivaux : leur activité récente ici et dans les villes voisines. */
  rivalNews(maxAge = 30, limit = 10): RivalActivity[] {
    const loc = this.player.location;
    if (!loc) return [];
    const near = new Set([loc, ...this.neighbours(loc)]);
    return this.world.activity
      .filter((a) => near.has(a.city) && this.day - a.day <= maxAge)
      .slice(-limit).reverse();
  }

  // ------------------------------------------------------------------ jalons & journal

  checkMilestones(saleProfit = 0): void {
    const worth = this.netWorth();
    for (const m of this.data.milestones) {
      if (this.player.milestones.includes(m.id)) continue;
      let ok = false;
      switch (m.type) {
        case 'saleProfit': ok = saleProfit >= (m.value as number); break;
        case 'netWorth': ok = worth >= (m.value as number); break;
        case 'vehicle': ok = this.player.vehicle === m.value
          || this.data.vehicles.findIndex((v) => v.id === this.player.vehicle) > this.data.vehicles.findIndex((v) => v.id === m.value); break;
        case 'visitedAll': ok = this.data.cities.every((c) => this.player.visited.includes(c.id)); break;
      }
      if (ok) {
        this.player.milestones.push(m.id);
        this.log('jalon', 'journal.milestone', { m: `milestone.${m.id}` });
        this.bus.emit('milestone', { id: m.id });
      }
    }
  }

  log(kind: JournalKind, key: string, params?: Record<string, string | number>): void {
    const e: JournalEntry = { day: this.day, kind, key, params };
    this.state.journal.push(e);
    if (this.state.journal.length > JOURNAL_MAX) this.state.journal.splice(0, this.state.journal.length - JOURNAL_MAX);
    this.bus.emit('journal', e);
  }

  private afterAction(): void {
    this.checkMilestones();
    this.bus.emit('change', {});
  }
}

// -------------------------------------------------------------------- utilitaires

export function snapshotMarket(ctx: SimContext, world: WorldState, city: string): KnownMarket {
  const k: KnownMarket = { day: world.day, stock: {}, ref: {}, buy: {}, sell: {} };
  const tax = ctx.cityById.get(city)!.tax;
  for (const g of ctx.goods) {
    const s = world.cities[city].stock[g.id];
    const ideal = ctx.idealOf(city, g.id);
    k.stock[g.id] = s;
    k.ref[g.id] = ctx.refPriceOf(world, city, g.id);
    k.buy[g.id] = buyUnitPrice(g.base, s, ideal, ctx.priceParams);
    k.sell[g.id] = sellUnitPrice(g.base, s, ideal, tax, ctx.priceParams);
  }
  return k;
}

/**
 * Ce qu'on sait d'une ville il y a `age` jours, reconstitué depuis l'historique des prix
 * (le stock est retrouvé en inversant la formule de prix).
 */
export function snapshotFromHistory(ctx: SimContext, world: WorldState, city: string, age: number): KnownMarket {
  if (age <= 0) return snapshotMarket(ctx, world, city);
  const k: KnownMarket = { day: world.day - age, stock: {}, ref: {}, buy: {}, sell: {} };
  const tax = ctx.cityById.get(city)!.tax;
  const pp = ctx.priceParams;
  for (const g of ctx.goods) {
    const h = world.cities[city].history[g.id];
    const ideal = ctx.idealOf(city, g.id);
    const ref = h.length ? h[Math.max(0, h.length - 1 - age)] : ctx.refPriceOf(world, city, g.id);
    const stock = ideal * Math.pow(ref / g.base, -1 / pp.elasticity);
    k.stock[g.id] = stock;
    k.ref[g.id] = ref;
    k.buy[g.id] = buyUnitPrice(g.base, stock, ideal, pp);
    k.sell[g.id] = sellUnitPrice(g.base, stock, ideal, tax, pp);
  }
  if (age > 0 && world.cities[city].history[ctx.goods[0].id].length <= age) k.day = world.day - Math.min(age, world.cities[city].history[ctx.goods[0].id].length);
  return k;
}

function fmtX(x: number): string { return `×${x.toFixed(1).replace('.', ',')}`; }

function daysUntilDate(game: Game, month: number, day: number): number {
  for (let i = 0; i <= 366; i++) {
    const d = game.ctx.dateOf(game.day + i);
    if (d.month === month && d.day === day) return i;
  }
  return 999;
}
