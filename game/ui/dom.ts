/** Petits utilitaires DOM et de formatage (sans framework). */
import { t } from '../core/i18n';
import type { GameDate } from '../core/calendar';

type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, any>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}

export function clear(el: Element): void { while (el.firstChild) el.removeChild(el.firstChild); }

export function svg(markup: string): HTMLElement {
  const span = document.createElement('span');
  span.className = 'svg';
  span.innerHTML = markup;
  return span;
}

const intFmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const decFmt = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const fmtInt = (n: number) => intFmt.format(Math.round(n));
export const fmtPrice = (n: number) => (Math.abs(n) < 100 ? decFmt.format(n) : intFmt.format(Math.round(n)));
export const fmtMoney = (n: number) => t('unit.ecus', { n: fmtInt(n) });
export const fmtSigned = (n: number, f: (x: number) => string = fmtInt) => (n > 0 ? '+' : n < 0 ? '−' : '±') + f(Math.abs(n));
export const fmtPct = (x: number) => `${intFmt.format(Math.round(x * 100))} %`;

export function fmtDate(d: GameDate): string {
  return t('date.full', { day: d.day === 1 ? t('date.first') : d.day, month: t(`month.${d.month}`), year: d.year });
}

export function fmtAge(days: number): string {
  if (days <= 0) return t('age.today');
  if (days === 1) return t('age.yesterday');
  return t('age.days', { n: days });
}

/** Résout les paramètres qui sont eux-mêmes des clés (ex. « good.sel »). */
export function tp(key: string, params?: Record<string, string | number>): string {
  if (!params) return t(key);
  const p: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params)) {
    p[k] = typeof v === 'string' && /^(good|city|fair|vehicle|milestone|recipe|event|rival|region)\./.test(v) ? t(v) : v;
  }
  return t(key, p);
}

/** Le nom d'une marchandise accordé (« 1 tonneau de vin », « 12 tonneaux de vin »). */
export function goodQty(good: string, n: number): string {
  return t(n > 1 ? 'qty.plural' : 'qty.singular', {
    n: fmtInt(n), unit: t(`good.${good}.unit${n > 1 ? 's' : ''}`), good: t(`good.${good}`).toLowerCase(),
    de: /^[aeiouéèê]/i.test(t(`good.${good}`)) ? "d'" : 'de ',
  });
}
