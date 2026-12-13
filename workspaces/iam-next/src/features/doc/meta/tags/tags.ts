// Replaces `i-tag` (view part): the tags of a doc as colored chips, each a link to the search for that tag. Colors and
// descriptions come from the repository's labels (the store's tags); a tag the store does not know is shown plain.
// In the editor preview (`addTag` set) each chip has a remove button and a "+ Tag" button that grows into a
// find-or-create input; the list of tags and the tag editor under it are `<iam-tag-manager>` (see `tag-manager.ts`).
import { svgIcon } from '../../../../ui/icons.ts';
import { css, map, state, t, tag, unsafeHtml, UIElement } from '@std-ui/core';
import { store } from '@std-ui/ext';
import type { Tag } from '../../../../store/doc-store.ts';
import type { TagManagerActions } from '../../../../tags/types.ts';
import type { MergedSearch } from '../../../../search/merged-search.ts';
import { tagChipStyles } from '../../../../tags/tag-styles.ts';
import '../../../../tags/tag-manager.ts';
import type { TagManager } from '../../../../tags/tag-manager.ts';

import { labelColor } from '../../../../tags/tag-color.ts';
export { labelColor };

@tag('iam-tags')
export class Tags extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = [
		tagChipStyles,
		css`
			:host { display: block; }
			nav { display: flex; flex-wrap: wrap; align-items: center; gap: var(--iam-space-2); }
			.chip .icon { margin-left: var(--iam-space-1); width: 1.25rem; height: 1.25rem; }
			.chip .icon + .icon { margin-left: var(--iam-space-1); }
			/* the last button sits in the middle of the chip's round end (the chip's right padding is taken back) */
			.chip .icon:last-child { margin-right: calc(0.25rem - var(--iam-space-3)); }
			iam-tag-manager { margin-top: var(--iam-space-2); }
			.adder { display: inline-flex; align-items: center; }
			.add { border: 1px dashed var(--iam-outline); border-radius: var(--iam-radius-full); background: none; padding: 0 var(--iam-space-3); font-size: var(--iam-font-size-small); color: var(--iam-on-surface-muted); cursor: pointer;
				max-width: 8rem; white-space: nowrap; overflow: hidden; transition: max-width .25s ease, opacity .15s ease, padding .25s ease, border-width .25s ease; }
			.adder[data-open='true'] .add { max-width: 0; padding-inline: 0; border-width: 0; opacity: 0; pointer-events: none; }
			.field { display: inline-flex; align-items: center; max-width: 0; opacity: 0; visibility: hidden; overflow: hidden; border: 1px solid var(--iam-outline); border-radius: var(--iam-radius-full);
				transition: max-width .25s ease, opacity .2s ease, visibility 0s .25s; }
			.adder[data-open='true'] .field { max-width: 20rem; opacity: 1; visibility: visible; transition-delay: 0s; }
			.field input { flex: 1; min-width: 0; width: 12rem; border: 0; outline: 0; background: none; font: inherit; font-size: var(--iam-font-size-small); color: inherit; padding: 0 var(--iam-space-3); }
			.field:focus-within { border-color: var(--iam-primary, currentColor); }
			.field .icon { margin-right: 2px; }
			@media (prefers-reduced-motion: reduce) { .add, .field { transition: none; } }
		`,
	];

	/** The tags to show; set with a `.names=` binding. */
	readonly names = store<string[]>([], { depth: 0, structure: true });

	/** Finds the label of a tag; read inside the template, so a tag list that loads later updates the chips. */
	lookup: (name: string) => Tag | undefined = () => undefined;

	/** Editor only: every known tag, and the actions. Without `addTag` the chips are plain links. Signals, so the chips follow when they are set after the first render. */
	/** Editor only: what the manager may do. Without ddTag the chips are plain links. A signal, so the chips follow when it is set after the first render. */
	readonly actions = state<TagManagerActions | undefined>(undefined);
	readonly removeTag = state<((name: string) => void) | undefined>(undefined);
	readonly docSearch = state<(() => MergedSearch) | undefined>(undefined);

	#open = state(false);
	#filter = state('');

	#close(): void {
		this.#filter.set('');
		this.#open.set(false);
	}

	#manager(): TagManager | null {
		return this.shadowRoot?.querySelector('iam-tag-manager') as TagManager | null;
	}

	protected override template() {
		return () => {
			const editable = !!this.actions.get()?.addTag;
			if (!editable && !this.names.length.get()) return;
			const remove = this.removeTag.get();
			const open = editable && this.#open.get(); // the pencils show with the "find or create" input
			const chip = (name: string) => {
				const info = this.lookup(name);
				const color = labelColor(info?.color);
				const style = color ? `--tag-color: ${color}` : '';
				const href = `/search?tag=${encodeURIComponent(name)}`;
				const title = info?.description ?? name;
				return editable
					? t`<span class="chip" style=${style}><a href=${href} title=${title}>${name}</a>${open && this.actions.get()?.editTag ? t`<button type="button" class="icon" title=${`Edit ${name}`} aria-label=${`Edit tag ${name}`} @click=${() => this.#manager()?.editTagNamed(name)}>${unsafeHtml(svgIcon('edit'))}</button>` : null}<button type="button" class="icon" title=${`Remove ${name}`} aria-label=${`Remove tag ${name}`} @click=${() => remove?.(name)}>${unsafeHtml(svgIcon('close'))}</button></span>`
					: t`<a class="chip" href=${href} title=${title} style=${style}>${name}</a>`;
			};
			return t`<nav aria-label="Tags">${map(this.names, chip)}${editable ? t`<span class="adder" data-open=${String(open)}>
					<button type="button" class="add" aria-expanded=${String(open)} tabindex=${open ? '-1' : '0'} @click=${() => { this.#open.set(true); setTimeout(() => this.shadowRoot?.querySelector<HTMLInputElement>('.field input')?.focus()); }}>+ Tag</button>
					<span class="field">
						<input placeholder="Find or create a tag" tabindex=${open ? '0' : '-1'} .value=${this.#filter.get()} @input=${(e: Event) => this.#filter.set((e.target as HTMLInputElement).value)} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); this.#manager()?.submit(); } else if (e.key === 'Escape') this.#close(); }} />
						<button type="button" class="icon" title="Cancel" aria-label="Cancel" tabindex=${open ? '0' : '-1'} @click=${() => this.#close()}>${unsafeHtml(svgIcon('close'))}</button>
					</span>
				</span>` : null}</nav>
				${open ? t`<iam-tag-manager .filter=${this.#filter.get()} .used=${this.names.get()} .actions=${this.actions.get()} .lookup=${this.lookup} .docSearch=${this.docSearch.get()} @done=${() => this.#close()}></iam-tag-manager>` : null}`;
		};
	}
}
