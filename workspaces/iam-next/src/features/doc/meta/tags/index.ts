// The tags of the head meta (`tag: [a, b]`) as chips.
import { render, t } from '@std-ui/core';
import type { Feature } from '../../feature.ts';
import './tags.ts';

export const tags: Feature = {
	name: 'tags',
	widgetTags: ['iam-tags'],
	widget: (article, { meta, tag }, before) => {
		if (!meta.tag?.length) return;
		const w = render(t`<iam-tags .names=${meta.tag} .lookup=${tag}></iam-tags>`, article, { before });
		return () => w.dispose();
	},
};