// The tags cloud, shown in a dialog from the home page: every tag as a colored chip, a form to add, change or delete
// the selected tag, and the docs that carry it. Logic is in `tag-cloud.ts`.
import '../ui/components.ts';
import { css, state, t, tag, UIElement } from '@std-ui/core';
import { getCaches } from '../caches.ts';
import { confirm } from '../ui/dialogs.ts';
import { snackbar } from '../ui/native-snackbar.ts';
import { labelColor } from '../ui/tags.ts';
import { createTagCloud, isColor, type TagCloud } from './tag-cloud.ts';

const value = (e: Event) => (e.target as HTMLInputElement).value;

@tag('iam-tags-cloud')
export class TagsCloud extends UIElement {
	static override styles = css`
		:host { display: block; }
		.cloud { display: flex; flex-wrap: wrap; gap: var(--wa-space-xs); list-style: none; margin: 0 0 var(--wa-space-m); padding: 0; }
		.chip { font: inherit; cursor: pointer; padding: 0 var(--wa-space-s); border: 1px solid var(--tag-color, var(--wa-color-neutral-border-normal));
			border-radius: 999px; color: var(--tag-color, inherit); background: color-mix(in srgb, var(--tag-color, transparent) 13%, transparent); }
		.chip[aria-pressed='true'] { outline: 2px solid var(--tag-color, currentColor); outline-offset: 1px; }
		form { display: grid; gap: var(--wa-space-s); }
		.actions { display: flex; gap: var(--wa-space-xs); }
		.docs { list-style: none; margin: var(--wa-space-m) 0 0; padding: 0; }
		.docs li { padding: var(--wa-space-3xs) 0; }
		.docs a { color: inherit; }
	`;

	readonly #cloud = state<TagCloud | undefined>(undefined);
	#started = false;

	protected override connect(): void {
		if (this.#started) return;
		this.#started = true;
		void getCaches().then(({ store, githubCache }) => {
			const cloud = createTagCloud({ store, github: githubCache });
			cloud.select(undefined);
			this.#cloud.set(cloud);
			void cloud.load();
		}, (e) => console.error('tags cloud: caches', e));
	}

	/** Runs a write and tells the user how it went (writes need a signed-in user). */
	async #run(label: string, fn: () => Promise<void>): Promise<void> {
		try {
			await fn();
			void snackbar(`${label}.`);
		} catch (e) {
			console.error(label, e);
			void snackbar(`Could not ${label.toLowerCase()}. Are you signed in?`, { variant: 'danger' });
		}
	}

	async #remove(cloud: TagCloud): Promise<void> {
		const tagName = cloud.selected.peek();
		if (!tagName) return;
		const ok = await confirm(`Delete the tag "${tagName}"? It is removed from every doc that has it.`, { title: 'Delete tag', ok: 'Delete', variant: 'danger' });
		if (ok) await this.#run(`Tag ${tagName} deleted`, () => cloud.remove());
	}

	protected override template() {
		return () => {
			const cloud = this.#cloud.get();
			if (!cloud) return t`<wa-spinner></wa-spinner>`;
			const selected = cloud.selected.get();
			const color = cloud.color.get();
			const preview = isColor(color) ? `#${color}` : undefined;
			return t`
				<ul class="cloud" aria-label="Tags">
					${cloud.tags.get().map((tg) => {
						const c = labelColor(tg.color);
						return t`<li><button type="button" class="chip" aria-pressed=${String(tg.name === selected)} title=${tg.description ?? ''} style=${c ? `--tag-color: ${c}` : ''} @click=${() => cloud.select(tg.name)}>${tg.name}</button></li>`;
					})}
					<li><button type="button" class="chip" aria-pressed=${String(selected === undefined)} @click=${() => cloud.select(undefined)}>+ New tag</button></li>
				</ul>
				<form @submit=${(e: Event) => e.preventDefault()}>
					<wa-input label="Name" required .value=${cloud.name.get()} @input=${(e: Event) => cloud.name.set(value(e))}></wa-input>
					<wa-input label="Color (6 hex digits)" .value=${color} style=${preview ? `--tag-color: ${preview}` : ''}
						hint=${isColor(color) ? '' : 'Enter 6 hex digits, e.g. 1d76db'} @input=${(e: Event) => cloud.color.set(value(e))}>
						<span slot="start" style=${preview ? `color: ${preview}` : ''}>#</span>
						<wa-button slot="end" appearance="plain" size="small" @click=${() => cloud.newColor()}>New color</wa-button>
					</wa-input>
					<wa-input label="Description" .value=${cloud.description.get()} @input=${(e: Event) => cloud.description.set(value(e))}></wa-input>
					<div class="actions">
						${cloud.canApply.get() ? t`<wa-button variant="brand" .loading=${cloud.loading.get()} @click=${() => this.#run('Tag changed', () => cloud.apply())}>Apply</wa-button>` : null}
						${cloud.canAdd.get() ? t`<wa-button .loading=${cloud.loading.get()} @click=${() => this.#run('Tag added', () => cloud.add())}>Add</wa-button>` : null}
						${selected !== undefined ? t`<wa-button variant="danger" appearance="outlined" @click=${() => this.#remove(cloud)}>Delete</wa-button>` : null}
					</div>
				</form>
				${cloud.error.get() ? t`<wa-callout variant="warning" role="status">${String((cloud.error.get() as Error)?.message ?? cloud.error.get())}</wa-callout>` : null}
				${selected !== undefined
					? t`<ul class="docs" aria-label=${`Docs with the tag ${selected}`}>
						${cloud.docsLoading.get() ? t`<li><wa-spinner></wa-spinner></li>` : null}
						${cloud.docs.get().map((d) => t`<li><a href=${`/doc?id=${d.id}&f=${encodeURIComponent(d.format || 'md')}`}>${d.title}</a></li>`)}
					</ul>`
					: null}`;
		};
	}
}
