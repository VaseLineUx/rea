import { describe, expect, it } from 'vitest';
import { makeGame } from './helpers';
import type { Game } from '../gameplay/game';

function script(g: Game) {
  g.buy('hareng', 5);
  g.depart('gand');
  let guard = 0;
  while (g.player.travel && guard++ < 100) {
    const r = g.advanceTravelDay();
    if (r === 'event') {
      const c = g.choiceViews().find((v) => v.available)!;
      g.chooseEventOption(c.choice.id);
    }
  }
  g.sell('hareng', g.maxSell('hareng'));
  for (let i = 0; i < 20; i++) g.waitDay();
}

describe('aléatoire déterministe', () => {
  it('même graine + mêmes actions = même état', () => {
    const a = makeGame('SEED-42'); const b = makeGame('SEED-42');
    script(a); script(b);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });
  it('graines différentes = mondes différents', () => {
    const a = makeGame('SEED-1'); const b = makeGame('SEED-2');
    expect(JSON.stringify(a.world.cities)).not.toBe(JSON.stringify(b.world.cities));
  });
});
