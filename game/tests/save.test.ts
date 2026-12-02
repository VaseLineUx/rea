import { describe, expect, it } from 'vitest';
import { MemoryStore, migrate, SaveManager, SAVE_VERSION } from '../core/save';
import { Game } from '../gameplay/game';
import { makeGame } from './helpers';

describe('sauvegardes', () => {
  it('aller-retour sans perte', () => {
    const g = makeGame('SAVE');
    g.buy('laine', 3);
    const sm = new SaveManager(new MemoryStore());
    sm.write('1', g.state, { label: 'test', day: g.day, dateText: '', money: g.player.money, location: g.player.location, playerName: 'x' });
    const f = sm.read('1')!;
    const g2 = new Game(g.ctx, f.state);
    expect(JSON.stringify(g2.state)).toBe(JSON.stringify(g.state));
    // La partie rechargée continue de façon identique.
    for (let i = 0; i < 10; i++) { g.waitDay(); g2.waitDay(); }
    expect(JSON.stringify(g2.state)).toBe(JSON.stringify(g.state));
  });
  it('migre une sauvegarde v0', () => {
    const g = makeGame('OLD');
    const old: any = { meta: {}, state: JSON.parse(JSON.stringify(g.state)) };
    delete old.state.flags; delete old.state.player.milestones; delete old.state.player.stats;
    const m = migrate(old);
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.state.player.milestones).toEqual([]);
    expect(m.state.flags).toEqual({});
  });
  it('refuse une sauvegarde plus récente ou corrompue', () => {
    expect(() => migrate({ version: 999, state: {} })).toThrow();
    expect(() => migrate(null)).toThrow();
  });
  it('liste 1 emplacement auto + 10 manuels', () => {
    expect(new SaveManager(new MemoryStore()).slots().length).toBe(11);
  });
});
