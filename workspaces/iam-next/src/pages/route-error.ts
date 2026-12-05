// Shown by `<std-outlet>` when a route fails to load (a lazy chunk that throws or cannot be fetched, a failing
// loader). Without it the outlet stays empty and nothing is logged. Eagerly loaded, because the failure may be the
// page chunk itself.
import { state, t, tag, UIElement } from '@std-ui/core';
import { Logger } from '../lib/logger.ts';

const log = Logger('route');

@tag('iam-route-error')
export class RouteError extends UIElement {
	readonly #error = state<unknown>(undefined);

	/** Set by the outlet after the element is attached, so it has to be reactive. */
	get error(): unknown {
		return this.#error.get();
	}
	set error(value: unknown) {
		if (value !== undefined && value !== this.#error.peek()) log.error('Page failed to load', value);
		this.#error.set(value);
	}

	protected override template() {
		return () => {
			const e = this.error;
			const message = e instanceof Error ? e.message : String(e ?? '');
			return t`
				<wa-callout variant="danger">
					<strong>This page could not be loaded.</strong>
					<p>${message}</p>
					<a href="" @click=${(ev: Event) => { ev.preventDefault(); location.reload(); }}>Reload</a>
					· <a href="/home">Go home</a>
				</wa-callout>`;
		};
	}
}
