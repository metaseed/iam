// `snackbar` on the `popover` attribute (no Web Awesome). One stack element in the top layer, created on first use;
// each message is a child with `role="status"`. Same call shape as `snackbar.ts`; styles are in `base.css`.

export interface SnackbarOptions {
	variant?: 'neutral' | 'success' | 'danger';
	/** ms before auto-dismiss; 0 keeps it until dismissed. Default 4000. */
	duration?: number;
	action?: { label: string; run: () => void };
}

let stack: HTMLElement | undefined;

function ensureStack(): HTMLElement {
	if (!stack || !stack.isConnected) {
		stack = document.createElement('div');
		stack.className = 'iam-snackbar-stack iam-ui';
		stack.popover = 'manual'; // not light-dismissed, we close it when it is empty
		document.body.append(stack);
	}
	return stack;
}

export function snackbar(message: string, { variant = 'neutral', duration = 4000, action }: SnackbarOptions = {}): void {
	const host = ensureStack();
	const item = document.createElement('div');
	item.className = `iam-snackbar ${variant}`;
	item.setAttribute('role', variant === 'danger' ? 'alert' : 'status');
	const text = document.createElement('span');
	text.textContent = message;
	item.append(text);

	let timer: ReturnType<typeof setTimeout> | undefined;
	const dismiss = (): void => {
		clearTimeout(timer);
		item.remove();
		if (!host.childElementCount && host.matches(':popover-open')) host.hidePopover();
	};
	if (action) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'text';
		button.textContent = action.label;
		button.addEventListener('click', () => {
			action.run();
			dismiss();
		});
		item.append(button);
	}
	host.append(item);
	if (!host.matches(':popover-open')) host.showPopover();
	if (duration > 0) timer = setTimeout(dismiss, duration);
}
