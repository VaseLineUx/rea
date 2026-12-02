/**
 * Types des données de contenu et chargement (données de base + mods).
 * Tout le contenu est en JSON dans game/data : on ajoute une ville en modifiant cities.json.
 */
import goodsJson from '../data/goods.json';
import citiesJson from '../data/cities.json';
import routesJson from '../data/routes.json';
import vehiclesJson from '../data/vehicles.json';
import recipesJson from '../data/recipes.json';
import eventsJson from '../data/travel_events.json';
import balanceJson from '../data/balance.json';
import mapJson from '../data/map.json';
import milestonesJson from '../data/milestones.json';

export type Tier = 'base' | 'artisanal' | 'luxe' | 'rare';

export interface GoodDef {
  id: string; tier: Tier; base: number; weight: number; spoilPerDay: number; season?: string;
}
export interface MarketEntry { prod: number; cons: number }
export interface FairDef { id: string; month: number; day: number; length: number; demand: Record<string, number> }
export interface CityDef {
  id: string; lon: number; lat: number; population: number; region: string; faction: string;
  tax: number; landmark: string; fairs: FairDef[]; market: Record<string, MarketEntry>;
  recipes: { id: string; capacity: number }[];
  origin?: { startCargo?: Record<string, number> };
}
export interface RouteDef {
  id: string; a: string; b: string; type: 'land' | 'river' | 'sea'; km: number; toll: number;
  danger: number; terrain: string; path: [number, number][];
}
export interface VehicleDef {
  id: string; type: 'land' | 'river' | 'sea'; capacity: number; speedKmDay: number; upkeepPerDay: number; price: number;
}
export interface RecipeDef { id: string; inputs: Record<string, number>; outputs: Record<string, number> }

export interface EventEffects {
  money?: number; moneyPct?: number; moneyMin?: number; moneyRange?: [number, number];
  cargoLossPct?: number; cargoValuePct?: number; days?: number;
  reveal?: 'destination' | 'random';
  buyGood?: { good: string; qty: number; priceFactor: number; fake?: boolean };
}
export interface EventOutcome { id: string; p: number; effects: EventEffects }
export interface EventChoice {
  id: string; requires?: { money?: number; cargo?: boolean; space?: number }; outcomes: EventOutcome[];
}
export interface TravelEventDef {
  id: string; weight: number; dangerMin: number; months?: number[]; art?: string; choices: EventChoice[];
}
export interface MilestoneDef { id: string; type: 'saleProfit' | 'netWorth' | 'vehicle' | 'visitedAll'; value: number | string }

export type Balance = typeof balanceJson;
export type MapDef = typeof mapJson;

export interface GameData {
  goods: GoodDef[];
  seasonProfiles: Record<string, number[]>;
  cities: CityDef[];
  routes: RouteDef[];
  vehicles: VehicleDef[];
  recipes: RecipeDef[];
  events: TravelEventDef[];
  milestones: MilestoneDef[];
  balance: Balance;
  map: MapDef;
}

/** Contenu d'un mod : chaque liste est fusionnée par identifiant (ajout ou remplacement). */
export interface ModContent {
  id?: string;
  goods?: GoodDef[]; cities?: CityDef[]; routes?: RouteDef[]; vehicles?: VehicleDef[];
  recipes?: RecipeDef[]; events?: TravelEventDef[]; milestones?: MilestoneDef[];
  balance?: Partial<Balance>;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function baseData(): GameData {
  return clone({
    goods: goodsJson.goods as unknown as GoodDef[],
    seasonProfiles: goodsJson.seasonProfiles as Record<string, number[]>,
    cities: citiesJson.cities as unknown as CityDef[],
    routes: routesJson.routes as unknown as RouteDef[],
    vehicles: vehiclesJson.vehicles as unknown as VehicleDef[],
    recipes: recipesJson.recipes as unknown as RecipeDef[],
    events: eventsJson.events as unknown as TravelEventDef[],
    milestones: milestonesJson.milestones as unknown as MilestoneDef[],
    balance: balanceJson,
    map: mapJson,
  });
}

function mergeById<T extends { id: string }>(base: T[], extra?: T[]): T[] {
  if (!extra) return base;
  const out = base.slice();
  for (const item of extra) {
    const i = out.findIndex((b) => b.id === item.id);
    if (i >= 0) out[i] = item; else out.push(item);
  }
  return out;
}

function deepMerge(target: any, src: any): any {
  for (const k of Object.keys(src)) {
    if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && typeof target[k] === 'object') {
      deepMerge(target[k], src[k]);
    } else target[k] = src[k];
  }
  return target;
}

export function applyMods(data: GameData, mods: ModContent[]): GameData {
  const d = clone(data);
  for (const m of mods) {
    d.goods = mergeById(d.goods, m.goods);
    d.cities = mergeById(d.cities, m.cities);
    d.routes = mergeById(d.routes, m.routes);
    d.vehicles = mergeById(d.vehicles, m.vehicles);
    d.recipes = mergeById(d.recipes, m.recipes);
    d.events = mergeById(d.events, m.events);
    d.milestones = mergeById(d.milestones, m.milestones);
    if (m.balance) deepMerge(d.balance, m.balance);
  }
  return d;
}

/** Vérifie la cohérence des données. Renvoie la liste des erreurs (vide = OK). */
export function validateData(d: GameData): string[] {
  const errors: string[] = [];
  const goodIds = new Set(d.goods.map((g) => g.id));
  const cityIds = new Set(d.cities.map((c) => c.id));
  const recipeIds = new Set(d.recipes.map((r) => r.id));
  const dup = (arr: { id: string }[], what: string) => {
    const seen = new Set<string>();
    for (const x of arr) { if (seen.has(x.id)) errors.push(`${what} en double : ${x.id}`); seen.add(x.id); }
  };
  dup(d.goods, 'marchandise'); dup(d.cities, 'ville'); dup(d.routes, 'route'); dup(d.vehicles, 'véhicule');
  dup(d.events, 'événement');
  for (const g of d.goods) {
    if (!(g.base > 0)) errors.push(`${g.id} : prix de base invalide`);
    if (!(g.weight > 0)) errors.push(`${g.id} : poids invalide`);
    if (g.spoilPerDay < 0 || g.spoilPerDay >= 1) errors.push(`${g.id} : spoilPerDay hors [0,1)`);
    if (g.season && !d.seasonProfiles[g.season]) errors.push(`${g.id} : profil de saison inconnu ${g.season}`);
  }
  for (const [k, prof] of Object.entries(d.seasonProfiles)) {
    if (prof.length !== 12) errors.push(`profil ${k} : 12 mois attendus`);
    const avg = prof.reduce((a, b) => a + b, 0) / 12;
    if (Math.abs(avg - 1) > 0.02) errors.push(`profil ${k} : moyenne ${avg.toFixed(3)} ≠ 1`);
  }
  for (const c of d.cities) {
    for (const g of goodIds) {
      const m = c.market[g];
      if (!m) { errors.push(`${c.id} : marché sans ${g}`); continue; }
      if (m.prod < 0 || m.cons <= 0) errors.push(`${c.id}/${g} : prod ≥ 0 et cons > 0 attendus`);
    }
    for (const k of Object.keys(c.market)) if (!goodIds.has(k)) errors.push(`${c.id} : marchandise inconnue ${k}`);
    for (const r of c.recipes) if (!recipeIds.has(r.id)) errors.push(`${c.id} : recette inconnue ${r.id}`);
    if (c.tax < 0 || c.tax > 0.5) errors.push(`${c.id} : taxe hors bornes`);
    for (const f of c.fairs) for (const g of Object.keys(f.demand)) if (!goodIds.has(g)) errors.push(`${c.id}/${f.id} : marchandise inconnue ${g}`);
  }
  for (const r of d.recipes) {
    for (const g of [...Object.keys(r.inputs), ...Object.keys(r.outputs)]) if (!goodIds.has(g)) errors.push(`recette ${r.id} : ${g} inconnu`);
  }
  for (const r of d.routes) {
    if (!cityIds.has(r.a) || !cityIds.has(r.b)) errors.push(`route ${r.id} : ville inconnue`);
    if (!(r.km > 0)) errors.push(`route ${r.id} : distance invalide`);
    if (r.danger < 0 || r.danger > 5) errors.push(`route ${r.id} : danger hors [0,5]`);
  }
  for (const e of d.events) {
    for (const ch of e.choices) {
      const p = ch.outcomes.reduce((a, o) => a + o.p, 0);
      if (Math.abs(p - 1) > 1e-6) errors.push(`événement ${e.id}/${ch.id} : probabilités = ${p}`);
      for (const o of ch.outcomes) if (o.effects.buyGood && !goodIds.has(o.effects.buyGood.good)) errors.push(`événement ${e.id} : ${o.effects.buyGood.good} inconnu`);
    }
  }
  if (!d.vehicles.some((v) => v.price === 0)) errors.push('aucun véhicule de départ gratuit');
  // Graphe connexe
  if (d.cities.length) {
    const seen = new Set([d.cities[0].id]);
    const stack = [d.cities[0].id];
    while (stack.length) {
      const c = stack.pop()!;
      for (const r of d.routes) {
        const o = r.a === c ? r.b : r.b === c ? r.a : null;
        if (o && !seen.has(o)) { seen.add(o); stack.push(o); }
      }
    }
    for (const c of d.cities) if (!seen.has(c.id)) errors.push(`ville ${c.id} inaccessible`);
  }
  return errors;
}
