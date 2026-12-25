import { h } from './dom';

export const wordmark = () => h('div.wordmark', { role: 'img', 'aria-label': 'Merrow Run' }, h('span', 'Merrow'), h('span', 'Run'));

/** Loading screen: a lane line that is painted as work gets done. The page brings it along, so that it shows before the game is here. */
export class Loader {
  readonly root = document.querySelector<HTMLElement>('.loader')!;
  private cells = [...this.root.querySelectorAll('.lane i')];
  private text = this.root.querySelector('p')!;
  constructor() { this.root.classList.add('game'); }
  set(k: number, text?: string) { const on = Math.round(k * this.cells.length); this.cells.forEach((c, i) => c.classList.toggle('on', i < on)); if (text) this.text.textContent = text; }
  fail(title: string, body: string) { this.root.replaceChildren(wordmark(), h('p', { style: { maxWidth: '34em', textAlign: 'center', color: 'var(--white)' } }, h('strong', title), h('br'), body)); }
  done() { this.root.classList.add('out'); setTimeout(() => this.root.remove(), 800); }
}
