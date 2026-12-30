import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Rapier's compatibility build ships the same WebAssembly twice, as a file and
 * as a base64 string in its JS initializer. Give wasm-bindgen the file URL so
 * it can use instantiateStreaming and its own fallback for non-WASM MIME types.
 * Keep the installed package intact for the dev server and Node tests.
 */
export function physicsBuild(): Plugin {
  return {
    name: 'rapier-external-wasm',
    apply: 'build',
    enforce: 'pre',
    async transform(code, id) {
      if (!id.endsWith('/@dimforge/rapier3d-compat/dist/rapier.mjs')) return;
      const file = 'rapier_wasm3d_bg.wasm';
      const binary = await readFile(join(dirname(id), file));
      // Match the public wasm-bindgen input, independent of minified variable names.
      // Fail explicitly if a dependency upgrade changes its format or the two copies diverge.
      const input = /module_or_path:\s*[\w$]+\.toByteArray\(["']([\w+/=]+)["']\)\.buffer/.exec(code);
      if (!input || input[1] !== binary.toString('base64')) {
        this.error('Rapier initializer and companion WebAssembly file do not match. Review the installed package.');
      }
      // Vite hashes the asset and makes the URL relative to the chunk for subfolder deployments.
      return {
        code: `import rapierWasmUrl from './${file}?url';\n` + code.replace(input[0], 'module_or_path:rapierWasmUrl'),
        map: null,
      };
    },
  };
}
