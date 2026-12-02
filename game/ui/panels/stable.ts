/** Onglet Écurie : véhicules (progression visible : charrette → chariot). */
import { t } from '../../core/i18n';
import type { App } from '../app';
import { fmtMoney, h } from '../dom';
import { tip } from '../tooltip';

export function renderStable(app: App): HTMLElement {
  const g = app.game!;
  const cur = g.vehicle;
  return h('div', null,
    h('p', { class: 'small muted' }, t('stable.help')),
    h('div', { class: 'cards' }, g.data.vehicles.map((v) => {
      const c = g.canBuyVehicle(v.id);
      const owned = v.id === cur.id;
      const btn = owned
        ? h('span', { class: 'badge', style: { border: '1px solid var(--or)', padding: '.1rem .5rem', borderRadius: '999px' } }, t('stable.owned'))
        : h('button', { class: 'btn gold', disabled: !c.ok, onclick: () => app.game!.buyVehicle(v.id) },
          c.net >= 0 ? t('stable.buy', { n: c.net }) : t('stable.swap', { n: -c.net }));
      if (!owned && !c.ok && c.reason) tip(btn, t(c.reason));
      const delta = (a: number, b: number) => (a > b ? ' ▲' : a < b ? ' ▼' : '');
      return h('div', { class: `card ${owned ? 'sel' : ''}` },
        h('div', { class: 'card-head' }, h('h3', null, t(`vehicle.${v.id}`)), btn),
        h('div', { class: 'small muted' }, t(`vehicle.${v.id}.desc`)),
        h('div', { class: 'facts' },
          h('span', null, t('stable.capacity'), ' ', h('b', null, String(v.capacity)), delta(v.capacity, cur.capacity)),
          h('span', null, t('stable.speed'), ' ', h('b', null, `${v.speedKmDay} km/j`), delta(v.speedKmDay, cur.speedKmDay)),
          h('span', null, t('stable.upkeep'), ' ', h('b', null, fmtMoney(v.upkeepPerDay)), delta(v.upkeepPerDay, cur.upkeepPerDay)),
          h('span', null, t('stable.price'), ' ', h('b', null, fmtMoney(v.price)))),
      );
    })),
    h('p', { class: 'small muted' }, t('stable.resale', { pct: Math.round(g.data.balance.vehicleResale * 100) })),
  );
}
