/** Point d'entrée navigateur. */
import '@fontsource/pirata-one/400.css';
import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/600.css';
import '@fontsource/eb-garamond/700.css';
import './ui/theme.css';
import stringsCsv from './localization/strings.csv?raw';
import { loadStrings, mergeStrings, setLanguage } from './core/i18n';
import { applyMods, baseData, validateData, type ModContent } from './core/data';
import { App } from './ui/app';
import { initTooltips } from './ui/tooltip';
import { loadSettings } from './ui/settings';

/** Les mods sont listés dans public/mods/manifest.json : { "mods": ["mon_mod"] }. */
async function loadMods(): Promise<{ mods: ModContent[]; strings: string[] }> {
  const mods: ModContent[] = []; const strings: string[] = [];
  try {
    const res = await fetch('mods/manifest.json', { cache: 'no-store' });
    if (!res.ok) return { mods, strings };
    const manifest = await res.json() as { mods?: string[] };
    for (const id of manifest.mods ?? []) {
      try {
        const m = await fetch(`mods/${id}/data.json`);
        if (m.ok) mods.push({ id, ...(await m.json()) });
        const s = await fetch(`mods/${id}/strings.csv`);
        if (s.ok) strings.push(await s.text());
      } catch (e) { console.warn(`Mod « ${id} » ignoré :`, e); }
    }
  } catch { /* pas de mods */ }
  return { mods, strings };
}

async function boot(): Promise<void> {
  loadStrings(stringsCsv);
  setLanguage(loadSettings().language);
  const { mods, strings } = await loadMods();
  for (const s of strings) mergeStrings(s);
  let data = baseData();
  if (mods.length) {
    const modded = applyMods(data, mods);
    const errors = validateData(modded);
    if (errors.length) console.warn('Mods refusés (données incohérentes) :', errors);
    else data = modded;
  }
  await Promise.all([
    document.fonts.load('20px "Pirata One"'),
    document.fonts.load('16px "EB Garamond"'),
    document.fonts.load('italic 16px "EB Garamond"'),
  ]).catch(() => undefined);
  initTooltips();
  const app = new App(data, document.getElementById('ui-layer')!);
  (window as any).__app = app;
  await app.start(document.getElementById('map-layer')!);
  document.getElementById('boot')?.remove();
}

boot().catch((e) => {
  console.error(e);
  const el = document.getElementById('boot');
  if (el) el.textContent = `Erreur au démarrage : ${(e as Error).message}`;
});
