/** Onglet Marché : conseiller, tableau triable, zone d'achat/vente avec aperçu de l'impact. */
import { t } from '../../core/i18n';
import type { MarketRow } from '../../gameplay/game';
import { audio } from '../../audio/audio';
import type { App } from '../app';
import { fmtAge, fmtInt, fmtMoney, fmtPct, fmtPrice, fmtSigned, goodQty, h, svg, tp } from '../dom';
import { GOOD_ICONS } from '../icons';
import { tip } from '../tooltip';

type Col = { key: string; label: string; num?: boolean; get: (r: MarketRow) => number | string; help: string };

export function renderMarket(app: App): HTMLElement {
  const g = app.game!;
  const city = g.player.location!;
  const rows = g.marketRows(city);
  const wrap = h('div');

  wrap.append(app.hintBox('hint.market') ?? '');

  // ---------------------------------------------------------------- conseiller
  if (g.state.advisorEnabled) {
    const deals = g.advisor();
    const box = h('div', { class: 'advisor' }, h('h3', null, t('advisor.title')));
    if (!deals.length) box.append(h('div', { class: 'small muted' }, t('advisor.none')));
    else {
      box.append(h('ul', null, deals.map((d) => {
        const li = h('li', { onclick: () => { app.selectGood(d.good); app.tradeMode = 'buy'; app.setQty(d.qty); } },
          h('b', null, t(`good.${d.good}`)),
          h('span', null, tp('advisor.line', { qty: d.qty, to: `city.${d.to}`, days: d.days })),
          h('span', { class: 'gain-pos num' }, `${fmtSigned(d.profit)} (${fmtPct(d.margin)})`),
          h('span', { class: 'age' }, t('advisor.age', { age: fmtAge(d.age) })));
        tip(li, () => h('div', null,
          h('div', { class: 'tt-title' }, tp('advisor.tip_title', { good: `good.${d.good}`, to: `city.${d.to}` })),
          h('div', { class: 'tt-row' }, t('advisor.tip_buy', { qty: d.qty }), h('b', null, `−${fmtMoney(d.buyTotal)}`)),
          h('div', { class: 'tt-row' }, t('advisor.tip_costs', { days: d.days }), h('b', null, `−${fmtMoney(d.costs)}`)),
          h('div', { class: 'tt-row' }, t('advisor.tip_sell'), h('b', null, `+${fmtMoney(d.sellTotal)}`)),
          h('div', { class: 'small muted' }, t('advisor.tip_warn', { age: fmtAge(d.age) }))));
        return li;
      })));
    }
    wrap.append(box);
  }

  // ---------------------------------------------------------------- tableau
  const cols: Col[] = [
    { key: 'good', label: t('market.col.good'), get: (r) => t(`good.${r.good}`), help: t('market.help.good') },
    { key: 'buy', label: t('market.col.buy'), num: true, get: (r) => r.buy, help: t('market.help.buy') },
    { key: 'sell', label: t('market.col.sell'), num: true, get: (r) => r.sell, help: t('market.help.sell') },
    { key: 'trend', label: t('market.col.trend'), num: true, get: (r) => r.trend / r.ref, help: t('market.help.trend') },
    { key: 'stock', label: t('market.col.stock'), num: true, get: (r) => r.ratio, help: t('market.help.stock') },
    { key: 'best', label: t('market.col.best'), num: true, get: (r) => r.estUnitProfit ?? -1e9, help: t('market.help.best') },
    { key: 'cargo', label: t('market.col.cargo'), num: true, get: (r) => r.cargo, help: t('market.help.cargo') },
  ];
  if (app.sortKey !== 'default') {
    const c = cols.find((x) => x.key === app.sortKey)!;
    rows.sort((a, b) => {
      const va = c.get(a), vb = c.get(b);
      return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))) * app.sortDir;
    });
  }
  // Filtre par gamme (la cargaison reste toujours visible).
  const tiers = ['all', 'base', 'artisanal', 'luxe', 'rare'];
  const tierOf = (good: string) => g.ctx.goodById.get(good)!.tier;
  const shown = rows.filter((r) => app.tierFilter === 'all' || tierOf(r.good) === app.tierFilter || r.cargo > 0);
  app.visibleGoods = shown.map((r) => r.good);
  wrap.append(h('div', { class: 'chips', role: 'group', 'aria-label': t('market.filter') }, tiers.map((tier) =>
    h('button', {
      class: 'chip', 'aria-pressed': String(app.tierFilter === tier),
      onclick: () => { app.tierFilter = tier; audio.click(); app.render(); },
    }, t(`tier.${tier}`), tier === 'all' ? null : h('span', { class: 'muted small' }, ` ${rows.filter((r) => tierOf(r.good) === tier).length}`)))));
  const thead = h('thead', null, h('tr', null, cols.map((c) => {
    const arrow = app.sortKey === c.key ? (app.sortDir > 0 ? ' ▲' : ' ▼') : '';
    const th = h('th', {
      class: `${c.num ? 'num' : ''} col-${c.key}`, scope: 'col', 'aria-sort': app.sortKey === c.key ? (app.sortDir > 0 ? 'ascending' : 'descending') : 'none',
      onclick: () => {
        if (app.sortKey === c.key) app.sortDir = app.sortDir > 0 ? -1 : 1;
        else { app.sortKey = c.key; app.sortDir = c.num ? -1 : 1; }
        audio.click(); app.render();
      },
    }, c.label + arrow);
    tip(th, c.help);
    return th;
  })));
  const tbody = h('tbody', null, shown.map((r) => marketRow(app, r)));
  wrap.append(h('table', { class: 'market' }, thead, tbody));

  // ---------------------------------------------------------------- zone d'échange
  if (app.selectedGood) wrap.append(tradeBox(app, rows.find((r) => r.good === app.selectedGood)!));
  else wrap.append(h('p', { class: 'small muted' }, t('market.select_hint')));
  return wrap;
}

function marketRow(app: App, r: MarketRow): HTMLElement {
  const g = app.game!;
  const trendPct = r.trend / r.ref;
  const trendEl = h('span', { class: trendPct > 0.02 ? 'trend-up' : trendPct < -0.02 ? 'trend-down' : 'muted' },
    trendPct > 0.02 ? '▲ ' : trendPct < -0.02 ? '▼ ' : '= ', fmtPct(Math.abs(trendPct)));
  const stockEl = h('span', { class: 'stockbar' }, h('i', { style: { width: `${Math.min(100, r.ratio * 50)}%` } }), h('b'));
  const stockWord = r.ratio < 0.5 ? t('stock.very_low') : r.ratio < 0.85 ? t('stock.low') : r.ratio > 1.8 ? t('stock.very_high') : r.ratio > 1.2 ? t('stock.high') : t('stock.normal');
  const bestTd = h('td', { class: 'num col-best' });
  if (r.best) {
    const gain = r.estUnitProfit!;
    bestTd.append(
      h('div', null, h('span', { class: gain > 0 ? 'gain-pos' : 'gain-neg' }, fmtSigned(gain, fmtPrice)), ' ', h('span', { class: 'small' }, t(`city.${r.best.city}`))),
      h('div', { class: 'age' }, fmtAge(r.best.age)));
    tip(bestTd, () => h('div', null,
      h('div', { class: 'tt-title' }, tp('market.best_tip_title', { city: `city.${r.best!.city}` })),
      h('div', { class: 'tt-row' }, t('market.best_tip_sell'), h('b', null, fmtPrice(r.best!.sell))),
      h('div', { class: 'tt-row' }, t('market.best_tip_buy'), h('b', null, fmtPrice(r.buy))),
      h('div', { class: 'small muted' }, t('market.best_tip_age', { age: fmtAge(r.best!.age) }))));
  } else bestTd.append(h('span', { class: 'muted' }, '—'));
  const tr = h('tr', { class: app.selectedGood === r.good ? 'sel' : '', onclick: () => app.selectGood(r.good) },
    h('td', null, h('span', { class: 'good-cell' }, svg(GOOD_ICONS[r.good] ?? ''), t(`good.${r.good}`))),
    priceCell(app, r, 'buy'),
    priceCell(app, r, 'sell'),
    tip(h('td', { class: 'num col-trend' }, trendEl), () => priceHistoryTip(app, r)),
    tip(h('td', { class: 'num col-stock' }, stockEl, ' ', h('span', { class: 'small stock-word' }, stockWord)),
      () => t('market.stock_tip', { stock: fmtInt(r.stock), ideal: fmtInt(r.ideal), pct: Math.round(r.ratio * 100) })),
    bestTd,
    h('td', { class: 'num' }, r.cargo ? fmtInt(r.cargo) : h('span', { class: 'muted' }, '·')),
  );
  tr.querySelector('.good-cell .svg')!.classList.add('good-icon');
  if (r.cargo && r.avgCost) tip(tr.lastElementChild as Element, t('market.cargo_tip', { n: fmtPrice(r.avgCost) }));
  void g;
  return tr;
}

function priceCell(app: App, r: MarketRow, kind: 'buy' | 'sell'): HTMLElement {
  const g = app.game!;
  const td = h('td', { class: 'num' }, h('b', null, fmtPrice(kind === 'buy' ? r.buy : r.sell)));
  tip(td, () => {
    const reasons = g.explainPrice(g.player.location!, r.good);
    return h('div', null,
      h('div', { class: 'tt-title' }, t(kind === 'buy' ? 'market.buy_tip_title' : 'market.sell_tip_title', { good: t(`good.${r.good}`) })),
      h('div', { class: 'tt-row' }, t('market.ref_price'), h('b', null, fmtPrice(r.ref))),
      h('div', { class: 'small muted' }, t(kind === 'buy' ? 'market.buy_tip_spread' : 'market.sell_tip_spread')),
      h('ul', { class: 'reasons' }, reasons.map((x) => h('li', { class: x.dir > 0 ? 'up' : x.dir < 0 ? 'down' : '' }, tp(x.key, x.params)))));
  });
  return td;
}

function priceHistoryTip(app: App, r: MarketRow): Node {
  const g = app.game!;
  const hist = g.world.cities[g.player.location!].history[r.good].slice(-60);
  return h('div', null, h('div', { class: 'tt-title' }, t('market.history', { good: t(`good.${r.good}`) })), sparkline(hist, 260, 60),
    h('div', { class: 'tt-row small' }, h('span', null, t('market.history_min', { n: fmtPrice(Math.min(...hist)) })), h('span', null, t('market.history_max', { n: fmtPrice(Math.max(...hist)) }))));
}

export function sparkline(values: number[], w = 300, hgt = 48): HTMLElement {
  if (values.length < 2) return h('div');
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * (w - 4) + 2},${hgt - 4 - ((v - min) / span) * (hgt - 8)}`).join(' ');
  const last = pts.split(' ').pop()!.split(',');
  return h('div', {
    class: 'spark', style: { height: `${hgt}px` },
    html: `<svg viewBox="0 0 ${w} ${hgt}" width="100%" height="${hgt}" preserveAspectRatio="none" role="img" aria-label="${t('market.history_aria')}">
      <polyline points="${pts}" fill="none" stroke="#8A4B26" stroke-width="1.8" vector-effect="non-scaling-stroke"/>
      <circle cx="${last[0]}" cy="${last[1]}" r="3" fill="#B8322A"/></svg>`,
  });
}

function tradeBox(app: App, r: MarketRow): HTMLElement {
  const g = app.game!;
  const good = r.good;
  const mode = app.tradeMode;
  const max = app.maxForMode();
  const qty = Math.min(app.tradeQty, max);
  const quote = qty > 0 ? (mode === 'buy' ? g.quoteBuy(good, qty) : g.quoteSell(good, qty)) : null;

  const modeBtn = (m: 'buy' | 'sell', key: string) => h('button', {
    'aria-pressed': String(mode === m),
    onclick: () => { app.tradeMode = m; app.tradeQty = m === 'sell' ? g.maxSell(good) : Math.min(10, g.maxBuy(good)); audio.click(); app.render(); },
  }, t(key), h('kbd', { class: 'sr-only' }, m === 'buy' ? 'A' : 'S'));

  const step = (d: number, label: string) => {
    const b = h('button', { class: 'btn small', onclick: (e: MouseEvent) => app.setQty(qty + d * (e.shiftKey ? 10 : 1)) }, label);
    tip(b, t('market.step_help'));
    return b;
  };
  const slider = h('input', { type: 'range', min: '0', max: String(max), value: String(qty), 'aria-label': t('market.qty') }) as HTMLInputElement;
  const qtyEl = h('span', { class: 'qty num' }, fmtInt(qty));
  slider.addEventListener('input', () => { app.tradeQty = Number(slider.value); qtyEl.textContent = fmtInt(app.tradeQty); });
  slider.addEventListener('change', () => app.setQty(Number(slider.value)));

  let preview: HTMLElement;
  if (!quote) {
    preview = h('div', { class: 'preview muted' }, max === 0 ? t(mode === 'buy' ? whyNoBuy(app, good) : 'market.nothing_to_sell') : t('market.choose_qty'));
  } else {
    const profit = mode === 'sell' && r.avgCost ? quote.total - r.avgCost * qty : null;
    preview = h('div', { class: 'preview' },
      h('div', { html: tp(mode === 'buy' ? 'market.preview_buy' : 'market.preview_sell', {
        what: goodQty(good, qty), from: fmtPrice(quote.refBefore), to: fmtPrice(quote.refAfter),
      }) }),
      h('div', { class: 'small' }, t('market.preview_avg', { n: fmtPrice(quote.unitAvg) }),
        profit !== null ? h('span', { class: profit >= 0 ? 'gain-pos' : 'gain-neg' }, ' · ', t('market.preview_profit', { n: fmtSigned(Math.round(profit)) })) : null),
      mode === 'buy' && g.player.money - quote.total < g.cheapestTripCost()
        ? h('div', { class: 'small warn' }, t('market.keep_travel_money', { left: fmtInt(g.player.money - quote.total), n: fmtInt(g.cheapestTripCost()) }))
        : null);
  }

  const confirm = h('button', {
    class: `btn ${mode === 'sell' ? 'gold' : 'primary'}`, disabled: !quote,
    onclick: (e: MouseEvent) => { if (e.shiftKey) app.tradeQty = max; app.confirmTrade(); },
  }, mode === 'buy' ? t('market.do_buy', { total: quote ? fmtInt(quote.total) : '0' }) : t('market.do_sell', { total: quote ? fmtInt(quote.total) : '0' }));
  tip(confirm, t('market.confirm_help'));

  const reasons = g.explainPrice(g.player.location!, good);
  const hist = g.world.cities[g.player.location!].history[good].slice(-60);
  return h('div', { class: 'trade-box' },
    h('div', { class: 'trade-head' },
      svg(GOOD_ICONS[good] ?? ''),
      h('h3', null, t(`good.${good}`)),
      h('div', { class: 'mode-switch', role: 'group' }, modeBtn('buy', 'market.mode_buy'), modeBtn('sell', 'market.mode_sell'))),
    h('div', { class: 'small muted' }, t(`good.${good}.desc`)),
    h('div', { class: 'qty-row' }, step(-1, '−1'), slider, step(1, '+1'),
      h('button', { class: 'btn small', onclick: () => app.setQty(max) }, t('market.max')), qtyEl),
    preview,
    h('div', { class: 'confirm-row' },
      h('span', { class: 'small muted' }, mode === 'buy'
        ? t('market.space_left', { n: fmtInt(g.freeSpace()), money: fmtInt(g.player.money) })
        : t('market.in_cargo', { n: fmtInt(g.cargoQty(good)) })),
      confirm),
    h('hr', { class: 'filet' }),
    h('div', { class: 'small' }, h('b', null, t('market.why_title'))),
    h('ul', { class: 'reasons' }, reasons.map((x) => h('li', { class: x.dir > 0 ? 'up' : x.dir < 0 ? 'down' : '' }, tp(x.key, x.params)))),
    h('div', { class: 'small muted', style: { marginTop: '.4rem' } }, t('market.history', { good: t(`good.${good}`) })),
    sparkline(hist),
  );
}

function whyNoBuy(app: App, good: string): string {
  const g = app.game!;
  const w = g.ctx.goodById.get(good)!.weight;
  if (g.freeSpace() < w) return 'market.no_space';
  if (g.world.cities[g.player.location!].stock[good] < 1) return 'market.no_stock';
  return 'market.no_money';
}
