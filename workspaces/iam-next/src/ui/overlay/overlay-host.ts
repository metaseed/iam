// Where overlay content that must stay clickable (a snackbar) goes while a modal is open.
//
// A modal dialog makes everything outside it inert, even the top layer, so a message shown on the page behind it could
// not be clicked (the click would only close the dialog). A modal therefore registers an element of its own as an
// "overlay host"; whoever shows such content asks for the topmost host and renders there, and has no need to know what
// the modal is made of. No host: the page itself.

const hosts: HTMLElement[] = [];
const listeners = new Set<() => void>();

const changed = (): void => listeners.forEach((run) => run());

/** Makes `el` the topmost host until the returned function is called. */
export function registerOverlayHost(el: HTMLElement): () => void {
	hosts.push(el);
	changed();
	return () => {
		const i = hosts.lastIndexOf(el);
		if (i < 0) return;
		hosts.splice(i, 1);
		changed();
	};
}

/** The element overlay content belongs in right now, or `undefined` for the page. */
export function topOverlayHost(): HTMLElement | undefined {
	return hosts.at(-1);
}

/** Called when the topmost host may have changed (one opened or closed). Returns the way to stop. */
export function onOverlayHostChange(run: () => void): () => void {
	listeners.add(run);
	return () => void listeners.delete(run);
}
