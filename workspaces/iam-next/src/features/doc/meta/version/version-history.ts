// The commit list shown in the history sheet. Each commit links to its page on GitHub.
import { computed, css, state, t, tag, UIElement } from '@std-ui/core';
import type { Commit } from '../../../../github/model.ts';

const fmtTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const fmtUtc = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
/** The tooltip of a time: the same moment in UTC, which is how a "restore version of ..." note names a version. */
const utcTitle = (d: Date): string => `${fmtUtc.format(d).replace(/\s/g, ' ')} UTC`;

/** The app writes "<message>, change: <note>" for saves that have a change note; the rest are other commits. */
export const isChangeCommit = (c: Commit): boolean => /, change:.*/.test(c.commit.message);

/** The "show all commits" choice lasts for the browser tab's session. */
const SHOW_ALL_HISTORY_VERSIONS_KEY = 'iam.history.show-all';
const recalledAll = (): boolean => { try { return sessionStorage.getItem(SHOW_ALL_HISTORY_VERSIONS_KEY) === '1'; } catch { return false; } };
const rememberAll = (on: boolean): void => { try { sessionStorage.setItem(SHOW_ALL_HISTORY_VERSIONS_KEY, on ? '1' : '0'); } catch { /* storage blocked: not remembered */ } };

/** Text goes in as text, never as html: commit messages are not trusted. */
@tag('iam-version-history')
export class VersionHistory extends UIElement {
	/** The commits to list; set with a `.commits=` binding or the property. */
	readonly commits = state<readonly Commit[]>([]);
	/** Off: only the commits that carry a change note. */
	readonly all = state(false);
	/** Shows the doc as of a commit (its sha; an empty sha means the newest version); without it a click on the message opens the commit on GitHub. */
	openVersion?: (sha: string) => void;

	/** The sha of the version being viewed: its row is highlighted and scrolled into view (and "all" is switched on if it needs it). */
	current?: string;
	#scrolled = false;

	protected override updated(): void {
		if (this.#scrolled || !this.current) return;
		const el = this.shadowRoot?.querySelector('li.current');
		if (!el) return;
		this.#scrolled = true;
		el.scrollIntoView({ block: 'center' });
	}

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
			const isCurrent = c.sha === this.current;
			return t`<li class=${isCurrent ? 'current' : ''} aria-current=${isCurrent ? 'true' : 'false'}>
				<div class="row">
					<a class="msg" href=${c.html_url} target="_blank" rel="noopener" @click=${onOpen}>${c.commit.message}</a>
					<a class="diff" href=${c.html_url} target="_blank" rel="noopener" title="Show the diff on GitHub">Diff</a>
				</div>
				<div class="meta">${time ? t`<time datetime=${when.toISOString()} title=${utcTitle(when)}>${time}</time> ` : null}${c.commit.author.name}</div>
			</li>`;
		};
		return () => t`
			<header>
				<div class="title">
					<h3>Version history</h3>
					${this.current && this.openVersion ? t`<a class="latest" href="#" @click=${(e: MouseEvent) => { e.preventDefault(); this.openVersion?.(''); }}>To latest</a>` : null}
				</div>
				<label class="toggle">
					<input type="checkbox" .checked=${this.all.get()} @change=${(e: Event) => { const on = (e.target as HTMLInputElement).checked; this.all.set(on); rememberAll(on); }}>
					<span>Show all commits (include saves without a change note)</span>
				</label>
			</header>
			<ul>${shown.get().length ? shown.get().map(row) : t`<li class="meta">No commits.</li>`}</ul>`;
	}

	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = css`
		:host { display: block; }
		/* stays at the top of the scrolling sheet; the negative offset cancels the sheet's padding so rows don't show above it */
		header { position: sticky; top: calc(-1 * var(--ui-space-4)); z-index: 1; margin-top: calc(-1 * var(--ui-space-4)); padding-top: var(--ui-space-4); background: var(--ui-surface-2); display: flex; flex-direction: column; gap: var(--ui-space-2); padding-bottom: var(--ui-space-2); border-bottom: 1px solid var(--ui-on-surface-muted); }
		.title { display: flex; align-items: baseline; gap: var(--ui-space-4); }
		.latest { font-size: var(--ui-font-size-small); }
		h3 { margin: 0; font-size: 1.1em; }
		.toggle { display: flex; align-items: center; gap: var(--ui-space-2); cursor: pointer; font-size: var(--ui-font-size-small); }
		.toggle input { margin: 0; flex: none; }
		ul { list-style: none; margin: 0; padding: 0; }
		li { padding: var(--ui-space-2) var(--ui-space-2); }
		li.current { background: color-mix(in srgb, currentColor 10%, transparent); box-shadow: inset 4px 0 0 0 var(--ui-primary, currentColor); font-weight: 600; }
		.row { display: flex; align-items: baseline; gap: var(--ui-space-2); }
		.msg { flex: 1; min-width: 0; word-break: break-word; }
		.diff { flex: none; font-size: var(--ui-font-size-small); padding: 0 var(--ui-space-2); border: 1px solid currentColor; border-radius: 4px; text-decoration: none; }
		.meta { color: var(--ui-on-surface-muted); font-size: var(--ui-font-size-small); }
	`;
}

/** Builds the commit list shown in the sheet. */
export function historyList(commits: readonly Commit[], openVersion?: (sha: string) => void, current?: string): VersionHistory {
	const el = document.createElement('iam-version-history') as VersionHistory;
	el.commits.set(commits);
	el.openVersion = openVersion;
	el.current = current;
	el.all.set(recalledAll());
	// a current commit without a change note is only listed under "all" (forced on, not remembered)
	const match = current ? commits.find((c) => c.sha === current) : undefined;
	if (match && !isChangeCommit(match)) el.all.set(true);
	return el;
}
