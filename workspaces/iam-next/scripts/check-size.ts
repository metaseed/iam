// Size budget of the production build: what a first visit downloads before the app can start (the entry script, the
// chunks the entry preloads, and the css), gzipped. Lazy chunks (editor, mermaid, KaTeX, ...) are listed for information
// and do not fail the check. Exit code 0 = within budget, 1 = over budget, 2 = no build.
//
//   npm run build && npm run size            (reads dist/)
//   node scripts/check-size.ts <dir>         another build folder
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Budget in kB gzip. Measured Dec 9 2026: javascript about 28, css about 11. */
const BUDGET_KB = { js: 40, css: 16 };

const dir = process.argv[2] ?? new URL('../dist', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const indexHtml = join(dir, 'index.html');
if (!existsSync(indexHtml)) {
	console.error(`no build in ${dir}: run "npm run build" first`);
	process.exit(2);
}

const gzKb = (file: string): number => gzipSync(readFileSync(file)).length / 1024;
const html = readFileSync(indexHtml, 'utf8');
const refs = (re: RegExp): string[] => [...html.matchAll(re)].map((m) => m[1]!.replace(/^\//, ''));
const startupJs = [...new Set([...refs(/<script[^>]*\ssrc="([^"]+\.js)"/g), ...refs(/<link[^>]*rel="modulepreload"[^>]*\shref="([^"]+\.js)"/g)])];
const startupCss = refs(/<link[^>]*rel="stylesheet"[^>]*\shref="([^"]+\.css)"/g);

const sum = (files: string[]): number => files.reduce((n, f) => n + gzKb(join(dir, f)), 0);
const js = sum(startupJs);
const css = sum(startupCss);

console.log(`startup javascript: ${js.toFixed(1)} kB gzip (budget ${BUDGET_KB.js}) in ${startupJs.length} file(s)`);
console.log(`startup css:        ${css.toFixed(1)} kB gzip (budget ${BUDGET_KB.css}) in ${startupCss.length} file(s)`);

const assets = join(dir, 'assets');
const startup = new Set(startupJs.map((f) => f.replace(/^assets\//, '')));
const lazy = readdirSync(assets)
	.filter((f) => f.endsWith('.js') && !startup.has(f))
	.map((f) => ({ f, raw: statSync(join(assets, f)).size / 1024, gz: gzKb(join(assets, f)) }))
	.sort((a, b) => b.gz - a.gz)
	.slice(0, 8);
console.log('largest lazy chunks (loaded on demand, not part of the budget):');
for (const c of lazy) console.log(`  ${c.f.padEnd(44)} ${c.raw.toFixed(0).padStart(5)} kB  ${c.gz.toFixed(0).padStart(4)} kB gzip`);

const over = [js > BUDGET_KB.js && 'javascript', css > BUDGET_KB.css && 'css'].filter(Boolean);
if (over.length) {
	console.error(`over budget: ${over.join(', ')}`);
	process.exit(1);
}
console.log('within budget');
