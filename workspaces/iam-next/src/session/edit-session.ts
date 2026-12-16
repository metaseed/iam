// A doc open in the editor: a `ReadSession` whose text can be changed. It adds only what editing needs: the edit
// state (text, save, unsaved) and the `EditContext` actions that rewrite the text. Everything a widget reads about
// the doc comes from the `ReadSession` part, so the editor's preview and the doc page see the same thing.
import type { EditActions } from './edit-actions.ts';
import type { DocEdit } from './doc-edit.ts';
import { NEW_DOC_ID } from '../store/const.ts';
import { addSubPageToText, removeSubPageFromText } from '../markdown/subpage-text.ts';
import { randomColor } from '../tags/tag-color.ts';
import { addTagToText, removeTagFromText } from '../tags/tag-text.ts';
import { ReadSession, type DocKey, type SessionDeps } from './read-session.ts';

export class EditSession extends ReadSession {
	readonly edit: DocEdit;

	private constructor(deps: SessionDeps, key: DocKey, edit: DocEdit) {
		super(deps, key);
		this.edit = edit;
	}

	/** Opens a doc for editing; `id` `'new'` starts a draft (nothing is created remotely until the first save). */
	static async open(deps: SessionDeps, { id, format, src }: { id: string; format: string; src?: string }): Promise<EditSession> {
		const { repo } = deps;
		repo.prefetchLabels();
		let docId: number;
		if (id === 'new') {
			docId = repo.createDraft();
		} else {
			docId = Number(id);
			await repo.loadContent(docId, format); // cached copy first, then a newer one
		}
		const edit = repo.edit(docId);		return new EditSession(deps, { id: edit.isNew ? undefined : docId, format, src }, edit);
	}

	get isNew(): boolean {
		return this.edit.isNew;
	}

	protected override get storeId(): number | undefined {
		return this.edit.isNew ? NEW_DOC_ID : this.key.id;
	}

	/** The text being edited, not the stored one. */
	protected override currentText(): string {
		return this.edit.text.get();
	}

	#actions?: EditActions;

	/** What the editor adds: changes that rewrite the text. */
	override get actions(): EditActions {
		return (this.#actions ??= this.#createActions());
	}

	#createActions(): EditActions {
		const { id, src } = this.key;
		const text = this.edit.text;
		const tagActions = this.repo.tagActions(src);
		return {
			tags: {
				allTags: tagActions.allTags,
				editTag: tagActions.edit,
				docsWithTag: (name) => tagActions.docsWithTag(name, id),
				removeTagFromDoc: tagActions.removeFromDoc,
				// this doc changes in the editor's text (saved with it); any other is saved on its own
				addDocToTag: async (docId, name) => {
					if (docId === id) text.update((t) => addTagToText(t, name));
					else return tagActions.addToDoc(docId, name);
				},
				deleteTag: async (name) => {
					await tagActions.remove(name);
					text.update((t) => removeTagFromText(t, name));
				},
				addTag: async (name, newColor, newDescription) => {
					text.update((t) => addTagToText(t, name));
					// a new name becomes a repository label with a random color, so it has one like every other tag
					await tagActions.create(name, newColor ?? randomColor(), newDescription ?? '');
				},
			},
			removeTag: (name) => text.update((t) => removeTagFromText(t, name)),
			addSubPage: (n) => text.update((t) => addSubPageToText(t, n)),
			removeSubPage: (n) => text.update((t) => removeSubPageFromText(t, n)),
			docSearch: () => this.repo.docSearch(),
			saveDoc: () => this.edit.save(),
		};
	}

	/** Page left: keeps typed text (existing docs) and stops the timer. */
	async dispose(): Promise<void> {
		await this.edit.dispose();
	}
}