/**
 * Génère la géographie de la carte (game/data/geo.json) à partir de Natural Earth (domaine public),
 * via le paquet world-atlas. Découpe la zone Europe–Méditerranée et simplifie les côtes.
 *   npx tsx tools/build_map.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';

const BOUNDS = { lonMin: -14, lonMax: 46, latMin: 27, latMax: 66 };
const topo = JSON.parse(readFileSync('node_modules/world-atlas/land-50m.json', 'utf8'));
const land = feature(topo, topo.objects.land) as any;

type P = [number, number];
const inBox = (p: P, m = 4) => p[0] > BOUNDS.lonMin - m && p[0] < BOUNDS.lonMax + m && p[1] > BOUNDS.latMin - m && p[1] < BOUNDS.latMax + m;

/** Douglas-Peucker. */
function simplify(pts: P[], eps: number): P[] {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1, dmax = 0;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / L;
      if (d > dmax) { dmax = d; best = i; }
    }
    if (dmax > eps && best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const polys: P[][] = [];
for (const f of land.features) {
  const geoms = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of geoms) {
    const ring: P[] = poly[0];
    if (!ring.some((p) => inBox(p, 0))) continue;
    // Bornes du polygone : on ignore les îlots minuscules.
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    for (const [x, y] of ring) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
    if ((maxx - minx) * (maxy - miny) < 0.03) continue;
    // Les grands continents sont coupés à la zone (avec marge) pour alléger le fichier.
    const clipped = ring.map(([x, y]) => [Math.max(BOUNDS.lonMin - 6, Math.min(BOUNDS.lonMax + 6, x)), Math.max(BOUNDS.latMin - 6, Math.min(BOUNDS.latMax + 6, y))] as P);
    // Anneau fermé : on le coupe en deux au point le plus éloigné du départ avant de simplifier.
    const open = clipped.slice(0, -1);
    let far = 1, fd = 0;
    for (let i = 1; i < open.length; i++) { const d = Math.hypot(open[i][0] - open[0][0], open[i][1] - open[0][1]); if (d > fd) { fd = d; far = i; } }
    const half1 = simplify(open.slice(0, far + 1), 0.035), half2 = simplify([...open.slice(far), open[0]], 0.035);
    const s = [...half1, ...half2.slice(1, -1)].map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100] as P);
    if (s.length >= 4) polys.push(s); else if (process.env.DBG) console.log("drop", ring.length, s.length);
  }
}
const pts = polys.reduce((a, p) => a + p.length, 0);
writeFileSync('game/data/geo.json', JSON.stringify({ source: 'Natural Earth 1:50m (domaine public) via world-atlas', bounds: BOUNDS, land: polys }));
console.log(`${polys.length} polygones, ${pts} points`);
