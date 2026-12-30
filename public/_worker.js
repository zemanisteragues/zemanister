// Cloudflare Pages advanced mode. All game and portfolio files are still static.
const primary = 'vimanyusharma.com';
const signals = new Set(['LCP', 'INP', 'CLS', 'error', 'rejection', 'project', 'contact', 'resume', 'visit']);
const sections = new Set(['world', 'portfolio', 'projects', 'about', 'experience', 'resume']);
const empty = status => new Response(null, { status });

async function collect(request, env) {
  if (request.method !== 'POST') return empty(405);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return empty(403);
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return empty(415);
  const bytes = Number(request.headers.get('Content-Length'));
  if (!(bytes > 0 && bytes <= 512)) return empty(413);
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object') return empty(400);
  let { name, section, value } = data;
  let numbers;
  if (signals.has(name) && sections.has(section) && Number.isFinite(value) && value >= 0 && value <= 3600000) {
    numbers = [value];
  } else {
    // Compatibility with the sampled game report. Never store arbitrary payloads.
    numbers = [data.readyMs, data.samples, data.fps, data.low1, data.p95Ms];
    if (!numbers.every(v => Number.isFinite(v) && v >= 0 && v <= 3600000)) return empty(400);
    name = 'game';
    section = 'world';
  }
  if (!env.VITALS) return empty(503);
  env.VITALS.writeDataPoint({ indexes: [section], blobs: [name, section], doubles: numbers });
  return empty(204);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if ((url.hostname === primary && url.protocol === 'http:') || url.hostname === 'www.' + primary) {
      url.protocol = 'https:';
      url.host = primary;
      url.port = '';
      return Response.redirect(url.href, 308);
    }
    if (url.pathname === '/api/vitals') return collect(request, env);
    if (['/play', '/play/', '/portfolio.html'].includes(url.pathname)) {
      url.pathname = url.pathname === '/portfolio.html' ? '/portfolio/' : '/';
      return Response.redirect(url.href, 301);
    }
    const asset = await env.ASSETS.fetch(request);
    const pdf = url.pathname === '/Vimanyu-Sharma-Resume.pdf';
    const versioned = /^\/assets\/[\w.-]+-[\w-]{6,}\.(?:css|js|wasm|woff2)$/.test(url.pathname);
    if (!asset.ok || !(pdf || versioned)) return asset;
    const response = new Response(asset.body, asset);
    if (pdf) response.headers.set('X-Robots-Tag', 'noindex');
    else {
      if (url.pathname.endsWith('.wasm')) response.headers.set('Content-Type', 'application/wasm');
      response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    }
    return response;
  },
};
