// `confirm` / `alert` on a native <dialog> (no Web Awesome). Same call shape as `dialogs.ts`, so pages can switch by
// changing the import. The browser provides the focus trap, Escape and the backdrop; styles are in `base.css`.

export interface ConfirmOptions {
	title?: string;
	ok?: string;
	cancel?: string;
	/** `danger` styles the OK button as destructive. */
	variant?: 'primary' | 'danger';
}

function open(message: string, title: string, buttons: Array<{ text: string; cls: string; value: boolean }>): Promise<boolean> {
	return new Promise((resolve) => {
		const dialog = document.createElement('dialog');
		dialog.className = 'iam-dialog iam-ui';
		if (title) {
			const h = document.createElement('h2');
			h.textContent = title;
			dialog.append(h);
			dialog.setAttribute('aria-labelledby', (h.id = `dlg-${crypto.randomUUID()}`));
		}
		const p = document.createElement('p');
		p.textContent = message;
		const footer = document.createElement('footer');
		for (const b of buttons) {
			const btn = document.createElement('button');
			btn.type = 'button';
			btn.className = b.cls;
			btn.textContent = b.text;
			btn.addEventListener('click', () => dialog.close(String(b.value)));
			footer.append(btn);
		}
		dialog.append(p, footer);
		// Escape, and `close()` without a value, count as "no".
		dialog.addEventListener('close', () => {
			resolve(dialog.returnValue === 'true');
			dialog.remove();
		});
		document.body.append(dialog);
		dialog.showModal();
	});
}

/** Resolves `true` on OK, `false` on Cancel or Escape. */
export function confirm(message: string, { title = '', ok = 'OK', cancel = 'Cancel', variant = 'primary' }: ConfirmOptions = {}): Promise<boolean> {
	return open(message, title, [
		{ text: cancel, cls: 'text', value: false },
		{ text: ok, cls: variant, value: true },
	]);
}

export interface Sheet {
	/** Resolves after the sheet has closed. */
	closed: Promise<void>;
	close(): void;
}

/** A panel on a native <dialog>: `placement` `bottom` is the bottom sheet, `start` the side drawer on the left, `end` on the right. */
export function panel(content: Node | string, label = '', placement: 'bottom' | 'start' | 'end' = 'bottom'): Sheet {
	const dialog = document.createElement('dialog');
	dialog.className = `iam-dialog iam-ui iam-panel ${placement}`;
	dialog.setAttribute('aria-label', label);
	const body = document.createElement('div');
	body.append(content);
	dialog.append(body);
	// A click on the backdrop targets the dialog element itself (it has no padding), so it closes.
	dialog.addEventListener('click', (e) => {
		if (e.target === dialog) dialog.close();
	});
	const closed = new Promise<void>((resolve) =>
		dialog.addEventListener('close', () => {
			dialog.remove();
			resolve();
		}),
	);
	document.body.append(dialog);
	dialog.showModal();
	return { closed, close: () => dialog.close() };
}

/** A centred modal with a title and a close button; `content` is moved into it. */
export function modal(content: Node | string, title: string): Sheet {
	const dialog = document.createElement('dialog');
	dialog.className = 'iam-dialog iam-ui iam-modal';
	const head = document.createElement('header');
	const h = document.createElement('h2');
	h.textContent = title;
	h.id = `dlg-${crypto.randomUUID()}`;
	dialog.setAttribute('aria-labelledby', h.id);
	const x = document.createElement('button');
	x.type = 'button';
	x.className = 'icon';
	x.setAttribute('aria-label', 'Close');
	x.textContent = '\u2715';
	x.addEventListener('click', () => dialog.close());
	head.append(h, x);
	const body = document.createElement('div');
	body.append(content);
	dialog.append(head, body);
	dialog.addEventListener('click', (e) => {
		if (e.target === dialog) dialog.close(); // the backdrop
	});
	const closed = new Promise<void>((resolve) =>
		dialog.addEventListener('close', () => {
			dialog.remove();
			resolve();
		}),
	);
	document.body.append(dialog);
	dialog.showModal();
	return { closed, close: () => dialog.close() };
}

/** MatBottomSheet: a panel sliding up from the bottom. */
export const bottomSheet = (content: Node | string, label = ''): Sheet => panel(content, label, 'bottom');

/** Replaces `dialog-spinner`: a blocking spinner with a message (no Escape, no backdrop click). Call the result to dismiss. */
export function busy(message = ''): () => void {
	const dialog = document.createElement('dialog');
	dialog.className = 'iam-dialog iam-ui iam-busy';
	dialog.setAttribute('aria-label', message || 'Working');
	const spinner = document.createElement('span');
	spinner.className = 'spinner';
	spinner.setAttribute('role', 'status');
	spinner.setAttribute('aria-hidden', 'true');
	dialog.append(spinner, ` ${message}`);
	dialog.addEventListener('cancel', (e) => e.preventDefault()); // Escape does not dismiss it
	document.body.append(dialog);
	dialog.showModal();
	return () => {
		dialog.close();
		dialog.remove();
	};
}

/** A message with a single OK button. */
export async function alert(message: string, title = ''): Promise<void> {
	await open(message, title, [{ text: 'OK', cls: 'primary', value: true }]);
}
