// Replaces `i-version`: when the doc was created and last updated, and a button that lists the commits of the doc
// (the old bottom sheet). Each commit links to its page on GitHub; viewing an old version inside the app is not ported.
import { computed, css, state, t, tag, UIElement } from '@std-ui/core';
import type { DocMeta } from '../../../../cache/model.ts';
import type { Commit } from '../../../../github/model.ts';
import { bottomSheet } from '../../../../ui/overlay/native-dialog.ts';

const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const fmtTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function formatDate(date: Date | undefined): string {
	return date && !Number.isNaN(date.getTime()) ? fmt.format(date) : '';
}

/** The app writes "<message>, change: <note>" for saves that have a change note; the rest are other commits. */
export const isChangeCommit = (c: Commit): boolean => /, change:.*/.test(c.commit.message);

/** The commit list shown in the sheet. Text goes in as text, never as html: commit messages are not trusted. */
@tag('iam-version-history')
export class VersionHistory extends UIElement {
	/** The commits to list; set with a `.commits=` binding or the property. */
	readonly commits = state<readonly Commit[]>([]);
	/** Off: only the commits that carry a change note. */
	readonly all = state(false);

	protected override template() {
		const shown = computed(() => (this.all.get() ? this.commits.get() : this.commits.get().filter(isChangeCommit)));
		const row = (c: Commit) => {
			const when = new Date(c.commit.committer.date);
			const time = Number.isNaN(when.getTime()) ? '' : fmtTime.format(when);
			return t`<li style="padding:var(--iam-space-2) 0">
				<a href=${c.html_url} target="_blank" rel="noopener">${c.commit.message}</a>
				<div style="color:var(--iam-on-surface-muted);font-size:var(--iam-font-size-small)">${`${time} ${c.commit.author.name}`.trim()}</div>
			</li>`;
		};
		return () => t`
			<label><input type="checkbox" .checked=${this.all.get()} @change=${(e: Event) => this.all.set((e.target as HTMLInputElement).checked)}> All commits</label>
			<ul style="list-style:none;margin:0;padding:0">${shown.get().length ? shown.get().map(row) : 'No commits.'}</ul>`;
	}
}

/** Builds the commit list shown in the sheet. */
export function historyList(commits: readonly Commit[]): VersionHistory {
	const el = document.createElement('iam-version-history') as VersionHistory;
	el.commits.set(commits);
	return el;
}
@tag('iam-version')
export class Version extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = css`
		:host { display: block; color: var(--iam-on-surface-muted); font-size: var(--iam-font-size-small); }
		button { font: inherit; color: inherit; background: none; border: 0; padding: 0; text-decoration: underline; cursor: pointer; }
	`;

	/** The doc's meta; set with a `.meta=` binding of a signal, so it updates when the meta loads. */
	readonly meta = state<Pick<DocMeta, 'createDate' | 'updateDate'> | undefined>(undefined);
	/** Loads the doc's commits; without it there is no history button. */
	readonly history = state<(() => Promise<Commit[]>) | undefined>(undefined);

	#loading = state(false);
	#failed = state(false);

	async #showHistory(): Promise<void> {
		const load = this.history.peek();
		if (!load || this.#loading.peek()) return;
		this.#loading.set(true);
		this.#failed.set(false);
		try {
			bottomSheet(historyList(await load()), 'History');
		} catch (e) {
			console.warn('history', e);
			this.#failed.set(true);
		} finally {
			this.#loading.set(false);
		}
	}

	protected override template() {
		return () => {
			const created = formatDate(this.meta.get()?.createDate);
			const updated = formatDate(this.meta.get()?.updateDate);
			const button = this.history.get()
				? t` · <button type="button" .disabled=${this.#loading.get()} @click=${() => this.#showHistory()}>History</button>${this.#failed.get() ? ' (could not load)' : null}`
				: null;
			if (!created && !updated && !button) return;
			return t`<p>${created ? t`Created ${created}` : null}${created && updated && created !== updated ? ' · ' : null}${updated && updated !== created ? t`Updated ${updated}` : null}${button}</p>`;
		};
	}
}
