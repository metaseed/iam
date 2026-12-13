// The tags of the head meta (`tag: [a, b]`) as chips; in the editor also with remove buttons, an add button and a tag editor.
import { render, t } from '@std-ui/core';
import type { Feature } from '../../feature.ts';
import './tags.ts';

export const tags: Feature = {
	name: 'tags',
	widgetTags: ['iam-tags'],
	widget: (article, { meta, tag, tags: actions, removeTag, docSearch }, before) => {
		if (!meta.tag?.length && !actions?.addTag) return;
		const w = render(t`<iam-tags .names=${meta.tag ?? []} .lookup=${tag} .actions=${actions} .removeTag=${removeTag} .docSearch=${docSearch}></iam-tags>`, article, { before });
		return () => w.dispose();
	},
};
