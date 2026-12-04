// Placeholder for the Explore page; the real page is ported in a later phase.
import { t, tag, UIElement } from '@std-ui/core';

@tag('iam-explore')
export class ExplorePage extends UIElement {
	protected override template() {
		return () => t`<h1>Explore</h1><p>Not ported yet.</p>`;
	}
}
