/**
 * La carte-portulan vivante, de Bergen à Alexandrie.
 * - Fond peint en Canvas 2D à la résolution de l'écran (mer indigo, rhumbs, terres en vélin, côtes,
 *   fleuves, roses des vents, monstres marins, noms latins). Pendant un déplacement ou un zoom,
 *   l'image déjà peinte est simplement transformée ; elle est repeinte nette dès que la vue s'arrête.
 * - Couche animée PixiJS en coordonnées écran : routes (couche « dangers »), villes cliquables,
 *   rivaux en route, convoi du joueur.
 * - Commandes : glisser pour déplacer, molette ou pincement pour zoomer, boutons + − et recentrer.
 */
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { CityDef, GameData, RouteDef } from '../core/data';
import { t } from '../core/i18n';
import geo from '../data/geo.json';
import { h } from './dom';

type Pt = { x: number; y: number };

export interface MapRival { id: string; house: string; color: string; routeId: string; from: string; progress: number }

export interface MapState {
  current: string | null;
  selected: string | null;
  travel: { routeId: string; from: string; to: string; progress: number } | null;
  reachable: string[];
  /** Routes du voyage prévu (surlignées). */
  plan: string[];
  /** Routes fermées ce mois-ci. */
  closed: string[];
  /** Danger effectif de chaque route ce mois-ci (hiver). */
  danger: Record<string, number>;
  rivals: MapRival[];
  dangerLayer: boolean;
  reduceMotion: boolean;
}

const COL = {
  sea: '#1E2A4A', sea2: '#2a3a63', velin: '#E9D8B0', ocre: '#C89B5A', sienne: '#8A4B26', encre: '#2A2118',
  vermillon: 0xB8322A, or: 0xC9A227, indigoLight: '#3A4C78',
};

const LAND = (geo as unknown as { land: [number, number][][] }).land;

export class PortulanMap {
  readonly app = new Application();
  private paintLayer = new Container();
  private baseSprite: Sprite | null = null;
  private waves = new Container();
  private routesG = new Graphics();
  private routeIcons = new Container();
  private cityLayer = new Container();
  private rivalLayer = new Container();
  private convoy = new Container();
  private cart = new Container();
  private ship = new Container();
  private halo = new Graphics();
  private dust = new Container();
  private cityNodes = new Map<string, { node: Container; label: Text; dot: Graphics; tier: number }>();
  private rivalNodes = new Map<string, Container>();
  private host!: HTMLElement;
  private controls!: HTMLElement;
  private view = { x: 0, y: 0, w: 1, h: 1 };
  /** Vue : centre (unités monde) et zoom (pixels par unité). */
  private cam = { cx: 0, cy: 0, z: 1 };
  private paintedCam = { cx: 0, cy: 0, z: 1, W: 0, H: 0 };
  private minZ = 1;
  private maxZ = 10;
  private time = 0;
  private dirty = true;
  private repaintTimer: number | null = null;
  private state: MapState = {
    current: null, selected: null, travel: null, reachable: [], plan: [], closed: [], danger: {}, rivals: [],
    dangerLayer: true, reduceMotion: false,
  };
  private convoyPos: Pt = { x: 0, y: 0 };
  private pointers = new Map<number, Pt>();
  private dragged = false;
  private downAt: Pt | null = null;
  private citiesById = new Map<string, CityDef>();
  private routeById = new Map<string, RouteDef>();
  private initialised = false;
  onCityClick: (id: string) => void = () => {};

  constructor(private data: GameData) {
    for (const c of data.cities) this.citiesById.set(c.id, c);
    for (const r of data.routes) this.routeById.set(r.id, r);
  }

  async init(host: HTMLElement): Promise<void> {
    this.host = host;
    await this.app.init({
      resizeTo: host, antialias: true, backgroundColor: 0x1E2A4A,
      resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true,
    });
    host.appendChild(this.app.canvas);
    this.app.canvas.setAttribute('aria-label', t('map.aria'));
    this.app.canvas.style.touchAction = 'none';
    this.paintLayer.addChild(this.waves);
    this.app.stage.addChild(this.paintLayer, this.routesG, this.routeIcons, this.halo, this.cityLayer, this.rivalLayer, this.dust, this.convoy);
    this.buildConvoy();
    this.buildCities();
    this.buildControls();
    this.bindInput();
    this.app.ticker.add((tk) => this.tick(tk.deltaMS));
    new ResizeObserver(() => this.layout()).observe(host);
  }

  /** Zone de l'écran réservée à la carte (le reste est couvert par le panneau). */
  setViewport(x: number, y: number, w: number, h: number): void {
    this.view = { x, y, w: Math.max(50, w), h: Math.max(50, h) };
    if (this.controls) Object.assign(this.controls.style, { left: `${x + 12}px`, top: `${y + 12}px` });
    this.layout();
  }

  setState(s: Partial<MapState>): void {
    const prevCurrent = this.state.current;
    this.state = { ...this.state, ...s };
    if (s.current && s.current !== prevCurrent && !this.initialised) this.focusOn([s.current], 4.2);
    this.dirty = true;
  }

  // ------------------------------------------------------------------ projection et caméra

  private projRaw(lon: number, lat: number): Pt {
    const k = Math.cos((this.data.map.refLat * Math.PI) / 180);
    return { x: lon * k, y: -lat };
  }

  private toScreen(p: Pt, cam = this.cam): Pt {
    return { x: this.view.x + this.view.w / 2 + (p.x - cam.cx) * cam.z, y: this.view.y + this.view.h / 2 + (p.y - cam.cy) * cam.z };
  }

  private toWorld(s: Pt): Pt {
    return { x: this.cam.cx + (s.x - this.view.x - this.view.w / 2) / this.cam.z, y: this.cam.cy + (s.y - this.view.y - this.view.h / 2) / this.cam.z };
  }

  project(lon: number, lat: number): Pt { return this.toScreen(this.projRaw(lon, lat)); }

  cityPos(id: string): Pt {
    const c = this.citiesById.get(id)!;
    return this.project(c.lon, c.lat);
  }

  private layout(): void {
    const W = this.app.renderer ? this.app.screen.width : 0;
    const H = this.app.screen?.height ?? 0;
    if (!W || !H) return;
    const b = this.data.map.bounds;
    const p0 = this.projRaw(b.lonMin, b.latMax), p1 = this.projRaw(b.lonMax, b.latMin);
    this.minZ = Math.max(this.view.w / (p1.x - p0.x), this.view.h / (p1.y - p0.y)) * 0.98;
    this.maxZ = Math.max(this.minZ * 12, 160);
    if (!this.initialised) {
      this.initialised = true;
      if (this.state.current) this.focusOn([this.state.current], 4.2);
      else this.setCam((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, this.minZ);
    } else this.setCam(this.cam.cx, this.cam.cy, this.cam.z);
    this.repaint();
  }

  private setCam(cx: number, cy: number, z: number): void {
    z = Math.max(this.minZ, Math.min(this.maxZ, z));
    // On garde la carte dans ses bornes.
    const b = this.data.map.bounds;
    const p0 = this.projRaw(b.lonMin, b.latMax), p1 = this.projRaw(b.lonMax, b.latMin);
    const hw = this.view.w / 2 / z, hh = this.view.h / 2 / z;
    cx = p1.x - p0.x <= 2 * hw ? (p0.x + p1.x) / 2 : Math.max(p0.x + hw, Math.min(p1.x - hw, cx));
    cy = p1.y - p0.y <= 2 * hh ? (p0.y + p1.y) / 2 : Math.max(p0.y + hh, Math.min(p1.y - hh, cy));
    this.cam = { cx, cy, z };
    this.dirty = true;
    this.scheduleRepaint();
  }

  /** Cadre un ensemble de villes (voyage prévu, ville de départ…). `span` : degrés de marge minimale. */
  focusOn(ids: string[], span = 3): void {
    const pts = ids.map((id) => this.citiesById.get(id)).filter(Boolean).map((c) => this.projRaw(c!.lon, c!.lat));
    if (!pts.length || !this.view.w) return;
    let x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x));
    let y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
    const pad = span / 2;
    x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
    const z = Math.min(this.view.w / (x1 - x0), this.view.h / (y1 - y0));
    this.setCam((x0 + x1) / 2, (y0 + y1) / 2, z);
  }

  /** Zoom autour d'un point de l'écran (par défaut le centre de la vue). */
  zoomBy(f: number, at?: Pt): void {
    const p = at ?? { x: this.view.x + this.view.w / 2, y: this.view.y + this.view.h / 2 };
    const before = this.toWorld(p);
    const z = Math.max(this.minZ, Math.min(this.maxZ, this.cam.z * f));
    const cx = before.x - (p.x - this.view.x - this.view.w / 2) / z;
    const cy = before.y - (p.y - this.view.y - this.view.h / 2) / z;
    this.setCam(cx, cy, z);
  }

  panBy(dx: number, dy: number): void { this.setCam(this.cam.cx - dx / this.cam.z, this.cam.cy - dy / this.cam.z, this.cam.z); }

  recenter(): void {
    const ids = [this.state.current ?? this.state.travel?.to, ...this.state.reachable].filter(Boolean) as string[];
    this.focusOn(ids.length ? ids : this.data.cities.map((c) => c.id), 2.5);
  }

  // ------------------------------------------------------------------ commandes

  private buildControls(): void {
    const btn = (label: string, title: string, fn: () => void) =>
      h('button', { class: 'map-btn', title, 'aria-label': title, onclick: (e: Event) => { e.stopPropagation(); fn(); } }, label);
    this.controls = h('div', { class: 'map-controls' },
      btn('+', t('map.zoom_in'), () => this.zoomBy(1.5)),
      btn('−', t('map.zoom_out'), () => this.zoomBy(1 / 1.5)),
      btn('⌖', t('map.recenter'), () => this.recenter()));
    this.host.appendChild(this.controls);
  }

  private bindInput(): void {
    const cv = this.app.canvas;
    const local = (e: PointerEvent | WheelEvent): Pt => {
      const r = cv.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomBy(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0022), local(e));
    }, { passive: false });
    cv.addEventListener('pointerdown', (e) => {
      this.pointers.set(e.pointerId, local(e));
      if (this.pointers.size === 1) { this.dragged = false; this.downAt = local(e); }
    });
    const end = (e: PointerEvent) => { this.pointers.delete(e.pointerId); };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', end);
    cv.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const p = local(e);
      if (this.pointers.size === 1) {
        if (this.downAt && Math.hypot(p.x - this.downAt.x, p.y - this.downAt.y) > 6) this.dragged = true;
        if (this.dragged) this.panBy(p.x - prev.x, p.y - prev.y);
      } else if (this.pointers.size === 2) {
        const other = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)![1];
        const d0 = Math.hypot(prev.x - other.x, prev.y - other.y), d1 = Math.hypot(p.x - other.x, p.y - other.y);
        if (d0 > 0) this.zoomBy(d1 / d0, { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
        this.dragged = true;
      }
      this.pointers.set(e.pointerId, p);
    });
  }

  // ------------------------------------------------------------------ fond peint (Canvas 2D)

  private scheduleRepaint(): void {
    if (this.repaintTimer !== null) clearTimeout(this.repaintTimer);
    this.repaintTimer = window.setTimeout(() => { this.repaintTimer = null; this.repaint(); }, 140);
  }

  private repaint(): void {
    const W = this.app.screen.width, H = this.app.screen.height;
    if (!W || !H) return;
    this.paintBase(W, H);
    this.buildWaves(W, H);
    this.paintedCam = { ...this.cam, W, H };
    this.dirty = true;
  }

  /** Échelle d'affichage relative (1 = vue d'ensemble de la région). */
  private get detail(): number { return this.cam.z / 60; }

  private paintBase(W: number, H: number): void {
    const res = Math.min(2, window.devicePixelRatio || 1);
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * res); cv.height = Math.round(H * res);
    const g = cv.getContext('2d')!;
    g.scale(res, res);
    const P = (lon: number, lat: number) => this.project(lon, lat);
    const land = LAND.map((ring) => ring.map(([lo, la]) => P(lo, la)));
    const visible = land.filter((poly) => poly.some((p) => p.x > -200 && p.x < W + 200 && p.y > -200 && p.y < H + 200) || bboxCovers(poly, W, H));
    // Mer
    const sea = g.createRadialGradient(W * 0.45, H * 0.45, 50, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
    sea.addColorStop(0, COL.sea2); sea.addColorStop(1, '#141c33');
    g.fillStyle = sea; g.fillRect(0, 0, W, H);
    speckle(g, W, H, 'rgba(255,255,255,0.025)', 2500);
    // Rhumbs depuis les roses des vents
    for (const r of this.data.map.roses) {
      const c = P(r.lon, r.lat);
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        g.strokeStyle = i % 4 === 0 ? 'rgba(201,162,39,0.26)' : i % 2 === 0 ? 'rgba(120,150,200,0.18)' : 'rgba(184,50,42,0.16)';
        g.lineWidth = i % 4 === 0 ? 1 : 0.7;
        g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(c.x + Math.cos(a) * 6000, c.y + Math.sin(a) * 6000); g.stroke();
      }
    }
    const wash = Math.max(2, Math.min(5, this.detail * 3));
    // Lavis côtier
    for (let k = 4; k >= 1; k--) {
      g.strokeStyle = `rgba(160,180,215,${0.05 + 0.03 * (4 - k)})`;
      g.lineWidth = k * wash;
      for (const poly of visible) { pathPoly(g, poly); g.stroke(); }
    }
    // Terres
    g.save();
    g.beginPath();
    for (const poly of visible) addPoly(g, poly);
    g.clip();
    const lg = g.createLinearGradient(0, 0, W, H);
    lg.addColorStop(0, '#efe0bb'); lg.addColorStop(1, '#dcc493');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    speckle(g, W, H, 'rgba(138,75,38,0.06)', 5000);
    // Relief : taches d'ocre douces, attachées à la géographie (elles suivent le déplacement)
    for (let i = 0; i < 160; i++) {
      const lon = -14 + ((i * 37.3) % 60), lat = 27 + ((i * 23.9) % 39);
      const p = P(lon, lat);
      const rr = 1.6 * this.cam.z;
      if (p.x < -rr || p.y < -rr || p.x > W + rr || p.y > H + rr) continue;
      const rg = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
      rg.addColorStop(0, 'rgba(200,155,90,0.12)'); rg.addColorStop(1, 'rgba(200,155,90,0)');
      g.fillStyle = rg; g.fillRect(p.x - rr, p.y - rr, rr * 2, rr * 2);
    }
    // Ombre intérieure le long des côtes
    g.strokeStyle = 'rgba(138,75,38,0.25)'; g.lineWidth = wash * 2;
    for (const poly of visible) { pathPoly(g, poly); g.stroke(); }
    // Fleuves
    g.strokeStyle = 'rgba(58,76,120,0.75)'; g.lineWidth = Math.max(1.1, Math.min(2.4, this.detail * 1.4)); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const r of this.data.map.rivers) {
      g.beginPath();
      meander(r.points.map(([lo, la]) => P(lo, la)), r.id.length).forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.stroke();
    }
    g.restore();
    // Trait de côte
    g.strokeStyle = COL.sienne; g.lineWidth = Math.max(1, Math.min(1.8, this.detail * 1.2));
    for (const poly of visible) { pathPoly(g, poly); g.stroke(); }
    // Roses des vents et monstres (taille fixe à l'écran, comme des vignettes)
    const deco = Math.max(0.55, Math.min(1.3, this.detail));
    for (const r of this.data.map.roses) { const c = P(r.lon, r.lat); drawRose(g, c.x, c.y, 34 * r.size * deco); }
    for (const m of this.data.map.monsters) { const c = P(m.lon, m.lat); drawMonster(g, c.x, c.y, m.kind, deco); }
    // Noms latins
    for (const l of this.data.map.labels) {
      const p = P(l.lon, l.lat);
      if (p.x < -300 || p.x > W + 300 || p.y < -50 || p.y > H + 50) continue;
      const isSea = l.kind === 'sea';
      const size = (isSea ? 15 : 20) * Math.max(0.75, Math.min(1.35, this.detail));
      g.font = `${isSea ? 'italic ' : ''}${size}px ${isSea ? '"EB Garamond"' : '"Pirata One"'}`;
      g.fillStyle = isSea ? 'rgba(233,216,176,0.55)' : 'rgba(138,75,38,0.5)';
      g.textAlign = 'center';
      const text = t(l.key);
      if (isSea) { g.save(); (g as any).letterSpacing = '4px'; g.fillText(text, p.x, p.y); g.restore(); }
      else g.fillText(text, p.x, p.y);
    }
    // Vignette
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(5,5,15,0.4)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);

    const tex = Texture.from(cv);
    if (this.baseSprite) { const old = this.baseSprite.texture; this.baseSprite.texture = tex; old.destroy(true); }
    else { this.baseSprite = new Sprite(tex); this.paintLayer.addChildAt(this.baseSprite, 0); }
    this.baseSprite.width = W; this.baseSprite.height = H;
  }

  /** Pendant un déplacement : l'image peinte suit la caméra jusqu'à la prochaine repeinte. */
  private placePaintLayer(): void {
    const pc = this.paintedCam;
    if (!pc.W) return;
    const s = this.cam.z / pc.z;
    // Le point monde au coin (0,0) de l'image peinte :
    const w0 = { x: pc.cx + (0 - this.view.x - this.view.w / 2) / pc.z, y: pc.cy + (0 - this.view.y - this.view.h / 2) / pc.z };
    const p = this.toScreen(w0);
    this.paintLayer.scale.set(s);
    this.paintLayer.position.set(p.x, p.y);
  }

  // ------------------------------------------------------------------ vagues

  private buildWaves(W: number, H: number): void {
    this.waves.removeChildren().forEach((c) => c.destroy());
    const land = LAND.map((ring) => ring.map(([lo, la]) => this.project(lo, la))).filter((poly) => poly.some((p) => p.x > -50 && p.x < W + 50 && p.y > -50 && p.y < H + 50) || bboxCovers(poly, W, H));
    const step = 52;
    let i = 0;
    for (let y = 20; y < H; y += step) {
      for (let x = (y / step) % 2 ? 10 : 33; x < W; x += step * 1.3) {
        const p = { x: x + Math.sin(i * 12.9) * 12, y: y + Math.cos(i * 7.1) * 10 };
        i++;
        if (land.some((poly) => pointInPoly(p, poly))) continue;
        if (land.some((poly) => nearPoly(p, poly, 12))) continue;
        const w = new Graphics();
        w.moveTo(-7, 0).quadraticCurveTo(-3.5, -4, 0, 0).quadraticCurveTo(3.5, -4, 7, 0).stroke({ width: 1.2, color: 0xa8b8d8, alpha: 0.5 });
        w.position.set(p.x, p.y);
        (w as any).phase = i * 0.7;
        (w as any).x0 = p.x;
        this.waves.addChild(w);
      }
    }
  }

  // ------------------------------------------------------------------ routes

  private routePoints(r: RouteDef): Pt[] {
    const a = this.citiesById.get(r.a)!, b = this.citiesById.get(r.b)!;
    return [[a.lon, a.lat], ...r.path, [b.lon, b.lat]].map(([lo, la]) => this.project(lo, la));
  }

  private drawRoutes(): void {
    const g = this.routesG;
    g.clear();
    this.routeIcons.removeChildren().forEach((c) => c.destroy({ children: true }));
    const s = this.state;
    const W = this.app.screen.width, H = this.app.screen.height;
    const plan = new Set(s.plan);
    const closed = new Set(s.closed);
    const showAllIcons = this.detail > 3;
    // Les routes importantes en dernier (dessinées par-dessus).
    const order = this.data.routes.slice().sort((a, b) => this.routeRank(a, plan) - this.routeRank(b, plan));
    for (const r of order) {
      const pts = this.routePoints(r);
      if (!pts.some((p) => p.x > -100 && p.x < W + 100 && p.y > -100 && p.y < H + 100)) continue;
      const active = s.travel?.routeId === r.id;
      const planned = plan.has(r.id);
      const fromHere = s.current !== null && (r.a === s.current || r.b === s.current);
      const selected = fromHere && s.selected !== null && (r.a === s.selected || r.b === s.selected);
      const isClosed = closed.has(r.id);
      const danger = s.danger[r.id] ?? r.danger;
      const typeColor = r.type === 'sea' ? 0xE9D8B0 : r.type === 'river' ? 0x5a78b8 : 0x8A4B26;
      const color = isClosed ? 0x8a8a8a : s.dangerLayer ? dangerColor(danger) : typeColor;
      const strong = active || planned || selected;
      const width = strong ? 3.6 : fromHere ? 2.6 : r.type === 'sea' ? 1.5 : 1.8;
      const alpha = isClosed ? 0.45 : strong || fromHere ? 0.95 : 0.55;
      const [dash, gap] = r.type === 'sea' ? [3, 6] : r.type === 'river' ? [14, 3] : [9, 5];
      if (strong) { dashed(g, pts, 0, 0); g.stroke({ width: width + 5, color: planned || active ? 0xC9A227 : 0xF3E7C9, alpha: 0.45 }); }
      else if (r.type !== 'sea') { dashed(g, pts, 0, 0); g.stroke({ width: width + 3, color: 0xF3E7C9, alpha: 0.25 }); }
      dashed(g, pts, dash, gap); g.stroke({ width, color, alpha });
      const iconRoute = fromHere || planned || active || selected || showAllIcons;
      const mid = pointAt(pts, 0.5);
      if (isClosed && iconRoute) {
        const x = new Graphics().circle(0, 0, 8).fill({ color: 0xF3E7C9, alpha: 0.95 }).stroke({ width: 1, color: 0x2A2118 });
        x.moveTo(-4, -4).lineTo(4, 4).moveTo(4, -4).lineTo(-4, 4).stroke({ width: 2, color: 0x7a1e18 });
        x.position.set(mid.x, mid.y);
        this.routeIcons.addChild(x);
      } else if (s.dangerLayer && danger > 0 && iconRoute) {
        // Les dangers sont aussi lisibles sans couleur : une épée par niveau.
        const box = new Container();
        const n = danger;
        box.addChild(new Graphics().roundRect(-4 - n * 5, -8, 8 + n * 10, 16, 6).fill({ color: 0xF3E7C9, alpha: 0.92 }).stroke({ width: 1, color: 0x8A4B26 }));
        for (let i = 0; i < n; i++) {
          const sw = new Graphics();
          const x = -n * 5 + 5 + i * 10;
          sw.moveTo(x - 3, 5).lineTo(x + 3, -5).stroke({ width: 1.6, color: 0x2A2118 });
          sw.moveTo(x - 3.5, 1.5).lineTo(x + 0.5, 3.5).stroke({ width: 1.4, color: dangerColor(danger) });
          box.addChild(sw);
        }
        box.position.set(mid.x, mid.y);
        this.routeIcons.addChild(box);
      }
    }
  }

  private routeRank(r: RouteDef, plan: Set<string>): number {
    const s = this.state;
    if (s.travel?.routeId === r.id || plan.has(r.id)) return 3;
    if (s.current && (r.a === s.current || r.b === s.current)) return 2;
    return r.type === 'sea' ? 0 : 1;
  }

  // ------------------------------------------------------------------ villes

  private buildCities(): void {
    this.cityLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.cityNodes.clear();
    for (const c of this.data.cities) {
      const tier = c.population >= 60000 ? 2 : c.population >= 25000 ? 1 : 0;
      const k = [0.8, 0.95, 1.1][tier];
      const node = new Container();
      const tower = new Graphics();
      tower.rect(-6 * k, -16 * k, 12 * k, 12 * k).fill(0xE9D8B0).stroke({ width: 1.3, color: 0x2A2118 });
      tower.moveTo(-8 * k, -16 * k).lineTo(0, -25 * k).lineTo(8 * k, -16 * k).closePath().fill(COL.vermillon).stroke({ width: 1.1, color: 0x2A2118 });
      tower.rect(-2 * k, -10 * k, 4 * k, 6 * k).fill(0x2A2118);
      if (c.port) {
        // Petite ancre : la ville a un port.
        tower.circle(9 * k, -9 * k, 1.6).stroke({ width: 1, color: 0x1E2A4A });
        tower.moveTo(9 * k, -7.5 * k).lineTo(9 * k, -3 * k).stroke({ width: 1.1, color: 0x1E2A4A });
        tower.moveTo(6.5 * k, -4.5 * k).quadraticCurveTo(9 * k, -1.5 * k, 11.5 * k, -4.5 * k).stroke({ width: 1, color: 0x1E2A4A });
      }
      const dot = new Graphics().circle(0, 0, 5 * k).fill(COL.vermillon).stroke({ width: 2, color: 0xF3E7C9 });
      const label = new Text({
        text: t(`city.${c.id}`),
        style: { fontFamily: 'Pirata One', fontSize: [15, 17, 19][tier], fill: 0x2A2118, stroke: { color: 0xF3E7C9, width: 4 }, letterSpacing: 0.5 },
      });
      label.anchor.set(0.5, 0);
      label.position.set(0, 6);
      node.addChild(tower, dot, label);
      node.eventMode = 'static';
      node.cursor = 'pointer';
      node.hitArea = { contains: (x: number, y: number) => x > -26 && x < 26 && y > -28 && y < 24 };
      node.on('pointertap', () => { if (!this.dragged) this.onCityClick(c.id); });
      node.on('pointerover', () => { node.scale.set(1.12); label.visible = true; this.cityLayer.addChild(node); });
      node.on('pointerout', () => { node.scale.set(1); this.dirty = true; });
      this.cityLayer.addChild(node);
      this.cityNodes.set(c.id, { node, label, dot, tier });
    }
  }

  /** Place les villes et masque les noms qui se chevauchent (les grandes villes d'abord). */
  private placeCities(): void {
    const s = this.state;
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const important = new Set([s.current, s.selected, s.travel?.to, s.travel?.from, ...s.reachable].filter(Boolean) as string[]);
    const entries = [...this.cityNodes.entries()].sort((a, b) =>
      Number(important.has(b[0])) - Number(important.has(a[0])) || b[1].tier - a[1].tier);
    for (const [id, e] of entries) {
      const p = this.cityPos(id);
      e.node.position.set(p.x, p.y);
      const lw = e.label.width, lh = e.label.height;
      const box = { x0: p.x - lw / 2, y0: p.y + 6, x1: p.x + lw / 2, y1: p.y + 6 + lh };
      const hit = placed.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0);
      e.label.visible = !hit || important.has(id);
      if (e.label.visible) placed.push(box);
      const reachable = s.reachable.includes(id) || id === s.current;
      e.node.alpha = s.travel ? (id === s.travel.to || id === s.travel.from ? 1 : 0.8) : reachable ? 1 : 0.85;
    }
  }

  // ------------------------------------------------------------------ rivaux

  private placeRivals(): void {
    const seen = new Set<string>();
    for (const r of this.state.rivals) {
      const route = this.routeById.get(r.routeId);
      if (!route) continue;
      seen.add(r.id);
      let node = this.rivalNodes.get(r.id);
      if (!node) {
        node = new Container();
        const color = parseInt(r.color.slice(1), 16);
        const g = new Graphics();
        g.moveTo(0, 0).lineTo(0, -14).stroke({ width: 1.4, color: 0x2A2118 });
        g.moveTo(0, -14).lineTo(10, -11).lineTo(0, -8).closePath().fill(color).stroke({ width: 0.8, color: 0x2A2118 });
        g.circle(0, 0, 3).fill(color).stroke({ width: 1, color: 0xF3E7C9 });
        const name = new Text({ text: t(`rival.${r.house}`), style: { fontFamily: 'EB Garamond', fontSize: 13, fontStyle: 'italic', fill: 0xF3E7C9, stroke: { color: 0x2A2118, width: 3 } } });
        name.anchor.set(0.5, 1); name.position.set(0, -16); name.visible = false;
        node.addChild(g, name);
        node.eventMode = 'static';
        node.hitArea = { contains: (x: number, y: number) => x > -6 && x < 12 && y > -16 && y < 5 };
        node.on('pointerover', () => { name.visible = true; });
        node.on('pointerout', () => { name.visible = false; });
        this.rivalLayer.addChild(node);
        this.rivalNodes.set(r.id, node);
      }
      let pts = this.routePoints(route);
      if (route.a !== r.from) pts = pts.slice().reverse();
      const p = pointAt(pts, r.progress);
      node.position.set(p.x, p.y);
    }
    for (const [id, n] of this.rivalNodes) if (!seen.has(id)) { n.destroy({ children: true }); this.rivalNodes.delete(id); }
  }

  // ------------------------------------------------------------------ convoi

  private buildConvoy(): void {
    const g = new Graphics();
    g.roundRect(-11, -9, 22, 9, 2).fill(0xC89B5A).stroke({ width: 1.4, color: 0x2A2118 });
    g.rect(-9, -14, 8, 5).fill(0xE9D8B0).stroke({ width: 1, color: 0x2A2118 });
    g.rect(1, -13, 7, 4).fill(0xB8322A).stroke({ width: 1, color: 0x2A2118 });
    g.circle(-6, 2, 3.4).fill(0x5A3A22).stroke({ width: 1, color: 0x2A2118 });
    g.circle(6, 2, 3.4).fill(0x5A3A22).stroke({ width: 1, color: 0x2A2118 });
    g.moveTo(11, -5).lineTo(17, -8).stroke({ width: 1.6, color: 0x2A2118 });
    this.cart.addChild(g);
    const sh = new Graphics();
    sh.moveTo(-14, -4).lineTo(14, -4).lineTo(9, 4).lineTo(-10, 4).closePath().fill(0x8A4B26).stroke({ width: 1.4, color: 0x2A2118 });
    sh.moveTo(0, -4).lineTo(0, -24).stroke({ width: 1.6, color: 0x2A2118 });
    sh.moveTo(1, -22).quadraticCurveTo(12, -14, 1, -6).closePath().fill(0xF3E7C9).stroke({ width: 1, color: 0x2A2118 });
    sh.rect(-4, -18, 3, 10).fill(0xB8322A);
    this.ship.addChild(sh);
    const flag = new Graphics();
    flag.moveTo(0, -14).lineTo(0, -28).stroke({ width: 1.4, color: 0x2A2118 });
    flag.moveTo(0, -28).lineTo(10, -25).lineTo(0, -22).closePath().fill(COL.or);
    this.cart.addChild(flag);
    this.convoy.addChild(this.cart, this.ship);
    this.convoy.visible = false;
  }

  // ------------------------------------------------------------------ animation

  private tick(dms: number): void {
    const dt = Math.min(0.1, dms / 1000);
    this.time += dt;
    const rm = this.state.reduceMotion;
    this.placePaintLayer();
    if (this.dirty) {
      this.dirty = false;
      this.drawRoutes();
      this.placeCities();
    }
    this.placeRivals();
    if (!rm) {
      for (const w of this.waves.children) {
        const ph = (w as any).phase as number;
        w.alpha = 0.35 + 0.35 * Math.sin(this.time * 0.8 + ph);
        w.x = (w as any).x0 + Math.sin(this.time * 0.5 + ph) * 2;
      }
    }
    // Halo de la ville actuelle
    this.halo.clear();
    const cur = this.state.current;
    if (cur) {
      const p = this.cityPos(cur);
      const r = 15 + (rm ? 0 : Math.sin(this.time * 3) * 3);
      this.halo.circle(p.x, p.y, r).stroke({ width: 3, color: COL.or, alpha: 0.85 });
      this.halo.circle(p.x, p.y, r + 6).stroke({ width: 1.5, color: COL.or, alpha: 0.4 });
    }
    if (this.state.selected && this.state.selected !== cur) {
      const p = this.cityPos(this.state.selected);
      this.halo.circle(p.x, p.y, 13).stroke({ width: 2.5, color: COL.vermillon, alpha: 0.9 });
    }
    // Convoi
    const tr = this.state.travel;
    if (tr) {
      const r = this.routeById.get(tr.routeId)!;
      let pts = this.routePoints(r);
      if (r.a !== tr.from) pts = pts.slice().reverse();
      const target = pointAt(pts, tr.progress);
      const k = rm ? 1 : Math.min(1, dt * 8);
      if (!this.convoy.visible || this.pointers.size) this.convoyPos = target;
      this.convoyPos = { x: this.convoyPos.x + (target.x - this.convoyPos.x) * k, y: this.convoyPos.y + (target.y - this.convoyPos.y) * k };
      const water = r.type !== 'land';
      this.cart.visible = !water; this.ship.visible = water;
      this.convoy.visible = true;
      const bob = rm ? 0 : water ? Math.sin(this.time * 2.5) * 1.5 : Math.abs(Math.sin(this.time * 9)) * -1.5;
      this.convoy.position.set(this.convoyPos.x, this.convoyPos.y + bob);
      const ahead = pointAt(pts, Math.min(1, tr.progress + 0.02));
      this.convoy.scale.x = ahead.x < target.x ? -1 : 1;
      if (!rm && !water && Math.random() < 0.35) this.spawnDust(this.convoyPos);
    } else this.convoy.visible = false;
    for (const d of [...this.dust.children]) {
      d.alpha -= dt * 1.2; d.y -= dt * 6; d.scale.set(d.scale.x + dt);
      if (d.alpha <= 0) { d.destroy(); }
    }
  }

  private spawnDust(p: Pt): void {
    const d = new Graphics().circle(0, 0, 2.5).fill({ color: 0xC89B5A, alpha: 0.7 });
    d.position.set(p.x + (Math.random() - 0.5) * 10, p.y + 4);
    this.dust.addChild(d);
  }
}

// -------------------------------------------------------------------- utilitaires de dessin

function dangerColor(d: number): number {
  return [0x6b7a5a, 0x8A6A26, 0xB0722A, 0xB8322A, 0x8c1e1a, 0x5c1010][Math.max(0, Math.min(5, d))];
}

/** Un grand polygone (un continent) peut couvrir tout l'écran sans qu'aucun de ses points y soit. */
function bboxCovers(poly: Pt[], W: number, H: number): boolean {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of poly) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  return x0 < W && x1 > 0 && y0 < H && y1 > 0;
}

/** Ajoute des méandres réguliers à un tracé de fleuve (les données ne gardent que les grandes lignes). */
function meander(pts: Pt[], seed: number): Pt[] {
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.round(len / 9));
    const nx = -(b.y - a.y) / (len || 1), ny = (b.x - a.x) / (len || 1);
    for (let k = 1; k <= n; k++) {
      const f = k / n;
      const amp = k === n ? 0 : Math.min(4, len * 0.05) * Math.sin((i * 7 + k) * 1.7 + seed);
      out.push({ x: a.x + (b.x - a.x) * f + nx * amp, y: a.y + (b.y - a.y) * f + ny * amp });
    }
  }
  return out;
}

function addPoly(g: CanvasRenderingContext2D, poly: Pt[]): void {
  poly.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
}
function pathPoly(g: CanvasRenderingContext2D, poly: Pt[]): void { g.beginPath(); addPoly(g, poly); }

function speckle(g: CanvasRenderingContext2D, W: number, H: number, color: string, n: number): void {
  g.fillStyle = color;
  let s = 12345;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
}

function drawRose(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.save(); g.translate(x, y);
  g.strokeStyle = 'rgba(201,162,39,0.9)'; g.lineWidth = 1.2;
  g.beginPath(); g.arc(0, 0, r * 0.95, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(0, 0, r * 0.8, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
    const len = i % 4 === 0 ? r * 1.15 : i % 2 === 0 ? r * 0.75 : r * 0.5;
    const w = i % 4 === 0 ? r * 0.16 : r * 0.1;
    for (const side of [-1, 1]) {
      g.beginPath(); g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      g.lineTo(Math.cos(a + side * Math.PI / 2) * w, Math.sin(a + side * Math.PI / 2) * w);
      g.closePath();
      g.fillStyle = i % 4 === 0 ? (side < 0 ? '#C9A227' : '#8a6c14') : (side < 0 ? '#B8322A' : '#7a1e18');
      g.fill();
    }
  }
  g.fillStyle = '#C9A227';
  g.beginPath(); g.moveTo(0, -r * 1.15 - 10); g.quadraticCurveTo(5, -r * 1.15 - 4, 0, -r * 1.15); g.quadraticCurveTo(-5, -r * 1.15 - 4, 0, -r * 1.15 - 10); g.fill();
  g.beginPath(); g.arc(0, 0, r * 0.1, 0, Math.PI * 2); g.fillStyle = '#F3E7C9'; g.fill();
  g.restore();
}

function drawMonster(g: CanvasRenderingContext2D, x: number, y: number, kind: string, k: number): void {
  g.save(); g.translate(x, y); g.scale(k, k);
  g.strokeStyle = 'rgba(233,216,176,0.65)'; g.fillStyle = 'rgba(90,110,90,0.55)'; g.lineWidth = 1.4;
  if (kind === 'serpent') {
    for (let i = 0; i < 3; i++) {
      g.beginPath(); g.ellipse(-30 + i * 22, 0, 9, 9, 0, Math.PI, 0); g.fill(); g.stroke();
    }
    g.beginPath(); g.moveTo(32, 0); g.quadraticCurveTo(40, -16, 50, -12); g.quadraticCurveTo(46, -6, 40, -6); g.stroke();
    g.beginPath(); g.arc(46, -11, 1.3, 0, Math.PI * 2); g.fillStyle = 'rgba(184,50,42,0.9)'; g.fill();
  } else {
    g.beginPath(); g.moveTo(-22, 0); g.quadraticCurveTo(0, -16, 20, 0); g.quadraticCurveTo(0, 14, -22, 0); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(20, 0); g.lineTo(32, -9); g.lineTo(30, 0); g.lineTo(32, 9); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(-10, -12); g.quadraticCurveTo(-14, -26, -8, -30); g.moveTo(-8, -12); g.quadraticCurveTo(-4, -26, -10, -32); g.stroke();
    g.beginPath(); g.arc(-15, -2, 1.5, 0, Math.PI * 2); g.fillStyle = 'rgba(42,33,24,0.9)'; g.fill();
  }
  g.restore();
}

function pointInPoly(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function nearPoly(p: Pt, poly: Pt[], d: number): boolean {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if (Math.abs(a.x - p.x) > d + Math.abs(b.x - a.x) || Math.abs(a.y - p.y) > d + Math.abs(b.y - a.y)) continue;
    const dx = b.x - a.x, dy = b.y - a.y;
    const tt = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(a.x + tt * dx - p.x, a.y + tt * dy - p.y) < d) return true;
  }
  return false;
}

function polyLength(pts: Pt[]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

function pointAt(pts: Pt[], f: number): Pt {
  let target = polyLength(pts) * Math.max(0, Math.min(1, f));
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (target <= seg) {
      const k = seg ? target / seg : 0;
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k };
    }
    target -= seg;
  }
  return pts[pts.length - 1];
}

/** Trace une polyligne en pointillés (dash=0 : trait plein) dans un Graphics Pixi. */
function dashed(g: Graphics, pts: Pt[], dash: number, gap: number): void {
  if (!dash) {
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    return;
  }
  let on = true; let left = dash;
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    let ax = pts[i - 1].x, ay = pts[i - 1].y;
    const bx = pts[i].x, by = pts[i].y;
    let seg = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / (seg || 1), uy = (by - ay) / (seg || 1);
    while (seg > 0) {
      const step = Math.min(left, seg);
      ax += ux * step; ay += uy * step;
      if (on) g.lineTo(ax, ay); else g.moveTo(ax, ay);
      seg -= step; left -= step;
      if (left <= 0) { on = !on; left = on ? dash : gap; }
    }
  }
}
