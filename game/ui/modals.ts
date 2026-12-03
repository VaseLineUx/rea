/** Fenêtres modales : événements de voyage, menu, nouvelle partie, sauvegardes, réglages, debug. */
import { availableLanguages, setLanguage, t } from '../core/i18n';
import type { EventEffects, EventOutcome } from '../core/data';
import { AUTO_SLOT } from '../core/save';
import { randomSeedString } from '../core/rng';
import { DIFFICULTIES, type Difficulty } from '../gameplay/state';
import { audio } from '../audio/audio';
import type { App } from './app';
import { fmtInt, fmtMoney, fmtPct, fmtPrice, goodQty, h, svg, tp } from './dom';
import { eventArt } from './icons';
import { floater, toast } from './fx';

let current: HTMLElement | null = null;
let onCloseCb: (() => void) | null = null;

export function hasModal(): boolean { return current !== null; }

export function closeModal(): void {
  current?.remove();
  current = null;
  const cb = onCloseCb; onCloseCb = null;
  cb?.();
}

function open(content: HTMLElement, opts: { wide?: boolean; dismissable?: boolean; onClose?: () => void } = {}): HTMLElement {
  closeModal();
  const modal = h('div', { class: `modal velin ${opts.wide ? 'wide' : ''}`, role: 'dialog', 'aria-modal': 'true' }, content);
  const bd = h('div', { class: 'backdrop' }, modal);
  if (opts.dismissable !== false) bd.addEventListener('pointerdown', (e) => { if (e.target === bd) closeModal(); });
  document.body.appendChild(bd);
  current = bd;
  onCloseCb = opts.onClose ?? null;
  requestAnimationFrame(() => (modal.querySelector('button:not(:disabled), input') as HTMLElement | null)?.focus());
  return modal;
}

// ---------------------------------------------------------------- événements de voyage

export function describeEffects(app: App, e: EventEffects): string {
  const g = app.game!;
  const parts: string[] = [];
  if (e.money) parts.push(e.money > 0 ? t('fx.gain', { n: e.money }) : t('fx.pay', { n: -e.money }));
  if (e.moneyPct) parts.push(t('fx.money_pct', { pct: fmtPct(-e.moneyPct), n: fmtInt(Math.max(e.moneyMin ?? 0, Math.round(g.player.money * -e.moneyPct))) }));
  if (e.moneyRange) parts.push(t('fx.gain_range', { a: e.moneyRange[0], b: e.moneyRange[1] }));
  if (e.cargoLossPct) parts.push(t('fx.cargo_loss', { pct: fmtPct(e.cargoLossPct) }));
  if (e.cargoValuePct) {
    let v = 0;
    for (const [good, lot] of Object.entries(g.player.cargo)) v += lot.qty * g.ctx.goodById.get(good)!.base;
    parts.push(t('fx.cargo_value', { pct: fmtPct(-e.cargoValuePct), n: fmtInt(Math.round(v * -e.cargoValuePct)) }));
  }
  if (e.buyGood) {
    const gd = g.ctx.goodById.get(e.buyGood.good)!;
    const price = Math.round(gd.base * e.buyGood.priceFactor * e.buyGood.qty);
    parts.push(e.buyGood.fake ? t('fx.buy_fake', { n: price }) : t('fx.buy_good', { what: goodQty(gd.id, e.buyGood.qty), n: price }));
  }
  if (e.days) parts.push(t(e.days > 1 ? 'fx.days' : 'fx.day', { n: e.days }));
  if (e.reveal) parts.push(e.reveal === 'destination' ? tp('fx.reveal_dest', { city: `city.${g.player.travel?.to}` }) : t('fx.reveal_random'));
  return parts.length ? parts.join(', ') : t('fx.nothing');
}

function riskLine(app: App, outcomes: EventOutcome[]): HTMLElement {
  if (outcomes.length === 1) return h('div', { class: 'risk' }, h('b', null, t('event.certain')), ' ', describeEffects(app, outcomes[0].effects));
  return h('div', { class: 'risk' }, outcomes.map((o, i) => [i ? ' · ' : '', h('b', null, fmtPct(o.p)), ' : ', describeEffects(app, o.effects)]));
}

export function openEventModal(app: App): void {
  const g = app.game!;
  const ev = g.currentEvent();
  if (!ev) return;
  const body = h('div');
  const renderChoices = () => {
    body.replaceChildren(
      svg(eventArt(ev.art)),
      h('div', { class: 'small muted' }, tp('event.kicker', { day: (g.player.travel?.elapsed ?? 0), to: `city.${g.player.travel?.to}` })),
      h('h2', null, t(`event.${ev.id}.title`)),
      h('p', { class: 'lettrine' }, t(`event.${ev.id}.text`)),
      h('div', { class: 'choices' }, g.choiceViews().map((v, i) => h('button', {
        class: 'choice', disabled: !v.available,
        onclick: () => choose(v.choice.id),
      },
      h('span', { class: 'title' }, `${i + 1}. `, t(`event.${ev.id}.${v.choice.id}`)),
      riskLine(app, v.choice.outcomes),
      v.lockReason ? h('span', { class: 'lock' }, '🔒 ', t(v.lockReason.key, v.lockReason.params)) : null))),
      h('p', { class: 'small muted' }, t('event.pause_note')),
    );
    body.querySelector('.svg')!.classList.add('event-art');
  };
  const choose = (choiceId: string) => {
    const before = g.player.money;
    const s = g.chooseEventOption(choiceId);
    if (!s) { audio.error(); return; }
    const res = g.player.travel!.event!.result!;
    audio.quill();
    if (s.money > 0) audio.coins(4); else if (s.money < 0) audio.coins(2);
    const chips: HTMLElement[] = [];
    if (s.money) chips.push(h('span', null, `${s.money > 0 ? '+' : '−'}${fmtMoney(Math.abs(s.money))}`));
    if (s.days) chips.push(h('span', null, t(s.days > 1 ? 'fx.days' : 'fx.day', { n: s.days })));
    for (const [good, n] of Object.entries(s.lost)) chips.push(h('span', null, `−${goodQty(good, n)}`));
    for (const [good, n] of Object.entries(s.gained)) chips.push(h('span', null, `+${goodQty(good, n)}`));
    if (s.revealed) chips.push(h('span', null, tp('event.revealed', { city: `city.${s.revealed}` })));
    const cont = h('button', { class: 'btn primary', onclick: () => closeModal() }, t('event.continue'));
    body.querySelector('.choices')!.replaceWith(
      h('div', { class: 'result' },
        h('b', null, t(`event.${ev.id}.${choiceId}`)),
        h('p', null, t(`event.${ev.id}.out.${res.outcomeId}`)),
        chips.length ? h('div', { class: 'summary-chips' }, chips) : h('div', { class: 'small muted' }, t('event.no_effect'))),
      h('div', { class: 'modal-actions' }, cont));
    body.querySelector('.small.muted:last-child')?.remove();
    cont.focus();
    if (g.player.money !== before) floater(app.purseEl, `${g.player.money > before ? '+' : '−'}${Math.abs(g.player.money - before)}`, g.player.money > before);
  };
  renderChoices();
  const modal = open(body, { dismissable: false, onClose: () => { audio.setMood(g.player.travel ? 'travel' : 'city'); app.render(); } });
  modal.addEventListener('keydown', (e) => {
    const n = Number(e.key);
    if (n >= 1 && n <= 4 && !g.player.travel?.event?.result) {
      const v = g.choiceViews()[n - 1];
      if (v?.available) choose(v.choice.id);
    }
  });
}

// ---------------------------------------------------------------- menu

export function openMenu(app: App): void {
  const g = app.game;
  open(h('div', null,
    h('h2', null, t('menu.title')),
    h('div', { class: 'choices' },
      h('button', { class: 'btn', onclick: () => closeModal() }, t('menu.resume')),
      g ? h('button', { class: 'btn', onclick: () => openSaves(app, 'save') }, t('menu.save')) : null,
      h('button', { class: 'btn', onclick: () => openSaves(app, 'load') }, t('menu.load')),
      h('button', { class: 'btn', onclick: () => openSettings(app) }, t('menu.settings')),
      h('button', { class: 'btn', onclick: () => openKeys() }, t('menu.keys')),
      h('button', { class: 'btn ghost', onclick: () => { closeModal(); app.quitToTitle(); } }, t('menu.quit'))),
    g ? h('p', { class: 'small muted' }, t('menu.seed', { seed: g.state.seed, diff: t(`difficulty.${g.state.difficulty}`) })) : null,
  ));
}

function openKeys(): void {
  const rows = ['M', 'V', 'N', 'E', 'J', '↑ ↓', '← →', 'Maj + ← →', 'Entrée', 'A / S', t('key.space'), '1 – 4', 'Échap', 'F12'];
  open(h('div', null, h('h2', null, t('menu.keys')),
    h('ul', { class: 'log' }, rows.map((k, i) => h('li', null, h('span', { class: 'when' }, h('kbd', null, k)), h('span', null, t(`keys.${i}`))))),
    h('p', { class: 'small muted' }, t('keys.note')),
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn', onclick: () => closeModal() }, t('ui.close')))));
}

// ---------------------------------------------------------------- nouvelle partie

export function openNewGame(app: App): void {
  let origin = 'bruges';
  let region = 'flandres';
  const regions = [...new Set(app.data.cities.map((c) => c.region))];
  const regionBox = h('div', { class: 'chips' });
  let difficulty: Difficulty = 'marchand';
  const names = ['Jehan Lemercier', 'Agnès Drapier', 'Willem van Brugge', 'Margot Salière', 'Hennequin Leclerc', 'Isabeau Marchand'];
  const nameIn = h('input', { type: 'text', value: names[Math.floor(Math.random() * names.length)], maxlength: '28', id: 'ng-name' }) as HTMLInputElement;
  const seedIn = h('input', { type: 'text', value: randomSeedString(), maxlength: '32', id: 'ng-seed' }) as HTMLInputElement;
  const originBox = h('div', { class: 'options' });
  const diffBox = h('div', { class: 'options' });
  const renderOpts = () => {
    regionBox.replaceChildren(...regions.map((r) => h('button', {
      class: 'chip', 'aria-pressed': String(region === r),
      onclick: () => { region = r; origin = app.data.cities.find((c) => c.region === r)!.id; audio.click(); renderOpts(); },
    }, t(`region.${r}`))));
    originBox.replaceChildren(...app.data.cities.filter((c) => c.region === region).map((c) => h('button', {
      class: 'option', 'aria-pressed': String(origin === c.id), onclick: () => { origin = c.id; audio.click(); renderOpts(); },
    }, h('span', { class: 't' }, t(`city.${c.id}`)), h('span', { class: 'd' }, t(`origin.${c.id}`)))));
    diffBox.replaceChildren(...DIFFICULTIES.map((d) => h('button', {
      class: 'option', 'aria-pressed': String(difficulty === d), onclick: () => { difficulty = d; audio.click(); renderOpts(); },
    }, h('span', { class: 't' }, t(`difficulty.${d}`)), h('span', { class: 'd' }, t(`difficulty.${d}.desc`, { n: app.data.balance.startMoney[d] })))));
  };
  renderOpts();
  open(h('div', null,
    h('h2', null, t('newgame.title')),
    h('p', { class: 'small muted' }, t('newgame.intro')),
    h('div', { class: 'field' }, h('label', { for: 'ng-name' }, t('newgame.name')), nameIn),
    h('div', { class: 'field' }, h('span', { class: 'label' }, t('newgame.origin')), regionBox, originBox),
    h('div', { class: 'field' }, h('span', { class: 'label' }, t('newgame.difficulty')), diffBox),
    h('div', { class: 'field' }, h('label', { for: 'ng-seed' }, t('newgame.seed')),
      h('div', { style: { display: 'flex', gap: '.4rem' } }, seedIn,
        h('button', { class: 'btn small', onclick: () => { seedIn.value = randomSeedString(); audio.click(); } }, t('newgame.reroll'))),
      h('span', { class: 'small muted' }, t('newgame.seed_help'))),
    h('div', { class: 'modal-actions' },
      h('button', { class: 'btn ghost', onclick: () => closeModal() }, t('ui.cancel')),
      h('button', { class: 'btn primary', onclick: () => {
        const name = nameIn.value.trim() || names[0];
        const seed = seedIn.value.trim().toUpperCase() || randomSeedString();
        closeModal();
        app.newGame({ name, origin, seed, difficulty });
      } }, t('newgame.start'))),
  ), { wide: true });
}

// ---------------------------------------------------------------- sauvegardes

export function openSaves(app: App, mode: 'save' | 'load'): void {
  const list = h('div', { class: 'cards' });
  const render = () => {
    list.replaceChildren(...app.saves.slots().map((slot) => {
      const m = app.saves.readMeta(slot);
      const canSave = mode === 'save' && slot !== AUTO_SLOT;
      if (mode === 'save' && slot === AUTO_SLOT) return h('span');
      return h('div', { class: 'card' },
        h('div', { class: 'card-head' },
          h('h3', null, slot === AUTO_SLOT ? t('save.auto') : t('save.slot', { n: slot })),
          canSave ? h('button', { class: 'btn primary small', onclick: () => {
            if (app.saveSlot(slot)) audio.seal(); render();
          } }, m ? t('save.overwrite') : t('save.save')) : null,
          mode === 'load' && m ? h('button', { class: 'btn primary small', onclick: () => { closeModal(); app.loadSlot(slot); } }, t('save.load')) : null,
          m ? h('button', { class: 'btn ghost small', 'aria-label': t('save.delete'), onclick: () => { app.saves.remove(slot); render(); } }, '✕') : null),
        m ? h('div', { class: 'small' }, `${m.playerName} · ${m.dateText} · ${fmtMoney(m.money)} · ${m.location ? t(`city.${m.location}`) : t('save.on_road')}${m.admin ? ` · ♛ ${t('saves.admin')}` : ''}`)
          : h('div', { class: 'small muted' }, t('save.empty')),
        m ? h('div', { class: 'small muted' }, new Date(m.savedAt).toLocaleString('fr-FR')) : null);
    }));
  };
  render();
  open(h('div', null, h('h2', null, t(mode === 'save' ? 'save.title_save' : 'save.title_load')), list,
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn', onclick: () => closeModal() }, t('ui.close')))), { wide: true });
}

// ---------------------------------------------------------------- réglages

export function openSettings(app: App): void {
  const s = app.settings;
  const slider = (key: 'textScale' | 'musicVolume' | 'sfxVolume', min: number, max: number, step: number, fmt: (v: number) => string) => {
    const out = h('span', { class: 'num small' }, fmt(s[key]));
    const inp = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(s[key]), id: `set-${key}` }) as HTMLInputElement;
    inp.addEventListener('input', () => { out.textContent = fmt(Number(inp.value)); if (key !== 'textScale') app.updateSettings({ [key]: Number(inp.value) }); });
    inp.addEventListener('change', () => { app.updateSettings({ [key]: Number(inp.value) }); if (key === 'sfxVolume') audio.coins(4); });
    return h('div', { class: 'field' }, h('label', { for: `set-${key}` }, t(`settings.${key}`), ' ', out), inp);
  };
  const check = (key: 'reduceMotion' | 'dangerLayer' | 'subtitles' | 'admin', label: string) => {
    const inp = h('input', { type: 'checkbox', checked: s[key] }) as HTMLInputElement;
    inp.addEventListener('change', () => { app.updateSettings({ [key]: inp.checked }); if (key === 'admin') app.render(); });
    return h('label', { class: 'check field' }, inp, t(label));
  };
  const g = app.game;
  const advisor = g ? (() => {
    const inp = h('input', { type: 'checkbox', checked: g.state.advisorEnabled }) as HTMLInputElement;
    inp.addEventListener('change', () => { g.state.advisorEnabled = inp.checked; app.render(); });
    return h('label', { class: 'check field' }, inp, t('settings.advisor'));
  })() : null;
  const lang = h('select', { id: 'set-lang' }, availableLanguages().map((l) => h('option', { value: l, selected: l === s.language }, t(`lang.${l}`)))) as HTMLSelectElement;
  lang.addEventListener('change', () => { setLanguage(lang.value); app.updateSettings({ language: lang.value }); });
  open(h('div', null,
    h('h2', null, t('settings.title')),
    slider('textScale', 0.8, 1.5, 0.05, (v) => `${Math.round(v * 100)} %`),
    slider('musicVolume', 0, 1, 0.05, (v) => `${Math.round(v * 100)} %`),
    slider('sfxVolume', 0, 1, 0.05, (v) => `${Math.round(v * 100)} %`),
    check('reduceMotion', 'settings.reduceMotion'),
    check('dangerLayer', 'settings.dangerLayer'),
    check('subtitles', 'settings.subtitles'),
    advisor,
    h('div', { class: 'field' }, h('label', { for: 'set-lang' }, t('settings.language')), lang),
    check('admin', 'settings.admin'),
    h('p', { class: 'small muted' }, t('settings.admin_help')),
    h('p', { class: 'small muted' }, t('settings.note')),
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', onclick: () => closeModal() }, t('ui.ok')))));
}

export function openCredits(): void {
  open(h('div', null, h('h2', null, t('credits.title')), h('div', { html: t('credits.body') }),
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn', onclick: () => closeModal() }, t('ui.close')))));
}

// ---------------------------------------------------------------- mode admin (bouton ♛, ou F12 / Ctrl+Maj+D)

export function openAdmin(app: App): void {
  const g = app.game;
  if (!g) return;
  const body = h('div', { class: 'debug admin' });
  const done = (msg?: string) => { if (msg) toast(msg); app.render(); render(); };
  const regions = [...new Set(g.data.cities.map((c) => c.region))];
  const citySelect = () => h('select', { 'aria-label': t('admin.teleport') }, regions.map((reg) => h('optgroup', { label: t(`region.${reg}`) },
    g.data.cities.filter((c) => c.region === reg).map((c) => h('option', { value: c.id, selected: c.id === g.player.location }, t(`city.${c.id}`)))))) as HTMLSelectElement;
  const section = (title: string, ...kids: unknown[]) => h('section', { class: 'admin-section' }, h('h4', null, title), ...(kids as Node[]));
  const row = (...kids: unknown[]) => h('div', { class: 'filters' }, ...(kids as Node[]));
  const btn = (label: string, fn: () => void, disabled = false) => h('button', { class: 'btn small', disabled, onclick: fn }, label);
  const render = () => {
    const travelling = !!g.player.travel;
    const focus = g.player.location ?? g.player.travel!.to;
    const near = g.data.cities.filter((c) => c.id === focus || g.neighbours(focus).includes(c.id));
    const dest = citySelect();
    const goodSel = h('select', { 'aria-label': t('admin.cargo') }, g.ctx.goods.map((gd) => h('option', { value: gd.id }, t(`good.${gd.id}`)))) as HTMLSelectElement;
    const vehSel = h('select', { 'aria-label': t('admin.vehicle') }, g.data.vehicles.map((v) => h('option', { value: v.id, selected: v.id === g.player.vehicle }, t(`vehicle.${v.id}`)))) as HTMLSelectElement;
    const alive = g.world.rivals.filter((r) => r.bankrupt === undefined);
    const rivSel = h('select', { 'aria-label': t('admin.rivals') }, alive.map((r) => h('option', { value: r.id }, `${t(`rival.${r.house}`)} · ${fmtInt(r.money)}`))) as HTMLSelectElement;
    const noEv = h('input', { type: 'checkbox', checked: !!g.state.admin?.noEvents }) as HTMLInputElement;
    noEv.addEventListener('change', () => { g.adminSetNoEvents(noEv.checked); done(); });
    body.replaceChildren(
      h('h2', null, '♛ ', t('admin.title')),
      h('p', { class: 'small muted' }, t('admin.help')),
      section(t('admin.money'),
        row(...[100, 1000, 10000].map((n) => btn(`+${fmtInt(n)}`, () => { g.adminMoney(n); audio.coins(3); done(); })),
          btn(t('admin.money_zero'), () => { g.adminMoney(-g.player.money); done(); }))),
      section(t('admin.time'),
        row(...[1, 7, 30, 90].map((n) => btn(t('admin.days', { n }), () => { g.adminSkipDays(n); done(); })),
          btn(t('admin.arrive_now'), () => { g.adminArriveNow(); closeModal(); app.render(); }, !travelling))),
      section(t('admin.teleport'),
        row(dest, btn(t('admin.go'), () => { g.adminTeleport(dest.value); closeModal(); app.render(); app.map.focusOn([dest.value], 6); }))),
      section(t('admin.cargo'),
        row(goodSel, ...[10, 50].map((n) => btn(`+${n}`, () => {
          const got = g.adminCargo(goodSel.value, n);
          done(got ? t('admin.cargo_added', { what: goodQty(goodSel.value, got) }) : t('admin.cargo_full'));
        }))),
        h('p', { class: 'small muted' }, t('admin.cargo_help', { n: fmtInt(g.freeSpace()) }))),
      section(t('admin.vehicle'),
        row(vehSel, btn(t('admin.vehicle_take'), () => { done(g.adminVehicle(vehSel.value) ? undefined : t('admin.vehicle_full')); }))),
      section(t('admin.world'),
        row(btn(t('admin.reveal'), () => { g.adminRevealAll(); done(t('admin.revealed')); })),
        h('label', { class: 'check field' }, noEv, t('admin.no_events')),
        alive.length ? row(rivSel, btn(t('admin.ruin'), () => { if (g.adminRuinRival(rivSel.value)) done(t('admin.ruined')); })) : null),
      section(t('admin.events'),
        travelling ? row(...g.data.events.map((e) => h('button', { class: 'chip', onclick: () => {
          g.player.travel!.event = { eventId: e.id }; closeModal(); openEventModal(app);
        } }, t(`event.${e.id}.title`))))
          : h('p', { class: 'small muted' }, t('admin.events_help'))),
      h('details', null, h('summary', null, t('admin.stocks')),
        h('p', { class: 'small muted' }, `${t('admin.seed')} ${g.state.seed} · ${t('admin.day')} ${g.day} · ${t('hud.networth')} ${fmtInt(g.netWorth())}`),
        h('div', { class: 'table-scroll' }, h('table', null,
          h('tr', null, h('th', null, t('admin.stock_price')), near.map((c) => h('th', null, t(`city.${c.id}`)))),
          g.ctx.goods.map((gd) => h('tr', null, h('td', null, t(`good.${gd.id}`)), near.map((c) =>
            h('td', null, `${fmtInt(g.world.cities[c.id].stock[gd.id])} (${fmtPrice(g.ctx.refPriceOf(g.world, c.id, gd.id))})`))))))),
      h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', onclick: () => closeModal() }, t('ui.close'))),
    );
  };
  render();
  open(body, { wide: true });
}
