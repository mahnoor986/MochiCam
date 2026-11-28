// copies MediaPipe's library and WebAssembly files from node_modules into public/mediapipe so the site can serve them itself
// (face filters then never need to reach another website). runs after `npm install` / `npm ci`.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const pkg = join(root, 'node_modules', '@mediapipe', 'tasks-vision');
const out = join(root, 'public', 'mediapipe');
const to = join(out, 'wasm');

if (!existsSync(from)) {
  console.warn('[mochicam] @mediapipe/tasks-vision is not installed yet; skipping the wasm copy');
} else {
  mkdirSync(to, { recursive: true });
  // the plain (non-module) build is the one FilesetResolver loads
  for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) copyFileSync(join(from, f), join(to, f));
  // the library itself is served as a plain file too: Metro can't bundle it (it uses a dynamic import() of a variable)
  copyFileSync(join(pkg, 'vision_bundle.mjs'), join(out, 'vision_bundle.mjs'));
  console.log('[mochicam] copied MediaPipe files to public/mediapipe');
}
