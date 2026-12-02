/**
 * Son et musique 100 % synthétisés (WebAudio) : aucun fichier sous droits.
 * - Effets : pièces, sceau, plume, cloche, roues…
 * - Musique adaptative : luth (synthèse Karplus-Strong) + bourdon de vièle, en mode dorien.
 *   Calme en ville, rythmée en voyage, tendue pendant un événement.
 */
export type MusicMood = 'title' | 'city' | 'travel' | 'event' | 'off';

const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const D3 = 146.83;

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicGain!: GainNode;
  private sfxGain!: GainNode;
  private noiseBuf!: AudioBuffer;
  private pluckCache = new Map<number, AudioBuffer>();
  private volumes = { music: 0.35, sfx: 0.7 };
  private mood: MusicMood = 'off';
  private timer: number | null = null;
  private nextNote = 0;
  private step = 0;
  private melodyDeg = 7;
  private drone: { osc: OscillatorNode[]; gain: GainNode } | null = null;

  /** À appeler après un geste du joueur (règle des navigateurs). */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.musicGain.connect(this.master);
    this.sfxGain.connect(this.master);
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    const m = this.mood; this.mood = 'off'; this.setMood(m);
  }

  setVolumes(music: number, sfx: number): void {
    this.volumes = { music, sfx };
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    this.musicGain.gain.value = this.volumes.music * 0.5;
    this.sfxGain.gain.value = this.volumes.sfx;
  }

  // ---------------------------------------------------------------- effets

  private env(g: GainNode, t: number, a: number, peak: number, dcy: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy);
  }

  private tone(freq: number, t: number, dur: number, type: OscillatorType, peak: number, dest: AudioNode = this.sfxGain): void {
    const c = this.ctx!;
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = c.createGain(); this.env(g, t, 0.005, peak, dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  private noise(t: number, dur: number, filter: BiquadFilterType, freq: number, peak: number, q = 1): void {
    const c = this.ctx!;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = filter; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); this.env(g, t, 0.004, peak, dur);
    s.connect(f).connect(g).connect(this.sfxGain);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  /** Tintement de pièces (plus il y en a, plus ça sonne). */
  coins(count = 5): void {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const n = Math.min(14, Math.max(2, count));
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 0.045 + Math.random() * 0.03;
      const f = 2400 + Math.random() * 1800;
      this.tone(f, t, 0.12, 'sine', 0.07);
      this.tone(f * 2.76, t, 0.06, 'sine', 0.03);
    }
  }

  crate(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noise(t, 0.12, 'lowpass', 600, 0.4);
    this.tone(110, t, 0.15, 'triangle', 0.25);
  }

  seal(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.3;
    this.tone(70, t, 0.35, 'sine', 0.6);
    this.noise(t, 0.08, 'lowpass', 900, 0.5);
  }

  quill(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) this.noise(t + i * 0.09, 0.07, 'bandpass', 4200 + i * 500, 0.12, 2);
  }

  page(): void {
    if (!this.ctx) return;
    this.noise(this.ctx.currentTime, 0.25, 'highpass', 2500, 0.08);
  }

  click(): void {
    if (!this.ctx) return;
    this.noise(this.ctx.currentTime, 0.03, 'bandpass', 2000, 0.12, 3);
  }

  error(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(180, t, 0.15, 'square', 0.05);
    this.tone(150, t + 0.12, 0.2, 'square', 0.05);
  }

  bell(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [k, p] of [[1, 0.25], [2.0, 0.12], [2.76, 0.08], [5.4, 0.04]] as const) this.tone(392 * k, t, 2.6, 'sine', p);
    for (const [k, p] of [[1, 0.18], [2.0, 0.08], [2.76, 0.05]] as const) this.tone(294 * k, t + 0.7, 2.6, 'sine', p);
  }

  wheels(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 6; i++) this.noise(t + i * 0.16, 0.1, 'lowpass', 300, 0.25);
  }

  fanfare(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [0, 4, 7, 12].forEach((s, i) => this.pluck(293.66 * Math.pow(2, s / 12), t + i * 0.12, 0.5, this.sfxGain));
  }

  // ---------------------------------------------------------------- luth (Karplus-Strong)

  private pluckBuffer(freq: number): AudioBuffer {
    const key = Math.round(freq);
    const cached = this.pluckCache.get(key);
    if (cached) return cached;
    const c = this.ctx!;
    const sr = c.sampleRate, len = Math.floor(sr * 2.2);
    const buf = c.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const N = Math.max(2, Math.round(sr / freq));
    const ring = new Float32Array(N);
    for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
    let idx = 0;
    for (let i = 0; i < len; i++) {
      const next = (idx + 1) % N;
      const v = 0.4985 * (ring[idx] + ring[next]);
      out[i] = ring[idx];
      ring[idx] = v;
      idx = next;
    }
    this.pluckCache.set(key, buf);
    return buf;
  }

  private pluck(freq: number, t: number, vol: number, dest: AudioNode): void {
    const c = this.ctx!;
    const s = c.createBufferSource(); s.buffer = this.pluckBuffer(freq);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600;
    const g = c.createGain(); g.gain.value = vol;
    s.connect(f).connect(g).connect(dest);
    s.start(t); s.stop(t + 2.2);
  }

  // ---------------------------------------------------------------- musique adaptative

  setMood(mood: MusicMood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    if (!this.ctx) return;
    this.stopDrone();
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
    if (mood === 'off') return;
    this.startDrone(mood === 'event' ? D3 / 2 * Math.pow(2, 1 / 12) : D3 / 2);
    this.nextNote = this.ctx.currentTime + 0.3;
    this.timer = window.setInterval(() => this.schedule(), 120);
  }

  private startDrone(freq: number): void {
    const c = this.ctx!;
    const gain = c.createGain(); gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.05, c.currentTime + 3);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520;
    f.connect(gain).connect(this.musicGain);
    const osc = [freq, freq * 1.5, freq * 1.003].map((fr) => {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr;
      o.connect(f); o.start(); return o;
    });
    this.drone = { osc, gain };
  }

  private stopDrone(): void {
    if (!this.drone || !this.ctx) return;
    const { osc, gain } = this.drone;
    const t = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(gain.gain.value, t);
    gain.gain.linearRampToValueAtTime(0, t + 1.2);
    for (const o of osc) o.stop(t + 1.3);
    this.drone = null;
  }

  private degreeFreq(deg: number, base = D3): number {
    const oct = Math.floor(deg / 7);
    const semis = DORIAN[((deg % 7) + 7) % 7] + 12 * oct;
    return base * Math.pow(2, semis / 12);
  }

  private schedule(): void {
    const c = this.ctx!;
    const bpm = this.mood === 'travel' ? 100 : this.mood === 'event' ? 60 : 76;
    const eighth = 60 / bpm / 2;
    while (this.nextNote < c.currentTime + 0.4) {
      const t = this.nextNote;
      const beat = this.step % 16;
      // Mélodie : marche aléatoire sur l'échelle dorienne, phrasée sur 16 croches.
      const density = this.mood === 'travel' ? 0.75 : this.mood === 'event' ? 0.35 : 0.5;
      if (beat % 2 === 0 ? Math.random() < density + 0.2 : Math.random() < density * 0.4) {
        const moves = [-2, -1, -1, 1, 1, 2, 0, 3, -3];
        this.melodyDeg += moves[Math.floor(Math.random() * moves.length)];
        if (beat === 15 || beat === 7) this.melodyDeg = Math.round(this.melodyDeg / 7) * 7 + (beat === 15 ? 0 : 4);
        this.melodyDeg = Math.max(3, Math.min(14, this.melodyDeg));
        const shift = this.mood === 'event' ? -3 : 0;
        this.pluck(this.degreeFreq(this.melodyDeg + shift), t, 0.32, this.musicGain);
      }
      // Basse pincée sur les temps forts
      if (beat === 0 || beat === 8) this.pluck(this.degreeFreq(beat === 0 ? 0 : 4, D3 / 2), t, 0.3, this.musicGain);
      // Tambour sur cadre en voyage
      if (this.mood === 'travel' && (beat % 4 === 0 || beat === 6 || beat === 14)) {
        const s = c.createBufferSource(); s.buffer = this.noiseBuf;
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = beat % 8 === 0 ? 180 : 400;
        const g = c.createGain(); this.env(g, t, 0.003, beat % 8 === 0 ? 0.5 : 0.18, 0.18);
        s.connect(f).connect(g).connect(this.musicGain); s.start(t, Math.random()); s.stop(t + 0.3);
      }
      this.nextNote += eighth;
      this.step++;
    }
  }
}

export const audio = new AudioManager();
