/**
 * Sauvegardes : format versionné, migrations, stockage abstrait (localStorage ou mémoire).
 * Une sauvegarde auto à chaque arrivée en ville, 10 emplacements manuels.
 */
import type { GameState } from '../gameplay/state';

export const SAVE_VERSION = 2;
export const MANUAL_SLOTS = 10;
export const AUTO_SLOT = 'auto';
const PREFIX = 'lemarchand.save.';
const META_PREFIX = 'lemarchand.meta.';

export interface SaveMeta {
  slot: string;
  label: string;
  savedAt: string;
  day: number;
  dateText: string;
  money: number;
  location: string | null;
  playerName: string;
  /** Partie où le mode admin a servi. */
  admin?: boolean;
}

export interface SaveFile {
  version: number;
  meta: SaveMeta;
  state: GameState;
}

export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export class MemoryStore implements KeyValueStore {
  private m = new Map<string, string>();
  get(k: string) { return this.m.get(k) ?? null; }
  set(k: string, v: string) { this.m.set(k, v); }
  remove(k: string) { this.m.delete(k); }
}

export class BrowserStore implements KeyValueStore {
  private fallback = new MemoryStore();
  private available = (() => { try { localStorage.getItem('x'); return true; } catch { return false; } })();
  get(k: string) { return this.available ? localStorage.getItem(k) : this.fallback.get(k); }
  set(k: string, v: string) {
    if (!this.available) { this.fallback.set(k, v); return; }
    // Stockage plein : on le dit au joueur au lieu de perdre la sauvegarde en silence.
    try { localStorage.setItem(k, v); } catch { throw new Error('save.error.quota'); }
  }
  remove(k: string) { if (this.available) localStorage.removeItem(k); else this.fallback.remove(k); }
}

/**
 * Historique des prix compressé : prix × 10 en entiers, puis écarts d'un jour à l'autre codés
 * sur un caractère (≈ 1 octet par prix au lieu de 5). Les sauvegardes tiennent ainsi dans localStorage.
 */
const ALPHA = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&()*+-./:;<=>?@[]^_`{|}~';
const MID = 44;

export function packSeries(xs: number[]): string {
  if (!xs.length) return '';
  let prev = Math.round(xs[0] * 10);
  let out = prev.toString(36) + ' ';
  for (let i = 1; i < xs.length; i++) {
    const v = Math.round(xs[i] * 10);
    const d = v - prev;
    out += Math.abs(d) <= MID ? ALPHA[d + MID] : `'${d.toString(36)}'`;
    prev = v;
  }
  return out;
}

export function unpackSeries(s: string): number[] {
  if (!s) return [];
  const sp = s.indexOf(' ');
  let v = parseInt(s.slice(0, sp), 36);
  const out = [v / 10];
  for (let i = sp + 1; i < s.length; i++) {
    if (s[i] === "'") {
      const j = s.indexOf("'", i + 1);
      v += parseInt(s.slice(i + 1, j), 36);
      i = j;
    } else v += ALPHA.indexOf(s[i]) - MID;
    out.push(v / 10);
  }
  return out;
}

function packState(state: GameState): any {
  const st = JSON.parse(JSON.stringify(state));
  for (const c of Object.values<any>(st.world?.cities ?? {})) {
    for (const g of Object.keys(c.history)) c.history[g] = packSeries(c.history[g]);
  }
  st.world && (st.world.packed = true);
  return st;
}

function unpackState(st: any): void {
  if (!st.world?.packed) return;
  for (const c of Object.values<any>(st.world.cities)) {
    for (const g of Object.keys(c.history)) c.history[g] = unpackSeries(c.history[g]);
  }
  delete st.world.packed;
}

/**
 * Migrations : MIGRATIONS[n] transforme une sauvegarde de version n en version n+1.
 * v0 = format interne d'avant la Vertical Slice 0 (sans jalons, sans drapeaux, sans conseiller).
 */
export const MIGRATIONS: Record<number, (s: any) => any> = {
  0: (s) => {
    s.state.flags ??= {};
    s.state.advisorEnabled ??= true;
    s.state.player.milestones ??= [];
    s.state.player.stats ??= { totalProfit: 0, bestSale: 0, trips: 0, daysTraveled: 0, goodsTraded: {} };
    for (const lot of Object.values<any>(s.state.player.cargo ?? {})) lot.rot ??= 0;
    s.version = 1;
    return s;
  },
  /**
   * Étape 1 → étape 2 : le monde passe de 5 à 37 villes. On garde le joueur (argent, cargaison,
   * véhicule, connaissances, journal) et on reconstruit le monde à la même date avec la même graine.
   */
  1: (s) => {
    s.state.player.journey ??= null;
    if (s.state.world && !s.state.world.rivals) {
      s.state.rebuildWorldAtDay = s.state.world.day;
      s.state.world = null;
    }
    s.version = 2;
    return s;
  },
};

export function migrate(raw: any): SaveFile {
  if (!raw || typeof raw !== 'object' || !raw.state) throw new Error('save.error.corrupt');
  let s = raw;
  let v = typeof s.version === 'number' ? s.version : 0;
  if (v > SAVE_VERSION) throw new Error('save.error.newer');
  while (v < SAVE_VERSION) {
    const m = MIGRATIONS[v];
    if (!m) throw new Error('save.error.no_migration');
    s = m(s);
    v = s.version;
  }
  return s as SaveFile;
}

export class SaveManager {
  constructor(private store: KeyValueStore) {}

  write(slot: string, state: GameState, meta: Omit<SaveMeta, 'slot' | 'savedAt'>): SaveFile {
    const fullMeta: SaveMeta = { ...meta, slot, savedAt: new Date().toISOString() };
    const file = { version: SAVE_VERSION, meta: fullMeta, state: packState(state) };
    this.store.set(PREFIX + slot, JSON.stringify(file));
    this.store.set(META_PREFIX + slot, JSON.stringify(fullMeta));
    return { version: SAVE_VERSION, meta: fullMeta, state };
  }

  read(slot: string): SaveFile | null {
    const raw = this.store.get(PREFIX + slot);
    if (!raw) return null;
    let parsed: any;
    try { parsed = JSON.parse(raw); } catch { throw new Error('save.error.corrupt'); }
    const f = migrate(parsed);
    unpackState(f.state);
    return f;
  }

  readMeta(slot: string): SaveMeta | null {
    const m = this.store.get(META_PREFIX + slot);
    if (m) { try { return JSON.parse(m); } catch { /* on relit la sauvegarde complète */ } }
    try { return this.read(slot)?.meta ?? null; } catch { return null; }
  }

  remove(slot: string): void { this.store.remove(PREFIX + slot); this.store.remove(META_PREFIX + slot); }

  slots(): string[] {
    return [AUTO_SLOT, ...Array.from({ length: MANUAL_SLOTS }, (_, i) => String(i + 1))];
  }

  /** Emplacement le plus récent (pour « Continuer »). */
  latest(): SaveMeta | null {
    let best: SaveMeta | null = null;
    for (const s of this.slots()) {
      const m = this.readMeta(s);
      if (m && (!best || m.savedAt > best.savedAt)) best = m;
    }
    return best;
  }
}
