// Replaces `i-version`: when the doc was created and last updated, and a button that lists the commits of the doc
// (the old bottom sheet). Each commit links to its page on GitHub; viewing an old version inside the app is not ported.
import { css, state, t, tag, UIElement } from '@std-ui/core';
import type { DocMeta } from '../../../../cache/model.ts';
import type { Commit } from '../../../../github/model.ts';
import { bottomSheet } from '../../../../ui/native-dialog.ts';

const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const fmtTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function formatDate(date: Date | undefined): string {
	return date && !Number.isNaN(date.getTime()) ? fmt.format(date) : '';
}

/** The app writes "<message>, change: <note>" for saves that have a change note; the rest are other commits. */
export const isChangeCommit = (c: Commit): boolean => /, change:.*/.test(c.commit.message);

/** Builds the commit list shown in the sheet. Plain DOM with `textContent`: commit messages are not trusted as html. */
export function historyList(commits: readonly Commit[]): HTMLElement {
	const root = document.createElement('div');
	const label = document.createElement('label');
	const toggle = document.createElement('input');
	toggle.type = 'checkbox';
	label.append(toggle, ' All commits');
	const list = document.createElement('ul');
	list.style.cssText = 'list-style:none;margin:0;padding:0';
	root.append(label, list);
	const draw = () => {
		const all = toggle.checked;
		const shown = all ? commits : commits.filter(isChangeCommit);
		list.replaceChildren(
			...(shown.length ? shown : []).map((c) => {
				const li = document.createElement('li');
				li.style.cssText = 'padding:var(--iam-space-2) 0';
				const a = document.createElement('a');
				a.href = c.html_url;
				a.target = '_blank';
				a.rel = 'noopener';
				a.textContent = c.commit.message;
				const meta = document.createElement('div');
				meta.style.cssText = 'color:var(--iam-on-surface-muted);font-size:var(--iam-font-size-small)';
				const when = new Date(c.commit.committer.date);
				meta.textContent = `${Number.isNaN(when.getTime()) ? '' : fmtTime.format(when)} ${c.commit.author.name}`.trim();
				li.append(a, meta);
				return li;
			}),
		);
		if (!shown.length) list.textContent = 'No commits.';
	};
	toggle.addEventListener('change', draw);
	draw();
	return root;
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
