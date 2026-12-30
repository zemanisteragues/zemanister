// First paint needs only the start screen's typefaces. Never load game code
// for a direct, ordinary page visit. Special links keep their in-game context.
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import { loadEngine } from './core/boot';

const query = new URLSearchParams(location.search);
const simple = query.get('view') === 'page' && location.hash.toLowerCase() !== '#college' &&
  Array.from(query.keys()).every(key => key === 'view' || key.startsWith('utm_'));
if (simple && document.querySelector('.boot-nav')) {
  const page = new URL('./portfolio/', location.href);
  query.delete('view');
  page.search = query.toString();
  page.hash = location.hash.replace(/^#pg-/, '#').replace(/^#worlds$/, '#stories');
  location.replace(page.href);
} else {
  // Start the physics download alongside the world. Game.create awaits the same
  // promise and shows the written fallback if the browser or network fails.
  if ('WebGL2RenderingContext' in window) void loadEngine().catch(() => {});
  if (import.meta.env.PROD && import.meta.env.VITE_VITALS_SAMPLE_RATE) {
    void import('./observer').catch(() => {});
  }
  void import('./main').catch(error => {
    console.error('[zemanister] could not load the game', error);
    const status = document.getElementById('boot-load');
    if (status) {
      status.setAttribute('role', 'alert');
      status.textContent = 'The 3D world could not load. Reload or open the written portfolio below.';
    }
  });
}
