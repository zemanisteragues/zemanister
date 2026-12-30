// Optional first-party measurement, shared by the game and the static pages.
// No cookies, IDs, error text, stack traces, addresses or browser attributes.
import { onCLS, onINP, onLCP, type Metric } from 'web-vitals';
import { optedOut, postVitals } from './core/vitals';

const rate = Number(import.meta.env.VITE_VITALS_SAMPLE_RATE);
if (rate > 0 && rate <= 1 && !optedOut() && Math.random() < rate) {
  const section = location.pathname.match(/\/(portfolio|projects|about|experience|resume)\//)?.[1] ?? 'world';
  const send = (name: string, value = 1) => {
    if (!optedOut()) void postVitals({ section, name, value });
  };
  const metric = ({ name, value }: Metric) => {
    if (Number.isFinite(value)) send(name, Math.round(value * 10000) / 10000);
  };
  onLCP(metric);
  onINP(metric);
  onCLS(metric);
  send('visit');
  window.addEventListener('error', () => send('error'), { once: true });
  window.addEventListener('unhandledrejection', () => send('rejection'), { once: true });
  document.addEventListener('click', event => {
    const link = event.target instanceof Element && event.target.closest('a');
    if (!link) return;
    // Skip links and section navigation stay on the current case study.
    if (link.origin === location.origin && link.pathname === location.pathname && link.search === location.search && link.hash) return;
    const github = link.hostname === 'github.com';
    if (link.protocol === 'mailto:' || link.hostname === 'www.linkedin.com' || (github && /^\/[^/]+\/?$/.test(link.pathname))) {
      send('contact');
    } else if (link.pathname.endsWith('.pdf')) {
      send('resume');
    } else if (github || link.hostname.endsWith('.vimanyusharma.com') || link.hostname === 'dwll.ai' || /\/projects\/[^/]+\//.test(link.pathname)) {
      send('project');
    }
  }, { capture: true });
}
