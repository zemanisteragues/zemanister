/**
 * Run one local production preview and one browser process at a time. Individual
 * suites build the site first. CI and test:all pass --built to reuse their exact artifact.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, readdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { build, preview } from 'vite';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { built: { type: 'boolean' }, bundled: { type: 'boolean' }, tags: { type: 'string' } },
});
const [suite] = positionals;
assert.ok(positionals.length === 1 && ['all', 'smoke', 'bdd'].includes(suite), 'Choose all, smoke or bdd');
assert.ok(!values.tags || suite === 'bdd', 'Use --tags with test:bdd');
const configFile = 'scripts/site.config.ts';
if (!values.built) await build({ configFile, logLevel: 'warn' });
await access('dist/index.html');
const server = await preview({
  configFile, logLevel: 'error',
  preview: { host: '127.0.0.1', port: 0, strictPort: true, open: false },
});

try {
  const { port } = server.httpServer.address();
  assert.notEqual(port, 5173);
  const origin = 'http://127.0.0.1:' + port;
  const env = { ...process.env, TEST_ORIGIN: origin, TEST_BUNDLED: values.bundled ? '1' : '0' };

  async function run(label, args) {
    console.log('\n' + label);
    const child = spawn(process.execPath, args, { env, stdio: 'inherit' });
    const [code, signal] = await once(child, 'exit');
    if (code !== 0) throw new Error(label + ' failed (' + (signal ?? code) + ')');
  }

  if (suite !== 'bdd') {
    const files = (await readdir('tests/smoke')).filter(name => name.endsWith('.test.mjs')).sort();
    assert.ok(files.length > 0, 'No smoke tests found');
    await run('Browser smoke tests', [
      '--test', '--test-concurrency=1', '--test-reporter=spec', ...files.map(name => 'tests/smoke/' + name),
    ]);
  }
  if (suite !== 'smoke') {
    await run('Cucumber acceptance tests', [
      'node_modules/@cucumber/cucumber/bin/cucumber.js',
      '--import', 'tests/bdd/steps.mjs', '--format', 'progress',
      ...(values.tags ? ['--tags', values.tags] : []), 'tests/bdd/*.feature',
    ]);
  }
  if (suite === 'all') {
    const demo = ['scripts/demos.mjs', '--url', origin + '/?q=low'];
    if (values.bundled) demo.push('--bundled');
    await run('Desktop project pads', demo);
    await run('Mobile project pads', [...demo, '--mobile', '--reduced']);
  }
} finally {
  await server.close();
}
