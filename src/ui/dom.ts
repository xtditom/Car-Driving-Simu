type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

/** Tiny element builder: h('div.card', { onclick }, ...children). */
export function h(tag: string, props?: Props | Child | Child[], ...kids: (Child | Child[])[]): HTMLElement {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  let list: (Child | Child[])[] = kids;
  if (props !== null && typeof props === 'object' && !(props instanceof Node) && !Array.isArray(props)) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k in el && typeof v !== 'string') (el as unknown as Props)[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  } else if (props !== undefined) list = [props as Child | Child[], ...kids];
  for (const c of list.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

export function svg(markup: string): SVGElement {
  const t = document.createElement('template');
  t.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" ${markup}</svg>`;
  return t.content.firstElementChild as SVGElement;
}

export const fmtTime = (t: number | null | undefined, sign = false): string => {
  if (t === null || t === undefined || !Number.isFinite(t)) return '–:––.––';
  const s = t < 0 ? '−' : sign ? '+' : '', a = Math.abs(t), m = Math.floor(a / 60), sec = a - m * 60;
  return sign && m === 0 ? `${s}${sec.toFixed(2)}` : `${s}${m}:${sec.toFixed(2).padStart(5, '0')}`;
};
export const fmtNum = (n: number) => Math.round(n).toLocaleString('en-GB');
