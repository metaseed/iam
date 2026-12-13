// The app lab: manual checks for the app's own helpers - hotkeys, clipboard and scroll. The generic component lab (tokens,
// buttons, form, dialogs, snackbar, tabs, splitter, tree, ...) moved to the `@std-ui/components` page of the std-ui demo
// app (`std-ui/demo/pages/components`).
import '@std-ui/components/tokens.css';
import '@std-ui/components/base.css';
import '../ui/app-tokens.css';
import { isHandset } from '@std-ui/components';
import { tag, t, UIElement, state } from '@std-ui/core';
import { pageStyles } from '../ui/page-styles.ts';
import { getCommands } from '../lib/app-commands.ts';
import { copyText } from '../lib/copier.ts';
import { scrollToTop } from '../lib/scroll.ts';

@tag('iam-ui-lab')
export class UiLab extends UIElement {
	static override styles = [pageStyles];

	readonly #copied = state('');
	readonly #lastCommand = state('(press Ctrl+B, or Ctrl+M then F)');
	#offCommands: Array<() => void> = [];

	protected override connect(): void {
		let disposed = false;
		void getCommands().then((commands) => {
			if (disposed) return;
			for (const name of ['Bold', 'Focus']) {
				this.#offCommands.push(commands.on(name, (c) => { this.#lastCommand.set(`${c.name} (${c.combo})`); return false; }));
			}
		});
		this.#offCommands.push(() => (disposed = true));
	}

	protected override disconnect(): void {
		this.#offCommands.forEach((off) => off());
		this.#offCommands = [];
	}

	async #copy(): Promise<void> {
		this.#copied.set((await copyText('Copied from iam-next')) ? 'copied' : 'failed');
	}

	protected override template() {
		return () => t`
			<div class="ui-root">
				<h1>App lab</h1>
				<p class="hint">UI components have their own demo: the <code>components</code> page of the std-ui demo app.</p>

				<h2>Hotkeys, clipboard, scroll, media query</h2>
				<p>
					<span id="last-command" role="status">Last command: ${this.#lastCommand.get()}</span>
				</p>
				<p>
					<button type="button" @click=${() => void this.#copy()}>Copy text</button>
					<span id="copied" role="status">${this.#copied.get()}</span>
					<button type="button" @click=${() => scrollToTop()}>Scroll to top</button>
				</p>
				<p>Handset layout: <strong>${String(isHandset.get())}</strong> (resize the window)</p>
			</div>
		`;
	}
}
