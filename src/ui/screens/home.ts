import type { Profile } from '../../game/profile';
import { EVENTS } from '../../data/events';
import { carById } from '../../data/cars';
import { fmtNum, h } from '../dom';
import { store } from '../../game/store';
import { wordmark } from '../loader';
import { signpost } from '../signpost';
import type { Screen } from './screen';

export interface HomeDeps { profile: Profile; drive(): void; events(): void; garage(): void; settings(): void; }

/** Title and main menu in one: the county, the car and four ways to go. */
export class Home implements Screen {
  readonly el: HTMLElement;
  constructor(d: HomeDeps) {
    const p = d.profile, car = carById(p.data.car);
    this.el = h('div.title.home', wordmark(),
      signpost([
        { label: 'Drive', turn: 0, sub: `${car.make} ${car.model}`, go: d.drive, first: true },
        { label: 'Events', turn: 45, sub: `${p.medalCount} of ${EVENTS.length} medals`, go: d.events },
        { label: 'Garage', turn: 90, sub: p.data.unlockAll ? 'All unlocked' : `${fmtNum(p.data.credits)} credits`, go: d.garage },
        { label: 'Settings', turn: -90, sub: 'Picture, sound, controls', go: d.settings },
      ]),
      p.recovered ? h('p.note', 'Your saved game could not be read, so a new one was started. The old file is kept in this browser.') : null,
      store.lasting ? null : h('p.note', 'This browser does not let the game save. Progress is lost when you close the tab.'));
  }
  back() { /* nothing behind the main menu */ }
}
