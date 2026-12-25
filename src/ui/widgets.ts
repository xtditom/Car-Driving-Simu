import { h } from './dom';

/** Sounds the widgets make; the app plugs its audio in here. */
export const uiSound = { play: (_: 'move' | 'ok' | 'back' | 'deny' | 'buy') => undefined as void };
const say = (k: 'move' | 'ok' | 'back' | 'deny' | 'buy') => uiSound.play(k);

export interface Choice<T> { id: T; name: string; sub?: string; swatch?: string; }

/** A titled block in a panel. */
export const block = (title: string, ...kids: (HTMLElement | null | undefined | false)[]) => h('section.block', h('h3', title), ...kids.filter((x): x is HTMLElement => !!x));

/** One of several, as a row or grid of plates. */
export function choices<T>(list: readonly Choice<T>[], value: T, pick: (v: T) => void, o: { cols?: number; preview?: (v: T | null) => void } = {}): HTMLElement {
  const box = h('div.choices', { role: 'radiogroup', style: { gridTemplateColumns: `repeat(${o.cols ?? 2}, 1fr)` } });
  for (const c of list) {
    const b = h('button.choice', { role: 'radio', 'aria-checked': String(c.id === value), onclick: () => { for (const x of box.children) x.setAttribute('aria-checked', String(x === b)); say('ok'); pick(c.id); } }, c.swatch ? h('i.dot', { style: { background: c.swatch } }) : null, h('span', c.name), c.sub ? h('small', c.sub) : null);
    if (o.preview) { b.addEventListener('focus', () => o.preview!(c.id)); b.addEventListener('pointerenter', () => o.preview!(c.id)); b.addEventListener('pointerleave', () => o.preview!(null)); b.addEventListener('blur', () => o.preview!(null)); }
    box.append(b);
  }
  return box;
}

const toHsl = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, d = hi - lo;
  if (!d) return [0, 0, l * 100];
  const s = d / (1 - Math.abs(2 * l - 1)), q = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [q * 60, s * 100, l * 100];
};
const toHex = (hh: number, s: number, l: number) => { const a = (s / 100) * Math.min(l / 100, 1 - l / 100), f = (n: number) => { const k = (n + hh / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return `#${f(0)}${f(8)}${f(4)}`; };

export interface SliderOptions { min: number; max: number; step?: number; value: number; text?: (v: number) => string; low?: string; high?: string; disabled?: boolean; track?: string; }
export function slider(label: string, o: SliderOptions, set: (v: number) => void): HTMLElement {
  const out = h('output', (o.text ?? String)(o.value)), inp = h('input', { type: 'range', min: o.min, max: o.max, step: o.step ?? 1, 'aria-label': label }) as HTMLInputElement;
  inp.value = String(o.value);
  if (o.disabled) inp.disabled = true;
  if (o.track) inp.style.setProperty('--track', o.track);
  const fill = () => inp.style.setProperty('--f', `${((+inp.value - o.min) / (o.max - o.min)) * 100}%`);
  fill();
  inp.addEventListener('input', () => { out.textContent = (o.text ?? String)(+inp.value); fill(); set(+inp.value); });
  return h('label.slider' + (o.disabled ? '.off' : ''), h('span.name', label), out, inp, o.low ? h('small.lo', o.low) : null, o.high ? h('small.hi', o.high) : null);
}

/** Preset colours plus a free mix with three sliders. */
export function colours(list: readonly string[], value: string | null, pick: (c: string | null) => void, o: { none?: string; mix?: boolean } = {}): HTMLElement {
  const box = h('div.swatches', { role: 'radiogroup' }), root = h('div.colours', box);
  let cur = value;
  const mark = () => { for (const x of box.children) x.setAttribute('aria-checked', String((x as HTMLElement).dataset.c === (cur ?? 'none'))); };
  if (o.none) box.append(h('button.sw.none', { role: 'radio', 'data-c': 'none', title: o.none, 'aria-label': o.none, onclick: () => { cur = null; say('ok'); mark(); pick(null); } }));
  for (const c of list) box.append(h('button.sw', { role: 'radio', 'data-c': c, 'aria-label': `Colour ${c}`, style: { background: c }, onclick: () => { cur = c; say('ok'); mark(); pick(c); sync(); } }));
  let hsl = toHsl(cur ?? list[0]!), hold: HTMLElement | null = null;
  const build = () => {
    const go = (i: 0 | 1 | 2) => (v: number) => { hsl[i] = v; cur = toHex(...hsl); mark(); paintTracks(); pick(cur); };
    const a = slider('Hue', { min: 0, max: 360, value: Math.round(hsl[0]), text: (v) => `${v}°`, track: 'linear-gradient(90deg,#e33,#ee3,#3e3,#3ee,#33e,#e3e,#e33)' }, go(0)), b = slider('Depth', { min: 0, max: 100, value: Math.round(hsl[1]), text: (v) => `${v}%` }, go(1)), c = slider('Light', { min: 2, max: 96, value: Math.round(hsl[2]), text: (v) => `${v}%` }, go(2));
    const paintTracks = () => { (b.querySelector('input') as HTMLElement).style.setProperty('--track', `linear-gradient(90deg,${toHex(hsl[0], 0, hsl[2])},${toHex(hsl[0], 100, hsl[2])})`); (c.querySelector('input') as HTMLElement).style.setProperty('--track', `linear-gradient(90deg,#000,${toHex(hsl[0], hsl[1], 50)},#fff)`); };
    paintTracks();
    return h('div.mix', a, b, c);
  };
  const sync = () => { if (!hold) return; hsl = toHsl(cur ?? list[0]!); const n = build(); hold.replaceWith(n); hold = n; };
  if (o.mix) { const t = h('button.link', { 'aria-expanded': 'false', onclick: () => { say('ok'); if (hold) { hold.remove(); hold = null; } else { hsl = toHsl(cur ?? list[0]!); hold = build(); root.append(hold); } t.setAttribute('aria-expanded', String(!!hold)); } }, 'Mix a colour'); root.append(t); }
  mark();
  return root;
}

export function toggle(label: string, on: boolean, set: (v: boolean) => void, sub?: string): HTMLElement {
  const b = h('button.toggle', { role: 'switch', 'aria-checked': String(on), onclick: () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); say('ok'); set(v); } }, h('span', label, sub ? h('small', sub) : null), h('i'));
  return b;
}

/** Number with minus and plus. */
export function stepper(label: string, value: number, min: number, max: number, set: (v: number) => void, text: (v: number) => string = String): HTMLElement {
  const out = h('b.num', text(value)), go = (d: number) => { value = value + d > max ? min : value + d < min ? max : value + d; out.textContent = text(value); say('move'); set(value); };
  return h('div.stepper', h('span', label), h('button', { 'aria-label': `${label}, less`, onclick: () => go(-1) }, '−'), out, h('button', { 'aria-label': `${label}, more`, onclick: () => go(1) }, '+'));
}

export interface Bar { name: string; text: string; now: number; next?: number; nextText?: string; }
/** Bars with the change marked: yellow for gained, red for lost. */
export function statBars(list: Bar[]): HTMLElement {
  return h('div.bars', ...list.map((b) => {
    const n = b.next ?? b.now, up = n >= b.now, same = Math.abs(n - b.now) < 0.002;
    return h('div.bar', h('span', b.name), h('i', h('u', { style: { width: `${Math.min(b.now, n) * 100}%` } }), same ? null : h('em' + (up ? '' : '.less'), { style: { left: `${Math.min(b.now, n) * 100}%`, width: `${Math.abs(n - b.now) * 100}%` } })), h('b.num' + (same ? '' : up ? '.up' : '.down'), same ? b.text : (b.nextText ?? b.text)));
  }));
}
