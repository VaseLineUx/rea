/**
 * Calendrier julien (en usage en 1350) : dates, Pâques, carême, saisons.
 * Le jour 0 de la partie est la date de départ définie dans balance.json.
 */
export interface GameDate { year: number; month: number; day: number }

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function isLeapJulian(year: number): boolean { return year % 4 === 0; }

export function daysInMonth(year: number, month: number): number {
  return month === 2 && isLeapJulian(year) ? 29 : MONTH_DAYS[month - 1];
}

export function dayOfYear(d: GameDate): number {
  let n = 0;
  for (let m = 1; m < d.month; m++) n += daysInMonth(d.year, m);
  return n + d.day - 1;
}

export function addDays(start: GameDate, days: number): GameDate {
  let { year, month, day } = start;
  let rest = Math.floor(days);
  while (rest > 0) {
    const dim = daysInMonth(year, month);
    if (day + rest <= dim) { day += rest; rest = 0; break; }
    rest -= dim - day + 1;
    day = 1; month++;
    if (month > 12) { month = 1; year++; }
  }
  return { year, month, day };
}

/** Pâques julienne (algorithme de Meeus). */
export function julianEaster(year: number): GameDate {
  const a = year % 4, b = year % 7, c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  return { year, month, day };
}

/** Le carême : du mercredi des Cendres (Pâques − 46 j) au samedi saint (Pâques − 1 j). */
export function lentRange(year: number): { start: number; end: number } {
  const easter = dayOfYear(julianEaster(year));
  return { start: easter - 46, end: easter - 1 };
}

export function isLent(d: GameDate): boolean {
  const { start, end } = lentRange(d.year);
  const doy = dayOfYear(d);
  return doy >= start && doy <= end;
}

/** Nombre de jours avant le prochain carême (0 si en cours). */
export function daysUntilLent(d: GameDate): number {
  const doy = dayOfYear(d);
  const cur = lentRange(d.year);
  if (doy <= cur.end) return Math.max(0, cur.start - doy);
  const yearLen = isLeapJulian(d.year) ? 366 : 365;
  return yearLen - doy + lentRange(d.year + 1).start;
}

export type Season = 'hiver' | 'printemps' | 'ete' | 'automne';

export function seasonOf(d: GameDate): Season {
  const m = d.month;
  if (m === 12 || m <= 2) return 'hiver';
  if (m <= 5) return 'printemps';
  if (m <= 8) return 'ete';
  return 'automne';
}

/** Compare deux dates d'un même calendrier et renvoie le nombre de jours de a à b. */
export function daysBetween(a: GameDate, b: GameDate): number {
  if (a.year === b.year) return dayOfYear(b) - dayOfYear(a);
  let n = 0;
  if (a.year < b.year) {
    n += (isLeapJulian(a.year) ? 366 : 365) - dayOfYear(a);
    for (let y = a.year + 1; y < b.year; y++) n += isLeapJulian(y) ? 366 : 365;
    return n + dayOfYear(b);
  }
  return -daysBetween(b, a);
}
