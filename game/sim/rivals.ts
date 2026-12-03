/**
 * Marchands rivaux : des maisons de commerce qui achètent et vendent sur les mêmes marchés que le joueur,
 * avec les mêmes formules de prix. Elles peuvent assécher une route ou s'y ruiner.
 *
 * Simplification documentée (docs/decisions.md) : un rival connaît les prix réels des villes à
 * `lookaheadHops` étapes de lui (ses correspondants), pas ceux du monde entier.
 */
import type { Rng } from '../core/rng';
import { buyUnitPrice, sellUnitPrice } from './economy';
import { otherEnd, routeDanger, routeOpen, shortestPath, type Path } from './routing';
import type { SimContext, WorldState } from './world';

export interface RivalCargo { good: string; qty: number; cost: number; to: string; from: string; day: number }

export interface RivalState {
  id: string;          // identifiant unique de l'agent
  house: string;       // maison (texte : rival.<house>)
  color: string;
  home: string;
  money: number;
  capacity: number;
  location: string | null;
  /** Étape en cours. */
  leg: { routeId: string; from: string; to: string; days: number; elapsed: number } | null;
  cargo: RivalCargo | null;
  /** Destination finale (plusieurs étapes possibles). */
  dest: string | null;
  /** Jours passés sans affaire : il finit par changer de ville. */
  idle: number;
  profit: number;
  trades: number;
  bankrupt?: number; // jour de la faillite
}

export interface RivalActivity {
  day: number; rival: string; house: string; city: string; good: string; qty: number;
  kind: 'buy' | 'sell' | 'bankrupt' | 'loss'; profit?: number;
}

const CHUNK = 5;

export function createRivals(ctx: SimContext, rng: Rng): RivalState[] {
  const rc = ctx.data.balance.rivals;
  const houses = rng.shuffle(ctx.data.rivals.slice()).slice(0, rc.count);
  return houses.map((h, i) => newRival(ctx, rng, h.id, `${h.id}-${i}`));
}

function newRival(ctx: SimContext, rng: Rng, houseId: string, id: string): RivalState {
  const rc = ctx.data.balance.rivals;
  const h = ctx.data.rivals.find((x) => x.id === houseId)!;
  const home = ctx.cityById.has(h.home) ? h.home : ctx.data.cities[0].id;
  return {
    id, house: h.id, color: h.color, home,
    money: Math.round(rng.range(rc.moneyMin, rc.moneyMax)),
    capacity: Math.round(rng.range(rc.capacityMin, rc.capacityMax)),
    location: home, leg: null, cargo: null, dest: null, idle: 0, profit: 0, trades: 0,
  };
}

/** Un jour de la vie des rivaux. */
export function tickRivals(ctx: SimContext, world: WorldState, rng: Rng): void {
  const rc = ctx.data.balance.rivals;
  const month = ctx.dateOf(world.day).month;
  for (const r of world.rivals) {
    if (r.bankrupt !== undefined) continue;
    // Train de maison : facteurs, comptoirs, dots… les grandes fortunes s'usent aussi.
    r.money -= Math.max(0, r.money - rc.houseCostFrom) * rc.houseCostRate;
    if (r.leg) {
      r.leg.elapsed++;
      r.money -= rc.upkeepPerDay;
      if (r.leg.elapsed >= r.leg.days) {
        // Les mêmes dangers que le joueur : brigands, pirates, tempêtes.
        const route = ctx.data.routes.find((x) => x.id === r.leg!.routeId);
        if (r.cargo && route && rng.chance(rc.lossPerDanger * routeDanger(ctx.data, route, month))) {
          const lost = Math.ceil(r.cargo.qty * rng.range(0.3, 0.8));
          r.cargo.qty -= lost;
          logActivity(ctx, world, { day: world.day, rival: r.id, house: r.house, city: r.leg.to, good: r.cargo.good, qty: lost, kind: 'loss' });
          if (r.cargo.qty <= 0) r.cargo = null;
        }
        r.location = r.leg.to;
        r.leg = null;
      } else continue;
    }
    const here = r.location!;
    // Arrivé à destination : vendre.
    if (r.cargo && r.cargo.to === here) sellCargo(ctx, world, r);
    if (r.dest === here) r.dest = null;
    // Pas de destination : chercher une affaire.
    if (!r.dest && !r.cargo) {
      const deal = findDeal(ctx, world, r, here, month);
      if (deal) {
        buyCargo(ctx, world, r, deal.good, deal.qty, deal.to);
        r.dest = deal.to;
        r.idle = 0;
      } else if (++r.idle > 6) {
        // Rien d'intéressant : aller voir ailleurs (une ville voisine au hasard).
        const opts = ctx.routesOf(here).filter((x) => routeOpen(ctx.data, x, month));
        if (opts.length) r.dest = otherEnd(rng.pick(opts), here);
        r.idle = 0;
      }
    }
    if (r.cargo && !r.dest) r.dest = r.cargo.to;
    // Partir vers la prochaine étape.
    if (r.dest && r.dest !== here) {
      const path = rivalPath(ctx, r, here, r.dest, month);
      if (!path || !path.legs.length) { r.dest = null; continue; }
      const leg = path.legs[0];
      r.money -= leg.cost.toll + leg.cost.freight;
      r.leg = { routeId: leg.route.id, from: here, to: leg.to, days: leg.days, elapsed: 0 };
      r.location = null;
    }
    if (r.money < 0 && !r.cargo) {
      r.bankrupt = world.day;
      logActivity(ctx, world, { day: world.day, rival: r.id, house: r.house, city: r.location ?? r.home, good: '', qty: 0, kind: 'bankrupt' });
    }
  }
  // Remplacer les maisons ruinées après un temps.
  for (let i = 0; i < world.rivals.length; i++) {
    const r = world.rivals[i];
    if (r.bankrupt !== undefined && world.day - r.bankrupt >= rc.replaceAfterDays) {
      const used = new Set(world.rivals.filter((x) => x.bankrupt === undefined).map((x) => x.house));
      const free = ctx.data.rivals.filter((h) => !used.has(h.id) && h.id !== r.house);
      const h = free.length ? rng.pick(free) : ctx.data.rivals.find((x) => x.id === r.house)!;
      world.rivals[i] = newRival(ctx, rng, h.id, `${h.id}-${world.day}`);
    }
  }
}

function rivalPath(ctx: SimContext, r: RivalState, from: string, to: string, month: number): Path | null {
  const rc = ctx.data.balance.rivals;
  return shortestPath(ctx.data, from, to, { landSpeed: rc.speedKmDay, upkeepPerDay: rc.upkeepPerDay, weight: r.capacity, month }, (c) => ctx.routesOf(c));
}

/** Villes à `hops` étapes au plus (routes ouvertes). */
function nearby(ctx: SimContext, from: string, hops: number, month: number): string[] {
  const seen = new Set([from]);
  let frontier = [from];
  for (let h = 0; h < hops; h++) {
    const next: string[] = [];
    for (const c of frontier) for (const rt of ctx.routesOf(c)) {
      if (!routeOpen(ctx.data, rt, month)) continue;
      const o = otherEnd(rt, c);
      if (!seen.has(o)) { seen.add(o); next.push(o); }
    }
    frontier = next;
  }
  seen.delete(from);
  return [...seen];
}

function findDeal(ctx: SimContext, world: WorldState, r: RivalState, here: string, month: number): { good: string; qty: number; to: string } | null {
  const rc = ctx.data.balance.rivals;
  const pp = ctx.priceParams;
  const targets = nearby(ctx, here, rc.lookaheadHops, month);
  const paths = new Map<string, Path | null>();
  let best: { good: string; qty: number; to: string; score: number } | null = null;
  const H = world.cities[here];
  for (const g of ctx.goods) {
    const stock = H.stock[g.id];
    if (stock < CHUNK) continue;
    const idealH = ctx.idealOf(here, g.id);
    const bu0 = buyUnitPrice(g.base, stock, idealH, pp);
    const maxUnits = Math.min(Math.floor(r.capacity / g.weight), Math.floor(stock * 0.5));
    for (const to of targets) {
      const T = world.cities[to];
      const tax = ctx.cityById.get(to)!.tax;
      const idealT = ctx.idealOf(to, g.id);
      const su0 = sellUnitPrice(g.base, T.stock[g.id], idealT, tax, pp);
      if (su0 < bu0 * (1 + rc.minMargin)) continue;
      if (!paths.has(to)) paths.set(to, rivalPath(ctx, r, here, to, month));
      const path = paths.get(to);
      if (!path) continue;
      const keep = Math.pow(1 - g.spoilPerDay, path.days);
      // Quantité : on achète par paquets tant que la marge du paquet reste suffisante.
      let qty = 0; let spent = 0; let income = 0;
      while (qty + CHUNK <= maxUnits) {
        const b = buyUnitPrice(g.base, stock - qty - CHUNK / 2, idealH, pp) * CHUNK;
        const s = sellUnitPrice(g.base, T.stock[g.id] + qty + CHUNK / 2, idealT, tax, pp) * CHUNK * keep;
        if (s < b * (1 + rc.minMargin) || spent + b > r.money - path.cost) break;
        qty += CHUNK; spent += b; income += s;
      }
      if (!qty) continue;
      const profit = income - spent - path.cost;
      if (profit <= 0) continue;
      const score = profit / Math.max(1, path.days);
      if (!best || score > best.score) best = { good: g.id, qty, to, score };
    }
  }
  return best;
}

function buyCargo(ctx: SimContext, world: WorldState, r: RivalState, good: string, qty: number, to: string): void {
  const here = r.location!;
  const g = ctx.goodById.get(good)!;
  const st = world.cities[here];
  let cost = 0;
  for (let i = 0; i < qty; i++) cost += buyUnitPrice(g.base, st.stock[good] - i, ctx.idealOf(here, good), ctx.priceParams);
  st.stock[good] -= qty;
  r.money -= Math.ceil(cost);
  r.cargo = { good, qty, cost: Math.ceil(cost), to, from: here, day: world.day };
  logActivity(ctx, world, { day: world.day, rival: r.id, house: r.house, city: here, good, qty, kind: 'buy' });
}

function sellCargo(ctx: SimContext, world: WorldState, r: RivalState): void {
  const c = r.cargo!;
  const here = r.location!;
  const g = ctx.goodById.get(c.good)!;
  const st = world.cities[here];
  const tax = ctx.cityById.get(here)!.tax;
  const days = world.day - c.day;
  const qty = Math.floor(c.qty * Math.pow(1 - g.spoilPerDay, days));
  let income = 0;
  for (let i = 0; i < qty; i++) income += sellUnitPrice(g.base, st.stock[c.good] + i, ctx.idealOf(here, c.good), tax, ctx.priceParams);
  st.stock[c.good] += qty;
  const total = Math.floor(income);
  r.money += total;
  r.profit += total - c.cost;
  r.trades++;
  r.cargo = null;
  logActivity(ctx, world, { day: world.day, rival: r.id, house: r.house, city: here, good: c.good, qty, kind: 'sell', profit: total - c.cost });
}

export function logActivity(ctx: SimContext, world: WorldState, a: RivalActivity): void {
  world.activity.push(a);
  const max = ctx.data.balance.rivals.activityMax;
  if (world.activity.length > max) world.activity.splice(0, world.activity.length - max);
}

/** Position d'un rival en voyage (pour la carte) : route et fraction parcourue. */
export function rivalProgress(r: RivalState): number {
  return r.leg ? Math.min(1, r.leg.elapsed / r.leg.days) : 0;
}

