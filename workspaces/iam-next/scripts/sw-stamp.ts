// Vite plugin: stamps `dist/sw.js` after the build. `__BUILD_ID__` becomes a hash of the emitted file names (they carry
// content hashes, so any change gives a new id and a changed `sw.js`, which is how browsers detect an update) and
// `'__PRECACHE__'` becomes the list of files the shell needs: the entry chunk, its static imports and its css.
// Lazy chunks (pages, mermaid, katex) are not listed: they are cached the first time they are used.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';

export function precacheList(bundle: Record<string, { type: string; fileName: string; isEntry?: boolean; imports?: string[]; viteMetadata?: { importedCss: Set<string> } }>): string[] {
	const out = new Set<string>();
	const add = (name: string): void => {
		const item = bundle[name];
		if (!item || out.has(name)) return;
		out.add(name);
		if (item.type !== 'chunk') return;
		for (const i of item.imports ?? []) add(i);
		for (const css of item.viteMetadata?.importedCss ?? []) out.add(css);
	};
	for (const item of Object.values(bundle)) if (item.type === 'chunk' && item.isEntry) add(item.fileName);
	return [...out].sort();
}

/** Every other emitted js, css and font file (lazy pages, mermaid, katex): fetched in the background after install, so a first visit works offline later. */
export function lazyList(names: string[], shell: string[]): string[] {
	const inShell = new Set(shell);
	return names.filter((n) => n.startsWith('assets/') && /\.(js|css|woff2)$/.test(n) && !inShell.has(n)).sort();
}

export function stamp(source: string, files: string[], names: string[]): string {
	const id = createHash('sha256').update([...names].sort().join('\n')).digest('hex').slice(0, 12);
	return source
		.replace(/'__BUILD_ID__'/, JSON.stringify(id))
		.replace(/'__PRECACHE__'/, JSON.stringify(files))
		.replace(/'__LAZY__'/, JSON.stringify(lazyList(names, files)));
}

export const swStamp = (): Plugin => ({
	name: 'iam-sw-stamp',
	apply: 'build',
	async writeBundle(options, bundle) {
		const dir = options.dir ?? 'dist';
		const file = join(dir, 'sw.js');
		const source = await readFile(file, 'utf8').catch(() => undefined);
		if (source === undefined) return;
		await writeFile(file, stamp(source, precacheList(bundle as never), Object.keys(bundle)));
	},
});
