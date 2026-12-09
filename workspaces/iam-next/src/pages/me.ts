// Me page: sign in with a GitHub personal access token (kept in localStorage), or sign out. Signed out the app is
// read-only through the public raw endpoint. The caches were created for the old credentials, so the page reloads
// after a change instead of patching them.
import { css, state, t, tag, UIElement } from '@std-ui/core';
import { addSource, diffRepoOverride, loadBaseConfig, loadConfig, overrideForLogin, readRepoOverride, readSources, removeSource, sourceKey, writeRepoOverride, writeSources, type GithubRepoConfig } from '../config.ts';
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
		.source { display: flex; align-items: center; justify-content: space-between; gap: var(--iam-space-3); padding-top: var(--iam-space-3); border-top: 1px solid var(--iam-divider); }
		details > summary { cursor: pointer; color: var(--iam-primary); min-height: var(--iam-touch); display: flex; align-items: center; }
		details form { display: grid; gap: var(--iam-space-3); }
	`];

	readonly #token = state('');
	readonly #busy = state(false);
	readonly #error = state('');
	readonly #repo = state('');
	readonly #base = state<GithubRepoConfig | undefined>(undefined);
	/** The other sources listed in config.json (read only here). */
	readonly #fileSources = state<GithubRepoConfig[]>([]);

	readonly #oauth = state<OAuthConfig | undefined>(undefined);

	/** Where GitHub sends the user back to: this page, under the app's base path. */
	#redirectUri(): string {
		return new URL(`${import.meta.env.BASE_URL}me`, location.origin).href;
	}

	protected override connect(): void {
		void loadBaseConfig().then(({ storage }) => { this.#base.set(storage.github); this.#fileSources.set((storage.sources ?? []).slice(1)); }).catch(() => {});
		void loadConfig()
			.then(({ storage, oauth }) => {
				this.#repo.set(`${storage.github.userName}/${storage.github.dataRepoName}`);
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

	/** One row of three fields (user, repository, branch). */
	#fields(values: Partial<GithubRepoConfig>, placeholders: Partial<GithubRepoConfig>, required: boolean) {
		const field = (label: string, key: keyof GithubRepoConfig) =>
			t`<label>${label}<input name=${key} autocomplete="off" ?required=${required && key !== 'branch'} .value=${values[key] ?? ''} placeholder=${placeholders[key] ?? (key === 'branch' ? 'default branch' : '')} /></label>`;
		// Only GitHub exists as a kind of data source; the select makes `dataSource` visible and is where others would go.
		const type = t`<label>Type<select name="dataSource"><option value="github" selected>GitHub</option></select></label>`;
		return t`<div class="fields">${type}${field('User', 'userName')}${field('Repository', 'dataRepoName')}${field('Branch', 'branch')}</div>`;
	}

	/** The default repository: `config.json` unless saved here. A value equal to `config.json` is not stored. */
	#defaultRepo() {
		const stored = readRepoOverride() ?? {};
		const base = this.#base.get();
		const saved = Object.keys(stored).length > 0;
		return t`<form class="repo" @submit=${(e: Event) => {
				e.preventDefault();
				const data = new FormData(e.currentTarget as HTMLFormElement);
				const get = (k: string) => String(data.get(k) ?? '').trim();
				const entered = { userName: get('userName'), dataRepoName: get('dataRepoName'), branch: get('branch') };
				writeRepoOverride(base ? diffRepoOverride(base, entered) : entered);
				location.reload();
			}}>
			<div class="repo-head"><strong>Default</strong><span class="chip">new docs go here</span><span class="hint">${saved ? 'Saved in this browser. Clear the fields to use config.json.' : 'From config.json.'}</span></div>
			${this.#fields({ ...base, ...stored }, base ?? {}, false)}
			<p class="actions"><button type="submit">Save and reload</button></p>
		</form>`;
	}

	/** More repositories: their docs are listed together with the default one. */
	#moreRepos() {
		const extra = readSources();
		return t`${this.#fileSources.get().map((s) => t`<div class="source"><span><span class="chip">GitHub</span> <code>${s.userName}/${s.dataRepoName}${s.branch ? `@${s.branch}` : ''}</code></span><span class="hint">from config.json</span></div>`)}${extra.map((s) => t`<div class="source"><span><span class="chip">GitHub</span> <code>${s.userName}/${s.dataRepoName}${s.branch ? `@${s.branch}` : ''}</code></span>
				<button type="button" class="text danger" aria-label=${`Remove ${s.userName}/${s.dataRepoName}`} @click=${() => { writeSources(removeSource(extra, sourceKey(s))); location.reload(); }}>Remove</button></div>`)}
			<details class="add"><summary>Add a repository</summary>
				<form @submit=${(e: Event) => {
					e.preventDefault();
					const data = new FormData(e.currentTarget as HTMLFormElement);
					const get = (k: string) => String(data.get(k) ?? '').trim();
					writeSources(addSource(extra, { userName: get('userName'), dataRepoName: get('dataRepoName'), branch: get('branch') }));
					location.reload();
				}}>
					${this.#fields({}, {}, true)}
					<p class="actions"><button class="primary" type="submit">Add and reload</button></p>
				</form>
			</details>`;
	}

	#repositories() {
		return t`<section class="card">
			<h2>Data repositories</h2>
			<p class="hint">Docs of all repositories are shown in one list.</p>
			${this.#defaultRepo()}${this.#moreRepos()}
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

