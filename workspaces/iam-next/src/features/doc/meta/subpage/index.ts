// Links to the sub pages; shown when there are some, or in the editor (where one can be added).
import { render, t } from '@std-ui/core';
import type { Feature } from '../../feature.ts';
import './subpage.ts';

export const subpage: Feature = {
	name: 'subpage',
	widgetTags: ['iam-subpage'],
	widget: (article, { meta, session }, before) => {
		const actions = session?.actions;
		if (!meta.subPage?.length && !actions) return;
		const ids = meta.subPage ?? [];
		const titleOf = (id: number) => session?.docMeta(id)?.title;
		const formatOf = (id: number) => session?.docMeta(id)?.format;
		session?.loadMetas(ids);
		const w = render(t`<iam-subpage .ids=${ids} .src=${session?.key.src} .formatOf=${formatOf} .titleOf=${titleOf} .metaOf=${(id: number) => session?.docMeta(id)} .addSubPage=${actions?.addSubPage} .removeSubPage=${actions?.removeSubPage} .docSearch=${actions?.docSearch}></iam-subpage>`, article, { before });
		return () => w.dispose();
	},
};
