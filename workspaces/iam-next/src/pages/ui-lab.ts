// The component lab (replaces the old Web Awesome `/gallery`): tokens, native buttons, inputs, chips, cards, `<dialog>`
// overlays, snackbar with countdown, tabs, split pane, tree, the form control, float button, hotkeys, clipboard and
// scroll helpers. Everything sits under `.iam-ui`. Use it for the manual keyboard / ARIA / theme checks.
import '../ui/tokens.css';
import '../ui/base.css';
import '../ui/nav/iam-tabs.ts';
import '../ui/splitter/index.ts';
import '../ui/iam-input.ts';
import '../ui/buttons/float-button.ts';
import { tag, t, UIElement, state } from '@std-ui/core';
import { check, store, formBind, formUi, minLength, required } from '@std-ui/ext';
import { pageStyles } from '../ui/page-styles.ts';
import { alert, busy, confirm, panel } from '../ui/overlay/native-dialog.ts';
import { snackbar } from '../ui/overlay/native-snackbar.ts';
import { treeKeys } from '../ui/nav/tree.ts';
import { isHandset } from '../ui/media.ts';
import { setTheme, theme, themeChoice } from '../ui/theme.ts';
import { getCommands } from '../lib/app-commands.ts';
import { copyText } from '../lib/copier.ts';
import { scrollToTop } from '../lib/scroll.ts';

const TABS = [
	{ id: 'one', label: 'One' },
	{ id: 'two', label: 'Two' },
	{ id: 'three', label: 'Three' },
];

@tag('iam-ui-lab')
export class UiLab extends UIElement {
	static override styles = [pageStyles];

	readonly #answer = state('(none yet)');
	readonly #tab = state('one');
	readonly #copied = state('');
	readonly #lastCommand = state('(press Ctrl+B, or Ctrl+M then F)');
	readonly #form = (() => {
		const form = store({ title: '' }).with(check).with(formUi);
		form.title.check.validators.set([required(), minLength(3, 'At least 3 characters')]);
		return form;
	})();
	#offTree?: () => void;
	#offCommands: Array<() => void> = [];

	protected override connect(): void {
		queueMicrotask(() => {
			const tree = this.querySelector<HTMLElement>('ul.tree');
			if (tree) this.#offTree = treeKeys(tree);
		});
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
		this.#offTree?.();
		this.#offCommands.forEach((off) => off());
		this.#offCommands = [];
	}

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

	async #copy(): Promise<void> {
		this.#copied.set((await copyText('Copied from iam-next')) ? 'copied' : 'failed');
	}

	protected override template() {
		const title = this.#form.title;
		return () => t`
			<div class="iam-ui">
				<h1>UI lab</h1>

				<h2>Theme (${theme.get()}; choice: ${themeChoice.get()})</h2>
				<p>
					<button type="button" @click=${() => setTheme('light')}>Light</button>
					<button type="button" @click=${() => setTheme('dark')}>Dark</button>
					<button type="button" @click=${() => setTheme('system')}>System</button>
				</p>

				<h2>Buttons, input, chips, card</h2>
				<p>
					<button type="button" class="primary">Primary</button>
					<button type="button">Outlined</button>
					<button type="button" class="text">Text</button>
					<button type="button" class="accent">Accent</button>
					<button type="button" class="danger">Danger</button>
					<button type="button" disabled>Disabled</button>
				</p>
				<p>
					<a class="chip" href="/search?tag=iam">iam</a>
					<button type="button" class="chip" aria-pressed="true">selected</button>
					<button type="button" class="chip" aria-pressed="false">not selected</button>
				</p>
				<div class="card"><strong>Card</strong><p class="hint">Surface, outline and radius come from tokens.</p></div>

				<h2>Form: iam-input + formBind (required, min length 3)</h2>
				<iam-input id="title-input" label="Title" hint="Bound to a state() node" .value=${formBind(title)}></iam-input>
				<p id="form-state">value: "${title.get()}" - valid: ${String(title.check.valid.get())} - touched: ${String(title.formUi.touched.get())}</p>
				<p>
					<button type="button" @click=${() => title.formUi.disabled.own.set(!title.formUi.disabled.own.peek())}>Toggle disabled</button>
					<button type="button" @click=${() => title.formUi.touchAll()}>Touch all (submit)</button>
				</p>

				<h2>Dialogs, sheets, snackbar</h2>
				<p>
					<button type="button" @click=${() => void alert('Hello from alert()', 'Alert')}>alert()</button>
					<button type="button" @click=${() => void this.#ask()}>confirm()</button>
					<span id="answer" role="status">Last answer: ${this.#answer.get()}</span>
					<button type="button" @click=${() => this.#sheet('bottom')}>Bottom sheet</button>
					<button type="button" @click=${() => this.#sheet('start')}>Drawer</button>
					<button type="button" @click=${() => { const done = busy('Working...'); setTimeout(done, 1500); }}>Busy (1.5 s)</button>
				</p>
				<p>
					<button type="button" @click=${() => snackbar('Saved', { variant: 'success' })}>Snackbar</button>
					<button type="button" @click=${() => snackbar('Document deleted', { action: { label: 'Undo', run: () => snackbar('Restored') } })}>With action</button>
					<button type="button" @click=${() => snackbar('Document deleted', { duration: 6000, showTimeout: true, action: { label: 'Undo', run: () => snackbar('Restored') } })}>With timeout line</button>
					<button type="button" @click=${() => snackbar('Something failed', { variant: 'danger', duration: 0 })}>Sticky error</button>
					<button type="button" class="danger" @click=${() => snackbar('Deleting "Demo doc"', { countdown: { seconds: 6, onExpire: () => snackbar('Deleted (demo)'), onCancel: () => snackbar('Cancelled') } })}>Delete with countdown</button>
				</p>

				<h2>Tabs, split pane, tree</h2>
				<iam-tabs id="lab-tabs" .tabs=${TABS} @iam-tab-change=${(e: CustomEvent<string>) => this.#tab.set(e.detail)}></iam-tabs>
				<p role="tabpanel" aria-labelledby=${`lab-tabs-tab-${this.#tab.get()}`}>Panel: ${this.#tab.get()}</p>
				<iam-splitter position="35" style="height: 8rem">
					<iam-splitter-scroll-sync slot="divider"></iam-splitter-scroll-sync>
					<iam-splitter-collapse slot="divider-end"></iam-splitter-collapse>
					<div class="card" slot="start">First pane</div>
					<div class="card">Second pane (drag the divider, or focus it and use the arrow keys)</div>
				</iam-splitter>
				<ul class="tree" role="tree" aria-label="Tree">
					<li role="none">
						<details open>
							<summary role="treeitem">Workspace</summary>
							<ul role="group">
								<li role="none"><a role="treeitem" href="/doc?id=2" aria-current="page">Current doc</a></li>
								<li role="none">
									<details>
										<summary role="treeitem">AI</summary>
										<ul role="group"><li role="none"><a role="treeitem" href="/doc?id=3">Nested doc</a></li></ul>
									</details>
								</li>
							</ul>
						</details>
					</li>
				</ul>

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

				<iam-float-button>
					<button type="button">Edit</button>
					<button type="button">Share</button>
				</iam-float-button>
			</div>
		`;
	}
}
