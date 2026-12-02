/**
 * La carte-portulan vivante.
 * - Couche fixe (fond) peinte en Canvas 2D : mer indigo, rhumbs, terres en vélin, côtes, fleuves,
 *   roses des vents, monstres marins, noms latins. Re-peinte au redimensionnement.
 * - Couche animée en PixiJS : vagues, routes (couche « dangers »), villes cliquables, convoi.
 */
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { GameData, RouteDef } from '../core/data';
import { t } from '../core/i18n';

type Pt = { x: number; y: number };

export interface MapState {
  current: string | null;
  selected: string | null;
  travel: { routeId: string; from: string; to: string; progress: number } | null;
  reachable: string[];
  dangerLayer: boolean;
  reduceMotion: boolean;
}

const COL = {
  sea: '#1E2A4A', sea2: '#2a3a63', velin: '#E9D8B0', ocre: '#C89B5A', sienne: '#8A4B26', encre: '#2A2118',
  vermillon: 0xB8322A, or: 0xC9A227, indigoLight: '#3A4C78',
};

export class PortulanMap {
  readonly app = new Application();
  private baseSprite: Sprite | null = null;
  private waves = new Container();
  private routesG = new Graphics();
  private routeIcons = new Container();
  private cityLayer = new Container();
  private convoy = new Container();
  private halo = new Graphics();
  private dust = new Container();
  private cityNodes = new Map<string, Container>();
  private view = { x: 0, y: 0, w: 1, h: 1 };
  private scale = 1;
  private offset = { x: 0, y: 0 };
  private time = 0;
  private state: MapState = { current: null, selected: null, travel: null, reachable: [], dangerLayer: true, reduceMotion: false };
  private convoyPos: Pt = { x: 0, y: 0 };
  private landPolys: Pt[][] = [];
  onCityClick: (id: string) => void = () => {};

  constructor(private data: GameData) {}

  async init(host: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: host, antialias: true, backgroundColor: 0x1E2A4A,
      resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true,
    });
    host.appendChild(this.app.canvas);
    this.app.canvas.setAttribute('aria-label', t('map.aria'));
    this.app.stage.addChild(this.waves, this.routesG, this.routeIcons, this.halo, this.cityLayer, this.dust, this.convoy);
    this.buildConvoy();
    this.app.ticker.add((tk) => this.tick(tk.deltaMS));
    new ResizeObserver(() => this.layout()).observe(host);
  }

  /** Zone de l'écran réservée à la carte (le reste est couvert par le panneau). */
  setViewport(x: number, y: number, w: number, h: number): void {
    this.view = { x, y, w: Math.max(50, w), h: Math.max(50, h) };
    this.layout();
  }

  setState(s: Partial<MapState>): void {
    this.state = { ...this.state, ...s };
    this.drawRoutes();
    this.refreshCities();
  }

  // ------------------------------------------------------------------ projection

  private projRaw(lon: number, lat: number): Pt {
    const k = Math.cos((this.data.map.refLat * Math.PI) / 180);
    return { x: lon * k, y: -lat };
  }

  project(lon: number, lat: number): Pt {
    const p = this.projRaw(lon, lat);
    return { x: this.offset.x + p.x * this.scale, y: this.offset.y + p.y * this.scale };
  }

  cityPos(id: string): Pt {
    const c = this.data.cities.find((x) => x.id === id)!;
    return this.project(c.lon, c.lat);
  }

  private layout(): void {
    const W = this.app.renderer?.width ? this.app.screen.width : 0;
    const H = this.app.screen?.height ?? 0;
    if (!W || !H) return;
    // On cadre la zone utile (les villes) ; la carte peinte déborde tout autour.
    const b = (this.data.map as any).focus ?? this.data.map.bounds;
    const p0 = this.projRaw(b.lonMin, b.latMax), p1 = this.projRaw(b.lonMax, b.latMin);
    const bw = p1.x - p0.x, bh = p1.y - p0.y;
    const v = this.view;
    this.scale = Math.min(v.w / bw, v.h / bh);
    this.offset = { x: v.x + v.w / 2 - (p0.x + bw / 2) * this.scale, y: v.y + v.h / 2 - (p0.y + bh / 2) * this.scale };
    this.landPolys = this.data.map.land.map((l) => l.points.map(([lo, la]) => this.project(lo, la)));
    this.paintBase(W, H);
    this.buildWaves(W, H);
    this.buildCities();
    this.drawRoutes();
  }

  // ------------------------------------------------------------------ fond peint (Canvas 2D)

  private paintBase(W: number, H: number): void {
    const res = Math.min(2, window.devicePixelRatio || 1);
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * res); cv.height = Math.round(H * res);
    const g = cv.getContext('2d')!;
    g.scale(res, res);
    // Mer
    const sea = g.createRadialGradient(W * 0.45, H * 0.45, 50, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
    sea.addColorStop(0, COL.sea2); sea.addColorStop(1, '#141c33');
    g.fillStyle = sea; g.fillRect(0, 0, W, H);
    speckle(g, W, H, 'rgba(255,255,255,0.025)', 2500);
    // Rhumbs depuis les roses des vents
    for (const r of this.data.map.roses) {
      const c = this.project(r.lon, r.lat);
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        g.strokeStyle = i % 4 === 0 ? 'rgba(201,162,39,0.30)' : i % 2 === 0 ? 'rgba(120,150,200,0.22)' : 'rgba(184,50,42,0.20)';
        g.lineWidth = i % 4 === 0 ? 1 : 0.7;
        g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(c.x + Math.cos(a) * 3000, c.y + Math.sin(a) * 3000); g.stroke();
      }
    }
    // Lavis côtier (plusieurs traits clairs autour des terres, comme sur les cartes anciennes)
    for (let k = 4; k >= 1; k--) {
      g.strokeStyle = `rgba(160,180,215,${0.05 + 0.03 * (4 - k)})`;
      g.lineWidth = k * 5;
      for (const poly of this.landPolys) { pathPoly(g, poly); g.stroke(); }
    }
    // Terres
    g.save();
    g.beginPath();
    for (const poly of this.landPolys) addPoly(g, poly);
    g.clip();
    const land = g.createLinearGradient(0, 0, W, H);
    land.addColorStop(0, '#efe0bb'); land.addColorStop(1, '#dcc493');
    g.fillStyle = land; g.fillRect(0, 0, W, H);
    speckle(g, W, H, 'rgba(138,75,38,0.06)', 5000);
    // Relief : taches d'ocre douces
    for (let i = 0; i < 40; i++) {
      const x = (i * 97.3) % W, y = (i * 61.7 * 1.3) % H;
      const rg = g.createRadialGradient(x, y, 0, x, y, 90);
      rg.addColorStop(0, 'rgba(200,155,90,0.12)'); rg.addColorStop(1, 'rgba(200,155,90,0)');
      g.fillStyle = rg; g.fillRect(x - 90, y - 90, 180, 180);
    }
    // Ombre intérieure le long des côtes
    g.strokeStyle = 'rgba(138,75,38,0.25)'; g.lineWidth = 10;
    for (const poly of this.landPolys) { pathPoly(g, poly); g.stroke(); }
    // Fleuves
    g.strokeStyle = 'rgba(58,76,120,0.75)'; g.lineWidth = 1.6; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const r of this.data.map.rivers) {
      g.beginPath();
      r.points.forEach(([lo, la], i) => { const p = this.project(lo, la); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); });
      g.stroke();
    }
    g.restore();
    // Trait de côte
    g.strokeStyle = COL.sienne; g.lineWidth = 1.6;
    for (const poly of this.landPolys) { pathPoly(g, poly); g.stroke(); }
    // Roses des vents
    for (const r of this.data.map.roses) { const c = this.project(r.lon, r.lat); drawRose(g, c.x, c.y, 34 * r.size * Math.min(1.4, this.scale / 120)); }
    // Monstres marins
    for (const m of this.data.map.monsters) { const c = this.project(m.lon, m.lat); drawMonster(g, c.x, c.y, m.kind); }
    // Noms latins
    for (const l of this.data.map.labels) {
      const p = this.project(l.lon, l.lat);
      const sea = l.kind === 'sea';
      g.font = `${sea ? 'italic ' : ''}${sea ? 17 : l.kind === 'land' ? 22 : 15}px ${sea ? '"EB Garamond"' : '"Pirata One"'}`;
      g.fillStyle = sea ? 'rgba(233,216,176,0.55)' : l.kind === 'land' ? 'rgba(138,75,38,0.55)' : 'rgba(138,75,38,0.45)';
      g.textAlign = 'center';
      const text = t(l.key);
      if (sea) { g.save(); (g as any).letterSpacing = '4px'; g.fillText(text, p.x, p.y); g.restore(); }
      else g.fillText(text, p.x, p.y);
    }
    // Vignette
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(5,5,15,0.45)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);

    const tex = Texture.from(cv);
    if (this.baseSprite) { const old = this.baseSprite.texture; this.baseSprite.texture = tex; old.destroy(true); }
    else { this.baseSprite = new Sprite(tex); this.app.stage.addChildAt(this.baseSprite, 0); }
    this.baseSprite.width = W; this.baseSprite.height = H;
  }

  // ------------------------------------------------------------------ vagues

  private buildWaves(W: number, H: number): void {
    this.waves.removeChildren().forEach((c) => c.destroy());
    const step = 46;
    let i = 0;
    for (let y = 20; y < H; y += step) {
      for (let x = (y / step) % 2 ? 10 : 33; x < W; x += step * 1.3) {
        const p = { x: x + Math.sin(i * 12.9) * 12, y: y + Math.cos(i * 7.1) * 10 };
        i++;
        if (this.landPolys.some((poly) => pointInPoly(p, poly))) continue;
        if (this.landPolys.some((poly) => nearPoly(p, poly, 14))) continue;
        const w = new Graphics();
        w.moveTo(-7, 0).quadraticCurveTo(-3.5, -4, 0, 0).quadraticCurveTo(3.5, -4, 7, 0).stroke({ width: 1.2, color: 0xa8b8d8, alpha: 0.5 });
        w.position.set(p.x, p.y);
        (w as any).phase = i * 0.7;
        this.waves.addChild(w);
      }
    }
  }

  // ------------------------------------------------------------------ routes

  private routePoints(r: RouteDef): Pt[] {
    const a = this.data.cities.find((c) => c.id === r.a)!, b = this.data.cities.find((c) => c.id === r.b)!;
    return [[a.lon, a.lat], ...r.path, [b.lon, b.lat]].map(([lo, la]) => this.project(lo, la));
  }

  private drawRoutes(): void {
    const g = this.routesG;
    g.clear();
    this.routeIcons.removeChildren().forEach((c) => c.destroy());
    const s = this.state;
    for (const r of this.data.routes) {
      const pts = this.routePoints(r);
      const active = s.travel?.routeId === r.id;
      const fromHere = s.current !== null && (r.a === s.current || r.b === s.current);
      const selected = fromHere && s.selected !== null && (r.a === s.selected || r.b === s.selected);
      const color = s.dangerLayer ? dangerColor(r.danger) : 0x8A4B26;
      const width = active || selected ? 3.6 : fromHere ? 2.6 : 1.8;
      const alpha = active || selected || fromHere ? 0.95 : 0.6;
      // Ombre claire puis pointillés
      dashed(g, pts, 0, 0); g.stroke({ width: width + 3, color: 0xF3E7C9, alpha: 0.35 });
      dashed(g, pts, 9, 5); g.stroke({ width, color, alpha });
      if (s.dangerLayer && r.danger > 0) {
        // Les dangers sont aussi lisibles sans couleur : une épée par niveau.
        const mid = pointAt(pts, 0.5);
        const box = new Container();
        const n = r.danger;
        const bg = new Graphics().roundRect(-4 - n * 5, -8, 8 + n * 10, 16, 6).fill({ color: 0xF3E7C9, alpha: 0.92 }).stroke({ width: 1, color: 0x8A4B26 });
        box.addChild(bg);
        for (let i = 0; i < n; i++) {
          const sw = new Graphics();
          const x = -n * 5 + 5 + i * 10;
          sw.moveTo(x - 3, 5).lineTo(x + 3, -5).stroke({ width: 1.6, color: 0x2A2118 });
          sw.moveTo(x - 3.5, 1.5).lineTo(x + 0.5, 3.5).stroke({ width: 1.4, color: color });
          box.addChild(sw);
        }
        box.position.set(mid.x, mid.y);
        this.routeIcons.addChild(box);
      }
    }
  }

  // ------------------------------------------------------------------ villes

  private buildCities(): void {
    this.cityLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.cityNodes.clear();
    for (const c of this.data.cities) {
      const node = new Container();
      const p = this.project(c.lon, c.lat);
      node.position.set(p.x, p.y);
      const tower = new Graphics();
      // Petite tour stylisée
      tower.rect(-6, -16, 12, 12).fill(0xE9D8B0).stroke({ width: 1.4, color: 0x2A2118 });
      tower.moveTo(-8, -16).lineTo(0, -25).lineTo(8, -16).closePath().fill(COL.vermillon).stroke({ width: 1.2, color: 0x2A2118 });
      tower.rect(-2, -10, 4, 6).fill(0x2A2118);
      const dot = new Graphics().circle(0, 0, 5.5).fill(COL.vermillon).stroke({ width: 2, color: 0xF3E7C9 });
      const label = new Text({
        text: t(`city.${c.id}`),
        style: { fontFamily: 'Pirata One', fontSize: 20, fill: 0x2A2118, stroke: { color: 0xF3E7C9, width: 4 }, letterSpacing: 0.5 },
      });
      label.anchor.set(0.5, 0);
      label.position.set(0, 7);
      node.addChild(tower, dot, label);
      node.eventMode = 'static';
      node.cursor = 'pointer';
      node.hitArea = { contains: (x: number, y: number) => x > -36 && x < 36 && y > -28 && y < 30 };
      node.on('pointertap', () => this.onCityClick(c.id));
      node.on('pointerover', () => node.scale.set(1.12));
      node.on('pointerout', () => node.scale.set(1));
      this.cityLayer.addChild(node);
      this.cityNodes.set(c.id, node);
    }
    this.refreshCities();
  }

  private refreshCities(): void {
    for (const [id, node] of this.cityNodes) {
      const reachable = this.state.reachable.includes(id) || id === this.state.current;
      node.alpha = this.state.travel ? (id === this.state.travel.to || id === this.state.travel.from ? 1 : 0.75) : reachable ? 1 : 0.8;
    }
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
    const flag = new Graphics();
    flag.moveTo(0, -14).lineTo(0, -28).stroke({ width: 1.4, color: 0x2A2118 });
    flag.moveTo(0, -28).lineTo(10, -25).lineTo(0, -22).closePath().fill(COL.or);
    this.convoy.addChild(g, flag);
    this.convoy.visible = false;
  }

  // ------------------------------------------------------------------ animation

  private tick(dms: number): void {
    const dt = Math.min(0.1, dms / 1000);
    this.time += dt;
    const rm = this.state.reduceMotion;
    if (!rm) {
      for (const w of this.waves.children) {
        const ph = (w as any).phase as number;
        w.alpha = 0.35 + 0.35 * Math.sin(this.time * 0.8 + ph);
        w.x += Math.sin(this.time * 0.5 + ph) * 0.05;
      }
    }
    // Halo de la ville actuelle
    this.halo.clear();
    const cur = this.state.current;
    if (cur) {
      const p = this.cityPos(cur);
      const r = 16 + (rm ? 0 : Math.sin(this.time * 3) * 3);
      this.halo.circle(p.x, p.y, r).stroke({ width: 3, color: COL.or, alpha: 0.85 });
      this.halo.circle(p.x, p.y, r + 6).stroke({ width: 1.5, color: COL.or, alpha: 0.4 });
    }
    if (this.state.selected && this.state.selected !== cur) {
      const p = this.cityPos(this.state.selected);
      this.halo.circle(p.x, p.y, 14).stroke({ width: 2, color: COL.vermillon, alpha: 0.9 });
    }
    // Convoi
    const tr = this.state.travel;
    if (tr) {
      const r = this.data.routes.find((x) => x.id === tr.routeId)!;
      let pts = this.routePoints(r);
      if (r.a !== tr.from) pts = pts.slice().reverse();
      const target = pointAt(pts, tr.progress);
      const k = rm ? 1 : Math.min(1, dt * 8);
      if (!this.convoy.visible) this.convoyPos = target;
      this.convoyPos = { x: this.convoyPos.x + (target.x - this.convoyPos.x) * k, y: this.convoyPos.y + (target.y - this.convoyPos.y) * k };
      this.convoy.visible = true;
      this.convoy.position.set(this.convoyPos.x, this.convoyPos.y + (rm ? 0 : Math.abs(Math.sin(this.time * 9)) * -1.5));
      const ahead = pointAt(pts, Math.min(1, tr.progress + 0.02));
      this.convoy.scale.x = ahead.x < target.x ? -1 : 1;
      if (!rm && Math.random() < 0.35) this.spawnDust(this.convoyPos);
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
  // Fleur de lys stylisée au nord
  g.fillStyle = '#C9A227';
  g.beginPath(); g.moveTo(0, -r * 1.15 - 10); g.quadraticCurveTo(5, -r * 1.15 - 4, 0, -r * 1.15); g.quadraticCurveTo(-5, -r * 1.15 - 4, 0, -r * 1.15 - 10); g.fill();
  g.beginPath(); g.arc(0, 0, r * 0.1, 0, Math.PI * 2); g.fillStyle = '#F3E7C9'; g.fill();
  g.restore();
}

function drawMonster(g: CanvasRenderingContext2D, x: number, y: number, kind: string): void {
  g.save(); g.translate(x, y);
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
