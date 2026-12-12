// Links to the sub pages; shown when there are some, or in the editor (where one can be added).
import { render, t } from '@std-ui/core';
import type { Feature } from '../../feature.ts';
import './subpage.ts';

export const subpage: Feature = {
	name: 'subpage',
	widgetTags: ['iam-subpage'],
	widget: (article, { meta, docMeta, loadMetas, src, addSubPage, removeSubPage, docSearch }, before) => {
		if (!meta.subPage?.length && !addSubPage) return;
		const ids = meta.subPage ?? [];
		const titleOf = (id: number) => docMeta?.(id)?.title;
		const formatOf = (id: number) => docMeta?.(id)?.format;
		loadMetas?.(ids);
		const w = render(t`<iam-subpage .ids=${ids} .src=${src} .formatOf=${formatOf} .titleOf=${titleOf} .metaOf=${(id: number) => docMeta?.(id)} .addSubPage=${addSubPage} .removeSubPage=${removeSubPage} .docSearch=${docSearch}></iam-subpage>`, article, { before });
		return () => w.dispose();
	},
};
