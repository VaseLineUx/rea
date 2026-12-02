/**
 * Formules de prix. Fonctions pures, sans état ni affichage.
 *
 * Prix de référence : P = base × clamp((stock / idéal)^-élasticité, plancher, plafond).
 * Achat d'une unité : P(stock − i − ½) × (1 + écart/2).
 * Vente d'une unité : P(stock + i + ½) × (1 − écart/2) × (1 − taxe).
 * Acheter puis revendre au même endroit perd donc toujours de l'argent.
 */
export interface PriceParams { elasticity: number; priceFloor: number; priceCeiling: number; spread: number }

export function refPrice(base: number, stock: number, ideal: number, p: PriceParams): number {
  const ratio = Math.max(stock, 0.01) / Math.max(ideal, 0.01);
  const f = Math.pow(ratio, -p.elasticity);
  return base * Math.min(p.priceCeiling, Math.max(p.priceFloor, f));
}

export interface Quote {
  qty: number;
  total: number;      // écus, arrondi en défaveur du joueur
  unitAvg: number;
  refBefore: number;
  refAfter: number;
  unitFirst: number;  // prix de la première unité
}

export function buyUnitPrice(base: number, stock: number, ideal: number, p: PriceParams): number {
  return refPrice(base, stock - 0.5, ideal, p) * (1 + p.spread / 2);
}

export function sellUnitPrice(base: number, stock: number, ideal: number, tax: number, p: PriceParams): number {
  return refPrice(base, stock + 0.5, ideal, p) * (1 - p.spread / 2) * (1 - tax);
}

export function quoteBuy(base: number, stock: number, ideal: number, qty: number, p: PriceParams): Quote {
  let total = 0;
  for (let i = 0; i < qty; i++) total += buyUnitPrice(base, stock - i, ideal, p);
  const t = Math.ceil(total - 1e-9);
  return {
    qty, total: t, unitAvg: qty ? total / qty : 0,
    refBefore: refPrice(base, stock, ideal, p),
    refAfter: refPrice(base, stock - qty, ideal, p),
    unitFirst: buyUnitPrice(base, stock, ideal, p),
  };
}

export function quoteSell(base: number, stock: number, ideal: number, tax: number, qty: number, p: PriceParams): Quote {
  let total = 0;
  for (let i = 0; i < qty; i++) total += sellUnitPrice(base, stock + i, ideal, tax, p);
  const t = Math.floor(total + 1e-9);
  return {
    qty, total: t, unitAvg: qty ? total / qty : 0,
    refBefore: refPrice(base, stock, ideal, p),
    refAfter: refPrice(base, stock + qty, ideal, p),
    unitFirst: sellUnitPrice(base, stock, ideal, tax, p),
  };
}

/** Quantité maximale achetable avec un budget, une place et un stock donnés. */
export function maxBuyable(base: number, stock: number, ideal: number, money: number, space: number, p: PriceParams): number {
  const limit = Math.max(0, Math.min(Math.floor(stock), Math.floor(space)));
  let total = 0;
  let n = 0;
  while (n < limit) {
    const next = total + buyUnitPrice(base, stock - n, ideal, p);
    if (Math.ceil(next - 1e-9) > money) break;
    total = next; n++;
  }
  return n;
}
