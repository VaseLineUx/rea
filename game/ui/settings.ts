/** Réglages du joueur (indépendants des parties). */
export interface Settings {
  textScale: number;        // 0.8 → 1.5
  reduceMotion: boolean;
  musicVolume: number;      // 0 → 1
  sfxVolume: number;
  voiceVolume: number;
  language: string;
  dangerLayer: boolean;
  subtitles: boolean;
  /** Mode admin : bouton « Admin » dans la barre du haut (pouvoirs de triche). */
  admin: boolean;
}

const KEY = 'lemarchand.settings';

export const DEFAULT_SETTINGS: Settings = {
  textScale: 1, reduceMotion: false, musicVolume: 0.35, sfxVolume: 0.7, voiceVolume: 0.8,
  language: 'fr', dangerLayer: true, subtitles: true, admin: false,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch { /* stockage indisponible : réglages par défaut */ }
  const s = { ...DEFAULT_SETTINGS };
  try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) s.reduceMotion = true; } catch { /* rien */ }
  return s;
}

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* rien */ }
}

export function applySettings(s: Settings): void {
  const root = document.documentElement;
  root.style.setProperty('--ui-scale', String(s.textScale));
  root.classList.toggle('reduce-motion', s.reduceMotion);
  root.lang = s.language;
}
