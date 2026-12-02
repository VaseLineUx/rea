/**
 * Localisation : les textes vivent dans localization/strings.csv (colonnes : key, fr, en, de…).
 * t('cle', { n: 3 }) remplace {n}. Une langue manquante retombe sur le français, puis sur la clé.
 */
type Table = Record<string, Record<string, string>>;

let table: Table = {};
let lang = 'fr';
const FALLBACK = 'fr';

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

export function loadStrings(csv: string): void {
  const rows = parseCsv(csv);
  const header = rows[0];
  const t: Table = {};
  for (let c = 1; c < header.length; c++) t[header[c].trim()] = {};
  for (let r = 1; r < rows.length; r++) {
    const key = rows[r][0]?.trim();
    if (!key || key.startsWith('#')) continue;
    for (let c = 1; c < header.length; c++) {
      const v = rows[r][c];
      if (v !== undefined && v !== '') t[header[c].trim()][key] = v;
    }
  }
  table = t;
}

/** Ajoute ou remplace des chaînes (utilisé par les mods). */
export function mergeStrings(csv: string): void {
  const before = table;
  loadStrings(csv);
  const added = table;
  table = before;
  for (const l of Object.keys(added)) table[l] = { ...(table[l] ?? {}), ...added[l] };
}

export function setLanguage(l: string): void { lang = l; }
export function getLanguage(): string { return lang; }
export function availableLanguages(): string[] { return Object.keys(table); }

export function has(key: string): boolean {
  return !!(table[lang]?.[key] ?? table[FALLBACK]?.[key]);
}

export function t(key: string, params?: Record<string, string | number>): string {
  let s = table[lang]?.[key] ?? table[FALLBACK]?.[key] ?? key;
  if (params) {
    for (const k of Object.keys(params)) s = s.split(`{${k}}`).join(String(params[k]));
  }
  return s;
}
