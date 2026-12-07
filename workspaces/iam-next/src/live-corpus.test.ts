// Render every doc of the real data repo and report problems. Read-only, needs no token (raw files), skipped unless
// IAM_LIVE_CORPUS=1 so normal runs never touch the network:
//
//   $env:IAM_LIVE_CORPUS=1; npx vitest run src/live-corpus.test.ts
//
// Optional: IAM_LIVE_CORPUS_MAX (highest id to probe, default 400). This checks that the pipeline does not throw and
// that no error markers show up. It cannot judge visual parity with the Angular viewer; that stays a manual check.
import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './markdown/render.ts';

const enabled = process.env['IAM_LIVE_CORPUS'] === '1';
const max = Number(process.env['IAM_LIVE_CORPUS_MAX'] ?? 400);
const base = 'https://raw.githubusercontent.com/metasong/iam-data/master/documents';

const markers = ['math-error', 'lisp-error', 'mermaid-error'];

async function fetchDoc(id: number): Promise<string | undefined> {
	const res = await fetch(`${base}/${id}.md`);
	if (res.status === 404) return undefined;
	if (!res.ok) throw new Error(`doc ${id}: HTTP ${res.status}`);
	return res.text();
}

describe.skipIf(!enabled)('live corpus (read only)', () => {
	it('renders every doc without throwing or error markers', { timeout: 300_000 }, async () => {
		const ids = Array.from({ length: max }, (_, i) => i + 1);
		const failures: string[] = [];
		const slow: { id: number; ms: number }[] = [];
		let rendered = 0;
		let next = 0;

		async function worker() {
			while (next < ids.length) {
				const id = ids[next++]!;
				let source: string | undefined;
				try {
					source = await fetchDoc(id);
				} catch (e) {
					failures.push(`${id}: fetch failed: ${(e as Error).message}`);
					continue;
				}
				if (source === undefined) continue;
				const t0 = performance.now();
				try {
					const { html } = renderMarkdown(source);
					rendered++;
					if (!html.trim() && source.trim()) failures.push(`${id}: empty output for non-empty source`);
					for (const m of markers) if (html.includes(m)) failures.push(`${id}: contains ${m}`);
					if (html.includes('*(') && !html.includes('lisp')) {
						// an unevaluated inline lisp marker usually means the rule did not run
						if (/\*\([^)]*\)\*/.test(html.replace(/<(pre|code)[\s\S]*?<\/\1>/g, ''))) failures.push(`${id}: raw *( )* left`);
					}
				} catch (e) {
					failures.push(`${id}: render threw: ${(e as Error).message}`);
				}
				const ms = performance.now() - t0;
				if (ms > 500) slow.push({ id, ms: Math.round(ms) });
			}
		}

		await Promise.all(Array.from({ length: 8 }, worker));
		console.log(`rendered ${rendered} docs (ids 1..${max}); slow (>500 ms):`, slow);
		if (failures.length) console.log('problems:\n' + failures.sort().join('\n'));
		expect(rendered).toBeGreaterThan(0);
		expect(failures).toEqual([]);
	});
});
