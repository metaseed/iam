// Me page: sign in with a GitHub personal access token (kept in localStorage), or sign out. Signed out the app is
// read-only through the public raw endpoint. The caches were created for the old credentials, so the page reloads
// after a change instead of patching them.
import { css, state, t, tag, UIElement, unsafeHtml } from '@std-ui/core';
import { svgIcon } from '../ui/icons.ts';
import { addSource, diffRepoOverride, loadBaseConfig, loadConfig, loadSources, overrideForLogin, readDefaultSource, readRepoOverride, readSources, removeSource, replaceSource, sourceKey, writeDefaultSource, writeRepoOverride, writeSources, type GithubRepoConfig } from '../config.ts';
import { credentials, signIn, signOut } from '../github/auth.ts';
import { tokenUrl } from '../github/token-link.ts';
import { verifyToken } from '../github/verify.ts';
import { finishLogin, isReturnTrip, startLogin, type OAuthConfig } from '../oauth/login.ts';
import { pageStyles } from '../ui/page-styles.ts';

@tag('iam-me')
export class MePage extends UIElement {
	static override styles = [pageStyles, css`
		:host h1 { margin-block: 0 var(--iam-space-4); }
		section.card { margin-block: 0 var(--iam-space-4); display: grid; gap: var(--iam-space-3); }
		section.card > h2 { margin: 0; font-size: 1.25rem; }
		section.card p { margin: 0; }
		.hint { color: var(--iam-on-surface-muted); font-size: 0.875rem; }
		.fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr)); gap: var(--iam-space-3); }
		.fields > label { min-width: 0; }
		.fields :is(input, select) { width: 100%; box-sizing: border-box; }
		.repo { display: grid; gap: var(--iam-space-3); }
		.repo-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--iam-space-2); }
		.actions { display: flex; gap: var(--iam-space-2); }
		.account { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--iam-space-3); }
		.token { display: flex; flex-wrap: wrap; align-items: end; gap: var(--iam-space-3); }
		.token label { flex: 1 1 16rem; }
		.sources { display: grid; }
		.sources label.pick { display: flex; flex-wrap: wrap; align-items: center; gap: var(--iam-space-2); color: inherit; font-size: 1rem; cursor: pointer; }
		.sources label.pick input { width: 1.25rem; height: 1.25rem; margin: 0; padding: 0; accent-color: var(--iam-primary); }
		.row-end { display: flex; align-items: center; gap: var(--iam-space-2); }
		.source button.icon { background: transparent; }
		.source button.icon.danger { color: var(--iam-error); }
		.source { display: flex; align-items: center; justify-content: space-between; gap: var(--iam-space-3); padding-block: var(--iam-space-2); border-top: 1px solid var(--iam-divider); }
		details > summary { cursor: pointer; color: var(--iam-primary); min-height: var(--iam-touch); display: flex; align-items: center; }
		details form { display: grid; gap: var(--iam-space-3); }
	`];

	readonly #token = state('');
	readonly #busy = state(false);
	readonly #error = state('');
	readonly #repo = state('');
	readonly #sources = state<GithubRepoConfig[]>([]);
	/** Keys of the sources that come from config.json (they cannot be removed here). */
	readonly #fileKeys = state<Set<string>>(new Set());

	/** config.json's default source (the override applied), the only config source that can be edited here, and the file value for the diff. */
	readonly #configDefault = state('');
	readonly #base = state<GithubRepoConfig | undefined>(undefined);
	readonly #editKey = state<string | undefined>(undefined);
	readonly #formOpen = state(false);

	readonly #oauth = state<OAuthConfig | undefined>(undefined);

	/** Where GitHub sends the user back to: this page, under the app's base path. */
	#redirectUri(): string {
		return new URL(`${import.meta.env.BASE_URL}me`, location.origin).href;
	}

	protected override connect(): void {
		void loadSources().then((list) => { this.#sources.set(list); this.#repo.set(list[0] ? `${list[0].userName}/${list[0].dataRepoName}` : ''); }).catch(() => {});
		void loadBaseConfig().then(({ storage }) => this.#base.set(storage.github)).catch(() => {});
		void loadConfig()
			.then(({ storage, oauth }) => {
				this.#configDefault.set(sourceKey(storage.github));
				this.#fileKeys.set(new Set((storage.sources ?? [storage.github]).map(sourceKey)));
				this.#oauth.set(oauth);
				// Back from GitHub with ?code=...: finish the login (the address is cleaned first, so a reload does not repeat it).
				const url = new URL(location.href);
				if (oauth && isReturnTrip(url)) {
					history.replaceState(history.state, '', url.pathname);
					void this.#finishOAuth(url, oauth);
				}
			})
			.catch(() => {});
	}

	async #startOAuth(oauth: OAuthConfig): Promise<void> {
		this.#error.set('');
		try {
			await startLogin(oauth, this.#redirectUri());
		} catch (e) {
			this.#error.set(e instanceof Error ? e.message : String(e));
		}
	}

	async #finishOAuth(url: URL, oauth: OAuthConfig): Promise<void> {
		this.#busy.set(true);
		try {
			await this.#signIn(await finishLogin(url, oauth));
		} catch (e) {
			this.#error.set(e instanceof Error ? e.message : String(e));
			this.#busy.set(false);
		}
	}

	async #signIn(given?: string): Promise<void> {
		const token = (given ?? this.#token.peek()).trim();
		if (!token || (!given && this.#busy.peek())) return;
		this.#busy.set(true);
		this.#error.set('');
		try {
			const user = await verifyToken(token);
			signIn({ name: user.name, email: user.email, token });
			// Someone other than the owner writes to their own data repository, not the owner's.
			try {
				const { storage } = await loadBaseConfig();
				writeRepoOverride(overrideForLogin(storage.github, user.login, readRepoOverride()));
			} catch {
				/* config.json unreadable: leave the repository setting as it is */
			}
			location.reload();
		} catch (e) {
			this.#error.set(e instanceof Error ? e.message : String(e));
			this.#busy.set(false);
		}
	}

	/** Opens the form with the values of the source of `key`. */
	#edit(key: string): void {
		this.#editKey.set(key);
		this.#formOpen.set(true);
	}

	/** One row of three fields (user, repository, branch). */
	#fields(values: Partial<GithubRepoConfig>, placeholders: Partial<GithubRepoConfig>, required: boolean) {
		const field = (label: string, key: keyof GithubRepoConfig) =>
			t`<label>${label}<input name=${key} autocomplete="off" ?required=${required && key !== 'branch'} .value=${values[key] ?? ''} placeholder=${placeholders[key] ?? (key === 'branch' ? 'default branch' : '')} /></label>`;
		// Only GitHub exists as a kind of data source; the select makes `dataSource` visible and is where others would go.
		const type = t`<label>Type<select name="dataSource"><option value="github" selected>GitHub</option></select></label>`;
		return t`<div class="fields">${type}${field('User', 'userName')}${field('Repository', 'dataRepoName')}${field('Branch', 'branch')}</div>`;
	}

	/** Every source, the default first. Choosing a radio makes that source the default (new docs go there). */
	#repositories() {
		const sources = this.#sources.get();
		const fromFile = this.#fileKeys.get();
		const extra = readSources();
		const override = readRepoOverride();
		const editKey = this.#editKey.get();
		const editing = editKey ? sources.find((s) => sourceKey(s) === editKey) : undefined;
		const row = (s: GithubRepoConfig, i: number) => {
			const key = sourceKey(s);
			const inFile = fromFile.has(key);
			return t`<div class="source">
				<label class="pick"><input type="radio" name="default" .checked=${i === 0} @change=${() => { writeDefaultSource(key); location.reload(); }} />
					<span class="chip">GitHub</span> <code>${s.userName}/${s.dataRepoName}${s.branch ? `@${s.branch}` : ''}</code>${i === 0 ? t` <span class="chip">default</span>` : null}</label>
				<span class="row-end">
					${inFile ? t`<span class="hint">${override && i === sources.findIndex((x) => fromFile.has(sourceKey(x))) ? 'config.json, edited here' : 'config.json'}</span>` : null}
					${!inFile || key === this.#configDefault.get() ? t`<button type="button" class="icon" title="Edit" aria-label=${`Edit ${s.userName}/${s.dataRepoName}`} @click=${() => this.#edit(key)}>${unsafeHtml(svgIcon('edit'))}</button>` : null}
					${inFile && override ? t`<button type="button" class="icon" title="Reset to config.json" aria-label="Reset to config.json" @click=${() => { writeRepoOverride(undefined); location.reload(); }}>${unsafeHtml(svgIcon('undo'))}</button>` : null}
					${inFile ? null : t`<button type="button" class="icon danger" title="Remove" aria-label=${`Remove ${s.userName}/${s.dataRepoName}`} @click=${() => { writeSources(removeSource(extra, key)); if (readDefaultSource() === key) writeDefaultSource(undefined); location.reload(); }}>${unsafeHtml(svgIcon('trash'))}</button>`}
				</span>
			</div>`;
		};
		return t`<section class="card">
			<h2>Data repositories</h2>
			<p class="hint">Docs of all repositories are shown in one list. New docs go to the default one.</p>
			<div class="sources" role="radiogroup" aria-label="Default data repository">${sources.map(row)}</div>
			<details class="add" ?open=${this.#formOpen.get()} @toggle=${(e: Event) => { const open = (e.currentTarget as HTMLDetailsElement).open; this.#formOpen.set(open); if (!open) this.#editKey.set(undefined); }}>
				<summary>${editing ? `Edit ${editing.userName}/${editing.dataRepoName}` : 'Add a repository'}</summary>
				<form @submit=${(e: Event) => {
					e.preventDefault();
					const data = new FormData(e.currentTarget as HTMLFormElement);
					const get = (k: string) => String(data.get(k) ?? '').trim();
					const entered = { userName: get('userName'), dataRepoName: get('dataRepoName'), branch: get('branch') };
					const old = this.#editKey.peek();
					if (!old) writeSources(addSource(extra, entered));
					else {
						// A config.json source can only be edited for the default one, as a browser-only override.
						if (fromFile.has(old)) { const base = this.#base.peek(); writeRepoOverride(base ? diffRepoOverride(base, entered) : entered); }
						else writeSources(replaceSource(extra, old, entered));
						if (readDefaultSource() === old) writeDefaultSource(sourceKey(entered));
					}
					location.reload();
				}}>
					${this.#fields(editing ?? {}, {}, true)}
					<p class="actions"><button class="primary" type="submit">${editing ? 'Save and reload' : 'Add and reload'}</button>${editing ? t`<button type="button" @click=${() => { this.#editKey.set(undefined); this.#formOpen.set(false); }}>Cancel</button>` : null}</p>
				</form>
			</details>
		</section>`;
	}

	#account() {
		const me = credentials.get();
		const repo = this.#repo.get();
		if (me) {
			return t`<section class="card">
				<h2>Account</h2>
				<div class="account"><p role="status">Signed in as <strong>${me.name}</strong>${repo ? t`. Docs are saved to <code>${repo}</code>.` : null}</p>
				<button type="button" @click=${() => { signOut(); location.reload(); }}>Sign out</button></div>
			</section>`;
		}
		return t`<section class="card">
			<h2>Account</h2>
			<p>Not signed in: docs can be read but not changed. Sign in with a GitHub token that can write to ${repo ? t`<code>${repo}</code>` : 'the data repository'}. It is kept in this browser only.</p>
			${this.#oauth.get() ? t`<p><button class="primary" type="button" ?disabled=${this.#busy.get()} @click=${() => void this.#startOAuth(this.#oauth.peek()!)}>${this.#busy.get() ? 'Signing in...' : 'Sign in with GitHub'}</button></p>
				<p class="hint">Or use a token:</p>` : null}
			<form class="token" @submit=${(e: Event) => { e.preventDefault(); void this.#signIn(); }}>
				<label>Personal access token
					<input type="password" autocomplete="off" required .value=${this.#token.get()} @input=${(e: Event) => this.#token.set((e.target as HTMLInputElement).value)} />
				</label>
				<button class="primary" type="submit" ?disabled=${this.#busy.get()}>${this.#busy.get() ? 'Checking...' : 'Sign in'}</button>
			</form>
			${this.#error.get() ? t`<p class="callout danger" role="alert">${this.#error.get()}</p>` : null}
			<details class="help"><summary>How to create a token</summary>
				<p><a href=${tokenUrl()} target="_blank" rel="noopener">Create a token on GitHub</a>: the page opens with the permissions filled in (Contents and Issues: read and write).
					Under "Repository access" choose "Only select repositories" and pick ${repo ? t`<code>${repo}</code> (or your own data repository)` : 'the data repository'}, press Generate, then paste the token above.</p>
			</details>
		</section>`;
	}

	protected override template() {
		return () => t`<h1>Me</h1>${this.#account()}${this.#repositories()}`;
	}
}

