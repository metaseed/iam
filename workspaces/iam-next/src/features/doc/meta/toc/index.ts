// The table of contents widget, for every doc that has an `<h1>` and sub headings (as in the old app's
// `prepareTitleAndToc`); a `no-toc` class on the h1 turns it off. The widget gets all the headings, the h1 included
// (the panel's title).
import { render, t } from '@std-ui/core';
import type { Feature } from '../../feature.ts';
import { collectHeadings, hasNoToc } from './headings.ts';
import './toc.ts';

export { collectHeadings } from './headings.ts';

export const toc: Feature = {
	name: 'toc',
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