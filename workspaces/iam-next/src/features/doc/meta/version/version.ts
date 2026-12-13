// Replaces `i-version`: when the doc was created and last updated, and a button that lists the commits of the doc
// (the old bottom sheet). Each commit links to its page on GitHub; viewing an old version inside the app is not ported.
import { css, state, t, tag, UIElement } from '@std-ui/core';
import type { DocMeta } from '../../../../cache/model.ts';
import type { Commit } from '../../../../github/model.ts';
import { bottomSheet } from '../../../../ui/overlay/native-dialog.ts';
import { historyList } from './version-history.ts';

const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function formatDate(date: Date | undefined): string {
	return date && !Number.isNaN(date.getTime()) ? fmt.format(date) : '';
}

/** `Name <mail@host>` (or only a name, or only a mail address) of the head meta `author:`. */
export function parseAuthor(author: string | undefined): { name: string; email?: string } | undefined {
	const text = author?.trim();
	if (!text) return;
	const m = /^(.*?)\s*<\s*([^<>\s@]+@[^<>\s@]+)\s*>$/.exec(text) ?? /^()([^<>\s@]+@[^<>\s@]+)$/.exec(text);
	if (!m) return { name: text };
	const email = m[2]!;
	return { name: m[1]?.trim() || email, email };
}

@tag('iam-version')
export class Version extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = css`
		:host { display: block; color: var(--iam-on-surface-muted); font-size: var(--iam-font-size-small); }
		a { color: inherit; }
		button { font: inherit; color: inherit; background: none; border: 0; padding: 0; text-decoration: underline; cursor: pointer; }
	`;

	/** The doc's meta; set with a `.meta=` binding of a signal, so it updates when the meta loads. */
	readonly meta = state<Pick<DocMeta, 'createDate' | 'updateDate' | 'version'> | undefined>(undefined);
	/** The head meta `author:` (`Name <mail@example.com>`); a mail address makes the name a mailto link. */
	readonly author = state<string | undefined>(undefined);
	/** Loads the doc's commits; without it there is no history button. */
	readonly history = state<(() => Promise<Commit[]>) | undefined>(undefined);

	/** Shows the doc as of a commit; without it the commit links only open GitHub. */
	readonly openVersion = state<((sha: string) => void) | undefined>(undefined);

	#loading = state(false);
	#failed = state(false);

	async #showHistory(): Promise<void> {
		const load = this.history.peek();
		if (!load || this.#loading.peek()) return;
		this.#loading.set(true);
		this.#failed.set(false);
		try {
			const open = this.openVersion.peek();
			const sheet = bottomSheet(
				historyList(await load(), open && ((sha) => { sheet.close(); open(sha); }), new URLSearchParams(location.search).get('ver') ?? undefined),
				'History',
			);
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
			const v = this.meta.get()?.version;
			const button = this.history.get()
				? t` · <button type="button" .disabled=${this.#loading.get()} title="Version history" aria-label=${v ? `Version ${v}, show history` : 'Show history'} @click=${() => this.#showHistory()}>${v ? `v${v}` : 'History'}</button>${this.#failed.get() ? ' (could not load)' : null}`
				: null;
			const a = parseAuthor(this.author.get());
			const author = a ? t`${a.email ? t`<a href=${`mailto:${a.email}`} title=${`Send an email to ${a.email}`}>${a.name}</a>` : a.name}${created || updated || button ? ' · ' : null}` : null;
			if (!created && !updated && !button && !author) return;
			return t`<p>${author}${created ? t`Created ${created}` : null}${created && updated && created !== updated ? ' · ' : null}${updated && updated !== created ? t`${new URLSearchParams(location.search).get('ver') ? 'Version of' : 'Updated'} ${updated}` : null}${button}</p>`;
		};
	}
}
