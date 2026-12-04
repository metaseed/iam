// Placeholder for the Search page; the real page is ported in a later phase.
import { t, tag, UIElement } from '@std-ui/core';

@tag('iam-search')
export class SearchPage extends UIElement {
	protected override template() {
		return () => t`<h1>Search</h1><p>Not ported yet.</p>`;
	}
}
