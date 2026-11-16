// Texto Normal / Grande (audit 2026-11-15 FE-4): every letter size of the
// scale goes through var(--fs-N) (rem, in tokens.css), so <html>'s
// font-size makes the whole app bigger. Rewrites `fontSize: 15` and both
// sides of `fontSize: a ? 17 : 15` in src/**/*.tsx, and `font-size: 13px`
// in src/**/*.css. Safe to run again (on a merge conflict: take either side
// and re-run). Sizes over 36 (hero figures) and the landing stay in px.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SCALE = new Set(['12', '13', '15', '17', '22', '34']);
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (!p.includes('/landing')) walk(p); }
    else if (/\.(tsx|css)$/.test(name)) files.push(p);
  }
})('src');

let changed = 0;
for (const file of files) {
  const src = readFileSync(file, 'utf8');
  let out;
  if (file.endsWith('.css')) {
    out = src.replace(/font-size:(\s*)(\d+)px/g, (m, sp, n) => (SCALE.has(n) ? `font-size:${sp}var(--fs-${n})` : m));
  } else {
    out = src.replace(/fontSize: ([^,}\n]+)/g, (m, expr) =>
      `fontSize: ${expr.replace(/(^|[?:]\s*)(\d+)(?=\s*(?:[:)]|$))/g, (n, pre, num) => (SCALE.has(num) ? `${pre}'var(--fs-${num})'` : n))}`);
  }
  if (out !== src) { writeFileSync(file, out); changed++; }
}
console.log(`font-size-to-rem: ${changed} files`);
