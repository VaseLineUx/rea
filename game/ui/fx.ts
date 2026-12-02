/** Retours visuels (« juice ») : pièces qui volent, sceau de cire, bannières, notifications. */
import { h } from './dom';
import { SEAL_SVG } from './icons';

let reduced = false;
export function setReducedMotion(v: boolean): void { reduced = v; }

function center(el: Element | null): { x: number; y: number } {
  if (!el) return { x: innerWidth / 2, y: innerHeight / 2 };
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function fly(cls: string, from: Element | null, to: Element | null, n: number): void {
  if (reduced) return;
  const a = center(from), b = center(to);
  for (let i = 0; i < n; i++) {
    const el = h('div', { class: cls });
    document.body.appendChild(el);
    const dx = (Math.random() - 0.5) * 60, dy = -40 - Math.random() * 50;
    const anim = el.animate([
      { transform: `translate(${a.x - 9}px, ${a.y - 9}px) scale(.6)`, opacity: 0 },
      { transform: `translate(${a.x - 9 + dx}px, ${a.y - 9 + dy}px) scale(1)`, opacity: 1, offset: 0.3 },
      { transform: `translate(${b.x - 9}px, ${b.y - 9}px) scale(.7)`, opacity: 1 },
    ], { duration: 650 + i * 45, easing: 'cubic-bezier(.5,0,.6,1)', delay: i * 25 });
    anim.onfinish = () => el.remove();
  }
}

export const flyCoins = (from: Element | null, to: Element | null, n: number) => fly('coin', from, to, Math.min(12, Math.max(3, n)));
export const flyCrates = (from: Element | null, to: Element | null, n: number) => fly('crate', from, to, Math.min(8, Math.max(2, n)));

export function floater(target: Element | null, text: string, positive: boolean): void {
  const p = center(target);
  const el = h('div', { class: `floater ${positive ? 'pos' : 'neg'}`, style: { left: `${p.x - 20}px`, top: `${p.y + 8}px` } }, text);
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1300);
}

export function pulse(el: Element | null): void {
  if (!el || reduced) return;
  el.classList.remove('pulse');
  void (el as HTMLElement).offsetWidth;
  el.classList.add('pulse');
}

export function sealStamp(): void {
  const el = h('div', { class: 'seal-fx', html: SEAL_SVG });
  document.body.appendChild(el);
  setTimeout(() => el.remove(), reduced ? 400 : 1050);
}

export function banner(kicker: string, title: string): void {
  const el = h('div', { class: 'banner-fx velin', role: 'status' }, h('div', { class: 'k' }, kicker), h('div', { class: 't' }, title));
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2900);
}

let toastBox: HTMLElement | null = null;
export function toast(title: string, body?: string, ms = 4200): void {
  if (!toastBox) { toastBox = h('div', { class: 'toasts', 'aria-live': 'polite' }); document.body.appendChild(toastBox); }
  const el = h('div', { class: 'toast velin' }, h('div', { class: 't' }, title), body ? h('div', { class: 'small' }, body) : null);
  toastBox.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, ms);
}
