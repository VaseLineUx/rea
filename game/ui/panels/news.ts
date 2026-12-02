/** Onglet Nouvelles : calendrier, foires, pénuries, état des connaissances. */
import { t } from '../../core/i18n';
import type { App } from '../app';
import { fmtAge, h, tp } from '../dom';

export function renderNews(app: App): HTMLElement {
  const g = app.game!;
  const items = g.news();
  return h('div', null,
    h('h3', null, t('news.title')),
    items.length ? h('ul', { class: 'log news' }, items.map((n) => h('li', null, tp(n.key, n.params))))
      : h('p', { class: 'muted' }, t('news.none')),
    h('hr', { class: 'filet' }),
    h('h3', null, t('news.knowledge')),
    h('p', { class: 'small muted' }, t('news.knowledge_help')),
    h('ul', { class: 'log' }, g.data.cities.map((c) => {
      const age = g.knowledgeAge(c.id);
      return h('li', null, h('span', { class: 'when' }, t(`city.${c.id}`)),
        h('span', null, c.id === g.player.location ? t('news.here') : age === null ? t('travel.unknown') : t('news.known', { age: fmtAge(age) })));
    })),
  );
}
