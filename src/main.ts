import './ui/style.css';
import './ui/screens.css';
import { App } from './app/app';

const app = new App();
const params = new URLSearchParams(location.search);
(window as unknown as { __mr: App }).__mr = app;
app.boot(params).then(() => { document.documentElement.dataset.ready = '1'; }).catch((e: unknown) => {
  console.error(e);
  const p = document.querySelector('.loader p');
  if (p) p.textContent = `The game could not start: ${e instanceof Error ? e.message : String(e)}`;
});
