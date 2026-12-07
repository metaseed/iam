// Editor page at `/edit?id=<n>&f=md` (`id=new` starts a draft): the markdown editor and a live preview in a split pane.
// The editing logic is in `doc-edit.ts`; this element wires `<iam-editor>`, the preview (`renderBlocks` + `blockView`,
// so only changed blocks are replaced) and the save button.
import { computed, css, effect, state, t, tag, UIElement } from '@std-ui/core';
import { formBind } from '@std-ui/ext';
import { searchParam, type StdRouter } from '@std-ui/router';
import { getCaches } from '../caches.ts';
import { fileToBase64, imageFiles, imageMarkdown } from '../lib/upload.ts';
import { guardUnsaved } from '../lib/leave.ts';
import { resource, type Resource } from '../lib/resource.ts';
import { blockView, type BlockView } from '../markdown/block-view.ts';
import { codeActions } from '../markdown/code.ts';
import { decorate, subPageDecorator, tagsDecorator, tocDecorator, versionDecorator } from '../markdown/decorate.ts';
import { mermaidDecorator } from '../markdown/mermaid.ts';
import { renderBlocks, type HeadMeta } from '../markdown/render.ts';
import { scriptDecorator } from '../markdown/script-run.ts';
import { markdownStyles } from '../markdown/styles.ts';
import { NEW_DOC_ID } from '../store/const.ts';
import type { EditorView } from '@codemirror/view';
import { insertCodeBlock, insertLink, setHeading, toggleLinePrefix, toggleWrap } from '../ui/editor-commands.ts';
import '../ui/iam-editor.ts';
import type { IamEditor } from '../ui/iam-editor.ts';
import '../ui/iam-input.ts';
import '../ui/iam-split.ts';
import { isHandset } from '../ui/media.ts';
import { syncScroll } from '../ui/scroll-sync.ts';
import { snackbar } from '../ui/native-snackbar.ts';
import { createDocEdit, type DocEdit } from './doc-edit.ts';

/** Toolbar buttons: label, accessible name (with the shortcut), command. */
const tools: Array<[string, string, (v: EditorView) => boolean]> = [
	['B', 'Bold (Ctrl+B)', (v) => toggleWrap(v, '**')],
	['I', 'Italic (Ctrl+I)', (v) => toggleWrap(v, '*')],
	['S', 'Strikethrough', (v) => toggleWrap(v, '~~')],
	['H1', 'Heading 1', (v) => setHeading(v, 1)],
	['H2', 'Heading 2', (v) => setHeading(v, 2)],
	['H3', 'Heading 3', (v) => setHeading(v, 3)],
	['• List', 'Bulleted list', (v) => toggleLinePrefix(v, '- ')],
	['1. List', 'Numbered list', (v) => toggleLinePrefix(v, '1. ')],
	['❝', 'Quote', (v) => toggleLinePrefix(v, '> ')],
	['</>', 'Inline code', (v) => toggleWrap(v, '`')],
	['{ }', 'Code block (Ctrl+Shift+C)', insertCodeBlock],
	['Link', 'Link (Ctrl+K)', insertLink],
];

/** Pause after the last keystroke before the preview is rendered again. */
const PREVIEW_DELAY = 300;

@tag('iam-doc-edit')
export class DocEditView extends UIElement {
	static override styles = [
		markdownStyles,
		css`
			:host { display: flex; flex-direction: column; height: calc(100dvh - 3.5rem); padding: 0.5rem; gap: 0.5rem; }
			.edit-bar { display: flex; flex-wrap: wrap; align-items: end; gap: 0.5rem; }
			.edit-bar iam-input { flex: 1 1 14rem; }
			.toolbar { display: flex; flex-wrap: wrap; gap: 0.25rem; }
			.toolbar button { min-width: 2.25rem; padding-inline: 0.5rem; flex: none; }
			/* handsets: one scrolling row, so the text keeps the room */
			@media (max-width: 599.98px) { .toolbar { flex-wrap: nowrap; overflow-x: auto; } }
			iam-split { flex: 1; min-height: 0; }
			iam-editor { display: block; height: 100%; }
			.preview { padding: 0 1rem; }
		`,
	];

	@searchParam('id') readonly docId?: string;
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
	#timer?: ReturnType<typeof setTimeout>;

	protected override connect(): void {
		this.#load = resource(
			() => (this.docId ? { id: this.docId, format: this.format ?? 'md' } : undefined),
			async ({ id, format }) => {
				const caches = (this.#caches = await getCaches());
				const { store, storeCache } = caches;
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

	}

	/** The preview pane exists only after the first render with a loaded doc: start following the text then. */
	protected override updated(): void {
		const host = this.querySelector<HTMLElement>('.preview');
		if (this.#previewOn || !host) return;
		this.#previewOn = true;
		const view = (this.#preview = blockView(host));
		this.#stops.push(codeActions(host)); // one delegated listener for the code block buttons
		this.#stops.push(scriptDecorator(host, { meta: {} }, null) as () => void); // run buttons: delegated, wired once
		this.#stops.push(() => this.#undecorate?.());
		const editorView = this.querySelector<IamEditor>('iam-editor')?.view;
		if (editorView) {
			this.#stops.push(syncScroll({ view: editorView, preview: host, blocks: () => ({ lines: this.#lines, elements: view.elements() }) }));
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
					const { blocks, lines, meta } = renderBlocks(text);
					this.#lines = lines;
					const changed = view.update(blocks);
					if (changed.inserted) mermaidDecorator(host, { meta: {} }, null); // new diagrams only; done ones are skipped
					this.#refreshWidgets(host, meta);
				};
				if (first) render(); // the first render is immediate, later ones wait for a pause in typing
				else this.#timer = setTimeout(render, PREVIEW_DELAY);
				first = false;
			}) as () => void,
		);
	}

	/**
	 * Version, toc, tags and sub pages, rendered into the preview after the title as in the doc view. They are rebuilt
	 * only when what they show changed (the head meta or the headings), not on every keystroke, so the toc keeps its state.
	 */
	#refreshWidgets(host: HTMLElement, meta: HeadMeta): void {
		const caches = this.#caches;
		if (!caches) return;
		const headings = [...host.querySelectorAll('h1,h2,h3,h4,h5,h6')]
			.filter((h) => !h.closest('iam-toc,iam-subpage,iam-tags,iam-version'))
			.map((h) => `${h.tagName}${h.id}:${h.textContent}`);
		const key = JSON.stringify([meta, headings]);
		if (key === this.#widgetKey) return;
		this.#widgetKey = key;
		this.#undecorate?.();
		const { store, storeCache } = caches;
		const id = this.#edit.peek()?.isNew ? undefined : Number(this.docId);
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
				history: id === undefined ? undefined : () => caches.githubCache.history(id, this.format ?? 'md'),
			},
			[versionDecorator, tocDecorator, tagsDecorator, subPageDecorator],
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
		void this.#edit.peek()?.dispose();
		this.#edit.set(undefined);
		this.#load?.dispose();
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
				const { githubCache } = await getCaches();
				const url = await githubCache.uploadFile(id, 'image', file.name, await fileToBase64(file));
				const view = this.querySelector<IamEditor>('iam-editor')?.view;
				view?.dispatch(view.state.replaceSelection(imageMarkdown(file.name, url)));
				view?.focus();
			} catch (e) {
				console.error('image upload failed', e);
				snackbar(`Could not upload ${file.name}. Are you signed in?`, { variant: 'danger' });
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
		if (edit.isNew) (this.closest('std-router') as StdRouter | null)?.router.navigate(`/edit?id=${id}&f=md`, { replace: true });
	}

	protected override template() {
		return () => {
			const load = this.#load;
			if (!this.docId) return t`<p class="callout warning">Missing <code>?id=</code>.</p>`;
			if (!load) return;
			const edit = this.#edit.get();
			if (load.error.get() && !edit) return t`<p class="callout danger" role="alert">${String(load.error.get())}</p>`;
			if (!edit) return t`<span class="spinner" role="status" aria-label="Loading"></span>`;
			const doc = edit.isNew ? '' : `/doc?id=${this.docId}&f=${this.format ?? 'md'}`;
			return t`
				<form class="edit-bar" @submit=${(e: Event) => { e.preventDefault(); void this.#save(edit); }}>
					<iam-input label="Change note" .value=${formBind(edit.changeNote)} placeholder="What changed? (optional)"></iam-input>
					<button class="primary" type="submit" ?disabled=${edit.saving.get()}>${edit.saving.get() ? 'Saving...' : 'Save'}</button>
					${doc ? t`<a href=${doc}>View</a>` : null}
				</form>
				${edit.error.get() ? t`<p class="callout danger" role="alert">${String(edit.error.get())}</p>` : null}
				<div class="toolbar" role="toolbar" aria-label="Formatting">
					<button type="button" title="Insert image" aria-label="Insert image" @click=${(e: Event) => ((e.currentTarget as HTMLElement).nextElementSibling as HTMLInputElement).click()}>Image</button>
					<input type="file" accept="image/*" multiple hidden @change=${(e: Event) => { const input = e.target as HTMLInputElement; const files = imageFiles(input.files); input.value = ''; if (files.length) void this.#uploadImages(edit, files); }} />
					${tools.map(([label, title, run]) => t`<button type="button" title=${title} aria-label=${title} @mousedown=${(e: Event) => e.preventDefault()} @click=${() => { const v = this.querySelector<IamEditor>('iam-editor')?.view; if (v) run(v); }}>${label}</button>`)}
				</div>
				<iam-split position="50" ?vertical=${isHandset().get()}>
					<iam-editor .value=${formBind(edit.text)} @iam-image-files=${(e: CustomEvent<File[]>) => void this.#uploadImages(edit, e.detail)}></iam-editor>
					<article class="preview"></article>
				</iam-split>`;
		};
	}
}
