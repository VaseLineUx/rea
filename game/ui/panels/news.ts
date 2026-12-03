/** Onglet Nouvelles : calendrier, foires, pénuries, rivaux, courriers et état des connaissances. */
import { t } from '../../core/i18n';
import { audio } from '../../audio/audio';
import type { App } from '../app';
import { fmtAge, fmtInt, goodQty, h, tp } from '../dom';
import { tip } from '../tooltip';

export function renderNews(app: App): HTMLElement {
  const g = app.game!;
  const items = g.news();
  const rivals = g.rivalNews();
  const here = g.player.location!;
  // Villes regroupées par région ; la région du joueur d'abord.
  const regions = [...new Set(g.data.cities.map((c) => c.region))];
  const myRegion = g.ctx.cityById.get(here)!.region;
  regions.sort((a, b) => Number(b === myRegion) - Number(a === myRegion));
  return h('div', null,
    h('h3', null, t('news.title')),
    items.length ? h('ul', { class: 'log news' }, items.map((n) => h('li', null, tp(n.key, n.params))))
      : h('p', { class: 'muted' }, t('news.none')),
    h('hr', { class: 'filet' }),
    h('h3', null, t('news.rivals')),
    h('p', { class: 'small muted' }, t('news.rivals_help')),
    rivals.length
      ? h('ul', { class: 'log news' }, rivals.map((a) => h('li', null,
        h('span', { class: 'rival-dot', style: { background: g.world.rivals.find((r) => r.id === a.rival)?.color ?? '#8A4B26' } }),
        ucfirst(tp(`news.rival_${a.kind}`, {
          house: `rival.${a.house}`, what: a.good ? goodQty(a.good, a.qty) : '', city: `city.${a.city}`, age: fmtAge(g.day - a.day),
        })))))
      : h('p', { class: 'muted' }, t('news.rivals_none')),
    h('hr', { class: 'filet' }),
    h('h3', null, t('news.knowledge')),
    h('p', { class: 'small muted' }, t('news.knowledge_help'), ' ', t('news.courier_help')),
    regions.map((reg) => h('div', null,
      h('h4', null, t(`region.${reg}`)),
      h('ul', { class: 'log knowledge' }, g.data.cities.filter((c) => c.region === reg).map((c) => {
        const age = g.knowledgeAge(c.id);
        const q = c.id === here ? null : g.courierQuote(c.id);
        const fresher = q && (age === null || age > q.age);
        let btn: HTMLElement | null = null;
        if (q && fresher) {
          btn = h('button', {
            class: 'btn small', disabled: q.cost > g.player.money,
            onclick: () => { if (g.buyCourier(c.id)) { audio.quill(); audio.coins(2); } else audio.error(); },
          }, t('news.courier_btn', { n: fmtInt(q.cost) }));
          tip(btn, t('news.courier_age', { n: q.age }));
        }
        return h('li', null, h('span', { class: 'when' }, t(`city.${c.id}`)),
          h('span', null, c.id === here ? t('news.here') : age === null ? t('news.unknown') : t('news.known', { age: fmtAge(age) })),
          btn);
      })))),
  );
}

const ucfirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
