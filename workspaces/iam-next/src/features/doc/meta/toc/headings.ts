import { slugify, type TocItem } from '../../../../markdown/slug.ts';

const NO_TOC = /no-?toc/i;
export const hasNoToc = (el: Element): boolean => NO_TOC.test(el.className);

/**
 * The headings of a rendered doc, read from the live DOM like the old `TocService.findTocHeadings`, so headings written
 * as raw html count too. Skips `no-toc` headings; a heading without an id gets a unique one (set on the element).
 */
export function collectHeadings(article: ParentNode): TocItem[] {
	const headings = [...article.querySelectorAll<HTMLHeadingElement>('h1,h2,h3,h4,h5,h6')].filter((h) => !hasNoToc(h));
	const used = new Set(headings.map((h) => h.id).filter(Boolean));
	return headings.map((h) => {
		const clone = h.cloneNode(true) as HTMLElement;
		clone.querySelectorAll('.deep-link').forEach((a) => a.remove());
		const text = (clone.textContent ?? '').trim();
		if (!h.id) {
			const base = slugify(text);
			let id = base;
			for (let n = 1; used.has(id); n++) id = `${base}-${n}`;
			h.id = id;
			used.add(id);
		}
		return { level: Number(h.tagName.slice(1)), id: h.id, text };
	});
}