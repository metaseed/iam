// Create and update date, from the store's meta (read in the widget, so it updates when the meta changes).
import { render, t } from '@std-ui/core';
import type { Feature } from '../../feature.ts';
import './version.ts';

export const version: Feature = {
	name: 'version',
	widgetTags: ['iam-version'],
	widget: (article, { meta, session }, before) => {
		const id = session?.key.id;
		if (!session || id === undefined) return; // a doc that is not saved yet has no dates or history
		const history = () => session.history();
		const openVersion = (sha: string) => session.openVersion(sha);
		const w = render(t`<iam-version .meta=${session.metaSignal(id)} .author=${meta.author} .history=${history} .openVersion=${openVersion}></iam-version>`, article, { before });
		return () => w.dispose();
	},
};
