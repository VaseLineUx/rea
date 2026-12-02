/** Icônes vectorielles dessinées pour le projet (aucun asset externe). */
const S = (body: string, vb = '0 0 24 24') =>
  `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#5A3A22" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const GOOD_ICONS: Record<string, string> = {
  ble: S('<path d="M12 22V8"/><path d="M12 9c-2-1-3-3-3-5 2 1 3 3 3 5zM12 9c2-1 3-3 3-5-2 1-3 3-3 5z" fill="#E2C25A"/><path d="M12 13c-2-1-3.5-3-3.5-5 2 1 3.5 3 3.5 5zM12 13c2-1 3.5-3 3.5-5-2 1-3.5 3-3.5 5z" fill="#E2C25A"/><path d="M12 17c-2-1-4-3-4-5 2 1 4 3 4 5zM12 17c2-1 4-3 4-5-2 1-4 3-4 5z" fill="#E2C25A"/>'),
  sel: S('<path d="M4 20c1-6 4-10 8-10s7 4 8 10z" fill="#F3EFE6"/><path d="M9 14l1 1M13 13l1 1M15 16l1 1M8 17l1 1"/>'),
  hareng: S('<path d="M3 12c3-4 9-5 14-2l4-3v10l-4-3c-5 3-11 2-14-2z" fill="#AFC0CF"/><circle cx="7" cy="11.3" r=".8" fill="#2A2118"/><path d="M11 9.5c1 1.5 1 3.5 0 5"/>'),
  laine: S('<circle cx="12" cy="12" r="8" fill="#F1E6CF"/><path d="M5 10c4-2 10-2 14 2M5 14c4-2 10-2 14 1M8 6c2 4 2 9 0 13M14 4.5c2 4 2 11-1 15"/>'),
  biere: S('<path d="M6 7h10v13H6z" fill="#E2B24A"/><path d="M16 10h2.5a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5H16"/><path d="M5.5 7c0-2 2-3 3.5-2 1-2 4-2 5 0 1.5-.5 2.5.5 2.5 2z" fill="#FFF8E7"/>'),
  drap: S('<path d="M4 8l8-3 8 3v9l-8 3-8-3z" fill="#B8322A"/><path d="M4 8l8 3 8-3M12 11v9"/><path d="M7 9.2v8M16.5 9.4v8" stroke="#E2C25A"/>'),
  vin: S('<ellipse cx="12" cy="12" rx="7" ry="8.5" fill="#8A4B26"/><path d="M5.5 8.5h13M5.5 15.5h13" stroke="#2A2118" stroke-width="1.8"/><ellipse cx="12" cy="12" rx="2" ry="2.5" fill="#6B1E2A"/>'),
  epices: S('<path d="M7 9c0-2 2-3 5-3s5 1 5 3l1 9c0 2-3 3-6 3s-6-1-6-3z" fill="#C9A227"/><path d="M8 8.5c2 1 6 1 8 0"/><path d="M12 6V4M10 4h4"/><circle cx="10" cy="14" r=".8" fill="#B8322A"/><circle cx="14" cy="15" r=".8" fill="#B8322A"/><circle cx="12" cy="17.5" r=".8" fill="#B8322A"/>'),
};

export const ICON = {
  purse: S('<path d="M7 8c-2 2-3 5-3 8 0 3 3 5 8 5s8-2 8-5c0-3-1-6-3-8z" fill="#C9A227"/><path d="M7 8h10M9 8l-1-4 4 2 4-2-1 4"/><path d="M10 14h4" stroke="#8A4B26"/>'),
  cart: S('<path d="M2 14h15l2-6H6" /><circle cx="7" cy="17" r="2.5" fill="#E9D8B0"/><circle cx="15" cy="17" r="2.5" fill="#E9D8B0"/><path d="M19 8l3-2"/>'),
  scroll: S('<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7" fill="#F3E7C9"/><path d="M6 4a2 2 0 0 0-2 2v1h4V6a2 2 0 0 0-2-2zM9 9h7M9 12h7M9 15h5"/>'),
  sword: S('<path d="M14 3h7v7L10 21l-3-3z" fill="#D8D2C4"/><path d="M5 16l3 3M3 19l2 2"/>'),
};

/** Le sceau de cire (effet de signature/départ). */
export const SEAL_SVG = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <defs><radialGradient id="wax" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#e0574c"/><stop offset=".6" stop-color="#B8322A"/><stop offset="1" stop-color="#6e1712"/></radialGradient></defs>
  <path d="M50 4c8 0 10 6 17 8s13 0 16 7-2 11 0 18 8 10 6 17-9 8-12 15 1 13-5 17-12-1-19 2-9 9-17 9-10-6-17-8-13 0-16-7 2-11 0-18-8-10-6-17 9-8 12-15-1-13 5-17 12 1 19-2 9-9 17-9z" fill="url(#wax)"/>
  <circle cx="50" cy="50" r="30" fill="none" stroke="#7d1b15" stroke-width="3"/>
  <text x="50" y="63" text-anchor="middle" font-family="Pirata One, serif" font-size="38" fill="#7d1b15">M</text>
</svg>`;

/** Illustrations simples des événements (lettrines enluminées). */
export function eventArt(kind: string | undefined): string {
  const glyph: Record<string, string> = {
    brigands: '<path d="M30 70l25-40 6 4-25 40zM70 70L45 30l-6 4 25 40z" fill="#D8D2C4" stroke="#2A2118" stroke-width="2"/>',
    castle: '<path d="M25 75V40h8v-8h8v8h18v-8h8v8h8v35z" fill="#C89B5A" stroke="#2A2118" stroke-width="2"/><path d="M45 75V60a5 5 0 0 1 10 0v15" fill="#2A2118"/>',
    wheel: '<circle cx="50" cy="52" r="24" fill="none" stroke="#5A3A22" stroke-width="5"/><path d="M50 28v48M26 52h48M33 35l34 34M67 35L33 69" stroke="#5A3A22" stroke-width="3"/>',
    monk: '<path d="M30 80c0-20 8-38 20-38s20 18 20 38z" fill="#7A5A3A" stroke="#2A2118" stroke-width="2"/><circle cx="50" cy="34" r="10" fill="#E8C9A0" stroke="#2A2118" stroke-width="2"/>',
    peddler: '<rect x="28" y="40" width="44" height="34" rx="4" fill="#C89B5A" stroke="#2A2118" stroke-width="2"/><path d="M36 40c0-10 28-10 28 0" fill="none" stroke="#2A2118" stroke-width="3"/>',
    rain: '<path d="M25 50c0-10 10-16 18-12 4-10 22-10 26 2 8 0 10 10 4 12z" fill="#AFC0CF" stroke="#2A2118" stroke-width="2"/><path d="M35 62l-4 10M50 62l-4 10M65 62l-4 10" stroke="#3A4C78" stroke-width="3"/>',
    smuggler: '<path d="M25 70c5-25 45-25 50 0z" fill="#3B2617"/><path d="M30 45h40l-5-12H35z" fill="#2A2118"/><circle cx="58" cy="52" r="3" fill="#E2C25A"/>',
    pilgrims: '<path d="M40 80V35M40 35c8-6 16 0 24-4v14c-8 4-16-2-24 4" fill="#E9D8B0" stroke="#2A2118" stroke-width="2.5"/><path d="M55 60h12M61 54v18" stroke="#B8322A" stroke-width="3"/>',
    bridge: '<path d="M15 60h25l5 8M85 60H60l-5 8" stroke="#5A3A22" stroke-width="5" fill="none"/><path d="M15 75c15-6 55-6 70 0" stroke="#3A4C78" stroke-width="4" fill="none"/>',
    toll: '<rect x="30" y="35" width="40" height="40" fill="#C9A227" stroke="#2A2118" stroke-width="2"/><path d="M38 50h24M38 60h24" stroke="#2A2118" stroke-width="2"/>',
  };
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <rect x="3" y="3" width="94" height="94" rx="6" fill="#F3E7C9" stroke="#C9A227" stroke-width="3"/>
    <rect x="9" y="9" width="82" height="82" rx="3" fill="none" stroke="#8A4B26" stroke-width="1"/>
    <path d="M9 20c8 0 11-3 11-11M91 20c-8 0-11-3-11-11M9 80c8 0 11 3 11 11M91 80c-8 0-11 3-11 11" stroke="#B8322A" stroke-width="1.5" fill="none"/>
    ${glyph[kind ?? ''] ?? glyph.peddler}</svg>`;
}
