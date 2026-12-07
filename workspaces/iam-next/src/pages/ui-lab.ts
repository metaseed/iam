// First slice of the in-house UI layer (tokens, native buttons, inputs, chips, cards, <dialog>), with no Web Awesome.
// Everything sits under `.iam-ui`; compare with `/gallery`.
import '../ui/tokens.css';
import '../ui/base.css';
import { tag, t, UIElement, state } from '@std-ui/core';
import { pageStyles } from '../ui/page-styles.ts';
import { confirm, panel } from '../ui/native-dialog.ts';
import { snackbar } from '../ui/native-snackbar.ts';
import { setTheme } from '../ui/theme.ts';

@tag('iam-ui-lab')
export class UiLab extends UIElement {
	static override styles = [pageStyles];

	readonly #answer = state('(none yet)');

	async #ask(): Promise<void> {
		this.#answer.set(String(await confirm('Delete this document?', { title: 'Confirm', ok: 'Delete', variant: 'danger' })));
	}

	#sheet(placement: 'bottom' | 'start'): void {
		const body = document.createElement('div');
		body.innerHTML = '<p>Panel content.</p>';
		const close = document.createElement('button');
		close.type = 'button';
		close.textContent = 'Close';
		body.append(close);
		const sheet = panel(body, placement === 'bottom' ? 'Sheet' : 'Menu', placement);
		close.addEventListener('click', () => sheet.close());
	}

	protected override template() {
		return () => t`
			<div class="iam-ui">
				<h1>UI lab</h1>
				<p>
					<button type="button" @click=${() => setTheme('light')}>Light</button>
					<button type="button" @click=${() => setTheme('dark')}>Dark</button>
					<button type="button" @click=${() => setTheme('system')}>System</button>
				</p>
				<p>
					<button type="button" class="primary">Primary</button>
					<button type="button">Outlined</button>
					<button type="button" class="text">Text</button>
					<button type="button" class="danger">Danger</button>
					<button type="button" disabled>Disabled</button>
				</p>
				<p>
					<label>Title <input required minlength="3" placeholder="At least 3 characters" /></label>
				</p>
				<p>
					<a class="chip" href="/search?tag=iam">iam</a>
					<button type="button" class="chip" aria-pressed="true">selected</button>
					<button type="button" class="chip" aria-pressed="false">not selected</button>
				</p>
				<div class="card"><strong>Card</strong><p class="hint">Surface, outline and radius come from tokens.</p></div>
				<p>
					<button type="button" @click=${() => void this.#ask()}>Confirm dialog</button>
					Answer: ${this.#answer.get()}
				</p>
				<p>
					<button type="button" @click=${() => snackbar('Saved', { variant: 'success' })}>Snackbar</button>
					<button type="button" @click=${() => snackbar('Document deleted', { action: { label: 'Undo', run: () => snackbar('Restored') } })}>With action</button>
					<button type="button" @click=${() => snackbar('Something failed', { variant: 'danger', duration: 0 })}>Sticky error</button>
					<button type="button" @click=${() => this.#sheet('bottom')}>Bottom sheet</button>
					<button type="button" @click=${() => this.#sheet('start')}>Drawer</button>
				</p>
			</div>
		`;
	}
}
