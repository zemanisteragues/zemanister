/** Follow static runtime edges without executing the game, loading a world, or starting Vite. */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { parseSync } from 'vite';

function dependencies(file) {
  const { module, errors } = parseSync(file, readFileSync(file, 'utf8'));
  assert.equal(errors.length, 0, `Cannot parse ${file}: ${errors[0]?.message}`);
  const requests = new Set();
  for (const { entries, moduleRequest } of module.staticImports) {
    // An empty list of bindings is a side-effect import.
    if (!entries.length || entries.some((entry) => !entry.isType)) requests.add(moduleRequest.value);
  }
  for (const { entries } of module.staticExports) {
    for (const entry of entries) {
      if (entry.moduleRequest && !entry.isType) requests.add(entry.moduleRequest.value);
    }
  }
  const paths = [];
  for (const request of requests) {
    if (!request.startsWith('.') || request.endsWith('.css')) continue;
    const target = join(dirname(file), request).replace(/\.[jt]s$/, '');
    const path = [target + '.ts', join(target, 'index.ts')].find(existsSync);
    assert.ok(path, `Cannot resolve ${request} from ${file}`);
    paths.push(path);
  }
  return paths;
}

test('rendering and performance modules avoid static runtime import cycles', () => {
  const roots = [
    'src/core/game.ts', 'src/core/quality.ts', 'src/core/resolution.ts', 'src/core/performance.ts', 'src/ui/debug.ts',
    'src/core/occlusion.ts', 'src/core/farcull.ts', 'src/world/terrain/tiles.ts',
    'src/vehicle/finish.ts', 'src/vehicle/plasma.ts', 'src/world/terrain/erosion.ts', 'src/world/terrain/surface.ts',
    'src/world/sky.ts', 'src/world/water.ts', 'src/worlds/ceres/pack/hop/asteroids.ts', 'src/worlds/earth/pack/wave.ts',
  ];
  for (const dir of ['src/render', 'src/expedition', 'src/world/sky', 'src/world/water', 'src/worlds/earth/pack/wave']) {
    for (const file of readdirSync(dir, { recursive: true })) {
      if (file.endsWith('.ts')) roots.push(join(dir, file));
    }
  }
  // Walk once per root but parse each file once. A cycle elsewhere in a world's data
  // only belongs to this check if there is a runtime path back to a rendering module.
  const graph = new Map();
  for (const root of roots) {
    const seen = new Set();
    function visit(file, path) {
      if (seen.has(file)) return;
      seen.add(file);
      if (!graph.has(file)) graph.set(file, dependencies(file));
      for (const next of graph.get(file)) {
        if (next === root) assert.fail(`Circular dependency: ${[...path, next].join(' -> ')}`);
        visit(next, [...path, next]);
      }
    }
    visit(root, [root]);
  }
});
