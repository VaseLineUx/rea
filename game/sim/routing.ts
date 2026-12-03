/**
 * Réseau de routes : durées selon le type (terre, fleuve, mer), saisons (routes fermées l'hiver),
 * fret sur l'eau et plus courts chemins. Partagé par le joueur et les marchands rivaux.
 * Aucune dépendance à l'affichage.
 */
import type { GameData, RouteDef } from '../core/data';

export interface LegCost { upkeep: number; toll: number; freight: number; total: number }

export function otherEnd(r: RouteDef, from: string): string { return r.a === from ? r.b : r.a; }

/** La route est-elle praticable ce mois-ci ? */
export function routeOpen(d: GameData, r: RouteDef, month: number): boolean {
  return !(r.winterClosed && d.balance.travel.closedMonths.includes(month));
}

/** Danger effectif (hiver en mer, cols enneigés). */
export function routeDanger(d: GameData, r: RouteDef, month: number): number {
  const t = d.balance.travel;
  let danger = r.danger;
  if (r.type === 'sea' && t.seaWinterMonths.includes(month)) danger += t.seaWinterDanger;
  if (r.winterDanger && t.winterMonths.includes(month)) danger += r.winterDanger;
  return Math.min(5, danger);
}

/** Vitesse (km/jour) d'une étape. Sur terre, celle du véhicule ; sur l'eau, celle du bateau loué. */
export function legSpeed(d: GameData, r: RouteDef, from: string, landSpeed: number, month: number): number {
  const t = d.balance.travel;
  const winter = t.winterMonths.includes(month) ? t.winterSpeedFactor : 1;
  if (r.type === 'sea') return t.seaKmDay * (winter < 1 ? 0.9 : 1);
  if (r.type === 'river') {
    const down = r.downstream && otherEnd(r, from) === r[r.downstream];
    return (down ? t.riverDownKmDay : t.riverUpKmDay) * winter;
  }
  return landSpeed * winter;
}

export function legDays(d: GameData, r: RouteDef, from: string, landSpeed: number, month: number): number {
  return Math.max(1, Math.ceil(r.km / legSpeed(d, r, from, landSpeed, month)));
}

/** Coût d'une étape : nourriture des bêtes, péages, et fret (place payée sur un bateau) sur l'eau. */
export function legCost(d: GameData, r: RouteDef, days: number, upkeepPerDay: number, weight: number): LegCost {
  const t = d.balance.travel;
  let freight = 0;
  if (r.type !== 'land') {
    const perDay = t.freightPerDay[r.type];
    const perUnit = t.freightPerUnitPer100km[r.type];
    freight = Math.ceil(perDay * days + perUnit * weight * (r.km / 100));
  }
  const upkeep = days * upkeepPerDay;
  return { upkeep, toll: r.toll, freight, total: upkeep + r.toll + freight };
}

export interface PathLeg { route: RouteDef; from: string; to: string; days: number; cost: LegCost }
export interface Path { legs: PathLeg[]; days: number; cost: number }

export interface PathOptions {
  landSpeed: number;
  upkeepPerDay: number;
  weight: number;
  month: number;
  /** Pénalité ajoutée au « poids » d'une route en jours, par point de danger (0 par défaut). */
  dangerPenalty?: number;
}

/**
 * Plus court chemin (en jours, puis en coût) sur les routes ouvertes ce mois-ci.
 * Avec ≈ 40 villes, un Dijkstra en O(n²) suffit largement.
 */
export function shortestPath(d: GameData, from: string, to: string, o: PathOptions, routesFrom: (c: string) => RouteDef[]): Path | null {
  if (from === to) return { legs: [], days: 0, cost: 0 };
  const best = new Map<string, { w: number; days: number; cost: number; prev: PathLeg | null }>();
  best.set(from, { w: 0, days: 0, cost: 0, prev: null });
  const done = new Set<string>();
  for (;;) {
    let cur = ''; let w = Infinity;
    for (const [c, v] of best) if (!done.has(c) && v.w < w) { w = v.w; cur = c; }
    if (!cur) return null;
    if (cur === to) break;
    done.add(cur);
    const here = best.get(cur)!;
    for (const r of routesFrom(cur)) {
      if (!routeOpen(d, r, o.month)) continue;
      const nxt = otherEnd(r, cur);
      if (done.has(nxt)) continue;
      const days = legDays(d, r, cur, o.landSpeed, o.month);
      const cost = legCost(d, r, days, o.upkeepPerDay, o.weight);
      // Un jour vaut ~ 3 écus de frais dans le choix du chemin : on évite les détours coûteux.
      const nw = here.w + days + cost.total / 30 + (o.dangerPenalty ?? 0) * routeDanger(d, r, o.month);
      const old = best.get(nxt);
      if (!old || nw < old.w) {
        best.set(nxt, { w: nw, days: here.days + days, cost: here.cost + cost.total, prev: { route: r, from: cur, to: nxt, days, cost } });
      }
    }
  }
  const legs: PathLeg[] = [];
  let c = to;
  while (c !== from) {
    const leg = best.get(c)!.prev!;
    legs.unshift(leg);
    c = leg.from;
  }
  const end = best.get(to)!;
  return { legs, days: end.days, cost: end.cost };
}

/** Index des routes par ville (calculé une fois). */
export function routeIndex(d: GameData): Map<string, RouteDef[]> {
  const m = new Map<string, RouteDef[]>();
  for (const c of d.cities) m.set(c.id, []);
  for (const r of d.routes) { m.get(r.a)?.push(r); m.get(r.b)?.push(r); }
  return m;
}
