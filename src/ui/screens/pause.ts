import type { EventDef } from '../../data/events';
import { h } from '../dom';
import { signpost } from '../signpost';
import type { Screen } from './screen';

export interface PauseDeps { event: EventDef | null; resume(): void; restart(): void; leave(): void; map(): void; garage(): void; photo(): void; reset(): void; settings(): void; home(): void; }

export class Pause implements Screen {
  readonly el: HTMLElement;
  constructor(private d: PauseDeps) {
    this.el = h('div.title.pause', h('h1', d.event ? d.event.name : 'Paused'), signpost(d.event
      ? [
          { label: 'Resume', turn: 0, go: d.resume, first: true }, { label: 'Start again', turn: -135, go: d.restart }, { label: 'Photo', turn: 45, go: d.photo },
          { label: 'Settings', turn: -90, go: d.settings }, { label: 'Leave event', turn: 180, go: d.leave, sound: 'back' },
        ]
      : [
          { label: 'Resume', turn: 0, go: d.resume, first: true }, { label: 'Map and events', turn: 45, go: d.map }, { label: 'Garage', turn: 90, go: d.garage }, { label: 'Photo', turn: 45, go: d.photo },
          { label: 'Put car on the road', turn: -135, go: d.reset }, { label: 'Settings', turn: -90, go: d.settings }, { label: 'Main menu', turn: 180, go: d.home, sound: 'back' },
        ]));
  }
  back() { this.d.resume(); }
}
