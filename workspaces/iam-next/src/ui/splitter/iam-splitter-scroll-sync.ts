// `<iam-splitter-scroll-sync>`: a toggle for syncing the scrolling of the two panes, meant for the divider of an
// `<iam-splitter>` (put it in the splitter with `slot="divider"`). It only holds the on/off state; whoever syncs the
// scrolling reads `synced` or listens for `iam-splitter-scroll-sync` (bubbles, detail = the new `synced` value).
//
//   <iam-splitter><iam-splitter-scroll-sync slot="divider"></iam-splitter-scroll-sync><div slot="start">…</div><div>…</div></iam-splitter>
import { css, state, t, tag, UIElement } from '@std-ui/core';

@tag('iam-splitter-scroll-sync')
export class IamSplitterScrollSync extends UIElement {
	static override styles = css`
		:host { display: block; }
		button {
			display: grid;
			place-items: center;
			width: 1.5rem;
			height: 1.5rem;
			padding: 0;
			border: 1px solid var(--iam-divider);
			border-radius: 50%;
			background: var(--iam-surface-2);
			color: var(--iam-on-surface-muted);
			cursor: pointer;
		}
		button[aria-pressed='true'] { color: var(--iam-primary); }
		svg { width: 0.9rem; height: 0.9rem; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
		.slash { display: none; }
		button[aria-pressed='false'] .slash { display: inline; }
	`;

	/** Whether the panes scroll together; off by default. */
	readonly synced = state(false);

	protected override template() {
		return () => {
			const on = this.synced.get();
			const label = on ? 'Scroll sync is on: click to turn it off' : 'Scroll sync is off: click to turn it on';
			return t`<button
				type="button"
				aria-pressed=${String(on)}
				aria-label=${label}
				title=${label}
				@click=${() => {
					this.synced.set(!on);
					this.dispatchEvent(new CustomEvent('iam-splitter-scroll-sync', { detail: !on, bubbles: true }));
				}}
			><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/><line class="slash" x1="3" y1="3" x2="21" y2="21"/></svg></button>`;
		};
	}
}
