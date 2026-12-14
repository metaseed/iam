// Navigation for the whole app: one place that knows the router, so pages and sessions never look for it in the DOM.
// The app shell registers the router when it starts; without one (tests, a page opened alone) it is a plain page load.
import type { createRouter } from '@std-ui/router';

type Router = ReturnType<typeof createRouter>;

let current: Router | undefined;

export const nav = {
	/** Set by the app shell; `undefined` when it goes away. */
	use(router: Router | undefined): void {
		current = router;
	},
	/** The router, for what needs more than `go` (guards on leaving a page). */
	get router(): Router | undefined {
		return current;
	},
	/** Goes to an app url through the router; `replace` swaps the current history entry. */
	go(url: string, options?: { replace?: boolean }): void {
		if (current) current.navigate(url, options);
		else location.assign(url);
	},
};
