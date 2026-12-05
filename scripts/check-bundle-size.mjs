// Fails when the first chunk of the app (dist/assets/index-*.js) passes the
// limit Vite only warns about (audit 2026-12-05, FE-11): the next medium
// feature would cross it with nobody noticing. Run after a build; CI runs it
// after the e2e, whose web server already built dist/.
//   node scripts/check-bundle-size.mjs
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LIMIT_KB = 1200; // vite.config.ts chunkSizeWarningLimit (kB = 1000 bytes, as Vite counts)
const dir = fileURLToPath(new URL('../dist/assets/', import.meta.url));
const entries = readdirSync(dir).filter((f) => /^index-[\w-]+\.js$/.test(f));
if (entries.length === 0) {
  console.error('No dist/assets/index-*.js: build first (npm run build).');
  process.exit(1);
}
let failed = false;
for (const f of entries) {
  const kb = statSync(dir + f).size / 1000;
  const line = `${f}: ${kb.toFixed(0)} kB of ${LIMIT_KB} kB`;
  if (kb > LIMIT_KB) { console.error(`Too big: ${line}`); failed = true; } else console.log(line);
}
process.exit(failed ? 1 : 0);
