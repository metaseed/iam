// `<iam-tag-editor>`: the form of one tag, all in one line: name, color, description and the icon buttons (apply, cancel,
// delete). It only edits what it is given (`seed`) and says what happened with events; the caller does the work:
//   `apply` (detail: name, color, description), `cancel`, `delete`.
// Whatever is put inside it (the docs that have the tag) shows under the line.
import { css, effect, state, t, tag, unsafeHtml, UIElement } from '@std-ui/core';
import { isColor, randomColor } from './tag-color.ts';
import { svgIcon } from '../ui/icons.ts';
import { tagChipStyles } from './tag-styles.ts';
import type { TagManagerActions } from './types.ts';

/** What the form starts with. A new object restarts the form (also for the same tag, after it was applied). */
export interface EditorSeed {
	name: string;
	/** A tag that does not exist yet. */
	isNew: boolean;
	color: string;
	description: string;
}

export interface TagEditDetail {
	name: string;
	color: string;
	description: string;
}

/** The events the editor sends: name and what they carry. */
export interface TagEditorEvents {
	apply: TagEditDetail;
	cancel: undefined;
	delete: undefined;
}

@tag('iam-tag-editor')
export class TagEditor extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = [
		tagChipStyles,
		css`
			:host { display: block; }
			.editor { display: flex; flex-wrap: wrap; align-items: center; gap: var(--iam-space-2); padding: var(--iam-space-2); margin-top: var(--iam-space-2); border: 1px solid var(--iam-outline); border-radius: 12px; }
			.field-name, .desc { height: 2rem; box-sizing: border-box; border: 1px solid var(--iam-outline); border-radius: 8px; padding: 0 var(--iam-space-2); background: none; font: inherit; font-size: var(--iam-font-size-small); color: inherit; outline: 0; min-width: 0; }
			.field-name { width: 9rem; }
			.desc { flex: 1 1 8rem; }
			.field-name:focus, .desc:focus, .hex-box:focus-within { border-color: var(--iam-primary, currentColor); }
			.field-name[aria-invalid='true'] { border-color: var(--iam-error, red); }
			.hex-box { display: flex; align-items: center; gap: var(--iam-space-1); width: 8rem; height: 2rem; box-sizing: border-box; overflow: hidden; border: 1px solid var(--iam-outline); border-radius: 8px; padding-right: var(--iam-space-1); }
			.hex-box[data-invalid] { border-color: var(--iam-error, red); }
			.hash { position: relative; align-self: stretch; flex: none; display: grid; place-items: center; aspect-ratio: 1; color: #fff; text-shadow: 0 0 3px rgba(0,0,0,.6); cursor: pointer; line-height: 1; }
			.hash input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
			.hex { flex: 1; min-width: 0; border: 0; outline: 0; background: none; padding: 0; font: inherit; font-family: monospace; font-size: var(--iam-font-size-small); color: inherit; }
			.ops { display: inline-flex; align-items: center; gap: 2px; margin-left: auto; }
			.ops .ok { color: var(--iam-primary, #36c); }
			.ops .danger { color: var(--iam-error, #d33); }
			slot { display: block; flex: 1 0 100%; }
		`,
	];

	readonly seed = state<EditorSeed | undefined>(undefined);
	/** The tags that exist, for the "name is taken" check. */
	readonly actions = state<TagManagerActions | undefined>(undefined);
	/** Waiting for the caller's work: the apply and delete buttons are off. */
	readonly busy = state(false);

	#name = state('');
	#color = state('');
	#desc = state('');
	#stop?: () => void;

	protected override connect(): void {
		this.#stop = effect(() => {
			const s = this.seed.get();
			if (!s) return;
			this.#name.set(s.name);
			this.#color.set(s.color);
			this.#desc.set(s.description);
		});
	}

	protected override disconnect(): void {
		this.#stop?.();
	}

	#emit<K extends keyof TagEditorEvents>(type: K, ...detail: TagEditorEvents[K] extends undefined ? [] : [TagEditorEvents[K]]): void {
		this.dispatchEvent(new CustomEvent(type, { detail: detail[0] }));
	}

	#apply(): void {
		this.#emit('apply', { name: this.#name.peek().trim(), color: this.#color.peek().toLowerCase(), description: this.#desc.peek() });
	}

	/** Whether another tag has this name. */
	#taken(name: string, own: string): boolean {
		return name !== own && (this.actions.get()?.allTags() ?? []).some((tg) => tg.name === name);
	}

	protected override template() {
		return () => {
			const seed = this.seed.get();
			if (!seed) return;
			const name = this.#name.get().trim();
			const color = this.#color.get();
			const valid = isColor(color);
			const preview = valid ? `#${color}` : undefined;
			const nameOk = !!name && !this.#taken(name, seed.name);
			const changed = seed.isNew || name !== seed.name || color.toLowerCase() !== seed.color.toLowerCase() || this.#desc.get() !== seed.description;
			const busy = this.busy.get();
			const icon = (n: string) => unsafeHtml(svgIcon(n));
			const label = seed.isNew ? 'Create the tag' : 'Apply the changes';
			return t`<div class="editor" role="group" aria-label=${`Edit tag ${seed.name}`}>
				<input class="field-name" placeholder="Name" aria-label="Name" aria-invalid=${nameOk ? null : 'true'} .value=${this.#name.get()} @input=${(e: Event) => this.#name.set((e.target as HTMLInputElement).value)} />
				<span class="hex-box" data-invalid=${valid ? null : 'true'}>
					<label class="hash" title="Pick a color" style=${preview ? `background: ${preview}` : ''}>#<input type="color" aria-label="Pick a color" .value=${preview ?? '#808080'} @input=${(e: Event) => this.#color.set((e.target as HTMLInputElement).value.slice(1))} /></label>
					<input class="hex" maxlength="6" spellcheck="false" aria-label="Color, 6 hex digits" .value=${color} @input=${(e: Event) => this.#color.set((e.target as HTMLInputElement).value.replace(/^#/, ''))} />
					<button type="button" class="icon" title="New random color" aria-label="New random color" @click=${() => this.#color.set(randomColor())}>${icon('refresh')}</button>
				</span>
				<input class="desc" placeholder="Description" aria-label="Description" .value=${this.#desc.get()} @input=${(e: Event) => this.#desc.set((e.target as HTMLInputElement).value)} />
				<span class="ops">
					<button type="button" class="icon ok" title=${label} aria-label=${label} ?disabled=${!valid || !nameOk || !changed || busy} @click=${() => this.#apply()}>${icon('check')}</button>
					<button type="button" class="icon" title="Cancel" aria-label="Cancel" @click=${() => this.#emit('cancel')}>${icon('close')}</button>
					${seed.isNew || !this.actions.get()?.deleteTag ? null : t`<button type="button" class="icon danger" title="Delete the tag" aria-label=${`Delete the tag ${seed.name}`} ?disabled=${busy} @click=${() => this.#emit('delete')}>${icon('trash')}</button>`}
				</span>
				<slot></slot>
			</div>`;
		};
	}
}
