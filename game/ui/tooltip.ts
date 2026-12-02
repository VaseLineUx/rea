/** Infobulles : tout élément avec un contenu enregistré via tip(el, …) en affiche une au survol ou au focus. */
const registry = new WeakMap<Element, () => Node | string>();
let box: HTMLDivElement;
let current: Element | null = null;

export function initTooltips(): void {
  box = document.createElement('div');
  box.id = 'tooltip';
  box.setAttribute('role', 'tooltip');
  document.body.appendChild(box);
  const show = (target: Element, x: number, y: number) => {
    const fn = registry.get(target);
    if (!fn) return;
    current = target;
    const c = fn();
    box.innerHTML = '';
    if (typeof c === 'string') box.textContent = c; else box.appendChild(c);
    box.classList.add('show');
    place(x, y);
  };
  const hide = () => { current = null; box.classList.remove('show'); };
  document.addEventListener('pointerover', (e) => {
    const t = findTarget(e.target as Element);
    if (t) show(t, e.clientX, e.clientY); else if (current) hide();
  });
  document.addEventListener('pointermove', (e) => { if (current) place(e.clientX, e.clientY); });
  document.addEventListener('pointerdown', hide);
  document.addEventListener('focusin', (e) => {
    const t = findTarget(e.target as Element);
    if (t) { const r = t.getBoundingClientRect(); show(t, r.left, r.bottom); }
  });
  document.addEventListener('focusout', hide);
}

function findTarget(el: Element | null): Element | null {
  while (el && el !== document.body) {
    if (registry.has(el)) return el;
    el = el.parentElement;
  }
  return null;
}

function place(x: number, y: number): void {
  const pad = 14;
  const w = box.offsetWidth, hgt = box.offsetHeight;
  let left = x + pad, top = y + pad;
  if (left + w > innerWidth - 8) left = x - w - pad;
  if (top + hgt > innerHeight - 8) top = y - hgt - pad;
  box.style.left = `${Math.max(8, left)}px`;
  box.style.top = `${Math.max(8, top)}px`;
}

export function tip<T extends Element>(el: T, content: string | (() => Node | string)): T {
  registry.set(el, typeof content === 'string' ? () => content : content);
  if (el instanceof HTMLElement && !el.hasAttribute('tabindex') && !(el instanceof HTMLButtonElement)) {
    el.setAttribute('tabindex', '0');
  }
  return el;
}

export function hideTooltip(): void { current = null; box?.classList.remove('show'); }
