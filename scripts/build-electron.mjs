// Bundles the Windows app's main process (engine + Wi-Fi server) into build/electron.
import { build } from 'esbuild';
import fs from 'node:fs';
fs.mkdirSync('build/electron', { recursive: true });
const common = { bundle: true, platform: 'node', format: 'cjs', target: 'node20', external: ['electron'], sourcemap: false, logLevel: 'info' };
await build({ ...common, entryPoints: ['electron/main.ts'], outfile: 'build/electron/main.js' });
await build({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'build/electron/preload.js' });
fs.copyFileSync('node_modules/sql.js/dist/sql-wasm.wasm', 'build/electron/sql-wasm.wasm');
