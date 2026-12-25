import { h, svg } from './dom';
import { uiSound } from './widgets';

export interface Row { label: string; /** Which way the arrow points, degrees clockwise from up. */ turn: number; sub?: string; go: () => void; first?: boolean; sound?: 'ok' | 'back'; }

const arrow = (turn: number) => svg(`viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(${turn} 12 12)"><path d="M12 2 20 11.4h-5.2V22H9.2V11.4H4Z" fill="currentColor"/></g>`);

/** Menu as a direction sign: one plate, an arrow and a destination per row. */
export const signpost = (rows: (Row | null | false)[]) => h('nav.signpost.sign', ...rows.filter((r): r is Row => !!r).map((r) => h('button.way', { 'data-first': r.first ? '' : undefined, onclick: () => { uiSound.play(r.sound ?? 'ok'); r.go(); } }, arrow(r.turn), h('span', h('strong', r.label), r.sub ? h('small', r.sub) : null))));
