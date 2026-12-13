// `<iam-tag-manager>`: find, create and edit the tags of a repository. Shared by the editor page (where picking a tag
// adds it to the doc) and the tags dialog (where picking a tag edits it).
//
//   - the list shows the available tags as chips, scrolling after 5 rows; `filter` narrows it, and a name that matches
//     no tag gets a "Create" chip with the random color the new tag will have (`tag-filter.ts` decides what shows);
//   - `manage` off (editor page): a chip adds the tag to the doc, a pencil in the chip opens the editor;
//     `manage` on (dialog): a chip opens the editor, there are no pencils, and all tags are listed;
//   - the editor is `<iam-tag-editor>` (one line: name, color, description, apply / cancel / delete) and, for an
//     existing tag, `<iam-tag-docs>` under it (the docs that have the tag);
//   - `search` shows the "find or create" input here; the editor page has its own, in the row of the doc's chips, and
//     sets `filter` from it.
// Everything it does with the repository comes in through `actions` (see `types.ts`, `tag-actions.ts`).
import { css, state, t, tag, unsafeHtml, UIElement } from '@std-ui/core';
import { labelColor, randomColor } from './tag-color.ts';
import type { Tag } from '../store/doc-store.ts';
import { svgIcon } from '../ui/icons.ts';
import type { MergedSearch } from '../search/merged-search.ts';
import { confirm } from '../ui/overlay/native-dialog.ts';
import { tagChipStyles } from './tag-styles.ts';
import { matchTags, type TagMatches } from './tag-filter.ts';
import type { TagManagerActions } from './types.ts';
import './tag-editor.ts';
import './tag-docs.ts';
import type { EditorSeed, TagEditDetail } from './tag-editor.ts';

interface Editing {
	name: string;
	/** A tag that does not exist yet (the "Create" chip). */
	isNew: boolean;
}

@tag('iam-tag-manager')
export class TagManager extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = [
		tagChipStyles,
		css`
			:host { display: block; }
			.search { display: flex; align-items: center; margin-bottom: var(--iam-space-2); }
			.search label { display: flex; align-items: center; flex: 1; max-width: 22rem; height: 2rem; box-sizing: border-box; border: 1px solid var(--iam-outline); border-radius: var(--iam-radius-full); }
			.search label:focus-within { border-color: var(--iam-primary, currentColor); }
			.search input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; font: inherit; font-size: var(--iam-font-size-small); color: inherit; padding: 0 var(--iam-space-3); }
			/* the list scrolls after 5 rows of chips */
			.options { --row: 1.75rem; display: flex; flex-wrap: wrap; align-items: center; align-content: flex-start; gap: var(--iam-space-2); max-height: calc(5 * var(--row) + 4 * var(--iam-space-2) + 4px); overflow-y: auto; padding: 2px; overscroll-behavior: contain; }
			.options .chip { box-sizing: border-box; min-height: var(--row); }
			.empty { color: var(--iam-on-surface-muted); font-size: var(--iam-font-size-small); }
			.item { gap: 2px; padding-right: 2px; }
			.item .name { all: unset; cursor: pointer; padding-right: var(--iam-space-1); }
			.item .name:focus-visible { text-decoration: underline; }
			.item .icon { width: 1.25rem; height: 1.25rem; color: inherit; opacity: .6; }
			.item .icon:hover, .item .icon:focus-visible { opacity: 1; }
			.item .icon svg { width: .8rem; height: .8rem; }
			.manage .item { padding-right: var(--iam-space-3); }
			.item[aria-pressed='true'] { font-weight: 700; box-shadow: 0 2px 5px color-mix(in srgb, var(--tag-color, #000) 55%, transparent); transform: translateY(-1px); }
		`,
	];

	/** Dialog mode: a chip opens the editor and every tag is listed. Off: a chip is added to the doc. */
	readonly manage = state(false);
	/** Shows the "find or create" input here. */
	readonly search = state(false);
	/** The text that narrows the list and names a new tag. */
	readonly filter = state('');
	/** Tags to leave out of the list (the doc's own). */
	readonly used = state<readonly string[]>([]);

	/** What the manager may do with the repository; a member that is absent turns its feature off. */
	readonly actions = state<TagManagerActions | undefined>(undefined);
	readonly lookup = state<((name: string) => Tag | undefined) | undefined>(undefined);
	/** The search the `+ doc` dialog shows; with it (and `addDocToTag`) the + button is there. */
	readonly docSearch = state<(() => MergedSearch) | undefined>(undefined);

	/** The color a new tag will get, shown on the "Create" chip before it is made; a new one after each use. */
	#newColor = state(randomColor());
	#editing = state<Editing | undefined>(undefined);
	#seed = state<EditorSeed | undefined>(undefined);
	#busy = state(false);

	#matches(): TagMatches {
		return matchTags(this.actions.get()?.allTags() ?? [], this.used.get(), this.filter.get());
	}

	/** Enter in the "find or create" input: the only match, else the name typed. */
	submit(): void {
		const { options, typed, canCreate } = this.#matches();
		if (options.length === 1 && !canCreate) this.#choose(options[0]!);
		else if (canCreate) this.#chooseNew(typed);
	}

	#done(): void {
		this.dispatchEvent(new CustomEvent('done', { bubbles: true, composed: true }));
	}

	/** A chip was pressed. */
	#choose(tg: Tag): void {
		if (this.manage.peek()) this.#edit(tg.name, false, tg);
		else void this.#addToDoc(tg.name);
	}

	#chooseNew(name: string): void {
		if (this.manage.peek()) this.#edit(name, true);
		else void this.#addToDoc(name, this.#newColor.peek());
	}

	async #addToDoc(name: string, color?: string, description?: string): Promise<void> {
		const n = name.trim();
		if (!n) return;
		try {
			await this.actions.peek()?.addTag?.(n, color, description);
		} catch {
			return; // already told the user
		}
		this.#newColor.set(randomColor());
		this.#stopEditing();
		this.#done();
	}

	#stopEditing(): void {
		this.#editing.set(undefined);
		this.#seed.set(undefined);
	}

	/** Opens the editor for an existing tag by name (the pencil on a chip the doc already has). */
	editTagNamed(name: string): void {
		this.#edit(name, false, this.lookup.peek()?.(name));
	}

	#edit(name: string, isNew: boolean, tg?: Tag): void {
		this.#editing.set({ name, isNew });
		this.#seed.set({ name, isNew, color: isNew ? this.#newColor.peek() : (tg?.color ?? randomColor()), description: tg?.description ?? '' });
	}

	async #apply({ name, color, description }: TagEditDetail): Promise<void> {
		const ed = this.#editing.peek();
		if (!ed) return;
		if (ed.isNew && !this.manage.peek()) return void (await this.#addToDoc(name, color, description));
		const actions = this.actions.peek();
		this.#busy.set(true);
		try {
			if (ed.isNew) {
				await actions?.addTag?.(name, color, description);
				this.filter.set('');
				this.#newColor.set(randomColor());
			} else {
				await actions?.editTag?.(ed.name, { newName: name !== ed.name ? name : undefined, color, description });
			}
			this.#edit(name, false, this.lookup.peek()?.(name)); // go on with the tag just made or changed
		} catch {
			// already told the user: the editor stays as it is
		} finally {
			this.#busy.set(false);
		}
	}

	async #delete(): Promise<void> {
		const ed = this.#editing.peek();
		if (!ed || ed.isNew) return;
		const ok = await confirm(`Delete the tag "${ed.name}"? It is removed from every doc that has it.`, { title: 'Delete tag', ok: 'Delete', variant: 'danger' });
		if (!ok) return;
		this.#busy.set(true);
		try {
			await this.actions.peek()?.deleteTag?.(ed.name);
			this.#stopEditing();
		} catch {
			// already told the user
		} finally {
			this.#busy.set(false);
		}
	}

	#editor(ed: Editing) {
		const actions = this.actions.get();
		const manage = this.manage.get();
		return t`<iam-tag-editor .seed=${this.#seed.get()} .actions=${actions} .busy=${this.#busy.get()}
			@apply=${(e: CustomEvent<TagEditDetail>) => void this.#apply(e.detail)} @cancel=${() => this.#stopEditing()} @delete=${() => void this.#delete()}>
			${ed.isNew || !actions?.docsWithTag ? null : t`<iam-tag-docs .tag=${ed.name} .roomy=${manage} .actions=${actions} .docSearch=${this.docSearch.get()}></iam-tag-docs>`}
		</iam-tag-editor>`;
	}

	protected override template() {
		return () => {
			const manage = this.manage.get();
			const { options, typed, canCreate } = this.#matches();
			const ed = this.#editing.get();
			const pencil = (name: string, run: () => void) => t`<button type="button" class="icon" title=${`Edit ${name}`} aria-label=${`Edit tag ${name}`} @click=${run}>${unsafeHtml(svgIcon('edit'))}</button>`;
			return t`
				${this.search.get() ? t`<div class="search"><label><input placeholder="Find or create a tag" aria-label="Find or create a tag" .value=${this.filter.get()} @input=${(e: Event) => this.filter.set((e.target as HTMLInputElement).value)} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); this.submit(); } }} /></label></div>` : null}
				<div class=${manage ? 'options manage' : 'options'}>
					${options.map((tg) => {
						const c = labelColor(tg.color);
						const on = !!ed && !ed.isNew && ed.name === tg.name;
						return t`<span class="chip item" aria-pressed=${manage ? String(on) : null} style=${c ? `--tag-color: ${c}` : ''}><button type="button" class="name" title=${tg.description ?? ''} @click=${() => this.#choose(tg)}>${tg.name}</button>${manage ? null : pencil(tg.name, () => this.#edit(tg.name, false, tg))}</span>`;
					})}
					${canCreate ? t`<span class="chip item" aria-pressed=${manage ? String(!!ed?.isNew) : null} style=${`--tag-color: #${this.#newColor.get()}`}><button type="button" class="name" title="New tag with this color" @click=${() => this.#chooseNew(typed)}>Create "${typed}"</button>${manage ? null : pencil(typed, () => this.#edit(typed, true))}</span>` : null}
					${options.length || canCreate ? null : t`<span class="empty">No tags.</span>`}
				</div>
				${ed ? this.#editor(ed) : null}`;
		};
	}
}
