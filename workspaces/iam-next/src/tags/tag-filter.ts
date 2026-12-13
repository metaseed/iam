// Which tags the "find or create a tag" input shows, and whether what was typed can make a new tag. Pure, so it is easy to test.
import type { Tag } from '../store/doc-store.ts';

export interface TagMatches {
	/** The tags whose name contains the typed text (case does not matter), without the ones in `used`. */
	options: Tag[];
	/** The typed text, trimmed. */
	typed: string;
	/** A name was typed that no tag has and that is not in `used`. */
	canCreate: boolean;
}

export function matchTags(all: readonly Tag[], used: readonly string[], filter: string): TagMatches {
	const taken = new Set(used);
	const typed = filter.trim();
	const needle = typed.toLowerCase();
	const options = all.filter((tg) => !taken.has(tg.name) && tg.name.toLowerCase().includes(needle));
	const canCreate = !!typed && !taken.has(typed) && !all.some((tg) => tg.name === typed);
	return { options, typed, canCreate };
}
