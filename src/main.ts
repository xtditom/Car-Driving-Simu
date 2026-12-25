import './ui/style.css';
import './ui/screens.css';

/**
 * Small first file: brings the loading screen to life while the game itself, a much bigger file, is on its way.
 */
const lane = document.querySelector('.loader .lane')!, say = document.querySelector('.loader p')!;
for (let i = 0; i < 14; i++) { const c = document.createElement('i'); c.style.animationDelay = `${(i - 14) * 0.09}s`; lane.append(c); }

const fail = (text: string) => {
  say.textContent = text; document.querySelector('.loader')!.classList.add('game');
  const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'Try again'; b.onclick = () => location.reload(); say.after(b);
};

import('./app/app').then(async ({ App }) => {
  const app = new App();
  (window as unknown as { __mr: unknown }).__mr = app;
  try { await app.boot(new URLSearchParams(location.search)); document.documentElement.dataset.ready = '1'; } catch (e) { console.error(e); fail(`The game could not start: ${e instanceof Error ? e.message : String(e)}`); }
}, (e: unknown) => { console.error(e); fail('The game files did not arrive. Check the connection.'); });
