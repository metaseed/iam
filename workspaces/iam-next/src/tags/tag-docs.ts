// `<iam-tag-docs>`: the docs that have one tag, each with a button that takes the tag out of that doc, and a + button that
// puts the tag on another doc (found with the shared doc search). Taking a tag out waits for a countdown notification
// that can cancel it. What it does with the repository comes in through `actions`.
import { css, effect, state, t, tag, unsafeHtml, UIElement } from '@std-ui/core';
import { svgIcon } from '../ui/icons.ts';
import { snackbar } from '../ui/overlay/native-snackbar.ts';
import { undoable } from '../ui/overlay/undoable.ts';
import type { MergedSearch } from '../search/merged-search.ts';
import { pickDoc } from '../search/pick-doc.ts';
import { tagChipStyles } from './tag-styles.ts';
import type { TagDoc, TagManagerActions } from './types.ts';

@tag('iam-tag-docs')
export class TagDocs extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = [
		tagChipStyles,
		css`
			:host { display: block; }
			.docs { display: grid; gap: var(--iam-space-1); font-size: var(--iam-font-size-small); }
			.hint { color: var(--iam-on-surface-muted); }
			.head { display: flex; align-items: center; justify-content: space-between; gap: var(--iam-space-2); }
			ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; max-height: 9rem; overflow-y: auto; }
			/* in the manager dialog there is room: the list takes the height the dialog has left */
			.roomy ul { max-height: max(9rem, calc(min(95vh, 56rem) - 20rem)); }
			li { display: flex; align-items: center; justify-content: space-between; gap: var(--iam-space-2); padding-left: var(--iam-space-2); border-radius: 6px; }
			li:hover { background: color-mix(in srgb, var(--iam-on-surface) 8%, transparent); }
			a { color: inherit; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		`,
	];

	/** The tag whose docs are listed; the list is read again when it changes. */
	readonly tag = state('');
	/** Dialog mode: the list may grow with the dialog. */
	readonly roomy = state(false);
	readonly actions = state<TagManagerActions | undefined>(undefined);
	/** The search the + dialog shows; with it (and `addDocToTag`) the + button is there. */
	readonly docSearch = state<(() => MergedSearch) | undefined>(undefined);

	#docs = state<readonly TagDoc[]>([]);
	#loading = state(false);
	#removing = state<readonly number[]>([]);
	/** `tag:id` of the docs whose removal waits for its countdown: hidden from the list, not yet changed. */
	#pending = state<readonly string[]>([]);
	#run = 0;
	#stop?: () => void;

	protected override connect(): void {
		this.#stop = effect(() => void this.#load(this.tag.get()));
	}

	protected override disconnect(): void {
		this.#stop?.();
	}

	async #load(name: string): Promise<void> {
		const run = ++this.#run; // forget a list still loading for the tag before
		this.#docs.set([]);
		this.#loading.set(false);
		const load = this.actions.peek()?.docsWithTag;
		if (!load || !name) return;
		this.#loading.set(true);
		try {
			const found = await load(name);
			if (run === this.#run) this.#docs.set(found);
		} catch (e) {
			console.warn('tags: docs of the tag', e);
		} finally {
			if (run === this.#run) this.#loading.set(false);
		}
	}

	/** Finds a doc with the shared doc search and puts the tag on it. */
	#add(search: () => MergedSearch): void {
		const name = this.tag.peek();
		pickDoc(search(), 'Add a doc to the tag', (id) => {
			if (this.#docs.peek().some((d) => d.id === id)) return snackbar('That doc has the tag already.');
			const add = this.actions.peek()?.addDocToTag;
			if (!add) return;
			// the doc is shown at once (the search behind the list may not know the new label yet); a failure is already shown
			void add(id, name).then((doc) => {
				if (doc) this.#docs.update((docs) => (docs.some((d) => d.id === doc.id) ? docs : [doc, ...docs]));
				else void this.#load(name);
			}, () => undefined);
		});
	}

	/** The row leaves the list at once; a countdown notification can bring it back, else the doc is changed. */
	#scheduleRemove(doc: TagDoc): void {
		const name = this.tag.peek();
		const key = `${name}:${doc.id}`;
		if (this.#pending.peek().includes(key)) return;
		undoable(`Removing "${name}" from "${doc.title}"`, {
			cancelLabel: `Cancel removing ${name} from ${doc.title}`,
			hide: () => this.#pending.update((list) => [...list, key]),
			restore: () => this.#pending.update((list) => list.filter((k) => k !== key)),
			commit: () => this.#removeFrom(doc, name),
		});
	}

	async #removeFrom(doc: TagDoc, name: string): Promise<void> {
		const remove = this.actions.peek()?.removeTagFromDoc;
		if (!remove || this.#removing.peek().includes(doc.id)) return;
		this.#removing.update((ids) => [...ids, doc.id]);
		try {
			await remove(doc.id, name);
			this.#docs.update((docs) => docs.filter((d) => d.id !== doc.id));
		} catch {
			// already told the user
		} finally {
			this.#removing.update((ids) => ids.filter((id) => id !== doc.id));
		}
	}

	protected override template() {
		return () => {
			const name = this.tag.get();
			const removing = this.#removing.get();
			const pending = this.#pending.get();
			const search = this.docSearch.get();
			const row = (d: TagDoc) => t`<li><a href=${d.href} title=${d.title}>${d.title}</a><button type="button" class="icon" title="Remove the tag from this doc" aria-label=${`Remove the tag ${name} from ${d.title}`} ?disabled=${removing.includes(d.id)} @click=${() => this.#scheduleRemove(d)}>${unsafeHtml(svgIcon('close'))}</button></li>`;
			const add = search && this.actions.get()?.addDocToTag
				? t`<button type="button" class="icon" title="Add a doc to this tag" aria-label=${`Add a doc to the tag ${name}`} @click=${() => this.#add(search)}>${unsafeHtml(svgIcon('plus'))}</button>`
				: null;
			const shown = this.#docs.get().filter((d) => !pending.includes(`${name}:${d.id}`));
			return t`<div class=${this.roomy.get() ? 'docs roomy' : 'docs'} role="group" aria-label=${`Docs with the tag ${name}`}>
				<div class="head"><span class="hint">${this.#loading.get() ? 'Loading docs...' : shown.length ? `Docs with this tag (${shown.length})` : 'No other doc has this tag.'}</span>${add}</div>
				<ul>${shown.map(row)}</ul>
			</div>`;
		};
	}
}
