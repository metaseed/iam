// Create and update date, from the store's meta (read in the widget, so it updates when the meta changes).
import { render, t } from '@std-ui/core';
import type { Feature } from '../../feature.ts';
import './version.ts';

export const version: Feature = {
	name: 'version',
	widgetTags: ['iam-version'],
	widget: (article, { id, metaSignal, history, openVersion }, before) => {
		if (id === undefined || !metaSignal) return;
		const w = render(t`<iam-version .meta=${metaSignal(id)} .history=${history} .openVersion=${openVersion}></iam-version>`, article, { before });
		return () => w.dispose();
	},
};