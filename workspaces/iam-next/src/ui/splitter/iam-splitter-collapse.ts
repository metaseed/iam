// `<iam-splitter-collapse>`: hides and shows the second pane of the `<iam-splitter>` it sits in (put it in the splitter
// with `slot="divider-end"`, below the grip). The chevron points the way the divider will move: `>` collapses the
// pane, `<` brings it back (down/up when the splitter is `vertical`). While collapsed it is the only control left on
// the divider, always visible.
//
//   <iam-splitter><iam-splitter-collapse slot="divider-end"></iam-splitter-collapse><div slot="start">…</div><div>…</div></iam-splitter>
import { t, tag, UIElement } from '@std-ui/core';
import { dividerButtonStyles } from './divider-button.ts';
import type { IamSplitter } from './iam-splitter.ts';

const CHEVRON = { right: 'M9 6l6 6-6 6', left: 'M15 6l-6 6 6 6', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6' };

@tag('iam-splitter-collapse')
export class IamSplitterCollapse extends UIElement {
	static override styles = dividerButtonStyles;

	protected override template() {
		return () => {
			const splitter = this.closest<IamSplitter>('iam-splitter');
			if (!splitter) return t``;
			const collapsed = splitter.collapsed.get();
			const vertical = splitter.vertical;
			const path = vertical ? (collapsed ? CHEVRON.up : CHEVRON.down) : collapsed ? CHEVRON.left : CHEVRON.right;
			const pane = vertical ? 'bottom' : 'right';
			const label = collapsed ? `Show the ${pane} pane` : `Hide the ${pane} pane`;
			return t`<button
				type="button"
				aria-expanded=${String(!collapsed)}
				aria-label=${label}
				title=${label}
				@click=${() => splitter.collapsed.set(!collapsed)}
			><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${path}/></svg></button>`;
		};
	}
}
