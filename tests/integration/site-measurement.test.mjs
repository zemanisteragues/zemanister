/** Exercise the HTML plugin, real page observer and Pages worker with no server or network. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';
import worker from '../../public/_worker.js';

const { module: { default: config } } = await runnerImport('./scripts/site.config.ts', { configFile: false });
const { module: { CONTENT } } = await runnerImport('./src/content.ts', { configFile: false });
const origin = 'https://vimanyusharma.com';
const hive = CONTENT.projects.find(project => project.id === 'hive');

test('only enabled production pages load the shared observer, including nested case studies', () => {
  const plugin = config.plugins.find(item => item.name === 'portfolio-html');
  const chunk = 'assets/observer-Test1234.js';
  let sitemap;
  for (const [command, rate, enabled] of [
    ['build', '0.05', true], ['build', undefined, false], ['build', '0', false],
    ['build', '1.1', false], ['serve', '1', false],
  ]) {
    // Capture only this plugin’s output in memory, without running a Vite build.
    const files = new Map(), modules = [];
    const context = {
      emitFile(file) {
        if (file.type === 'chunk') return modules.push(file.id);
        files.set(file.fileName, file.source);
      },
      getFileName(ref) {
        assert.equal(modules[ref - 1], 'src/observer.ts');
        return chunk;
      },
    };
    plugin.configResolved({ command, env: { VITE_VITALS_SAMPLE_RATE: rate } });
    plugin.buildStart.call(context);
    plugin.generateBundle.call(context);
    assert.deepEqual(modules, enabled ? ['src/observer.ts'] : []);
    assert.ok(files.has('projects/hive/index.html') && files.has('resume/index.html'));
    sitemap ??= files.get('sitemap.xml');
    assert.ok(sitemap && !sitemap.includes(chunk));
    assert.equal(files.get('sitemap.xml'), sitemap);
    for (const [path, source] of files) {
      if (!path.endsWith('.html')) continue;
      const base = origin + '/subfolder/';
      const scripts = [...source.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi)];
      assert.deepEqual(scripts.map(([, src]) => new URL(src, base + path).href), enabled ? [base + chunk] : [], path);
    }
  }
});

async function observe(t, path, navigator = {}) {
  const location = new URL(path, origin);
  const requests = [], responses = [], points = [];
  const document = new EventTarget();
  const window = Object.assign(new EventTarget(), {
    navigator, location,
    fetch(path, options) {
      requests.push(JSON.parse(options.body));
      // Supply the two headers normally added by the user agent.
      const headers = { ...options.headers, Origin: location.origin, 'Content-Length': String(Buffer.byteLength(options.body)) };
      const request = new Request(new URL(path, location), { ...options, headers });
      const response = worker.fetch(request, { VITALS: { writeDataPoint(point) { points.push(point); } } });
      responses.push(response);
      return response;
    },
  });
  class Element extends URL {
    closest(selector) { return selector === 'a' ? this : null; }
  }
  const globals = { window, document, location, Element, addEventListener: window.addEventListener.bind(window) };
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  await runnerImport('./src/observer.ts', {
    configFile: false, define: { 'import.meta.env.VITE_VITALS_SAMPLE_RATE': '"1"' },
  });
  function click(href) {
    const target = new Element(href, location);
    document.dispatchEvent(Object.defineProperty(new Event('click'), 'target', { value: target }));
  }
  async function expectSignals(section, names) {
    assert.deepEqual(requests, names.map(name => ({ name, section, value: 1 })));
    for (const response of await Promise.all(responses)) assert.equal(response.status, 204);
    assert.deepEqual(points, names.map(name => ({ indexes: [section], blobs: [name, section], doubles: [1] })));
  }
  return { click, window, expectSignals };
}

test('case study navigation stays local while profile and repository links count separately', async t => {
  const { click, expectSignals } = await observe(t, '/projects/hive/?utm_source=private');
  for (const hash of ['#main', '#contact', '#top']) click(hash);
  for (const id of ['email', 'linkedin', 'github']) click(CONTENT.contact.find(item => item.id === id).href);
  click(hive.links.find(link => link.href.startsWith('https://github.com/')).href);
  click(hive.links[0].href + '/#examples');
  click('../zippo/');
  await expectSignals('projects', ['visit', 'contact', 'contact', 'contact', 'project', 'project', 'project']);
});

test('PDF downloads and one event per error category reach the worker without text or URL details', async t => {
  const { click, window, expectSignals } = await observe(t, '/resume/?ref=private');
  click('../Vimanyu-Sharma-Resume.pdf');
  for (const name of ['error', 'error', 'unhandledrejection', 'unhandledrejection']) {
    window.dispatchEvent(Object.assign(new Event(name), { message: 'Private text', reason: new Error('Private reason') }));
  }
  await expectSignals('resume', ['visit', 'resume', 'error', 'rejection']);
});

test('a privacy signal before sampling keeps the observer disabled for that visit', async t => {
  const navigator = { doNotTrack: '1' };
  const { click, window, expectSignals } = await observe(t, '/about/', navigator);
  navigator.doNotTrack = '0';
  click(hive.links[0].href);
  window.dispatchEvent(new Event('error'));
  await expectSignals('about', []);
});

test('turning on privacy protection during a visit stops clicks and errors before transmission', async t => {
  const navigator = {};
  const { click, window, expectSignals } = await observe(t, '/portfolio/', navigator);
  navigator.globalPrivacyControl = true;
  click(hive.links[0].href);
  window.dispatchEvent(new Event('unhandledrejection'));
  await expectSignals('portfolio', ['visit']);
});
