/**
 * Le monde simulé : stocks de chaque ville, chocs d'offre, historique des prix.
 * AUCUNE dépendance à l'affichage : tourne sous Node pour les tests et l'équilibrage.
 */
import { Rng, type RngState } from '../core/rng';
import { addDays, isLent, type GameDate } from '../core/calendar';
import { deriveMarkets, type CityDef, type GameData, type GoodDef, type RecipeDef, type RouteDef } from '../core/data';
import { refPrice, type PriceParams } from './economy';
import { routeIndex, routeOpen } from './routing';
import { createRivals, tickRivals, type RivalActivity, type RivalState } from './rivals';

export interface CityState {
  stock: Record<string, number>;
  shock: Record<string, number>;
  /** Prix de référence quotidiens (le plus récent à la fin). */
  history: Record<string, number[]>;
}

export interface WorldState {
  day: number;
  cities: Record<string, CityState>;
  rng: RngState;
  rivals: RivalState[];
  /** Activité récente des rivaux (achats, ventes, faillites). */
  activity: RivalActivity[];
}

/** Index pré-calculés à partir des données (non sauvegardés). */
export class SimContext {
  readonly goods: GoodDef[];
  readonly goodById = new Map<string, GoodDef>();
  readonly cityById = new Map<string, CityDef>();
  /** stock idéal [ville][marchandise] */
  readonly ideal = new Map<string, Record<string, number>>();
  /** demande des ateliers [ville][marchandise] (unités/jour à pleine capacité) */
  readonly recipeDemand = new Map<string, Record<string, number>>();
  readonly priceParams: PriceParams;
  readonly startDate: GameDate;
  readonly recipeById: Map<string, RecipeDef>;
  private readonly routesByCity: Map<string, RouteDef[]>;

  constructor(readonly data: GameData) {
    deriveMarkets(data);
    this.goods = data.goods;
    for (const g of data.goods) this.goodById.set(g.id, g);
    const recipes = new Map(data.recipes.map((r) => [r.id, r]));
    this.recipeById = recipes;
    this.routesByCity = routeIndex(data);
    const e = data.balance.economy;
    for (const c of data.cities) {
      this.cityById.set(c.id, c);
      const rd: Record<string, number> = {};
      for (const cr of c.recipes) {
        const r = recipes.get(cr.id)!;
        for (const [g, q] of Object.entries(r.inputs)) rd[g] = (rd[g] ?? 0) + q * cr.capacity;
      }
      const ideal: Record<string, number> = {};
      // Les villes productrices sont des entrepôts : leur stock idéal tient compte d'une part de la production.
      for (const g of data.goods) {
        ideal[g.id] = (c.market[g.id].cons + (rd[g.id] ?? 0) + e.derive.prodIdealWeight * c.market[g.id].prod) * e.idealDays;
      }
      this.ideal.set(c.id, ideal);
      this.recipeDemand.set(c.id, rd);
    }
    this.priceParams = {
      elasticity: e.elasticity, priceFloor: e.priceFloor, priceCeiling: e.priceCeiling, spread: e.spread,
    };
    const b = data.balance;
    this.startDate = { year: b.startYear, month: b.startMonth, day: b.startDay };
  }

  routesOf(cityId: string): RouteDef[] { return this.routesByCity.get(cityId) ?? []; }

  dateOf(day: number): GameDate { return addDays(this.startDate, day); }

  idealOf(cityId: string, goodId: string): number { return this.ideal.get(cityId)![goodId]; }

  refPriceOf(world: WorldState, cityId: string, goodId: string): number {
    return refPrice(this.goodById.get(goodId)!.base, world.cities[cityId].stock[goodId], this.idealOf(cityId, goodId), this.priceParams);
  }

  /** Multiplicateur de demande actuel (carême, foires) pour une ville et une marchandise. */
  demandFactors(cityId: string, goodId: string, date: GameDate): { lent: number; fair: number; fairId?: string } {
    const lent = goodId === 'hareng' && isLent(date) ? this.data.balance.economy.lentHerringDemand : 1;
    let fair = 1; let fairId: string | undefined;
    const c = this.cityById.get(cityId)!;
    for (const f of c.fairs) {
      if (fairActive(f.month, f.day, f.length, date) && f.demand[goodId]) { fair *= f.demand[goodId]; fairId = f.id; }
    }
    return { lent, fair, fairId };
  }

  seasonFactor(goodId: string, date: GameDate): number {
    const g = this.goodById.get(goodId)!;
    return g.season ? this.data.seasonProfiles[g.season][date.month - 1] : 1;
  }
}

export function fairActive(month: number, day: number, length: number, date: GameDate): boolean {
  // Les foires ne débordent jamais d'une année sur l'autre dans nos données.
  const start = month * 100 + day;
  const end = addDays({ year: date.year, month, day }, length - 1);
  const cur = date.month * 100 + date.day;
  return cur >= start && cur <= end.month * 100 + end.day;
}

/** Crée le monde puis le fait « tourner » quelques semaines pour qu'il ait un passé. */
export function createWorld(ctx: SimContext, seed: string, warmupDays = 60, onTick?: (w: WorldState) => void): WorldState {
  const rng = new Rng(`world:${seed}`);
  const cities: Record<string, CityState> = {};
  for (const c of ctx.data.cities) {
    const ideal = ctx.ideal.get(c.id)!;
    const rd = ctx.recipeDemand.get(c.id)!;
    const st: CityState = { stock: {}, shock: {}, history: {} };
    for (const g of ctx.goods) {
      const m = c.market[g.id];
      const ratio = estimateEquilibriumRatio(ctx, c, g.id, m.prod, m.cons + (rd[g.id] ?? 0));
      st.stock[g.id] = ideal[g.id] * Math.min(3, Math.max(0.05, ratio)) * rng.range(0.85, 1.15);
      st.shock[g.id] = rng.range(-0.15, 0.15);
      st.history[g.id] = [];
    }
    cities[c.id] = st;
  }
  const rivals = createRivals(ctx, rng);
  const world: WorldState = { day: -warmupDays, cities, rng: rng.getState(), rivals, activity: [] };
  for (let i = 0; i < warmupDays; i++) { tickDay(ctx, world); onTick?.(world); }
  return world;
}

function estimateEquilibriumRatio(ctx: SimContext, c: CityDef, goodId: string, prod: number, demand: number): number {
  // Ajoute la production attendue des ateliers pour les marchandises produites.
  let extra = 0;
  for (const cr of c.recipes) {
    const r = ctx.recipeById.get(cr.id)!;
    if (r.outputs[goodId]) extra += r.outputs[goodId] * cr.capacity * 0.8;
  }
  return (prod + extra) / demand;
}

/** Avance le monde d'un jour. */
export function tickDay(ctx: SimContext, world: WorldState): void {
  const rng = new Rng(world.rng);
  const e = ctx.data.balance.economy;
  const date = ctx.dateOf(world.day);
  const hist = e.historyDays;
  const lentNow = isLent(date);
  for (const c of ctx.data.cities) {
    const st = world.cities[c.id];
    const ideal = ctx.ideal.get(c.id)!;
    // 1. Ateliers (chaînes de production) : limités par le stock d'entrée.
    const recipeDelta: Record<string, number> = {};
    for (const cr of c.recipes) {
      const r = ctx.recipeById.get(cr.id)!;
      let level = 1;
      for (const g of Object.keys(r.inputs)) level = Math.min(level, st.stock[g] / ideal[g]);
      const runs = cr.capacity * Math.max(0, Math.min(1, level));
      for (const [g, q] of Object.entries(r.inputs)) recipeDelta[g] = (recipeDelta[g] ?? 0) - runs * q;
      for (const [g, q] of Object.entries(r.outputs)) recipeDelta[g] = (recipeDelta[g] ?? 0) + runs * q;
    }
    // 2. Production et consommation des habitants.
    for (const g of ctx.goods) {
      const m = c.market[g.id];
      const season = g.season ? ctx.data.seasonProfiles[g.season][date.month - 1] : 1;
      const noise = 1 + e.dailyNoise * (rng.next() * 2 - 1);
      const prod = m.prod * season * (1 + st.shock[g.id]) * noise;
      let demand = 1;
      if (lentNow && g.id === 'hareng') demand *= e.lentHerringDemand;
      for (const f of c.fairs) if (f.demand[g.id] && fairActive(f.month, f.day, f.length, date)) demand *= f.demand[g.id];
      const s = st.stock[g.id];
      // La demande baisse quand le stock manque et monte un peu quand il abonde ; au-delà, les
      // surplus se perdent (entrepôts pleins) : les villes productrices ont intérêt à exporter.
      const ratio = s / ideal[g.id];
      const cons = m.cons * demand * Math.min(ratio, e.consRatioMax) + e.surplusLoss * Math.max(0, s - e.surplusAt * ideal[g.id]);
      st.stock[g.id] = Math.max(0, s + prod - cons + (recipeDelta[g.id] ?? 0));
      // 3. Choc d'offre lent (AR(1)) : crée des occasions qui vont et viennent.
      const sh = st.shock[g.id] * e.supplyShockDecay + e.supplyShockStep * (rng.next() * 2 - 1);
      st.shock[g.id] = Math.max(-e.supplyShockMax, Math.min(e.supplyShockMax, sh));
      // 4. Historique.
      const h = st.history[g.id];
      h.push(Math.round(refPrice(g.base, st.stock[g.id], ideal[g.id], ctx.priceParams) * 10) / 10);
      if (h.length > hist) h.splice(0, h.length - hist);
    }
  }
  backgroundTrade(ctx, world, date.month);
  tickRivals(ctx, world, rng);
  world.day++;
  world.rng = rng.getState();
}

/**
 * Commerce de fond : les autres marchands (invisibles) rapprochent les prix de deux villes reliées
 * dès que l'écart dépasse le coût du transport. Le joueur garde donc les marges « normales »
 * du trajet, plus les occasions créées par les saisons, les foires et les chocs.
 */
function backgroundTrade(ctx: SimContext, world: WorldState, month: number): void {
  const bt = ctx.data.balance.economy.backgroundTrade;
  if (!bt || bt.rate <= 0) return;
  for (const r of ctx.data.routes) {
    if (!routeOpen(ctx.data, r, month)) continue;
    const kmEff = r.km * (bt.typeFactor[r.type] ?? 1);
    const A = world.cities[r.a]; const B = world.cities[r.b];
    if (!A || !B) continue;
    for (const g of ctx.goods) {
      // Le transport pèse moins sur les marchandises chères et légères (épices) que sur le blé.
      const vf = Math.min(bt.valueMax, Math.max(bt.valueMin, Math.sqrt(bt.valueRef * g.weight / g.base)));
      const band = Math.log(1 + (bt.bandBase + bt.bandPerKm * kmEff) * vf);
      const ia = ctx.idealOf(r.a, g.id); const ib = ctx.idealOf(r.b, g.id);
      const pa = refPrice(g.base, A.stock[g.id], ia, ctx.priceParams);
      const pb = refPrice(g.base, B.stock[g.id], ib, ctx.priceParams);
      const gap = Math.log(pb / pa);
      const excess = Math.abs(gap) - band;
      if (excess <= 0) continue;
      const [src, dst] = gap > 0 ? [A, B] : [B, A];
      // Les marchandises chères et légères voyagent plus volontiers (plus de marchands s'y intéressent).
      const qty = Math.min(src.stock[g.id] * 0.25, (bt.rate / vf) * excess * Math.max(ia, ib));
      src.stock[g.id] -= qty;
      dst.stock[g.id] += qty;
    }
  }
}
