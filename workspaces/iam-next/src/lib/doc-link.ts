// Links to a doc. A doc is named by its source (`user/repo`) and its numeric id; a link without `src` means the default
// source, so old links and docs of the default repository keep their short form.
export function docHref(page: 'doc' | 'edit', id: number | string, format = 'md', src?: string, line?: number, ver?: string): string {
	const q = new URLSearchParams({ id: String(id), f: format });
	if (ver) q.set('ver', ver); // a commit sha: the doc page shows that version, read-only
	if (src) q.set('src', src.toLowerCase());
	if (line) q.set('line', String(line)); // 1-based; the editor opens there
	return `/${page}?${q.toString()}`;
}
