// The tags of the head meta (`tag: [a, b]`) as chips; in the editor also with remove buttons, an add button and a tag editor.
import { render, t } from '@std-ui/core';
import type { Feature } from '../../feature.ts';
import './tags.ts';

export const tags: Feature = {
	name: 'tags',
	widgetTags: ['iam-tags'],
	widget: (article, { meta, session }, before) => {
		const actions = session?.actions;
		if (!meta.tag?.length && !actions?.tags.addTag) return;
		const lookup = (name: string) => session?.tag(name);
		const w = render(t`<iam-tags .names=${meta.tag ?? []} .lookup=${lookup} .actions=${actions?.tags} .removeTag=${actions?.removeTag} .docSearch=${actions?.docSearch}></iam-tags>`, article, { before });
		return () => w.dispose();
	},
};
