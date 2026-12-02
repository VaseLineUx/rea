/**
 * Sauvegardes : format versionné, migrations, stockage abstrait (localStorage ou mémoire).
 * Une sauvegarde auto à chaque arrivée en ville, 10 emplacements manuels.
 */
import type { GameState } from '../gameplay/state';

export const SAVE_VERSION = 1;
export const MANUAL_SLOTS = 10;
export const AUTO_SLOT = 'auto';
const PREFIX = 'lemarchand.save.';

export interface SaveMeta {
  slot: string;
  label: string;
  savedAt: string;
  day: number;
  dateText: string;
  money: number;
  location: string | null;
  playerName: string;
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
  get(k: string) { try { return localStorage.getItem(k); } catch { return this.fallback.get(k); } }
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { this.fallback.set(k, v); } }
  remove(k: string) { try { localStorage.removeItem(k); } catch { this.fallback.remove(k); } }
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
    const file: SaveFile = {
      version: SAVE_VERSION,
      meta: { ...meta, slot, savedAt: new Date().toISOString() },
      state: JSON.parse(JSON.stringify(state)),
    };
    this.store.set(PREFIX + slot, JSON.stringify(file));
    return file;
  }

  read(slot: string): SaveFile | null {
    const raw = this.store.get(PREFIX + slot);
    if (!raw) return null;
    return migrate(JSON.parse(raw));
  }

  readMeta(slot: string): SaveMeta | null {
    try { return this.read(slot)?.meta ?? null; } catch { return null; }
  }

  remove(slot: string): void { this.store.remove(PREFIX + slot); }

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
