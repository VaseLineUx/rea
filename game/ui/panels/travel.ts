/** Onglet Voyager (étapes voisines, voyages lointains en plusieurs étapes) et vue « en route ». */
import { t } from '../../core/i18n';
import { quoteSell } from '../../sim/economy';
import type { App } from '../app';
import type { JourneyPlan, TripPlan } from '../../gameplay/game';
import { fmtAge, fmtInt, fmtMoney, fmtPct, goodQty, h, tp } from '../dom';
import { tip } from '../tooltip';

function dangerDots(n: number): HTMLElement {
  return h('span', { class: 'danger', 'aria-label': t('travel.danger_aria', { n }) },
    Array.from({ length: 5 }, (_, i) => h('i', { class: i < n ? 'on' : '' })));
}

const TYPE_GLYPH: Record<string, string> = { land: '🐎', river: '⛵', sea: '⚓' };

/** Valeur estimée de la cargaison à destination (selon les dernières nouvelles). */
function cargoValueAt(app: App, to: string, spoil: Record<string, number>): number | null {
  const g = app.game!;
  const k = g.player.knowledge[to];
  if (!k || !g.hasCargo()) return null;
  const tax = g.ctx.cityById.get(to)!.tax;
  let v = 0;
  for (const [good, lot] of Object.entries(g.player.cargo)) {
    const gd = g.ctx.goodById.get(good)!;
    v += quoteSell(gd.base, k.stock[good], g.ctx.idealOf(to, good), tax, Math.floor(lot.qty - (spoil[good] ?? 0)), g.ctx.priceParams).total;
  }
  return v;
}

function costTip(app: App, el: HTMLElement, p: { upkeep: number; toll: number; freight: number; days: number }): void {
  const g = app.game!;
  tip(el, () => h('div', null,
    h('div', { class: 'tt-row' }, t('travel.cost_upkeep', { days: p.days, n: g.vehicle.upkeepPerDay }), h('b', null, fmtMoney(p.upkeep))),
    h('div', { class: 'tt-row' }, t('travel.cost_toll'), h('b', null, fmtMoney(p.toll))),
    p.freight ? h('div', { class: 'tt-row' }, t('travel.cost_freight'), h('b', null, fmtMoney(p.freight))) : null,
    p.freight ? h('div', { class: 'small muted' }, t('travel.freight_help')) : null));
}

function infoFacts(app: App, to: string, spoil: Record<string, number>): HTMLElement {
  const g = app.game!;
  const age = g.knowledgeAge(to);
  const value = cargoValueAt(app, to, spoil);
  return h('div', { class: 'facts small' },
    h('span', null, t('travel.info_age'), ' ', h('b', null, age === null ? t('travel.unknown') : fmtAge(age))),
    value !== null ? h('span', null, t('travel.cargo_value'), ' ', h('b', null, fmtMoney(value))) : null);
}

function spoilLine(spoil: Record<string, number>): HTMLElement | null {
  const list = Object.entries(spoil).filter(([, n]) => n > 0);
  return list.length ? h('div', { class: 'small warn' }, t('travel.spoil', { list: list.map(([good, n]) => goodQty(good, n)).join(', ') })) : null;
}

function legCard(app: App, plan: TripPlan): HTMLElement {
  const g = app.game!;
  const r = plan.route;
  const to = plan.to;
  const dangerEl = h('span', null, dangerDots(plan.danger), ' ', t(`danger.${plan.danger}`));
  tip(dangerEl, () => h('div', null,
    h('div', { class: 'tt-title' }, t('travel.danger_title')),
    h('div', null, t('travel.danger_help', { p: fmtPct(g.dailyIncidentChance(r)), total: fmtPct(plan.incidentChance) })),
    plan.danger > r.danger ? h('div', { class: 'small warn' }, t('travel.danger_winter')) : null,
    h('div', { class: 'small muted' }, t(`danger.${plan.danger}.desc`))));
  const costEl = h('span', null, t('travel.cost'), ' ', h('b', null, fmtMoney(plan.cost)));
  costTip(app, costEl, plan);
  const daysEl = h('span', null, t('travel.days'), ' ', h('b', null, String(plan.days)));
  tip(daysEl, r.type === 'land' ? t('travel.days_help', { km: r.km, speed: g.vehicle.speedKmDay })
    : t(`travel.days_help_${r.type}`, { km: r.km }));
  const btn = h('button', { class: 'btn primary', disabled: !plan.affordable || !plan.open, onclick: () => app.depart(to, r.id) }, t('travel.go'));
  if (!plan.open) tip(btn, t('travel.closed_help'));
  else if (!plan.affordable) tip(btn, t('travel.cant_afford', { n: plan.cost }));
  return h('div', {
    class: `card ${app.selectedDest === to ? 'sel' : ''} ${plan.open ? '' : 'closed'}`,
    onmouseenter: () => app.map.setState({ selected: to, plan: [r.id] }),
    onmouseleave: () => app.refreshMapPlan(),
  },
  h('div', { class: 'card-head' },
    h('h3', null, t(`city.${to}`)),
    h('span', { class: 'small muted' }, `${TYPE_GLYPH[r.type]} ${t(`route.type.${r.type}`)} · ${t(`terrain.${r.terrain}`)}`),
    btn),
  plan.open ? null : h('div', { class: 'small warn' }, t('travel.closed')),
  h('div', { class: 'facts' },
    h('span', null, t('travel.distance'), ' ', h('b', null, `${r.km} km`)), daysEl, costEl, dangerEl),
  infoFacts(app, to, plan.spoil),
  spoilLine(plan.spoil));
}

function journeyCard(app: App, plan: JourneyPlan, active: boolean): HTMLElement {
  const maxDanger = Math.max(...plan.legs.map((l) => l.danger));
  const costEl = h('span', null, t('travel.cost'), ' ', h('b', null, fmtMoney(plan.cost)));
  costTip(app, costEl, {
    days: plan.days, upkeep: plan.legs.reduce((a, l) => a + l.upkeep, 0),
    toll: plan.legs.reduce((a, l) => a + l.toll, 0), freight: plan.legs.reduce((a, l) => a + l.freight, 0),
  });
  const dangerEl = h('span', null, dangerDots(maxDanger), ' ', t(`danger.${maxDanger}`));
  tip(dangerEl, t('travel.journey_danger', { total: fmtPct(plan.incidentChance) }));
  const first = plan.legs[0];
  const go = active
    ? h('button', { class: 'btn primary', disabled: !plan.affordable, onclick: () => app.continueJourney() }, t('travel.continue'), h('kbd', null, 'C'))
    : h('button', { class: 'btn primary', disabled: !plan.affordable, onclick: () => app.startJourney(plan.dest) }, t('travel.go_journey', { n: plan.legs.length }));
  if (!plan.affordable) tip(go, t('travel.cant_afford', { n: first.cost }));
  return h('div', { class: 'card sel journey' },
    h('div', { class: 'card-head' },
      h('h3', null, t(`city.${plan.dest}`)),
      h('span', { class: 'small muted' }, t('travel.journey_legs', { n: plan.legs.length })),
      go),
    h('ol', { class: 'legs' }, plan.legs.map((l) => h('li', null,
      h('span', null, `${TYPE_GLYPH[l.route.type]} `, tp('travel.leg', { from: `city.${l.from}`, to: `city.${l.to}` })),
      h('span', { class: 'muted num' }, t('travel.leg_facts', { days: l.days, cost: fmtInt(l.cost) }))))),
    h('div', { class: 'facts' },
      h('span', null, t('travel.days'), ' ', h('b', null, String(plan.days))), costEl, dangerEl),
    !plan.affordableAll && plan.affordable ? h('div', { class: 'small warn' }, t('travel.journey_money', { n: fmtInt(plan.cost) })) : null,
    infoFacts(app, plan.dest, plan.spoil),
    spoilLine(plan.spoil),
    active ? h('button', { class: 'btn small', onclick: () => app.cancelJourney() }, t('travel.cancel_journey')) : null);
}

export function renderTravel(app: App): HTMLElement {
  const g = app.game!;
  const from = g.player.location!;
  const wrap = h('div');
  wrap.append(app.hintBox('hint.travel') ?? '');
  // Voyage en cours (escale) ou destination lointaine choisie sur la carte
  const j = g.player.journey;
  if (j) {
    const plan = g.planJourney(j.dest);
    if (plan) wrap.append(h('h3', null, t('travel.current_journey')), journeyCard(app, plan, true));
  }
  const neighbours = g.neighbours(from);
  if (app.selectedDest && !neighbours.includes(app.selectedDest) && app.selectedDest !== j?.dest && app.selectedDest !== from) {
    const plan = g.planJourney(app.selectedDest);
    wrap.append(h('h3', null, t('travel.far_title')));
    wrap.append(plan ? journeyCard(app, plan, false) : h('p', { class: 'warn' }, tp('travel.no_path', { city: `city.${app.selectedDest}` })));
  }
  wrap.append(h('h3', null, t('travel.neighbours')));
  const cards = h('div', { class: 'cards' });
  const legs = g.routesFrom(from).map((r) => g.planLeg(r.id, from)!).filter(Boolean);
  legs.sort((a, b) => Number(b.open) - Number(a.open) || a.days - b.days);
  for (const plan of legs) cards.append(legCard(app, plan));
  wrap.append(cards);
  wrap.append(h('p', { class: 'small muted' }, t('travel.map_hint_far')));
  return wrap;
}

export function renderEnRoute(app: App): HTMLElement {
  const g = app.game!;
  const tr = g.player.travel!;
  const route = g.route(tr.routeId)!;
  const speeds = [1, 2, 4, 8];
  const danger = g.dangerOf(route);
  const j = g.player.journey;
  return h('div', { class: 'travel-box' },
    h('div', null, h('h3', null, tp('travel.enroute', { from: `city.${tr.from}`, to: `city.${tr.to}` })),
      h('div', { class: 'small muted' }, t('travel.day_of', { n: Math.min(tr.elapsed + 1, tr.days), total: tr.days }), ' · ',
        `${TYPE_GLYPH[route.type]} ${t(`route.type.${route.type}`)}`, ' · ', t(`danger.${danger}`)),
      j && j.dest !== tr.to ? h('div', { class: 'small' }, tp('travel.journey_then', { city: `city.${j.dest}` })) : null),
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

/** Bandeau d'escale : visible dans tous les onglets quand un voyage en plusieurs étapes est en cours. */
export function journeyBar(app: App): HTMLElement | null {
  const g = app.game!;
  const j = g.player.journey;
  if (!j || !g.player.location || g.player.travel) return null;
  const plan = g.planJourney(j.dest);
  if (!plan) return null;
  const next = plan.legs[0];
  return h('div', { class: 'journey-bar', role: 'status' },
    h('span', null, tp('travel.stopover', { city: `city.${j.dest}`, next: `city.${next.to}`, days: next.days })),
    h('button', { class: 'btn small primary', disabled: !plan.affordable, onclick: () => app.continueJourney() }, t('travel.continue'), h('kbd', null, 'C')),
    h('button', { class: 'btn small', onclick: () => app.cancelJourney() }, t('travel.cancel_short')));
}
