// Heading ids and the toc item type: tiny and dependency free, so features can use them without importing the renderer.
export interface TocItem {
	/** 1-6 */
	level: number;
	id: string;
	text: string;
}

/** Heading text to an id: lower case, spaces to `-`, letters (any script), digits, `_` and `-` kept. */
export function slugify(text: string): string {
	return text.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '') || 'section';
}
