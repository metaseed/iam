// `<iam-pull-refresh>`: pull-to-refresh by touch for the page it is placed in. It draws nothing itself; while it is
// connected, dragging down from the top of the page moves the content down and shows the round indicator (see
// `pull-to-refresh.ts` for the gesture and the look). On a release past the threshold it fires `refresh`; give the
// event the work to wait for and the indicator keeps spinning until it settles (at least 0.9 s):
//
//   <iam-pull-refresh @refresh=${(e: PullRefreshEvent) => e.detail.wait(list.refresh())}></iam-pull-refresh>
//
// Attributes (read when the element connects): `content` (selector of the element that moves, default `main`),
// `top-bar` (selector of a fixed bar the indicator sits below, default `.top-bar`), `threshold` (px of resisted pull
// that arms, 72), `hold` (px the content rests down while loading, 56), `min-show` (ms the loading state shows at
// least, 900), `size` (indicator diameter in px, 42). Example: `<iam-pull-refresh threshold="90" min-show="600">`. The element can sit in a keep-alive page: it stops listening when the page
// is detached and starts again when it is back. Needs `overscroll-behavior-y: contain` on `html` (set in `styles.css`)
// so the browser's own pull-to-reload stays out.
import { attribute, state, t, tag, UIElement } from '@std-ui/core';
import { pullToRefresh } from './pull-to-refresh.ts';

export type PullRefreshEvent = CustomEvent<{ wait(work: void | Promise<unknown>): void }>;

@tag('iam-pull-refresh')
export class PullRefresh extends UIElement {
	@attribute() readonly content = state('main');
	@attribute({ name: 'top-bar' }) readonly topBar = state('.top-bar');
	/** Resisted pull distance (px) at which a release refreshes. */
	@attribute({ type: Number }) readonly threshold = state(90);
	/** Where the content rests while loading (px). */
	@attribute({ type: Number }) readonly hold = state(56);
	/** The loading state shows at least this long (ms). */
	@attribute({ name: 'min-show', type: Number }) readonly minShow = state(900);
	/** Indicator diameter (px). */
	@attribute({ type: Number }) readonly size = state(42);

	#stop?: () => void;

	protected override connect(): void {
		this.#stop = pullToRefresh(
			() => {
				const work: Promise<unknown>[] = [];
				this.dispatchEvent(new CustomEvent('refresh', {
					bubbles: true,
					detail: { wait: (w: void | Promise<unknown>) => { if (w) work.push(Promise.resolve(w)); } },
				}));
				return Promise.all(work);
			},
			{ content: this.content.peek(), topBar: this.topBar.peek(), threshold: this.threshold.peek(), hold: this.hold.peek(), minShow: this.minShow.peek(), size: this.size.peek() },
		);
	}

	protected override disconnect(): void {
		this.#stop?.();
		this.#stop = undefined;
	}

	protected override template() {
		return () => t``;
	}
}
