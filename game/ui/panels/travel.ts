/** Onglet Voyager (choix d'une route) et vue « en route ». */
import { t } from '../../core/i18n';
import { quoteSell } from '../../sim/economy';
import type { App } from '../app';
import { fmtAge, fmtInt, fmtMoney, fmtPct, goodQty, h, tp } from '../dom';
import { tip } from '../tooltip';

function dangerDots(n: number): HTMLElement {
  return h('span', { class: 'danger', 'aria-label': t('travel.danger_aria', { n }) },
    Array.from({ length: 5 }, (_, i) => h('i', { class: i < n ? 'on' : '' })));
}

export function renderTravel(app: App): HTMLElement {
  const g = app.game!;
  const from = g.player.location!;
  const wrap = h('div');
  wrap.append(app.hintBox('hint.travel') ?? '');
  const dests = g.routesFrom(from).map((r) => (r.a === from ? r.b : r.a));
  if (app.selectedDest && !dests.includes(app.selectedDest)) {
    const path = g.pathDays(from, app.selectedDest);
    const via = dests.find((d) => g.pathDays(d, app.selectedDest!)?.days === (path?.days ?? 0) - g.travelDays(g.routeBetween(from, d)!));
    wrap.append(h('div', { class: 'hint' }, tp('travel.no_direct', { city: `city.${app.selectedDest}`, via: via ? `city.${via}` : '' })));
  }
  const cards = h('div', { class: 'cards' });
  for (const to of dests) {
    const plan = g.planTrip(to)!;
    const k = g.player.knowledge[to];
    const age = g.knowledgeAge(to);
    // Valeur estimée de la cargaison actuelle là-bas (selon les dernières nouvelles)
    let cargoValue = 0;
    if (k) {
      const tax = g.ctx.cityById.get(to)!.tax;
      for (const [good, lot] of Object.entries(g.player.cargo)) {
        const gd = g.ctx.goodById.get(good)!;
        cargoValue += quoteSell(gd.base, k.stock[good], g.ctx.idealOf(to, good), tax, Math.floor(lot.qty - (plan.spoil[good] ?? 0)), g.ctx.priceParams).total;
      }
    }
    const spoilList = Object.entries(plan.spoil).filter(([, n]) => n > 0);
    const r = plan.route;
    const dangerEl = h('span', null, dangerDots(r.danger), ' ', t(`danger.${r.danger}`));
    tip(dangerEl, () => h('div', null,
      h('div', { class: 'tt-title' }, t('travel.danger_title')),
      h('div', null, t('travel.danger_help', { p: fmtPct(g.dailyIncidentChance(r)), total: fmtPct(plan.incidentChance) })),
      h('div', { class: 'small muted' }, t(`danger.${r.danger}.desc`))));
    const costEl = h('span', null, t('travel.cost'), ' ', h('b', null, fmtMoney(plan.cost)));
    tip(costEl, () => h('div', null,
      h('div', { class: 'tt-row' }, t('travel.cost_upkeep', { days: plan.days, n: g.vehicle.upkeepPerDay }), h('b', null, fmtMoney(plan.upkeep))),
      h('div', { class: 'tt-row' }, t('travel.cost_toll'), h('b', null, fmtMoney(plan.toll)))));
    const daysEl = h('span', null, t('travel.days'), ' ', h('b', null, String(plan.days)));
    tip(daysEl, t('travel.days_help', { km: r.km, speed: g.vehicle.speedKmDay }));
    const btn = h('button', { class: 'btn primary', disabled: !plan.affordable, onclick: () => app.depart(to) }, t('travel.go'));
    if (!plan.affordable) tip(btn, t('travel.cant_afford', { n: plan.cost }));
    const card = h('div', { class: `card ${app.selectedDest === to ? 'sel' : ''}`, onmouseenter: () => { app.map.setState({ selected: to }); }, onmouseleave: () => app.map.setState({ selected: app.selectedDest }) },
      h('div', { class: 'card-head' }, h('h3', null, t(`city.${to}`)), h('span', { class: 'small muted' }, t(`route.type.${r.type}`), ' · ', t(`terrain.${r.terrain}`)), btn),
      h('div', { class: 'facts' },
        h('span', null, t('travel.distance'), ' ', h('b', null, `${r.km} km`)), daysEl, costEl, dangerEl),
      h('div', { class: 'facts small' },
        h('span', null, t('travel.info_age'), ' ', h('b', null, age === null ? t('travel.unknown') : fmtAge(age))),
        g.hasCargo() && k ? h('span', null, t('travel.cargo_value'), ' ', h('b', null, fmtMoney(cargoValue))) : null),
      spoilList.length ? h('div', { class: 'small warn' }, t('travel.spoil', { list: spoilList.map(([good, n]) => goodQty(good, n)).join(', ') })) : null,
    );
    cards.append(card);
  }
  wrap.append(cards);
  wrap.append(h('p', { class: 'small muted' }, t('travel.map_hint')));
  return wrap;
}

export function renderEnRoute(app: App): HTMLElement {
  const g = app.game!;
  const tr = g.player.travel!;
  const route = g.data.routes.find((r) => r.id === tr.routeId)!;
  const speeds = [1, 2, 4, 8];
  return h('div', { class: 'travel-box' },
    h('div', null, h('h3', null, tp('travel.enroute', { from: `city.${tr.from}`, to: `city.${tr.to}` })),
      h('div', { class: 'small muted' }, t('travel.day_of', { n: Math.min(tr.elapsed + 1, tr.days), total: tr.days }), ' · ',
        t(`route.type.${route.type}`), ' · ', t(`danger.${route.danger}`))),
    h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(tr.days), 'aria-valuenow': String(tr.elapsed) },
      h('i', { style: { width: `${g.travelProgress() * 100}%` } })),
    h('div', { class: 'speed', role: 'group', 'aria-label': t('travel.speed') },
      h('button', { class: 'btn small', 'aria-pressed': String(app.paused), onclick: () => app.togglePause() }, app.paused ? t('travel.resume') : t('travel.pause'), h('kbd', null, t('key.space'))),
      speeds.map((s, i) => h('button', { class: 'btn small', 'aria-pressed': String(!app.paused && app.speed === s), onclick: () => app.setSpeed(s) }, `×${s}`, h('kbd', null, String(i + 1))))),
    h('div', { class: 'facts' },
      h('span', null, t('travel.upkeep_day'), ' ', h('b', null, fmtMoney(g.vehicle.upkeepPerDay))),
      h('span', null, t('travel.events_so_far'), ' ', h('b', null, `${tr.eventsFired}/${g.data.balance.travel.maxEventsPerTrip}`))),
    h('div', null, h('h3', null, t('travel.cargo')),
      g.hasCargo()
        ? h('ul', { class: 'log' }, Object.entries(g.player.cargo).map(([good, lot]) =>
          h('li', null, h('span', { class: 'when' }, t(`good.${good}`)), h('span', null, goodQty(good, lot.qty),
            g.ctx.goodById.get(good)!.spoilPerDay > 0 ? h('span', { class: 'small warn' }, ' · ', t('travel.perishable')) : null))))
        : h('p', { class: 'muted' }, t('cargo.empty'))),
    h('p', { class: 'small muted' }, t('travel.enroute_hint', { n: fmtInt(g.player.money) })),
  );
}
