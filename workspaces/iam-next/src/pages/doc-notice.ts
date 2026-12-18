// `<iam-doc-notice>`: the notices above a doc, the most important first (the doc itself is always shown, from the
// local copy). It groups what the doc view used to hold itself: the priority rule and the messages.
//
//   <iam-doc-notice .repo=${repo} .docId=${id} .error=${loadError}></iam-doc-notice>
//
// The element reads the repo and the online state as signals, so it updates alone; the page only passes the repo, the id
// and the load error. Light DOM, like the pages: the `.callout` styles are the app's.
import { computed, map, state, t, tag, UIElement, type TemplateResult } from '@std-ui/core';
import { sessionExpired, signedIn } from '../github/auth.ts';
import { describeError } from '../lib/errors.ts';
import { isOnline } from '../lib/online.ts';
import type { Repo } from '../repo/repo.ts';

type Kind = 'deleted' | 'signin' | 'syncing' | 'unsaved' | 'offline' | 'stale';

/** What decides the notices. */
interface Facts {
	deleted?: boolean;
	syncing?: boolean;
	/** Edits kept on this device (in the store or the local db) that are not on GitHub yet. */
	unsaved?: boolean;
	online: boolean;
	/** GitHub refused the stored sign-in and it could not be renewed. */
	signInExpired?: boolean;
	/** Why the check for a newer version failed. */
	loadError?: unknown;
}

@tag('iam-doc-notice')
export class DocNoticeElement extends UIElement {
	/** Where the doc is kept; set with a `.repo=` binding. */
	readonly repo = state<Repo | undefined>(undefined);
	/** The doc's id; set with a `.docId=` binding. */
	readonly docId = state(NaN);
	/** The error of the last load, if any; set with a `.error=` binding. */
	readonly error = state<unknown>(undefined);

	protected override template() {
		// the notices that apply, the most important first; they live in signals, so the page template is not re-run
		const facts = computed<Facts>(() => {
			const repo = this.repo.get();
			const id = this.docId.get();
			const status = repo?.status(id);
			return {
				deleted: repo?.content(id)?.isDeleted,
				syncing: status?.isSyncing,
				unsaved: status?.isDbDirty || status?.isStoreDirty,
				online: isOnline().get(),
				signInExpired: sessionExpired.get(),
				loadError: this.error.get(),
			};
		});
		const staleReason = computed(() => describeError(this.error.get(), { signedIn: signedIn.get() }));

		const messages: Record<Kind, () => TemplateResult> = {
			deleted: () => t`<p class="callout danger doc-notice">This doc was deleted.</p>`,
			signin: () => t`<p class="callout warning doc-notice" role="alert">Your GitHub sign-in has expired, so changes cannot be saved. <a href="/me">Sign in again</a>. Edits stay on this device until then.</p>`,
			syncing: () => t`<p class="callout doc-notice" role="status">Saving to GitHub...</p>`,
			unsaved: () => t`<p class="callout warning doc-notice" role="status">Changes are saved on this device and not yet on GitHub.</p>`,
			offline: () => t`<p class="callout doc-notice" role="status">Offline: showing the copy saved on this device.</p>`,
			stale: () => t`<p class="callout warning doc-notice" role="status">Could not check for a newer version: ${staleReason} Showing the saved copy.</p>`,
		};

		/** Deleted stands alone; being offline explains a failed check, so it replaces it. */
		const kinds = computed<Kind[]>(() => {
			const f = facts.get();
			if (f.deleted) return ['deleted'];
			const list: Kind[] = [];
			if (f.signInExpired) list.push('signin');
			if (f.syncing) list.push('syncing');
			if (f.unsaved) list.push('unsaved');
			if (!f.online) list.push('offline');
			else if (f.loadError) list.push('stale');
			return list;
		});

		// map follows the list of kinds and updates only the notice region
		return () => t`${map(kinds, (k) => messages[k]())}`;
	}
}