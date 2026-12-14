// The label of a source on a doc card (the repository name), shown only when several sources are in use. Reactive:
// read it in a template and it fills in once the sources are known.
import { state } from '@std-ui/core';
import { sourceKey } from '../config.ts';
import { repos } from '../services/repos.ts';

const known = state<{ first: string; many: boolean } | undefined>(undefined);
let asked = false;

/** `src` is the `user/repo` of the doc; absent: the default source. Empty text when there is one source only. */
export function sourceLabel(src?: string): string {
	if (!asked) {
		asked = true;
		repos.sources().then(
			(sources) => known.set({ first: sources[0] ? sourceKey(sources[0]) : '', many: sources.length > 1 }),
			() => undefined,
		);
	}
	const k = known.get();
	if (!k?.many) return '';
	const key = src ?? k.first;
	return key.split('/')[1] ?? key;
}
