// Editor page at `/edit?id=<n>&f=md` (`id=new` starts a draft): the markdown editor and a live preview in a split pane.
// The editing logic is in `doc-edit.ts`; this element wires `<iam-editor>`, the preview (`renderBlocks` + `blockView`,
// so only changed blocks are replaced) and the save button.
import { redo, undo } from '@codemirror/commands';
import { bind, computed, css, effect, state, t, tag, unsafeHtml, UIElement } from '@std-ui/core';
import { svgIcon } from '../ui/icons.ts';
import { event, formBind, ListenOn, query, queryAll } from '@std-ui/ext';
import { searchParam, type StdRouter } from '@std-ui/router';
import { getCaches } from '../caches.ts';
import { docHref } from '../lib/doc-link.ts';
import { describeError } from '../lib/errors.ts';
import { isSignedIn } from '../github/auth.ts';
import { fileToBase64, imageFiles, imageMarkdown } from '../lib/upload.ts';
import { resizeImage } from '../lib/resize.ts';
import { guardUnsaved } from '../lib/leave.ts';
import { trackScroll } from '../lib/scroll-hide.ts';
import { onSwipe } from '../lib/swipe.ts';
import { resource, type Resource } from '../lib/resource.ts';
import { blockView, type BlockView } from '../markdown/block-view.ts';
import { features } from '../features/doc/index.ts';
import { attach, attachEditor, enhance, featureStyles, hostEnv, widgetSelector, widgetsOf } from '../features/doc/feature.ts';
import { createMergedSearch, type MergedSearch } from '../search/merged-search.ts';
import { searchPart } from '../search/docs-search.ts';
import { addSubPageToText, removeSubPageFromText } from '../markdown/subpage-text.ts';
import { randomColor } from '../tags/tag-color.ts';
import { createTagActions } from '../tags/tag-actions.ts';
import { addTagToText, removeTagFromText } from '../tags/tag-text.ts';
import { decorate } from '../markdown/decorate.ts';
import { renderBlocks, type HeadMeta } from '../markdown/render.ts';
import { markdownStyles } from '../markdown/styles.ts';
import { NEW_DOC_ID } from '../store/const.ts';
import type { EditorView } from '@codemirror/view';
import { loadConfig } from '../config.ts';
import { bindEditorHotkeys } from '../ui/editor/editor-hotkeys.ts';
import { insertCodeBlock, insertLink, setHeading, toggleLinePrefix, toggleWrap } from '../ui/editor/editor-commands.ts';
import '../ui/editor/iam-editor.ts';
import type { IamEditor } from '../ui/editor/iam-editor.ts';
import '../ui/buttons/iam-icon-button.ts';
import '../ui/iam-input.ts';
import '../ui/overlay/iam-popover.ts';
import '../ui/splitter/index.ts';
import type { IamSplitter } from '../ui/splitter/index.ts';
import { isHandset } from '../ui/media.ts';
import { snackbar } from '../ui/overlay/native-snackbar.ts';
import { createDocEdit, type DocEdit } from './doc-edit.ts';

/** Toolbar buttons: icon name (or plain text when there is no icon), accessible name (with the shortcut), command. */
const tools: Array<[string, string, (v: EditorView) => boolean]> = [
	['bold', 'Bold (Ctrl+B)', (v) => toggleWrap(v, '**')],
	['italic', 'Italic (Ctrl+I)', (v) => toggleWrap(v, '*')],
	['strike', 'Strikethrough', (v) => toggleWrap(v, '~~')],
	['H1', 'Heading 1', (v) => setHeading(v, 1)],
	['H2', 'Heading 2', (v) => setHeading(v, 2)],
	['H3', 'Heading 3', (v) => setHeading(v, 3)],
	['list-bullet', 'Bulleted list', (v) => toggleLinePrefix(v, '- ')],
	['list-number', 'Numbered list', (v) => toggleLinePrefix(v, '1. ')],
	['quote', 'Quote', (v) => toggleLinePrefix(v, '> ')],
	['code', 'Inline code', (v) => toggleWrap(v, '`')],
	['code-block', 'Code block (Ctrl+Shift+C)', insertCodeBlock],
	['link', 'Link (Ctrl+K)', insertLink],
];

/** The last (newest) value an async generator yields: the cached copy comes first, then a newer one. */
async function lastOf<T>(gen: AsyncGenerator<T>): Promise<T> {
	let last: T | undefined;
	for await (const v of gen) last = v;
	if (last === undefined) throw new Error('Nothing was read.');
	return last;
}

/** Pause after the last keystroke before the preview is rendered again. */
const PREVIEW_DELAY = 300;


@tag('iam-doc-edit')
export class DocEditView extends UIElement {
	static override styles = [
		markdownStyles,
		...featureStyles(features),
		css`
			/* when the top bar hides (--iam-bar-offset < 0) the page moves up under it and grows by the same amount */
			:host {
				/* the app's top bar: its height, and the gap on its right (left of the theme button) where the page actions sit */
				--head-height: calc(var(--iam-touch) + 2 * var(--iam-space-1));
				--head-right: calc(2 * var(--iam-touch) + 3 * var(--iam-space-2));
				display: flex;
				flex-direction: column;
				margin-top: var(--iam-bar-offset, 0px);
				box-sizing: border-box;
				height: calc(100dvh - var(--iam-bar-height, 3.5rem) - var(--iam-bar-offset, 0px));
				transition: var(--iam-bar-layout-transition, none);
				padding: 0rem;
				gap: 0.5rem;
			}
			/* page actions sit in the app's top bar (fixed over its right side, left of the theme button); only formatting stays in the panel */
			.head {
				position: fixed;
				top: 0;
				right: var(--head-right);
				z-index: 9;
				transform: translateY(var(--iam-bar-offset, 0px));
				transition: var(--iam-bar-transition, none);
				display: flex;
				align-items: center;
				gap: 0.25rem;
				height: var(--head-height);
			}
			.head button.save { position: relative; }
			.head .save-split { display: inline-flex; align-items: center; }
			.head button.note-toggle { width: var(--iam-touch); margin-left: -0.75rem; padding: 0; }
			.head button.note-toggle svg { width: 1rem; height: 1rem; }
			.head button.note-toggle[aria-pressed='true'] svg { transform: rotate(180deg); }
			/* save status dot: red = only in memory, blue = on this device, spinner = sending to GitHub */
			.head button.save[data-dot='memory']::after,
			.head button.save[data-dot='device']::after {
				content: '';
				position: absolute;
				top: 0.45rem;
				right: 0.45rem;
				width: 0.55rem;
				height: 0.55rem;
				border-radius: 50%;
				box-shadow: 0 0 0 2px var(--iam-surface);
			}
			.head button.save[data-dot='memory']::after { background: var(--iam-error); }
			.head button.save[data-dot='device']::after { background: var(--iam-primary); }
			.head button.save[data-dot='syncing']::after {
				content: '';
				position: absolute;
				top: 0.3rem;
				right: 0.3rem;
				width: 0.8rem;
				height: 0.8rem;
				box-sizing: border-box;
				border-radius: 50%;
				border: 2px solid var(--iam-divider);
				border-top-color: var(--iam-primary);
				animation: iam-save-spin 1.8s linear infinite;
			}
			@keyframes iam-save-spin { to { transform: rotate(360deg); } }
			/* change note popup under the save button */
			iam-popover { --popover-top: var(--head-height); --popover-right: var(--head-right); --popover-width: 30rem; }
			iam-popover iam-input { display: block; }
			/* undo/redo stay pinned at the left; only the formatting tools scroll */
			.toolbar { display: flex; flex-wrap: nowrap; align-items: center; gap: 0; }
			.toolbar .tools { display: flex; flex: 1; min-width: 0; overflow-x: auto; }
			.toolbar .divider { flex: none; width: 1px; height: 1.25rem; margin-inline: 0.25rem; background: var(--iam-border, currentColor); opacity: 0.3; }
			.toolbar button { min-width: 2rem; padding-inline: 0.5rem; flex: none; border-color: transparent; background: transparent; box-shadow: none; }
			.toolbar button:hover { background: var(--iam-surface-2); }
			.toolbar button svg { width: 1.125rem; height: 1.125rem; }
			iam-splitter { flex: 1; min-height: 0; }
			/* handsets show one pane at a time (the preview stays in the DOM so it keeps rendering) */
			iam-splitter[hide-preview][vertical], iam-splitter[hide-editor][vertical] { grid-template-rows: minmax(0, 1fr); }
			iam-splitter[hide-preview] > .preview, iam-splitter[hide-editor] > .pane, iam-splitter[hide-preview] > .iam-splitter-divider, iam-splitter[hide-editor] > .iam-splitter-divider { display: none; }
			.pane { display: flex; flex-direction: column; height: 100%; min-height: 0; }
			iam-editor { display: block; flex: 1; min-height: 0; }
			.preview { padding: 0 1rem; }
		`,
	];

	@searchParam('id') readonly docId?: string;
	@searchParam('src') readonly src?: string;
	@searchParam('f') readonly format?: string;

	#load?: Resource<DocEdit>;
	#edit = state<DocEdit | undefined>(undefined);
	#stops: Array<() => void> = [];
	#preview?: BlockView;
	#previewOn = false;
	#lines: number[] = [];
	#caches?: Awaited<ReturnType<typeof getCaches>>;
	#widgetKey?: string;
	#undecorate?: () => void;
	#docSearch?: MergedSearch;
	#timer?: ReturnType<typeof setTimeout>;

	protected override connect(): void {
		this.#load = resource(
			() => (this.docId ? { id: this.docId, format: this.format ?? 'md' } : undefined),
			async ({ id, format }) => {
				const caches = (this.#caches = await getCaches(this.src));
				const { store, storeCache } = caches;
				// the repository's labels are the tags to pick from (and give the chips their colors)
				void caches.githubCache.listLabels().catch((e) => console.warn('tags: labels', e));
				let docId: number;
				if (id === 'new') {
					storeCache.createDraft();
					docId = NEW_DOC_ID;
				} else {
					docId = Number(id);
					store.currentId.set(docId);
					for await (const _ of storeCache.readContent(docId, format)); // cached copy first, then a newer one
					if (!store.getContent(docId)) throw new Error(`Doc ${docId} was not found.`);
				}
				const edit = createDocEdit({ store, storeCache, id: docId });
				this.#edit.set(edit);
				return edit;
			},
		);

		const router = (this.closest('std-router') as StdRouter | null)?.router;
		if (router) this.#stops.push(guardUnsaved(router, () => this.#edit.peek()?.needsGuard.peek() ?? false));
		// Handsets show one pane at a time (`hide-editor` / `hide-preview`), so a preview collapsed on a wide screen comes back.
		this.effect(() => {
			if (isHandset.get()) this.splitter?.collapsed.set(false);
		});

	}

	/** The preview pane exists only after the first render with a loaded doc: start following the text then. */
	protected override updated(): void {
		const host = this.previewEl;
		if (this.#previewOn || !host) return;
		this.#previewOn = true;
		const view = (this.#preview = blockView(host));
		this.#stops.push(this.#swipePanes(host.closest('iam-splitter') ?? host));
		this.#stops.push(attach(features, { host, kind: 'preview', doc: { meta: {} }, navigate: (url) => this.#navigate(url) }));
		this.#stops.push(() => this.#undecorate?.());
		const editorView = this.editorEl?.view;
		if (editorView) {
			this.#stops.push(attachEditor(features, { host, view: editorView, blocks: view, lines: () => this.#lines, showEditor: () => this.#showEditor(), query: (name) => new URLSearchParams(location.search).get(name) ?? undefined }));
			// Scrolling either pane hides and shows the app's top bar (the page itself does not scroll).
			this.#stops.push(trackScroll(editorView.scrollDOM), trackScroll(host));
			void this.#bindHotkeys();
		}
		let first = true;
		// text -> preview, after a pause; only the changed blocks are replaced. Also starts the store timer.
		this.#stops.push(
			effect(() => {
				const edit = this.#edit.get();
				const text = edit?.text.get();
				if (text === undefined) return;
				edit?.touch();
				clearTimeout(this.#timer);
				const render = () => {
					const { blocks, lines, meta } = renderBlocks(text, hostEnv(features, 'preview'));
					this.#lines = lines;
					const changed = view.update(blocks);
					if (changed.inserted) {
						enhance(features, host, { meta: {} }); // new diagrams and formulas only; done ones are skipped
					}
					this.#refreshWidgets(host, meta);
				};
				if (first) render(); // the first render is immediate, later ones wait for a pause in typing
				else this.#timer = setTimeout(render, PREVIEW_DELAY);
				first = false;
			}) as () => void,
		);
	}

	/** Alt+P: on a wide window collapses or shows the preview pane (the divider's collapse button, for the keyboard). */
	@event(ListenOn.host, 'keydown.alt+p')
	togglePreview(e: KeyboardEvent): void {
		// not the `prevent` filter: it runs before the key check and would block every key typed in the page (inputs of widgets)
		e.preventDefault();
		if (isHandset.peek()) return;
		const splitter = this.splitter;
		splitter?.collapsed.update((collapsed) => !collapsed);
		if (splitter?.collapsed.peek()) this.editorEl?.view?.focus();
	}

	/** Handsets show one pane at a time: brings the editor pane to the front. */
	#showEditor(): void {
		if (isHandset.peek() && this.#pane.peek() !== 'edit') this.#pane.set('edit');
	}

	/** Goes to an app url through the router (for the features). */
	#navigate(url: string): void {
		const router = (this.closest('std-router') as StdRouter | null)?.router;
		if (router) router.navigate(url);
		else location.assign(url);
	}
	/** The `hotkeys` of `config.json` that name an editor command (Heading, ...), active while the editor has the focus. */
	async #bindHotkeys(): Promise<void> {
		const { hotkeys } = await loadConfig().catch(() => ({ hotkeys: {} as Record<string, string[]> }));
		if (!this.#previewOn) return; // left the page meanwhile
		this.#stops.push(bindEditorHotkeys(hotkeys, () => this.editorEl?.view));
	}

	/**
	 * Version, toc, tags and sub pages, rendered into the preview after the title as in the doc view. They are rebuilt
	 * only when what they show changed (the head meta or the headings), not on every keystroke, so the toc keeps its state.
	 */
	#refreshWidgets(host: HTMLElement, meta: HeadMeta): void {
		const caches = this.#caches;
		if (!caches) return;
		const widgetSel = widgetSelector(features);
		const headings = [...this.headingEls]
			.filter((h) => !widgetSel || !h.closest(widgetSel))
			.map((h) => `${h.tagName}${h.id}:${h.textContent}`);
		const key = JSON.stringify([meta, headings]);
		if (key === this.#widgetKey) return;
		this.#widgetKey = key;
		this.#undecorate?.();
		const { store, storeCache } = caches;
		const id = this.#edit.peek()?.isNew ? undefined : Number(this.docId);
		const tagActions = createTagActions({ store, storeCache, githubCache: caches.githubCache, src: this.src });
		this.#undecorate = decorate(
			host,
			{
				meta,
				id,
				format: this.format ?? 'md',
				tag: (name) => store.tags.getByKey(name),
				docMeta: (n) => store.metas.getByKey(n),
				metaSignal: (n) => computed(() => store.metas.getByKey(n)),
				loadMetas: (ids) => void Promise.all(ids.map(async (n) => { try { for await (const _ of storeCache.readMeta(n)); } catch (e) { console.warn('sub page meta', n, e); } })),
				tags: {
					allTags: tagActions.allTags,
					editTag: tagActions.edit,
					docsWithTag: (name) => tagActions.docsWithTag(name, id),
					removeTagFromDoc: tagActions.removeFromDoc,
					// this doc changes in the editor's text (saved with it); any other is saved on its own
					addDocToTag: async (docId, name) => {
						if (docId === id) this.#edit.peek()?.text.update((text) => addTagToText(text, name));
						else return tagActions.addToDoc(docId, name);
					},
					deleteTag: async (name) => {
						await tagActions.remove(name);
						this.#edit.peek()?.text.update((text) => removeTagFromText(text, name));
					},
					addTag: async (name, newColor, newDescription) => {
						this.#edit.peek()?.text.update((text) => addTagToText(text, name));
						// a new name becomes a repository label with a random color, so it has one like every other tag
						await tagActions.create(name, newColor ?? randomColor(), newDescription ?? '');
					},
				},
				removeTag: (name) => this.#edit.peek()?.text.update((text) => removeTagFromText(text, name)),
				addSubPage: (n) => this.#edit.peek()?.text.update((text) => addSubPageToText(text, n)),
				removeSubPage: (n) => this.#edit.peek()?.text.update((text) => removeSubPageFromText(text, n)),
				docSearch: () => (this.#docSearch ??= createMergedSearch([searchPart(caches)])),
				history: id === undefined ? undefined : () => caches.githubCache.history(id, this.format ?? 'md'),
			},
			widgetsOf(features),
		);
	}

	protected override disconnect(): void {
		this.#widgetKey = undefined;
		this.#undecorate = undefined;
		clearTimeout(this.#timer);
		this.#stops.forEach((stop) => stop());
		this.#stops = [];
		this.#preview?.clear();
		this.#preview = undefined;
		this.#previewOn = false;
		this.#canHistory.set({ undo: false, redo: false });
		void this.#edit.peek()?.dispose();
		this.#edit.set(undefined);
		this.#load?.dispose();
	}

	#noteOpen = state(false);
	/** Whether undo and redo have something to do (from the editor's history-change). */
	#canHistory = state({ undo: false, redo: false });
	/**
	 * Handsets: swipe left (editor to preview) or right (preview to editor). Not on things that scroll sideways (toolbar, code,
	 * tables, formulas) and not while text is selected in the editor, so those gestures keep their own meaning.
	 */
	#swipePanes(el: HTMLElement): () => void {
		const sideways = (t: EventTarget | null): boolean => t instanceof Element && !!t.closest('.toolbar, pre, table, .katex-display, .iam-splitter-divider');
		return onSwipe(
			el,
			() => {
				if (!isHandset.peek()) return;
				const view = this.editorEl?.view;
				if (this.#pane.peek() === 'edit' && !view?.state.selection.main.empty) return;
				// either direction flips the pane, so repeated left swipes alternate editor and preview
				this.#pane.update((pane) => (pane === 'edit' ? 'preview' : 'edit'));
			},
			sideways,
		);
	}

	@queryAll<HTMLHeadingElement>('h1,h2,h3,h4,h5,h6', { root: (h) => (h as { previewEl?: HTMLElement | null }).previewEl }) headingEls!: NodeListOf<HTMLHeadingElement>;
	@query<HTMLElement>('.preview') previewEl!: HTMLElement | null;
	@query<IamEditor>('iam-editor') editorEl!: IamEditor | null;
	@query<IamSplitter>('iam-splitter') splitter!: IamSplitter | null;

	/** Handsets: which pane is shown. */
	#pane = state<'edit' | 'preview'>('edit');

	/** Undo or redo in the editor, keeping the focus there. */
	#history(cmd: (v: EditorView) => boolean): void {
		const v = this.editorEl?.view;
		if (!v) return;
		cmd(v);
		v.focus();
	}

	/** Uploads images next to the doc and inserts `![name](url)` at the cursor, one after the other. */
	async #uploadImages(edit: DocEdit, files: File[]): Promise<void> {
		if (edit.isNew) {
			snackbar('Save the doc first, then add images.', { variant: 'danger' });
			return;
		}
		const id = Number(this.docId);
		for (const file of files) {
			try {
				snackbar(`Uploading ${file.name}...`);
				const { githubCache } = await getCaches(this.src);
				const url = await githubCache.uploadFile(id, 'image', file.name, await fileToBase64(await resizeImage(file)));
				const view = this.editorEl?.view;
				view?.dispatch(view.state.replaceSelection(imageMarkdown(file.name, url)));
				view?.focus();
			} catch (e) {
				console.error('image upload failed', e);
				snackbar(`Could not upload ${file.name}: ${describeError(e, { signedIn: isSignedIn() })}${isSignedIn() ? '' : ' Uploading needs a signed-in user.'}`, { variant: 'danger' });
			}
		}
	}

	async #save(edit: DocEdit): Promise<void> {
		const id = await edit.save();
		if (id === undefined) {
			snackbar('Could not save to GitHub. Your text is kept here.', { variant: 'danger' });
			return;
		}
		snackbar('Saved.');
		if (edit.isNew) (this.closest('std-router') as StdRouter | null)?.router.navigate(docHref('edit', id, 'md', this.src), { replace: true });
	}

	/** Save button with a status dot: red = only in memory, blue = on this device but not on GitHub, spinner = sending to GitHub. */
	#saveButton(edit: DocEdit) {
		const store = this.#caches?.store;
		const syncing = edit.saving.get() || !!store?.isSyncing.get();
		const memory = edit.pending.get() || !!store?.isStoreDirty.get() || (edit.isNew && edit.unsaved.get());
		const device = !!store?.isDbDirty.get();
		const dot = syncing ? 'syncing' : memory ? 'memory' : device ? 'device' : 'saved';
		const info = { syncing: 'Saving to GitHub...', memory: 'Changes not saved yet (auto-saves to this device in a few seconds)', device: 'Saved on this device, not yet on GitHub (auto-sync every few minutes, or press Save)', saved: 'Save' }[dot];
		return t`<iam-icon-button icon="save" label=${info}><button type="button" class="save" data-dot=${dot} ?disabled=${edit.saving.get()} @click=${() => { this.#noteOpen.set(false); void this.#save(edit); }}></button></iam-icon-button>`;
	}

	protected override template() {
		return () => {
			const load = this.#load;
			if (!this.docId) return t`<p class="callout warning">Missing <code>?id=</code>.</p>`;
			if (!load) return;
			const edit = this.#edit.get();
			if (load.error.get() && !edit) return t`<p class="callout danger" role="alert">${describeError(load.error.get(), { signedIn: isSignedIn() })}</p>`;
			if (!edit) return t`<span class="spinner center" role="status" aria-label="Loading"></span>`;
			const doc = edit.isNew ? '' : docHref('doc', this.docId, this.format ?? 'md', this.src);
			return t`
				<div class="head">
					<span class="save-split">
						${this.#saveButton(edit)}
						<iam-icon-button icon="chevron-down" label="Save with change note"><button type="button" class="note-toggle" aria-pressed=${String(this.#noteOpen.get())} @click=${() => this.#noteOpen.update((open) => !open)}></button></iam-icon-button>
					</span>
					${doc ? t`<iam-icon-button icon="eye" label="View"><a href=${doc}></a></iam-icon-button>` : null}
				</div>
				<iam-popover .isOpen=${bind(this.#noteOpen)} ignore=".save-split">
					<form @submit=${(e: Event) => { e.preventDefault(); this.#noteOpen.set(false); void this.#save(edit); }}>
						<iam-input aria-label="Note of the change" .value=${formBind(edit.changeNote)} placeholder="Note of the change(optional), 'Save' button or 'Enter' key to save"></iam-input>
					</form>
				</iam-popover>
				${edit.error.get() ? t`<p class="callout danger" role="alert">${describeError(edit.error.get(), { signedIn: isSignedIn() })}</p>` : null}
				<iam-splitter position="50" ?vertical=${isHandset.get()} ?hide-preview=${isHandset.get() && this.#pane.get() === 'edit'} ?hide-editor=${isHandset.get() && this.#pane.get() === 'preview'}>
					<iam-splitter-scroll-sync slot="divider"></iam-splitter-scroll-sync>
					<iam-splitter-collapse slot="divider-end"></iam-splitter-collapse>
					<div class="pane" slot="start">
						<div class="toolbar" role="toolbar" aria-label="Formatting">
							<button type="button" title="Undo (Ctrl+Z)" aria-label="Undo (Ctrl+Z)" ?disabled=${!this.#canHistory.get().undo} @mousedown=${(e: Event) => e.preventDefault()} @click=${() => this.#history(undo)}>${unsafeHtml(svgIcon('undo'))}</button>
							<button type="button" title="Redo (Ctrl+Y)" aria-label="Redo (Ctrl+Y)" ?disabled=${!this.#canHistory.get().redo} @mousedown=${(e: Event) => e.preventDefault()} @click=${() => this.#history(redo)}>${unsafeHtml(svgIcon('redo'))}</button>
							<span class="divider" aria-hidden="true"></span>
							<div class="tools">
							<button type="button" title="Insert image" aria-label="Insert image" @click=${(e: Event) => ((e.currentTarget as HTMLElement).nextElementSibling as HTMLInputElement).click()}>${unsafeHtml(svgIcon('image'))}</button>
							<input type="file" accept="image/*" multiple hidden @change=${(e: Event) => { const input = e.target as HTMLInputElement; const files = imageFiles(input.files); input.value = ''; if (files.length) void this.#uploadImages(edit, files); }} />
							${tools.map(([name, title, run]) => t`<button type="button" title=${title} aria-label=${title} @mousedown=${(e: Event) => e.preventDefault()} @click=${() => { const v = this.editorEl?.view; if (v) run(v); }}>${svgIcon(name) ? unsafeHtml(svgIcon(name)) : name}</button>`)}
							</div>
						</div>
						<iam-editor .value=${formBind(edit.text)} @history-change=${(e: CustomEvent<{ undo: boolean; redo: boolean }>) => this.#canHistory.set(e.detail)} @iam-image-files=${(e: CustomEvent<File[]>) => void this.#uploadImages(edit, e.detail)}></iam-editor>
					</div>
					<article class="preview editable"></article>
				</iam-splitter>`;
		};
	}
}
