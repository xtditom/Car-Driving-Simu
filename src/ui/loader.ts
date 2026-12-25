import { h } from './dom';

export const wordmark = () => h('div.wordmark', { role: 'img', 'aria-label': 'Merrow Run' }, h('span', 'Merrow'), h('span', 'Run'));

/** Loading screen: a lane line that is painted as work gets done. */
export class Loader {
  private n = 14;
  private cells = Array.from({ length: this.n }, () => h('i'));
  private text = h('p', { role: 'status' }, 'Starting');
  readonly root = h('div.loader', wordmark(), h('div.lane', this.cells), this.text);
  constructor(ui: HTMLElement) { ui.append(this.root); }
  set(k: number, text?: string) { const on = Math.round(k * this.n); this.cells.forEach((c, i) => c.classList.toggle('on', i < on)); if (text) this.text.textContent = text; }
  fail(title: string, body: string) { this.root.replaceChildren(wordmark(), h('p', { style: { maxWidth: '34em', textAlign: 'center', color: 'var(--white)' } }, h('strong', title), h('br'), body)); }
  done() { this.root.classList.add('out'); setTimeout(() => this.root.remove(), 800); }
}
