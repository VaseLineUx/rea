/**
 * Contrôleur de l'interface : écrans, HUD, panneau de ville, boucle de voyage, sauvegardes, raccourcis.
 */
import { t } from '../core/i18n';
import { seasonOf, isLent } from '../core/calendar';
import type { GameData } from '../core/data';
import { AUTO_SLOT, BrowserStore, SaveManager } from '../core/save';
import { SimContext } from '../sim/world';
import { Game, type NewGameOptions } from '../gameplay/game';
import { audio } from '../audio/audio';
import { clear, fmtDate, fmtInt, fmtMoney, fmtSigned, goodQty, h, svg, tp } from './dom';
import { PortulanMap } from './map';
import { banner, floater, flyCoins, flyCrates, pulse, sealStamp, setReducedMotion, toast } from './fx';
import { ICON } from './icons';
import { tip, hideTooltip } from './tooltip';
import { skylineSvg } from './skyline';
import { applySettings, loadSettings, saveSettings, type Settings } from './settings';
import { renderMarket } from './panels/market';
import { journeyBar, renderEnRoute, renderTravel } from './panels/travel';
import { renderNews } from './panels/news';
import { renderStable } from './panels/stable';
import { renderJournal } from './panels/journal';
import { openEventModal, openMenu, openNewGame, openSaves, openSettings, openAdmin, openCredits, closeModal, hasModal } from './modals';

export type Tab = 'market' | 'travel' | 'news' | 'stable' | 'journal';
const TABS: { id: Tab; key: string; kbd: string }[] = [
  { id: 'market', key: 'tab.market', kbd: 'M' },
  { id: 'travel', key: 'tab.travel', kbd: 'V' },
  { id: 'news', key: 'tab.news', kbd: 'N' },
  { id: 'stable', key: 'tab.stable', kbd: 'E' },
  { id: 'journal', key: 'tab.journal', kbd: 'J' },
];

export class App {
  readonly ctx: SimContext;
  readonly saves = new SaveManager(new BrowserStore());
  readonly map: PortulanMap;
  settings: Settings = loadSettings();
  game: Game | null = null;

  // État d'interface (non sauvegardé)
  tab: Tab = 'market';
  selectedGood: string | null = null;
  tradeMode: 'buy' | 'sell' = 'buy';
  tradeQty = 1;
  sortKey = 'default';
  sortDir: 1 | -1 = 1;
  tierFilter = 'all';
  /** Marchandises affichées dans le tableau (pour la navigation au clavier). */
  visibleGoods: string[] = [];
  selectedDest: string | null = null;
  journalFilter = 'all';
  speed = 1;
  paused = false;
  private acc = 0;
  private lastFrame = 0;
  private unsubs: (() => void)[] = [];

  // Éléments
  readonly root: HTMLElement;
  hud!: HTMLElement;
  panel!: HTMLElement;
  panelBody!: HTMLElement;
  purseEl: HTMLElement | null = null;
  cartEl: HTMLElement | null = null;
  private titleEl: HTMLElement | null = null;

  constructor(readonly data: GameData, root: HTMLElement) {
    this.ctx = new SimContext(data);
    this.root = root;
    this.map = new PortulanMap(data);
    this.map.onCityClick = (id) => this.onCityClick(id);
  }

  async start(mapHost: HTMLElement): Promise<void> {
    applySettings(this.settings);
    setReducedMotion(this.settings.reduceMotion);
    audio.setVolumes(this.settings.musicVolume, this.settings.sfxVolume);
    await this.map.init(mapHost);
    this.map.setState({ dangerLayer: this.settings.dangerLayer, reduceMotion: this.settings.reduceMotion });
    window.addEventListener('resize', () => this.layoutMap());
    window.addEventListener('keydown', (e) => this.onKey(e));
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    // Sauvegarde automatique en quittant la page (en plus de celle de chaque arrivée).
    const flush = () => { if (this.game) this.autosave(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
    requestAnimationFrame((ts) => this.frame(ts));
    this.showTitle();
  }

  // ------------------------------------------------------------------ écrans

  showTitle(): void {
    this.teardownGame();
    audio.setMood('title');
    this.layoutMap();
    const latest = this.saves.latest();
    const card = h('div', { class: 'title-card velin' },
      h('h1', null, t('title.name')),
      h('div', { class: 'tag' }, t('title.tagline')),
      h('div', { class: 'menu' },
        latest ? h('button', { class: 'btn primary', onclick: () => this.loadSlot(latest.slot) },
          t('title.continue'), h('span', { class: 'small' }, `· ${latest.playerName}, ${latest.dateText}`)) : null,
        h('button', { class: `btn ${latest ? '' : 'primary'}`, onclick: () => openNewGame(this) }, t('title.new')),
        h('button', { class: 'btn', onclick: () => openSaves(this, 'load') }, t('title.load')),
        h('button', { class: 'btn', onclick: () => openSettings(this) }, t('title.settings')),
        h('button', { class: 'btn ghost', onclick: () => openCredits() }, t('title.credits')),
      ),
      h('div', { class: 'foot' }, t('title.foot')),
    );
    this.titleEl = h('div', { class: 'title-screen' }, card);
    this.root.appendChild(this.titleEl);
  }

  newGame(opts: NewGameOptions): void {
    const g = Game.newGame(this.ctx, opts);
    this.attachGame(g);
    this.tab = 'market';
    this.autosave();
    toast(t('toast.welcome.title', { name: opts.name }), t('toast.welcome.body'));
  }

  loadSlot(slot: string): void {
    try {
      const f = this.saves.read(slot);
      if (!f) return;
      this.attachGame(new Game(this.ctx, f.state));
      toast(t('toast.loaded'), f.meta.label);
    } catch (e) {
      audio.error();
      toast(t('toast.load_error'), t(String((e as Error).message)));
    }
  }

  saveSlot(slot: string): boolean {
    const g = this.game;
    if (!g) return false;
    try {
      this.saves.write(slot, g.state, {
        label: slot === AUTO_SLOT ? t('save.auto_label', { city: t(`city.${g.player.location ?? g.player.travel?.to}`) }) : t('save.manual_label', { n: slot }),
        day: g.day, dateText: fmtDate(g.date), money: g.player.money, location: g.player.location, playerName: g.player.name, admin: !!g.state.admin?.used,
      });
      return true;
    } catch (e) {
      // On prévient une seule fois par session : le jeu continue, mais le joueur sait qu'il doit libérer de la place.
      if (!this.saveErrorShown) { audio.error(); toast(t('toast.save_error'), t(String((e as Error).message))); }
      this.saveErrorShown = true;
      return false;
    }
  }

  private saveErrorShown = false;

  autosave(): void { this.saveSlot(AUTO_SLOT); }

  private autosaveTimer: number | null = null;
  /** Après une action en ville, on met à jour la sauvegarde auto (une fois le calme revenu). */
  private scheduleAutosave(): void {
    if (!this.game?.player.location) return;
    if (this.autosaveTimer !== null) clearTimeout(this.autosaveTimer);
    this.autosaveTimer = window.setTimeout(() => { this.autosaveTimer = null; if (this.game?.player.location) this.autosave(); }, 1500);
  }

  private attachGame(g: Game): void {
    this.teardownGame();
    this.game = g;
    this.selectedGood = null; this.selectedDest = null; this.paused = false; this.acc = 0;
    this.buildShell();
    const here = g.player.location ?? g.player.travel?.to;
    if (here) this.map.focusOn([here, ...g.neighbours(here).filter((c) => g.planTrip(c)?.route.type === 'land' || g.neighbours(here).length < 4)], 2.5);
    const b = g.bus;
    this.unsubs.push(
      b.on('change', () => { this.render(); this.scheduleAutosave(); }),
      b.on('trade', (e) => this.onTrade(e)),
      b.on('depart', (e) => { sealStamp(); audio.seal(); audio.wheels(); audio.setMood('travel'); this.map.focusOn([e.from, e.to], 1.5); }),
      b.on('arrive', (e) => this.onArrive(e.city)),
      b.on('travelEvent', () => { audio.quill(); audio.setMood('event'); openEventModal(this); }),
      b.on('milestone', (e) => { audio.fanfare(); banner(t('milestone.kicker'), t(`milestone.${e.id}`)); }),
      b.on('vehicle', () => { audio.coins(8); audio.wheels(); pulse(this.cartEl); }),
    );
    audio.setMood(g.player.travel ? 'travel' : 'city');
    if (g.player.travel?.event && !g.player.travel.event.result) openEventModal(this);
    this.render();
  }

  private teardownGame(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.game = null;
    closeModal();
    this.titleEl?.remove(); this.titleEl = null;
    this.hud?.remove(); this.panel?.remove();
    this.map.setState({ current: null, selected: null, travel: null, reachable: [], plan: [], rivals: [] });
  }

  private buildShell(): void {
    this.hud = h('header', { id: 'hud' });
    this.panel = h('aside', { id: 'panel', class: 'velin', 'aria-label': t('panel.aria') });
    this.root.append(this.hud, this.panel);
    this.layoutMap();
  }

  layoutMap(): void {
    const W = innerWidth, H = innerHeight;
    if (!this.game) { this.map.setViewport(0, 0, W, H); return; }
    const hud = this.hud?.offsetHeight || 54;
    if (W <= 760) this.map.setViewport(0, hud, W, H * 0.42 - hud);
    else {
      const pw = this.panel?.offsetWidth || Math.min(620, W * 0.48);
      this.map.setViewport(0, hud, W - pw - 20, H - hud);
    }
  }

  // ------------------------------------------------------------------ rendu

  render(): void {
    const g = this.game;
    if (!g) return;
    this.renderHud();
    const scroll = this.panelBody?.scrollTop ?? 0;
    clear(this.panel);
    if (g.player.travel) {
      this.panel.append(this.cityHead(g.player.travel.to, true));
      this.panelBody = h('div', { class: 'panel-body' });
      this.panelBody.append(renderEnRoute(this));
      this.panel.append(this.panelBody);
    } else {
      const city = g.player.location!;
      this.panel.append(this.cityHead(city, false));
      const bar = journeyBar(this);
      if (bar) this.panel.append(bar);
      const tabs = h('div', { class: 'tabs', role: 'tablist' }, TABS.map((tb) =>
        h('button', {
          class: 'tab', role: 'tab', 'aria-selected': String(this.tab === tb.id),
          onclick: () => { this.tab = tb.id; audio.page(); this.render(); },
        }, t(tb.key), h('kbd', null, tb.kbd))));
      this.panelBody = h('div', { class: 'panel-body', role: 'tabpanel' });
      const content = this.tab === 'market' ? renderMarket(this)
        : this.tab === 'travel' ? renderTravel(this)
          : this.tab === 'news' ? renderNews(this)
            : this.tab === 'stable' ? renderStable(this) : renderJournal(this);
      this.panelBody.append(content);
      this.panel.append(tabs, this.panelBody);
    }
    this.panelBody.scrollTop = scroll;
    // Carte
    const loc = g.player.location;
    const closed: string[] = []; const danger: Record<string, number> = {};
    for (const r of g.data.routes) { if (!g.routeIsOpen(r)) closed.push(r.id); danger[r.id] = g.dangerOf(r); }
    this.map.setState({
      current: loc,
      selected: this.tab === 'travel' ? this.selectedDest : null,
      reachable: loc ? g.neighbours(loc) : [],
      travel: g.player.travel ? { routeId: g.player.travel.routeId, from: g.player.travel.from, to: g.player.travel.to, progress: g.travelProgress() } : null,
      closed, danger,
      rivals: g.world.rivals.filter((r) => r.leg && r.bankrupt === undefined).map((r) => ({
        id: r.id, house: r.house, color: r.color, routeId: r.leg!.routeId, from: r.leg!.from, progress: Math.min(1, r.leg!.elapsed / r.leg!.days),
      })),
    });
    this.refreshMapPlan();
  }

  /** Surligne sur la carte le voyage prévu (destination choisie ou voyage en cours). */
  refreshMapPlan(): void {
    const g = this.game;
    if (!g) return;
    let plan: string[] = [];
    const dest = g.player.journey?.dest ?? (this.tab === 'travel' ? this.selectedDest : null);
    if (g.player.location && dest && dest !== g.player.location) plan = g.planJourney(dest)?.legs.map((l) => l.route.id) ?? [];
    else if (g.player.travel && g.player.journey) {
      const tr = g.player.travel;
      plan = [tr.routeId];
    }
    this.map.setState({ plan, selected: this.tab === 'travel' ? this.selectedDest : null });
  }

  private renderHud(): void {
    const g = this.game!;
    const d = g.date;
    const w = g.cargoWeight(), cap = g.capacity();
    clear(this.hud);
    const money = h('span', { class: 'hud-money num' }, fmtInt(g.player.money));
    this.purseEl = h('span', { class: 'hud-item' }, svg(ICON.purse), money, h('span', { class: 'label' }, t('unit.ecus_short')));
    this.purseEl.querySelector('.svg')!.classList.add('purse');
    tip(this.purseEl, () => h('div', null,
      h('div', { class: 'tt-title' }, t('hud.money')),
      h('div', { class: 'tt-row' }, t('hud.networth'), h('b', null, fmtMoney(g.netWorth()))),
      h('div', { class: 'small muted' }, t('hud.networth_help'))));
    this.cartEl = h('span', { class: 'hud-item' }, svg(ICON.cart),
      h('span', { class: 'bar' }, h('i', { style: { width: `${Math.min(100, (w / cap) * 100)}%` } })),
      h('span', { class: 'num small' }, `${fmtInt(w)}/${fmtInt(cap)}`));
    this.cartEl.querySelector('.svg')!.setAttribute('style', 'width:1.5rem;height:1.5rem');
    tip(this.cartEl, () => this.cargoTip());
    const season = seasonOf(d);
    const dateEl = h('span', { class: 'hud-item' }, h('span', null, fmtDate(d)),
      h('span', { class: 'badge hud-hide-sm' }, t(`season.${season}`)),
      isLent(d) ? h('span', { class: 'badge' }, t('hud.lent')) : null);
    tip(dateEl, () => t('hud.date_help'));
    this.hud.append(
      h('span', { class: 'hud-name hud-hide-sm' }, g.player.name),
      this.purseEl, this.cartEl, dateEl,
      h('span', { class: 'hud-spacer' }),
      ...(this.settings.admin ? [h('button', { class: 'btn small admin-btn', 'aria-label': t('admin.title'), onclick: () => openAdmin(this) }, '♛', h('span', { class: 'hud-hide-sm' }, ' ', t('admin.short')))] : []),
      h('button', { class: 'btn small icon', 'aria-label': t('menu.title'), onclick: () => openMenu(this) }, '☰', h('kbd', null, 'Échap')),
    );
  }

  cargoTip(): Node {
    const g = this.game!;
    const lots = Object.entries(g.player.cargo).filter(([, l]) => l.qty > 0);
    return h('div', null,
      h('div', { class: 'tt-title' }, t(`vehicle.${g.player.vehicle}`)),
      lots.length ? lots.map(([good, l]) => h('div', { class: 'tt-row' }, goodQty(good, l.qty),
        h('span', { class: 'muted' }, t('cargo.avgcost', { n: (l.cost / l.qty).toFixed(1).replace('.', ',') }))))
        : h('div', { class: 'muted' }, t('cargo.empty')),
      h('div', { class: 'small muted' }, t('cargo.capacity_help', { w: fmtInt(g.cargoWeight()), cap: g.capacity() })));
  }

  private cityHead(city: string, travelling: boolean): HTMLElement {
    const g = this.game!;
    const c = this.ctx.cityById.get(city)!;
    let ratioSum = 0;
    for (const good of this.ctx.goods) ratioSum += Math.min(2, g.world.cities[city].stock[good.id] / this.ctx.idealOf(city, good.id));
    const prosperity = ratioSum / this.ctx.goods.length;
    const head = h('div', { class: 'city-head' },
      h('div', { class: 'skyline', html: skylineSvg(city, c.landmark, seasonOf(g.date), prosperity) }),
      h('div', { class: 'city-title' },
        h('div', { class: 'sub' }, travelling ? t('travel.heading_to') : t(`region.${c.region}`)),
        h('h2', null, t(`city.${city}`)),
        h('div', { class: 'sub' }, t('city.sub', { pop: fmtInt(c.population), tax: Math.round(c.tax * 100) }))),
    );
    if (!travelling) {
      const wait = h('button', { class: 'btn small', onclick: () => { g.waitDay(); audio.page(); } }, t('city.wait'));
      tip(wait, t('city.wait_help'));
      const work = h('button', { class: 'btn small', onclick: () => { const n = g.workDay(); audio.coins(2); floater(this.purseEl, `+${n}`, true); } }, t('city.work'));
      tip(work, t('city.work_help'));
      head.append(h('div', { class: 'city-actions' }, wait, work));
    }
    return head;
  }

  // ------------------------------------------------------------------ réactions aux événements

  private onTrade(e: { kind: 'buy' | 'sell'; good: string; qty: number; total: number; profit?: number }): void {
    const row = document.querySelector('.trade-box');
    if (e.kind === 'sell') {
      audio.coins(Math.ceil(e.total / 20));
      flyCoins(row, this.purseEl, Math.ceil(e.total / 25));
      requestAnimationFrame(() => { floater(this.purseEl, `+${fmtInt(e.total)}`, true); pulse(this.purseEl); });
      if (e.profit !== undefined) {
        toast(t(e.profit >= 0 ? 'toast.sold_profit' : 'toast.sold_loss'),
          tp('toast.sold_body', { what: goodQty(e.good, e.qty), total: fmtInt(e.total), profit: fmtSigned(e.profit) }), 2600);
      }
    } else {
      audio.coins(3); audio.crate();
      flyCrates(row, this.cartEl, e.qty);
      requestAnimationFrame(() => { floater(this.purseEl, `−${fmtInt(e.total)}`, false); pulse(this.cartEl); });
    }
  }

  private onArrive(city: string): void {
    audio.bell();
    audio.setMood('city');
    const j = this.game?.player.journey;
    this.selectedDest = j ? j.dest : null;
    this.tab = 'market';
    this.selectedGood = null;
    this.autosave();
    toast(t('toast.arrived', { city: t(`city.${city}`) }),
      j ? tp('toast.stopover', { city: `city.${j.dest}` }) : t('toast.autosaved'), 2600);
  }

  onCityClick(id: string): void {
    const g = this.game;
    if (!g || g.player.travel) return;
    audio.click();
    if (id === g.player.location) { this.tab = 'market'; this.render(); return; }
    this.selectedDest = id;
    this.tab = 'travel';
    this.render();
    const plan = g.planJourney(id);
    if (plan) this.map.focusOn([g.player.location!, ...plan.legs.map((l) => l.to)], 2);
  }

  // ------------------------------------------------------------------ boucle de voyage

  private frame(ts: number): void {
    const dt = this.lastFrame ? Math.min(250, ts - this.lastFrame) : 16;
    this.lastFrame = ts;
    const g = this.game;
    if (g?.player.travel && !this.paused && !hasModal()) {
      const tr = g.player.travel;
      if (!tr.event || tr.event.result) {
        const dayMs = this.data.balance.travel.dayMsAt1x / this.speed;
        this.acc += dt;
        if (this.acc >= dayMs) {
          this.acc = 0;
          const r = g.advanceTravelDay();
          if (r === 'moving') audio.wheels();
        }
        if (g.player.travel) {
          const frac = Math.min(1, (g.player.travel.elapsed + this.acc / dayMs) / g.player.travel.days);
          this.map.setState({ travel: { routeId: tr.routeId, from: tr.from, to: tr.to, progress: frac } });
          const bar = document.querySelector('.progress > i') as HTMLElement | null;
          if (bar) bar.style.width = `${frac * 100}%`;
        }
      }
    }
    requestAnimationFrame((t2) => this.frame(t2));
  }

  setSpeed(s: number): void { this.speed = s; this.paused = false; audio.click(); this.render(); }
  togglePause(): void { this.paused = !this.paused; audio.click(); this.render(); }

  // ------------------------------------------------------------------ réglages

  updateSettings(s: Partial<Settings>): void {
    this.settings = { ...this.settings, ...s };
    saveSettings(this.settings);
    applySettings(this.settings);
    setReducedMotion(this.settings.reduceMotion);
    audio.setVolumes(this.settings.musicVolume, this.settings.sfxVolume);
    this.map.setState({ dangerLayer: this.settings.dangerLayer, reduceMotion: this.settings.reduceMotion });
    this.layoutMap();
    this.render();
  }

  // ------------------------------------------------------------------ clavier

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'F12' || (e.key === 'D' && e.ctrlKey && e.shiftKey)) {
      e.preventDefault();
      if (this.game) openAdmin(this);
      return;
    }
    const target = e.target as HTMLElement;
    if (target && (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'text')) return;
    if (e.key === 'Escape') {
      hideTooltip();
      if (hasModal()) { if (!this.game?.player.travel?.event || this.game.player.travel.event.result) closeModal(); return; }
      if (this.game) openMenu(this);
      return;
    }
    if (!this.game || hasModal()) return;
    const g = this.game;
    const k = e.key.toLowerCase();
    if (g.player.travel) {
      if (k === ' ') { e.preventDefault(); this.togglePause(); }
      if (['1', '2', '3', '4'].includes(k)) this.setSpeed([1, 2, 4, 8][Number(k) - 1]);
      return;
    }
    if (k === 'c' && g.player.journey && !e.ctrlKey && !e.metaKey) { this.continueJourney(); return; }
    if ((e.key === '+' || e.key === '=') && !e.ctrlKey) { this.map.zoomBy(1.4); return; }
    if (e.key === '-' && !e.ctrlKey && target.tagName !== 'INPUT') { this.map.zoomBy(1 / 1.4); return; }
    const map: Record<string, Tab> = { m: 'market', v: 'travel', n: 'news', e: 'stable', j: 'journal' };
    if (map[k] && !e.ctrlKey && !e.metaKey && !e.altKey) { this.tab = map[k]; audio.page(); this.render(); return; }
    if (this.tab === 'market') {
      const goods = this.visibleGoods.length ? this.visibleGoods : this.ctx.goods.map((x) => x.id);
      const i = this.selectedGood ? goods.indexOf(this.selectedGood) : -1;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const ni = Math.max(0, Math.min(goods.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
        this.selectGood(goods[ni]);
      } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && this.selectedGood && target.tagName !== 'INPUT') {
        e.preventDefault();
        this.setQty(this.tradeQty + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1));
      } else if (e.key === 'Enter' && this.selectedGood && target.tagName !== 'BUTTON') {
        e.preventDefault();
        this.confirmTrade();
      } else if (k === 'a') { this.tradeMode = 'buy'; this.setQty(this.tradeQty); }
      else if (k === 's' && !e.ctrlKey) { this.tradeMode = 'sell'; this.setQty(this.tradeQty); }
    }
  }

  // ------------------------------------------------------------------ commerce (UI)

  selectGood(good: string): void {
    const g = this.game!;
    if (this.selectedGood !== good) {
      this.selectedGood = good;
      this.tradeMode = g.maxSell(good) > 0 ? 'sell' : 'buy';
      this.tradeQty = this.tradeMode === 'sell' ? g.maxSell(good) : Math.min(10, g.maxBuy(good));
    }
    audio.click();
    this.render();
  }

  maxForMode(): number {
    const g = this.game!;
    if (!this.selectedGood) return 0;
    return this.tradeMode === 'buy' ? g.maxBuy(this.selectedGood) : g.maxSell(this.selectedGood);
  }

  setQty(n: number): void {
    this.tradeQty = Math.max(0, Math.min(this.maxForMode(), Math.round(n)));
    this.render();
  }

  confirmTrade(): void {
    const g = this.game!;
    const good = this.selectedGood;
    if (!good || this.tradeQty <= 0) { audio.error(); return; }
    const ok = this.tradeMode === 'buy' ? g.buy(good, this.tradeQty) : g.sell(good, this.tradeQty);
    if (!ok) { audio.error(); return; }
    this.tradeQty = Math.min(this.tradeQty, this.maxForMode());
    if (this.tradeMode === 'sell' && g.maxSell(good) === 0) { this.tradeMode = 'buy'; this.tradeQty = 0; }
    this.markHint('hint.market');
    this.render();
  }

  depart(to: string, routeId?: string): void {
    const g = this.game!;
    if (!g.depart(to, routeId)) { audio.error(); return; }
    this.markHint('hint.travel');
    this.paused = false; this.acc = 0;
  }

  startJourney(dest: string): void {
    const g = this.game!;
    if (!g.startJourney(dest)) { audio.error(); return; }
    this.markHint('hint.travel');
    this.paused = false; this.acc = 0;
  }

  continueJourney(): void {
    const g = this.game!;
    if (!g.continueJourney()) { audio.error(); return; }
    this.paused = false; this.acc = 0;
  }

  cancelJourney(): void {
    this.game?.cancelJourney();
    this.selectedDest = null;
    audio.click();
  }

  // ------------------------------------------------------------------ aides contextuelles

  hintVisible(key: string): boolean { return !!this.game && !this.game.state.flags[key]; }
  markHint(key: string): void { if (this.game) this.game.state.flags[key] = true; }

  hintBox(key: string, params?: Record<string, string | number>): HTMLElement | null {
    if (!this.hintVisible(key)) return null;
    return h('div', { class: 'hint', role: 'note' },
      h('span', { html: tp(key, params) }),
      h('button', { class: 'close', 'aria-label': t('ui.close'), onclick: () => { this.markHint(key); this.render(); } }, '×'));
  }

  quitToTitle(): void {
    if (this.game) this.autosave();
    this.showTitle();
  }
}
