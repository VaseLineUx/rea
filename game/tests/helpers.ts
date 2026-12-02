import { baseData } from '../core/data';
import { SimContext } from '../sim/world';
import { Game } from '../gameplay/game';

export function makeCtx() { return new SimContext(baseData()); }
export function makeGame(seed = 'TEST-1', origin = 'bruges') {
  return Game.newGame(makeCtx(), { name: 'Testeur', origin, seed, difficulty: 'marchand' });
}
