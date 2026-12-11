// The tags cloud, shown in a dialog from the home page: every tag as a colored chip, a form to add, change or delete
// the selected tag, and the docs that carry it. Logic is in `tag-cloud.ts`.
import { css, map, state, t, tag, UIElement } from '@std-ui/core';
import { getAllCaches } from '../caches.ts';
import { docHref } from '../lib/doc-link.ts';
import { describeError } from '../lib/errors.ts';
import { isSignedIn } from '../github/auth.ts';
import { confirm } from '../ui/overlay/native-dialog.ts';
import { snackbar } from '../ui/overlay/native-snackbar.ts';
import { labelColor } from '../features/doc/meta/tags/tags.ts';
import { createTagCloud, isColor, type TagCloud } from './tag-cloud.ts';

const value = (e: Event) => (e.target as HTMLInputElement).value;

@tag('iam-tags-cloud')
export class TagsCloud extends UIElement {
	static override styles = css`
		:host { display: block; }
		.cloud { display: flex; flex-wrap: wrap; gap: var(--iam-space-2); list-style: none; margin: 0 0 var(--iam-space-4); padding: 0; }
		.source { margin: var(--iam-space-3) 0 var(--iam-space-2); font-size: var(--iam-font-size-small); font-weight: 500; color: var(--iam-on-surface-muted); }
		.source:first-child { margin-top: 0; }
		.cloud .chip { cursor: pointer; border: 1px solid color-mix(in srgb, var(--tag-color, var(--iam-outline)) 60%, var(--iam-on-surface)); color: color-mix(in srgb, var(--tag-color, var(--iam-on-surface)) 40%, var(--iam-on-surface)); background: color-mix(in srgb, var(--tag-color, transparent) 13%, transparent); }
		.cloud .chip[aria-pressed='true'] { outline: 2px solid color-mix(in srgb, var(--tag-color, currentColor) 60%, var(--iam-on-surface)); outline-offset: 1px; }
		form { display: grid; gap: var(--iam-space-3); }
		.color-row { display: flex; align-items: center; gap: var(--iam-space-2); }
		.color-row input { flex: 1; min-width: 0; }
		.color-row .hash { font-weight: 500; }
		.actions { display: flex; gap: var(--iam-space-2); flex-wrap: wrap; }
		.docs { list-style: none; margin: var(--iam-space-4) 0 0; padding: 0; }
		.docs li { padding: var(--iam-space-1) 0; }
		.docs a { color: inherit; }
	`;
	/** One cloud per source (a tag is a label of one repository), stacked; the default source is first. */
	readonly #clouds = state<readonly { key: string; cloud: TagCloud }[] | undefined>(undefined);
	/** The source whose tag the form edits (the one of the last chip pressed). */
	readonly #active = state('');
	#started = false;

	protected override connect(): void {
		this.classList.add('iam-ui');
		if (this.#started) return;
		this.#started = true;
		void getAllCaches().then((all) => {
			const clouds = all.map(({ key, store, githubCache }) => {
				const cloud = createTagCloud({ store, github: githubCache });
				cloud.select(undefined);
				return { key, cloud };
			});
			this.#active.set(clouds[0]?.key ?? '');
			this.#clouds.set(clouds);
			for (const { cloud } of clouds) void cloud.load();
		}, (e) => console.error('tags cloud: caches', e));
	}

	/** Runs a write and tells the user how it went (writes need a signed-in user). */
	async #run(label: string, fn: () => Promise<void>): Promise<void> {
		try {
			await fn();
			void snackbar(`${label}.`);
		} catch (e) {
			console.error(label, e);
			void snackbar(`Could not ${label.toLowerCase()}: ${describeError(e, { signedIn: isSignedIn() })}${isSignedIn() ? '' : ' Writing needs a signed-in user.'}`, { variant: 'danger' });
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
			const clouds = this.#clouds.get();
			if (!clouds) return t`<span class="spinner center" role="status" aria-label="Loading"></span>`;
			const many = clouds.length > 1;
			const activeKey = this.#active.get();
			const active = clouds.find((c) => c.key === activeKey) ?? clouds[0];
			if (!active) return t`<p>No data source.</p>`;
			const { cloud } = active;
			const src = active.key === clouds[0]?.key ? undefined : active.key;
			const selected = cloud.selected.get();
			const color = cloud.color.get();
			const valid = isColor(color);
			const preview = valid ? `#${color}` : undefined;
			const pick = (key: string, c: TagCloud, name: string | undefined) => { this.#active.set(key); c.select(name); };
			return t`
				${clouds.map(({ key, cloud: c }) => {
					const on = key === active.key;
					const sel = c.selected.get();
					return t`${many ? t`<h3 class="source">${key}</h3>` : null}
					<ul class="cloud" aria-label=${many ? `Tags of ${key}` : 'Tags'}>
						${map(c.tags, (tg) => {
							const col = labelColor(tg.color);
							return t`<li><button type="button" class="chip" aria-pressed=${String(on && tg.name === sel)} title=${tg.description ?? ''} style=${col ? `--tag-color: ${col}` : ''} @click=${() => pick(key, c, tg.name)}>${tg.name}</button></li>`;
						})}
						<li><button type="button" class="chip" aria-pressed=${String(on && sel === undefined)} @click=${() => pick(key, c, undefined)}>+ New tag</button></li>
					</ul>`;
				})}
				<form @submit=${(e: Event) => e.preventDefault()}>
					${many ? t`<span class="hint">Source: ${active.key}</span>` : null}
					<label>Name
						<input required .value=${cloud.name.get()} @input=${(e: Event) => cloud.name.set(value(e))} />
					</label>
					<label>Color (6 hex digits)
						<span class="color-row">
							<span class="hash" style=${preview ? `color: ${preview}` : ''}>#</span>
							<input .value=${color} aria-invalid=${valid ? null : 'true'} aria-describedby="tag-color-hint" @input=${(e: Event) => cloud.color.set(value(e))} />
							<button type="button" class="text" @click=${() => cloud.newColor()}>New color</button>
						</span>
						<span id="tag-color-hint" class=${valid ? 'hint' : 'hint error'}>${valid ? '' : 'Enter 6 hex digits, e.g. 1d76db'}</span>
					</label>
					<label>Description
						<input .value=${cloud.description.get()} @input=${(e: Event) => cloud.description.set(value(e))} />
					</label>
					<div class="actions">
						${cloud.canApply.get() ? t`<button type="button" class="primary" ?disabled=${cloud.loading.get()} @click=${() => this.#run('Tag changed', () => cloud.apply())}>Apply</button>` : null}
						${cloud.canAdd.get() ? t`<button type="button" ?disabled=${cloud.loading.get()} @click=${() => this.#run('Tag added', () => cloud.add())}>Add</button>` : null}
						${selected !== undefined ? t`<button type="button" class="danger" @click=${() => this.#remove(cloud)}>Delete</button>` : null}
					</div>
				</form>
				${cloud.error.get() ? t`<p class="callout warning" role="status">${describeError(cloud.error.get(), { signedIn: isSignedIn() })}</p>` : null}
				${selected !== undefined
					? t`<ul class="docs" aria-label=${`Docs with the tag ${selected}`}>
						${cloud.docsLoading.get() ? t`<li><span class="spinner" role="status" aria-label="Loading"></span></li>` : null}
						${map(cloud.docs, (d) => t`<li><a href=${docHref('doc', d.id, d.format || 'md', src)}>${d.title}</a></li>`)}
					</ul>`
					: null}`;
		};
	}
}
