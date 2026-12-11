// The commit list shown in the history sheet. Each commit links to its page on GitHub.
import { computed, css, state, t, tag, UIElement } from '@std-ui/core';
import type { Commit } from '../../../../github/model.ts';

const fmtTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** The app writes "<message>, change: <note>" for saves that have a change note; the rest are other commits. */
export const isChangeCommit = (c: Commit): boolean => /, change:.*/.test(c.commit.message);

/** Text goes in as text, never as html: commit messages are not trusted. */
@tag('iam-version-history')
export class VersionHistory extends UIElement {
	/** The commits to list; set with a `.commits=` binding or the property. */
	readonly commits = state<readonly Commit[]>([]);
	/** Off: only the commits that carry a change note. */
	readonly all = state(false);
	/** Shows the doc as of a commit (its sha); without it a click on the message opens the commit on GitHub. */
	openVersion?: (sha: string) => void;

	protected override template() {
		const shown = computed(() => (this.all.get() ? this.commits.get() : this.commits.get().filter(isChangeCommit)));
		const row = (c: Commit) => {
			const when = new Date(c.commit.committer.date);
			const time = Number.isNaN(when.getTime()) ? '' : fmtTime.format(when);
			const open = this.openVersion;
			const onOpen = (e: MouseEvent): void => {
				if (!open || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // modified clicks keep their default
				e.preventDefault();
				open(c.sha);
			};
			return t`<li>
				<div class="row">
					<a class="msg" href=${c.html_url} target="_blank" rel="noopener" @click=${onOpen}>${c.commit.message}</a>
					<a class="diff" href=${c.html_url} target="_blank" rel="noopener" title="Show the diff on GitHub">Diff</a>
				</div>
				<div class="meta">${`${time} ${c.commit.author.name}`.trim()}</div>
			</li>`;
		};
		return () => t`
			<header>
				<h3>Version history</h3>
				<label class="toggle">
					<input type="checkbox" .checked=${this.all.get()} @change=${(e: Event) => this.all.set((e.target as HTMLInputElement).checked)}>
					<span>Show all commits (include saves without a change note)</span>
				</label>
			</header>
			<ul>${shown.get().length ? shown.get().map(row) : t`<li class="meta">No commits.</li>`}</ul>`;
	}

	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = css`
		:host { display: block; }
		header { display: flex; flex-direction: column; gap: var(--iam-space-2); padding-bottom: var(--iam-space-2); border-bottom: 1px solid var(--iam-on-surface-muted); }
		h3 { margin: 0; font-size: 1.1em; }
		.toggle { display: flex; align-items: center; gap: var(--iam-space-2); cursor: pointer; font-size: var(--iam-font-size-small); }
		.toggle input { margin: 0; flex: none; }
		ul { list-style: none; margin: 0; padding: 0; }
		li { padding: var(--iam-space-2) 0; }
		.row { display: flex; align-items: baseline; gap: var(--iam-space-2); }
		.msg { flex: 1; min-width: 0; word-break: break-word; }
		.diff { flex: none; font-size: var(--iam-font-size-small); padding: 0 var(--iam-space-2); border: 1px solid currentColor; border-radius: 4px; text-decoration: none; }
		.meta { color: var(--iam-on-surface-muted); font-size: var(--iam-font-size-small); }
	`;
}

/** Builds the commit list shown in the sheet. */
export function historyList(commits: readonly Commit[], openVersion?: (sha: string) => void): VersionHistory {
	const el = document.createElement('iam-version-history') as VersionHistory;
	el.commits.set(commits);
	el.openVersion = openVersion;
	return el;
}
