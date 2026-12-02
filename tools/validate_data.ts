/** Vérifie les données du jeu (et les mods activés) : npm run validate */
import { existsSync, readFileSync } from 'node:fs';
import { applyMods, baseData, validateData, type ModContent } from '../game/core/data';
import { parseCsv } from '../game/core/i18n';

let data = baseData();
const manifest = 'public/mods/manifest.json';
if (existsSync(manifest)) {
  const ids: string[] = JSON.parse(readFileSync(manifest, 'utf8')).mods ?? [];
  const mods: ModContent[] = ids.map((id) => ({ id, ...JSON.parse(readFileSync(`public/mods/${id}/data.json`, 'utf8')) }));
  data = applyMods(data, mods);
}
const errors = validateData(data);

// Toutes les clés de texte attendues par les données existent-elles ?
const rows = parseCsv(readFileSync('game/localization/strings.csv', 'utf8'));
const keys = new Set(rows.slice(1).map((r) => r[0]));
const need: string[] = [];
for (const g of data.goods) need.push(`good.${g.id}`, `good.${g.id}.unit`, `good.${g.id}.units`, `good.${g.id}.desc`);
for (const c of data.cities) { need.push(`city.${c.id}`, `origin.${c.id}`, `region.${c.region}`); for (const f of c.fairs) need.push(`fair.${f.id}`); }
for (const v of data.vehicles) need.push(`vehicle.${v.id}`, `vehicle.${v.id}.desc`);
for (const r of data.recipes) need.push(`recipe.${r.id}`);
for (const m of data.milestones) need.push(`milestone.${m.id}`);
for (const r of data.routes) need.push(`terrain.${r.terrain}`, `route.type.${r.type}`);
for (const e of data.events) {
  need.push(`event.${e.id}.title`, `event.${e.id}.text`);
  for (const c of e.choices) { need.push(`event.${e.id}.${c.id}`); for (const o of c.outcomes) need.push(`event.${e.id}.out.${o.id}`); }
}
for (const l of data.map.labels) need.push(l.key);
for (const k of need) if (!keys.has(k)) errors.push(`texte manquant : ${k}`);
const dupes = rows.slice(1).map((r) => r[0]).filter((k, i, a) => a.indexOf(k) !== i);
for (const d of dupes) errors.push(`clé de texte en double : ${d}`);

if (errors.length) { console.error(`✗ ${errors.length} erreur(s) :\n- ` + errors.join('\n- ')); process.exit(1); }
console.log(`✓ Données valides : ${data.cities.length} villes, ${data.goods.length} marchandises, ${data.routes.length} routes, ${data.events.length} événements, ${keys.size} textes.`);
