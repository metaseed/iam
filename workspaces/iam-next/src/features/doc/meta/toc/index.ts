// The table of contents widget, for every doc that has an `<h1>` and sub headings (as in the old app's
// `prepareTitleAndToc`); a `no-toc` class on the h1 turns it off. The widget gets all the headings, the h1 included
// (the panel's title).
import { css, render, t } from '@std-ui/core';
import type { Feature } from '../../feature.ts';
import { collectHeadings, hasNoToc } from './headings.ts';
import { tocMarkdown } from './markdown.ts';
import './toc.ts';

export { collectHeadings } from './headings.ts';

// `[[toc]]` in the text: the list of headings at that place.
const styles = css`
	/* A card titled "Contents" (with a list icon and a fold arrow). Every entry is a link, and the level shows three ways:
	   indent under its own rail, colour (accent, normal, muted) and size. Hover gives a highlighted row with an arrow. */
	.table-of-contents { display: block; box-sizing: border-box; width: fit-content; min-width: min(100%, 18rem); max-width: min(100%, 44rem); margin-block: 1rem; padding: var(--ui-space-2) var(--ui-space-3); font-size: .9em; background: var(--ui-surface-2); border: 1px solid var(--ui-divider); border-radius: var(--ui-radius-m); }
	.table-of-contents summary { display: flex; align-items: center; gap: .5rem; padding-block: 2px; font-weight: 600; color: var(--ui-on-surface); cursor: pointer; list-style: none; user-select: none; }
	.table-of-contents summary::-webkit-details-marker { display: none; }
	.table-of-contents summary svg { width: 18px; height: 18px; fill: currentColor; color: var(--ui-primary); }
	.table-of-contents summary::after { content: ''; margin-inline-start: auto; width: .45em; height: .45em; border: solid currentColor; border-width: 0 2px 2px 0; transform: rotate(45deg) translate(-2px, -2px); transition: transform .15s; opacity: .6; }
	.table-of-contents details[open] > summary::after { transform: rotate(-135deg) translate(-2px, -2px); }
	.table-of-contents ul { list-style: none; margin: 0; padding: 0; }
	.table-of-contents details > ul { margin-top: .35rem; padding-top: .35rem; border-top: 1px solid var(--ui-divider); }
	.table-of-contents li { margin: 0; padding: 0; }
	/* deeper levels hang from a rail of their own */
	.table-of-contents li > ul { margin-inline-start: .55rem; padding-inline-start: .65rem; border-inline-start: 1px solid var(--ui-divider); }
	.table-of-contents a { display: flex; align-items: baseline; gap: .4rem; margin-block: 1px; padding: 3px 6px; border-radius: 4px; text-decoration: none; overflow-wrap: anywhere; color: var(--ui-on-surface); }
	.table-of-contents a::after { content: '→'; margin-inline-start: auto; opacity: 0; transition: opacity .1s; }
	.table-of-contents a:hover, .table-of-contents a:focus-visible { background: color-mix(in srgb, var(--ui-primary) 12%, transparent); color: var(--ui-primary); }
	.table-of-contents a:hover::after, .table-of-contents a:focus-visible::after { opacity: .8; }
	.table-of-contents details > ul > li > a { font-weight: 500; color: var(--ui-primary); }
	.table-of-contents li li > a { font-size: .95em; }
	.table-of-contents li li li > a { font-size: .9em; color: var(--ui-on-surface-muted); }
	@media print { .table-of-contents { break-inside: avoid; } .table-of-contents a::after { display: none; } }
`;

export const toc: Feature = {
	name: 'toc',
	markdown: tocMarkdown,
	styles,
	widgetTags: ['iam-toc'],
	widget: (article, _doc, before) => {
		const h1 = article.querySelector('h1');
		if (!h1 || hasNoToc(h1)) return;
		const items = collectHeadings(article);
		if (!items.some((i) => i.level > 1)) return;
		const w = render(t`<iam-toc .items=${items} .root=${article}></iam-toc>`, article, { before });
		return () => w.dispose();
	},
};