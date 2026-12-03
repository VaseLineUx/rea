/**
 * Simulation d'équilibrage : fait jouer N parties par une IA simple (qui ne voit que ce que voit le joueur)
 * et écrit un rapport : fortune médiane à 1 et 5 ans (20 avec --years 20), routes trop rentables,
 * marchandises jamais utilisées, temps pour acheter les véhicules.
 *
 *   npm run balance -- --games 1000 --years 5
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { baseData } from '../game/core/data';
import { SimContext } from '../game/sim/world';
import { Game } from '../game/gameplay/game';
import { Rng } from '../game/core/rng';

const args = process.argv.slice(2);
const arg = (name: string, def: number) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : def;
};
const GAMES = arg('games', 200);
const YEARS = arg('years', 5);
const MIN_PER_TRIP = 1.5; // estimation : une étape de voyage ≈ 1,5 min de jeu réel

interface TripRecord { good: string; from: string; to: string; cost: number; revenue: number; days: number; maxDanger: number }
interface GameResult {
  worthAt: Record<number, number>;
  trips: TripRecord[];
  firstVehicle: Record<string, { day: number; legs: number }>;
  traded: Record<string, number>;
  bankrupt: boolean;
  rivals?: { money: number; bankrupt: boolean; trades: number }[];
  rivalBankruptcies?: number;
  origin?: string;
  seed?: string;
}

function playOne(seed: string, ctx: SimContext): GameResult {
  const origins = ctx.data.cities.map((c) => c.id);
  const rng = new Rng(`ai:${seed}`);
  const g = Game.newGame(ctx, { name: 'IA', origin: rng.pick(origins), seed, difficulty: 'marchand' });
  const checkpoints = [365, 365 * 5, 365 * 20].filter((d) => d <= YEARS * 365);
  const res: GameResult = { worthAt: {}, trips: [], firstVehicle: {}, traded: {}, bankrupt: false };
  let target: string | null = null;
  let open: { good: string; from: string; cost: number; startDay: number; maxDanger: number; travelCost: number } | null = null;
  let legs = 0;
  let idleDays = 0;
  let guard = 0;
  const ruined = new Set<string>(); // faillites de rivaux (la maison reste 60 jours dans la liste avant d'être remplacée)
  const trace = process.env.TRACE === seed;
  while (g.day < YEARS * 365 && guard++ < 200000) {
    if (trace && guard % 10 === 0) console.error(g.day, Math.round(g.player.money), Math.round(g.netWorth()), g.player.location, g.player.vehicle, JSON.stringify(Object.fromEntries(Object.entries(g.player.cargo).map(([k, v]) => [k, v.qty]))), target);
    for (const r of g.world.rivals) if (r.bankrupt !== undefined) ruined.add(`${r.id}@${r.bankrupt}`);
    for (const d of checkpoints) if (g.day >= d && res.worthAt[d] === undefined) res.worthAt[d] = g.netWorth();
    const here = g.player.location!;
    // 1. Arrivé à destination : tout vendre.
    if (!target || here === target) {
      let revenue = 0;
      for (const good of Object.keys(g.player.cargo)) {
        const n = g.maxSell(good);
        if (n <= 0) continue;
        const q = g.sell(good, n);
        if (q) revenue += q.total;
        res.traded[good] = (res.traded[good] ?? 0) + n;
      }
      if (open && here !== open.from) {
        res.trips.push({ good: open.good, from: open.from, to: here, cost: open.cost + open.travelCost, revenue, days: g.day - open.startDay, maxDanger: open.maxDanger });
      }
      open = null;
      target = null;
      g.cancelJourney();
      // 2. Améliorer le véhicule si la bourse le permet largement.
      for (const v of g.data.vehicles) {
        if (v.price > g.vehicle.price && g.player.money > v.price * 1.4 + 150 && g.canBuyVehicle(v.id).ok) {
          g.buyVehicle(v.id);
          if (!res.firstVehicle[v.id]) res.firstVehicle[v.id] = { day: g.day, legs };
        }
      }
      // 2b. Sans le sou et sans marchandise : revendre l'attelage pour retrouver un fonds de roulement
      //     (ce que ferait un joueur à l'écurie plutôt que de nourrir un cheval à vide).
      if (g.player.money < 40 && Object.keys(g.player.cargo).length === 0 && g.vehicle.price > 0) {
        const cheaper = g.data.vehicles.filter((v) => v.price < g.vehicle.price).sort((a, b) => a.price - b.price)[0];
        if (cheaper && g.canBuyVehicle(cheaper.id).ok) g.buyVehicle(cheaper.id);
      }
      // 3. Choisir la meilleure affaire connue.
      const deal = g.advisor(1)[0];
      if (deal) {
        const before = g.player.money;
        if (g.buy(deal.good, deal.qty)) {
          open = { good: deal.good, from: here, cost: before - g.player.money, startDay: g.day, maxDanger: 0, travelCost: 0 };
          target = deal.to;
          // Compléter la cargaison avec d'autres marchandises pour la même destination.
          for (let k = 0; k < 3; k++) {
            const extra = g.advisor(8).find((d) => d.to === target && d.good !== deal.good && d.profit > 5);
            const b2 = g.player.money;
            if (!extra || !g.buy(extra.good, extra.qty)) break;
            open.cost += b2 - g.player.money;
          }
        }
      }
      if (!target) {
        // Explorer pour rafraîchir les informations (la plus vieille, ou inconnue, d'abord)
        const neigh = g.neighbours(here).filter((n) => g.planTrip(n)?.open);
        neigh.sort((a, b) => (g.knowledgeAge(b) ?? 999) - (g.knowledgeAge(a) ?? 999));
        target = neigh[0] ?? null;
      }
    }
    if (!target) { g.waitDay(); continue; }
    // 4. Prochaine étape vers la cible (voyage en plusieurs étapes).
    const plan = g.planJourney(target);
    if (!plan) { target = null; g.waitDay(); continue; }
    if (!plan.affordable) {
      // Sans le sou : travailler sur les quais jusqu'à pouvoir partir.
      g.workDay();
      if (++idleDays > 90) res.bankrupt = true;
      continue;
    }
    idleDays = 0;
    const leg = plan.legs[0];
    if (open) { open.travelCost += leg.cost; open.maxDanger = Math.max(open.maxDanger, leg.danger); }
    g.depart(leg.to, leg.route.id);
    legs++;
    while (g.player.travel) {
      if (g.advanceTravelDay() === 'event') {
        const options = g.choiceViews().filter((v) => v.available);
        g.chooseEventOption(rng.pick(options).choice.id);
      }
    }
  }
  for (const d of checkpoints) if (res.worthAt[d] === undefined) res.worthAt[d] = g.netWorth();
  res.rivals = g.world.rivals.map((r) => ({ money: r.money, bankrupt: r.bankrupt !== undefined, trades: r.trades }));
  res.rivalBankruptcies = ruined.size;
  res.origin = g.state.player.origin ?? '';
  res.seed = seed;
  return res;
}

function pct(arr: number[], p: number): number {
  if (!arr.length) return NaN;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

const t0 = Date.now();
const ctx = new SimContext(baseData());
const results: GameResult[] = [];
for (let i = 0; i < GAMES; i++) {
  results.push(playOne(`BAL-${i}`, ctx));
  if ((i + 1) % Math.max(1, Math.floor(GAMES / 10)) === 0) process.stdout.write(`${i + 1}/${GAMES} `);
}
process.stdout.write('\n');

const lines: string[] = [];
const out = (s = '') => { lines.push(s); console.log(s); };
out(`# Rapport d'équilibrage — ${new Date().toISOString().slice(0, 10)}`);
out();
out(`${GAMES} parties × ${YEARS} ans, IA « meilleure affaire connue » (informations du joueur uniquement). Durée : ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
out();
out('## Fortune (écus)');
out('| Échéance | p10 | médiane | p90 |');
out('|---|---:|---:|---:|');
for (const d of Object.keys(results[0].worthAt).map(Number)) {
  const v = results.map((r) => r.worthAt[d]);
  out(`| ${d / 365} an(s) | ${pct(v, 0.1)} | ${pct(v, 0.5)} | ${pct(v, 0.9)} |`);
}
out();
{
  const last = Math.max(...Object.keys(results[0].worthAt).map(Number));
  const poor = [...results].sort((a, b) => a.worthAt[last] - b.worthAt[last]).slice(0, Math.max(3, Math.round(results.length / 10)));
  out(`Parties les plus pauvres (ville de départ : fortune finale) : ${poor.map((r) => `${r.origin} ${Math.round(r.worthAt[last])} (${r.seed})`).join(' · ')}`);
}
out(`Parties bloquées (plus de 90 jours sans pouvoir partir) : ${results.filter((r) => r.bankrupt).length}`);
out();
out('## Progression');
for (const v of ctx.data.vehicles.filter((x) => x.price > 0)) {
  const got = results.map((r) => r.firstVehicle[v.id]).filter(Boolean);
  const days = got.map((x) => x!.day), legs = got.map((x) => x!.legs);
  out(`- **${v.id}** : obtenu dans ${got.length}/${GAMES} parties · médiane jour ${pct(days, 0.5) ?? '—'} · ≈ ${(pct(legs, 0.5) * MIN_PER_TRIP / 60).toFixed(1)} h de jeu (${pct(legs, 0.5)} étapes)`);
}
out();
out('## Voyages (marge réalisée = (ventes − achats − frais de route) / (achats + frais), marchandise principale indiquée)');
const byRoute = new Map<string, TripRecord[]>();
for (const r of results) for (const tr of r.trips) {
  const k = `${tr.good} ${tr.from}→${tr.to}`;
  (byRoute.get(k) ?? byRoute.set(k, []).get(k)!).push(tr);
}
out('| Route | voyages | marge médiane | marge max | danger max |');
out('|---|---:|---:|---:|---:|');
const flagged: string[] = [];
const rows = [...byRoute.entries()].map(([k, trs]) => {
  const m = trs.map((x) => (x.revenue - x.cost) / Math.max(1, x.cost));
  return { k, n: trs.length, med: pct(m, 0.5), max: pct(m, 0.98), danger: Math.max(...trs.map((x) => x.maxDanger)) };
}).sort((a, b) => b.n - a.n);
for (const r of rows.slice(0, 25)) out(`| ${r.k} | ${r.n} | ${(r.med * 100).toFixed(0)} % | ${(r.max * 100).toFixed(0)} % | ${r.danger} |`);
for (const r of rows) if (r.max > 1.5 && r.danger === 0 && r.n >= 5) flagged.push(`${r.k} (max ${(r.max * 100).toFixed(0)} %, sans danger)`);
out();
const all = results.flatMap((r) => r.trips.map((x) => (x.revenue - x.cost) / Math.max(1, x.cost)));
out(`Marge médiane de tous les voyages : **${(pct(all, 0.5) * 100).toFixed(0)} %** (cible 20–40 % en début de partie).`);
out();
out('## Alertes');
out(flagged.length ? flagged.map((f) => `- ⚠ Route trop rentable sans risque : ${f}`).join('\n') : '- Aucune route > 150 % sans risque.');
const unused = ctx.goods.map((g) => g.id).filter((g) => results.every((r) => !r.traded[g]));
out(unused.length ? `- ⚠ Marchandises jamais utilisées : ${unused.join(', ')}` : '- Toutes les marchandises sont utilisées.');
const rv = results.flatMap((r) => r.rivals ?? []);
out(`- Rivaux en fin de partie : fortune médiane ${Math.round(pct(rv.map((r) => r.money), 0.5))} écus (p10 ${Math.round(pct(rv.map((r) => r.money), 0.1))}, p90 ${Math.round(pct(rv.map((r) => r.money), 0.9))}), ${rv.filter((r) => r.bankrupt).length}/${rv.length} en faillite à la fin, ${(results.reduce((a, r) => a + (r.rivalBankruptcies ?? 0), 0) / results.length).toFixed(1)} faillites par partie, ${Math.round(pct(rv.map((r) => r.trades), 0.5))} ventes médianes.`);
const usage = ctx.goods.map((g) => `${g.id} ${results.reduce((a, r) => a + (r.traded[g.id] ?? 0), 0)}`).join(' · ');
out(`- Volumes échangés : ${usage}`);

mkdirSync('tools/out', { recursive: true });
writeFileSync('tools/out/balance_report.md', lines.join('\n') + '\n');
console.log('\nRapport écrit dans tools/out/balance_report.md');
