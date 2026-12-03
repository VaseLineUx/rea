/**
 * Vue de ville peinte en SVG, générée à partir des données (monument, saison, prospérité).
 * Étape 1 : une silhouette par ville ; les scènes 2.5D peintes viendront à l'étape 8.
 */
import { Rng } from '../core/rng';
import type { Season } from '../core/calendar';

const SKY: Record<Season, [string, string, string]> = {
  hiver: ['#5d6f8f', '#b9c3cf', '#e9edf0'],
  printemps: ['#4f78a6', '#a8c4d8', '#f4e7c4'],
  ete: ['#3b6aa8', '#9cc2e0', '#f6dfa2'],
  automne: ['#6b4f6e', '#d09a6a', '#f3cf8f'],
};

export function skylineSvg(cityId: string, landmark: string, season: Season, prosperity: number): string {
  const rng = new Rng(`skyline:${cityId}`);
  const W = 600, H = 140;
  const [s1, s2, s3] = SKY[season];
  const far: string[] = [];
  const near: string[] = [];
  // Collines lointaines
  let hill = `M0 ${H}`;
  for (let x = 0; x <= W; x += 40) hill += ` L${x} ${88 + Math.sin(x / 70 + rng.next()) * 8}`;
  hill += ` L${W} ${H}Z`;
  far.push(`<path d="${hill}" fill="#7d8a7a" opacity=".55"/>`);
  // Maisons
  for (let x = -10; x < W; x += rng.range(16, 30)) {
    const w = rng.range(16, 28), hh = rng.range(18, 34), y = H - 12 - hh;
    near.push(`<rect x="${x}" y="${y}" width="${w}" height="${hh + 12}" fill="#3b2a1e"/>`);
    near.push(`<path d="M${x - 2} ${y} L${x + w / 2} ${y - rng.range(8, 14)} L${x + w + 2} ${y}Z" fill="#5a2f22"/>`);
    if (rng.chance(0.6)) near.push(`<rect x="${x + w / 2 - 2}" y="${y + 6}" width="4" height="5" fill="#e8b85a" opacity=".85"/>`);
  }
  // Rempart
  near.push(`<rect x="0" y="${H - 16}" width="${W}" height="16" fill="#4a3826"/>`);
  for (let x = 0; x < W; x += 14) near.push(`<rect x="${x}" y="${H - 21}" width="8" height="6" fill="#4a3826"/>`);
  // Monument
  near.push(landmarkSvg(landmark, W, H));
  // Bannières si la ville prospère, étals vides sinon (pilier 4 : la prospérité se voit)
  const banners = Math.max(0, Math.min(5, Math.round((prosperity - 0.7) * 6)));
  for (let i = 0; i < banners; i++) {
    const x = 60 + i * 110 + rng.range(-20, 20);
    const color = i % 2 ? '#C9A227' : '#B8322A';
    near.push(`<path d="M${x} ${H - 21} V${H - 52}" stroke="#2A2118" stroke-width="2"/><path d="M${x} ${H - 52} h16 l-4 6 l4 6 h-16z" fill="${color}"/>`);
  }
  const snow = season === 'hiver' ? `<rect x="0" y="${H - 6}" width="${W}" height="6" fill="#f2f4f6" opacity=".8"/>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="sky-${cityId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${s1}"/><stop offset=".6" stop-color="${s2}"/><stop offset="1" stop-color="${s3}"/></linearGradient>
      <linearGradient id="fade-${cityId}" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#sky-${cityId})"/>
    <circle cx="${W - 70}" cy="34" r="16" fill="#fff6d8" opacity=".75"/>
    ${far.join('')}${near.join('')}${snow}
    <rect width="${W}" height="${H}" fill="url(#fade-${cityId})"/>
  </svg>`;
}

function landmarkSvg(kind: string, W: number, H: number): string {
  const c = '#2e2016';
  const x = W * 0.62, base = H - 16;
  switch (kind) {
    case 'cathedral_twin':
      return `<rect x="${x - 70}" y="${base - 58}" width="140" height="58" fill="${c}"/>
        <rect x="${x - 70}" y="${base - 96}" width="34" height="96" fill="${c}"/><rect x="${x + 36}" y="${base - 96}" width="34" height="96" fill="${c}"/>
        <circle cx="${x}" cy="${base - 40}" r="13" fill="#e8b85a" opacity=".7"/><path d="M${x - 8} ${base - 58} L${x} ${base - 110} L${x + 8} ${base - 58}Z" fill="${c}"/>`;
    case 'spire':
      return `<rect x="${x - 55}" y="${base - 50}" width="110" height="50" fill="${c}"/><rect x="${x - 14}" y="${base - 78}" width="28" height="28" fill="${c}"/>
        <path d="M${x - 14} ${base - 78} L${x} ${base - 128} L${x + 14} ${base - 78}Z" fill="${c}"/>`;
    case 'belfry':
      return `<rect x="${x - 50}" y="${base - 34}" width="100" height="34" fill="${c}"/><rect x="${x - 16}" y="${base - 92}" width="32" height="92" fill="${c}"/>
        <rect x="${x - 12}" y="${base - 112}" width="24" height="22" fill="${c}"/><path d="M${x - 12} ${base - 112} L${x} ${base - 126} L${x + 12} ${base - 112}Z" fill="${c}"/>
        <circle cx="${x}" cy="${base - 70}" r="6" fill="#e8d7a0" opacity=".8"/>`;
    case 'belfry_church':
      return `<rect x="${x - 120}" y="${base - 44}" width="80" height="44" fill="${c}"/><path d="M${x - 92} ${base - 44} L${x - 80} ${base - 100} L${x - 68} ${base - 44}Z" fill="${c}"/>
        <rect x="${x - 14}" y="${base - 96}" width="28" height="96" fill="${c}"/><path d="M${x - 14} ${base - 96} L${x} ${base - 120} L${x + 14} ${base - 96}Z" fill="${c}"/>
        <rect x="${x + 50}" y="${base - 66}" width="26" height="66" fill="${c}"/>`;
    case 'brick_gothic':
      // Gothique de brique hanséatique : pignons à redents et deux flèches vertes.
      return `<rect x="${x - 70}" y="${base - 48}" width="140" height="48" fill="${c}"/>
        <path d="M${x - 70} ${base - 48} l10 -10 v-6 h8 v-6 h8 v-6 h8 v6 h8 v6 h8 v6 l10 10z" fill="${c}"/>
        <rect x="${x + 10}" y="${base - 100}" width="22" height="100" fill="${c}"/><rect x="${x + 40}" y="${base - 100}" width="22" height="100" fill="${c}"/>
        <path d="M${x + 10} ${base - 100} L${x + 21} ${base - 140} L${x + 32} ${base - 100}Z M${x + 40} ${base - 100} L${x + 51} ${base - 140} L${x + 62} ${base - 100}Z" fill="#3c5a48"/>`;
    case 'stave':
      return `<path d="M${x - 40} ${base} v-40 l40 -30 l40 30 v40z" fill="${c}"/><path d="M${x - 24} ${base - 58} l24 -22 l24 22z M${x - 12} ${base - 82} l12 -16 l12 16z" fill="${c}"/>
        <path d="M${x - 90} ${base} v-26 l14 -12 l14 12 v26z M${x + 60} ${base} v-30 l16 -14 l16 14 v30z" fill="${c}"/>`;
    case 'onion_dome':
      return `<rect x="${x - 60}" y="${base - 50}" width="120" height="50" fill="${c}"/><rect x="${x - 14}" y="${base - 80}" width="28" height="30" fill="${c}"/>
        <path d="M${x - 18} ${base - 80} q18 -36 18 -40 q0 4 18 40z" fill="#C9A227"/><path d="M${x} ${base - 124} v-12" stroke="#C9A227" stroke-width="3"/>
        <rect x="${x - 52}" y="${base - 66}" width="16" height="16" fill="${c}"/><path d="M${x - 56} ${base - 66} q12 -22 12 -26 q0 4 12 26z" fill="#3c5a48"/>
        <rect x="${x + 36}" y="${base - 66}" width="16" height="16" fill="${c}"/><path d="M${x + 32} ${base - 66} q12 -22 12 -26 q0 4 12 26z" fill="#3c5a48"/>`;
    case 'tower':
      // Une tour carrée crénelée au bord de l'eau.
      return `<rect x="${x - 40}" y="${base - 72}" width="80" height="72" fill="${c}"/>
        ${[0, 1, 2, 3, 4].map((i) => `<rect x="${x - 40 + i * 18}" y="${base - 82}" width="9" height="10" fill="${c}"/>`).join('')}
        ${[-40, 30].map((dx) => `<rect x="${x + dx}" y="${base - 96}" width="10" height="24" fill="${c}"/><path d="M${x + dx - 2} ${base - 96} L${x + dx + 5} ${base - 108} L${x + dx + 12} ${base - 96}Z" fill="${c}"/>`).join('')}
        <rect x="${x - 6}" y="${base - 30}" width="12" height="18" fill="#e8b85a" opacity=".5"/>`;
    case 'fortress':
      return `<path d="M${x - 110} ${base} v-30 h40 v-14 h10 v14 h60 v-36 h30 v36 h60 v-20 h10 v20 h10 v30z" fill="${c}"/>
        <rect x="${x - 10}" y="${base - 92}" width="40" height="26" fill="${c}"/>
        ${[0, 1, 2, 3].map((i) => `<rect x="${x - 10 + i * 11}" y="${base - 100}" width="6" height="8" fill="${c}"/>`).join('')}`;
    case 'minaret':
      return `<rect x="${x - 70}" y="${base - 40}" width="110" height="40" fill="${c}"/><path d="M${x - 50} ${base - 40} a30 30 0 0 1 60 0z" fill="${c}"/>
        <rect x="${x + 50}" y="${base - 120}" width="14" height="120" fill="${c}"/><rect x="${x + 46}" y="${base - 96}" width="22" height="5" fill="${c}"/>
        <path d="M${x + 50} ${base - 120} q7 -18 7 -22 q0 4 7 22z" fill="${c}"/><path d="M${x - 20} ${base - 70} v-8" stroke="${c}" stroke-width="3"/>`;
    case 'campanile':
      return `<rect x="${x - 90}" y="${base - 36}" width="110" height="36" fill="${c}"/><path d="M${x - 70} ${base - 36} a16 16 0 0 1 32 0z M${x - 30} ${base - 36} a16 16 0 0 1 32 0z" fill="${c}"/>
        <rect x="${x + 40}" y="${base - 120}" width="22" height="120" fill="${c}"/><rect x="${x + 43}" y="${base - 112}" width="16" height="12" fill="#e8b85a" opacity=".5"/>
        <path d="M${x + 38} ${base - 120} L${x + 51} ${base - 146} L${x + 64} ${base - 120}Z" fill="${c}"/>`;
    case 'dome':
      return `<rect x="${x - 80}" y="${base - 44}" width="160" height="44" fill="${c}"/><rect x="${x - 30}" y="${base - 64}" width="60" height="20" fill="${c}"/>
        <path d="M${x - 34} ${base - 64} q34 -60 68 0z" fill="#8A4B26"/><path d="M${x - 34} ${base - 64} q34 -60 68 0" fill="none" stroke="${c}" stroke-width="2"/>
        <rect x="${x - 5}" y="${base - 104}" width="10" height="12" fill="${c}"/>
        <rect x="${x + 90}" y="${base - 96}" width="18" height="96" fill="${c}"/>`;
    case 'tall_spire':
    default:
      return `<rect x="${x - 40}" y="${base - 46}" width="80" height="46" fill="${c}"/><rect x="${x - 12}" y="${base - 90}" width="24" height="44" fill="${c}"/>
        <path d="M${x - 12} ${base - 90} L${x} ${base - 134} L${x + 12} ${base - 90}Z" fill="${c}"/>`;
  }
}
