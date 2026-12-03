/** Types de l'état de partie (tout ce qui est sauvegardé). */
import type { RngState } from '../core/rng';
import type { WorldState } from '../sim/world';

export type Difficulty = 'pelerin' | 'marchand' | 'hanseatique' | 'usurier';
export const DIFFICULTIES: Difficulty[] = ['pelerin', 'marchand', 'hanseatique', 'usurier'];

export interface CargoLot {
  qty: number;
  /** Total payé pour ce lot (le coût moyen monte si une partie se gâte). */
  cost: number;
  /** Pourriture accumulée (fraction d'unité). */
  rot: number;
}

/** Ce que le joueur sait d'un marché (brouillard d'information). */
export interface KnownMarket {
  day: number;
  stock: Record<string, number>;
  ref: Record<string, number>;
  buy: Record<string, number>;
  sell: Record<string, number>;
}

export type JournalKind = 'commerce' | 'voyage' | 'evenement' | 'jalon' | 'systeme';

export interface JournalEntry {
  day: number;
  kind: JournalKind;
  key: string;
  params?: Record<string, string | number>;
}

export interface EffectSummary {
  money: number;
  days: number;
  lost: Record<string, number>;
  gained: Record<string, number>;
  revealed?: string;
}

export interface PendingEvent {
  eventId: string;
  result?: { choiceId: string; outcomeId: string; summary: EffectSummary };
}

export interface TravelState {
  routeId: string;
  from: string;
  to: string;
  days: number;
  elapsed: number;
  eventsFired: number;
  event: PendingEvent | null;
}

export interface PlayerStats {
  totalProfit: number;
  bestSale: number;
  trips: number;
  daysTraveled: number;
  goodsTraded: Record<string, number>;
}

export interface PlayerState {
  name: string;
  origin: string;
  money: number;
  vehicle: string;
  cargo: Record<string, CargoLot>;
  location: string | null;
  travel: TravelState | null;
  /** Voyage en plusieurs étapes : destination finale. */
  journey: { dest: string } | null;
  knowledge: Record<string, KnownMarket>;
  visited: string[];
  milestones: string[];
  stats: PlayerStats;
}

export interface GameState {
  seed: string;
  difficulty: Difficulty;
  advisorEnabled: boolean;
  world: WorldState;
  player: PlayerState;
  /** Flux aléatoire des événements du joueur (séparé de celui du monde). */
  rng: RngState;
  journal: JournalEntry[];
  /** Aides contextuelles déjà vues, etc. */
  flags: Record<string, boolean>;
  /** Mode admin : `used` marque la partie dès le premier pouvoir utilisé (affiché dans les sauvegardes et les statistiques). */
  admin?: { used: boolean; noEvents: boolean };
  /** Sauvegarde convertie depuis une version au monde plus petit : monde à reconstruire à ce jour. */
  rebuildWorldAtDay?: number;
}
