// Links to the sub pages; shown only when there are some.
import { render, t } from '@std-ui/core';
import type { Feature } from '../../feature.ts';
import './subpage.ts';

export const subpage: Feature = {
	name: 'subpage',
	widgetTags: ['iam-subpage'],
	widget: (article, { meta, docMeta, loadMetas, src }, before) => {
		if (!meta.subPage?.length) return;
		const titleOf = (id: number) => docMeta?.(id)?.title;
		const formatOf = (id: number) => docMeta?.(id)?.format;
		loadMetas?.(meta.subPage);
		const w = render(t`<iam-subpage .ids=${meta.subPage} .src=${src} .formatOf=${formatOf} .titleOf=${titleOf}></iam-subpage>`, article, { before });
		return () => w.dispose();
	},
};