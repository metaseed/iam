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

/** A message with a single OK button. */
export async function alert(message: string, title = ''): Promise<void> {
	await open(message, title, [{ text: 'OK', cls: 'primary', value: true }]);
}
