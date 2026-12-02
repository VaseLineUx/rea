/** Onglet Journal : statistiques et registre filtrable (commerce, voyages, événements, jalons). */
import { t } from '../../core/i18n';
import type { App } from '../app';
import { fmtDate, fmtInt, fmtSigned, h, tp } from '../dom';
import { audio } from '../../audio/audio';

const FILTERS = ['all', 'commerce', 'voyage', 'evenement', 'jalon'];

export function renderJournal(app: App): HTMLElement {
  const g = app.game!;
  const s = g.player.stats;
  const entries = g.state.journal.filter((e) => app.journalFilter === 'all' || e.kind === app.journalFilter).slice(-150).reverse();
  return h('div', null,
    h('div', { class: 'stats' },
      stat(t('journal.networth'), fmtInt(g.netWorth())),
      stat(t('journal.profit'), fmtSigned(s.totalProfit)),
      stat(t('journal.best'), fmtSigned(s.bestSale)),
      stat(t('journal.trips'), fmtInt(s.trips)),
      stat(t('journal.milestones'), `${g.player.milestones.length}/${g.data.milestones.length}`)),
    h('div', { class: 'filters', role: 'group' }, FILTERS.map((f) => h('button', {
      class: 'chip', 'aria-pressed': String(app.journalFilter === f),
      onclick: () => { app.journalFilter = f; audio.page(); app.render(); },
    }, t(`journal.filter.${f}`)))),
    entries.length
      ? h('ul', { class: 'log' }, entries.map((e) => h('li', null, h('span', { class: 'when' }, fmtDate(g.ctx.dateOf(e.day))), h('span', null, tp(e.key, e.params)))))
      : h('p', { class: 'muted' }, t('journal.empty')),
  );
}

function stat(k: string, v: string): HTMLElement {
  return h('div', { class: 'stat' }, h('div', { class: 'v' }, v), h('div', { class: 'k' }, k));
}
