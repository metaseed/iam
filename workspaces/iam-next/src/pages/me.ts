// Me page: sign in with a GitHub personal access token (kept in localStorage), or sign out. Signed out the app is
// read-only through the public raw endpoint. The caches were created for the old credentials, so the page reloads
// after a change instead of patching them.
import { state, t, tag, UIElement } from '@std-ui/core';
import { addSource, diffRepoOverride, loadBaseConfig, loadConfig, overrideForLogin, readRepoOverride, readSources, removeSource, sourceKey, writeRepoOverride, writeSources, type GithubRepoConfig } from '../config.ts';
import { credentials, signIn, signOut } from '../github/auth.ts';
import { tokenUrl } from '../github/token-link.ts';
import { verifyToken } from '../github/verify.ts';
import { finishLogin, isReturnTrip, startLogin, type OAuthConfig } from '../oauth/login.ts';
import { pageStyles } from '../ui/page-styles.ts';

@tag('iam-me')
export class MePage extends UIElement {
	static override styles = pageStyles;

	readonly #token = state('');
	readonly #busy = state(false);
	readonly #error = state('');
	readonly #repo = state('');
	readonly #base = state<GithubRepoConfig | undefined>(undefined);

	readonly #oauth = state<OAuthConfig | undefined>(undefined);

	/** Where GitHub sends the user back to: this page, under the app's base path. */
	#redirectUri(): string {
		return new URL(`${import.meta.env.BASE_URL}me`, location.origin).href;
	}

	protected override connect(): void {
		void loadBaseConfig().then(({ storage }) => this.#base.set(storage.github)).catch(() => {});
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

	/** Repository settings: empty fields use `config.json`. Saved per browser; the page reloads to rebuild the caches. */
	#repoForm() {
		const stored = readRepoOverride() ?? {};
		const base = this.#base.get();
		// The fields show what is in use now (the override, else config.json); a value equal to config.json is not stored.
		const field = (label: string, key: keyof GithubRepoConfig) =>
			t`<label>${label}<input name=${key} autocomplete="off" .value=${stored[key] ?? base?.[key] ?? ''} placeholder=${base?.[key] ?? (key === 'branch' ? "the repository's default branch if not set" : 'from config.json')} /></label>`;
		return t`<h2>Data repository</h2>
			<p>${Object.keys(stored).length ? 'Using a setting saved in this browser. Clear a field and save to go back to config.json.' : 'Using config.json.'}</p>
			<form @submit=${(e: Event) => {
				e.preventDefault();
				const data = new FormData(e.currentTarget as HTMLFormElement);
				const get = (k: string) => String(data.get(k) ?? '').trim();
				const entered = { userName: get('userName'), dataRepoName: get('dataRepoName'), branch: get('branch') };
				writeRepoOverride(base ? diffRepoOverride(base, entered) : entered);
				location.reload();
			}}>
				${field('User', 'userName')}${field('Repository', 'dataRepoName')}${field('Branch', 'branch')}
				<p><button type="submit">Save and reload</button></p>
			</form>`;
	}

	/** More data repositories: their docs are listed together with the ones above (the repository above is the default). */
	#sourcesForm() {
		const extra = readSources();
		return t`<h2>More data repositories</h2>
			<p>${extra.length ? 'Their docs are shown together with the ones of the repository above, which stays the default for new docs.' : 'None. Add a repository to show its docs in the same list.'}</p>
			${extra.length ? t`<ul class="sources">${extra.map((s) => t`<li><code>${s.userName}/${s.dataRepoName}${s.branch ? `@${s.branch}` : ''}</code>
				<button type="button" @click=${() => { writeSources(removeSource(extra, sourceKey(s))); location.reload(); }}>Remove</button></li>`)}</ul>` : null}
			<form @submit=${(e: Event) => {
				e.preventDefault();
				const data = new FormData(e.currentTarget as HTMLFormElement);
				const get = (k: string) => String(data.get(k) ?? '').trim();
				writeSources(addSource(extra, { userName: get('userName'), dataRepoName: get('dataRepoName'), branch: get('branch') }));
				location.reload();
			}}>
				<label>User<input name="userName" autocomplete="off" required /></label>
				<label>Repository<input name="dataRepoName" autocomplete="off" required /></label>
				<label>Branch<input name="branch" autocomplete="off" placeholder="the repository's default branch if not set" /></label>
				<p><button type="submit">Add and reload</button></p>
			</form>`;
	}

	protected override template() {
		return () => {
			const me = credentials.get();
			if (me) {
				return t`<h1>Me</h1>
					<p role="status">Signed in as <strong>${me.name}</strong>${this.#repo.get() ? t`. Docs are saved to <code>${this.#repo.get()}</code>.` : null}</p>
					<p><button type="button" @click=${() => { signOut(); location.reload(); }}>Sign out</button></p>
					${this.#repoForm()}${this.#sourcesForm()}`;
			}
			return t`<h1>Me</h1>
				<p>Not signed in: docs can be read but not changed. Sign in with a GitHub personal access token that can write to ${this.#repo.get() ? t`<code>${this.#repo.get()}</code>` : 'the data repository'}. It is kept in this browser only.</p>
				${this.#oauth.get() ? t`<p><button class="primary" type="button" ?disabled=${this.#busy.get()} @click=${() => void this.#startOAuth(this.#oauth.peek()!)}>${this.#busy.get() ? 'Signing in...' : 'Sign in with GitHub'}</button></p>
				<p>Or use a token:</p>` : null}
				<p><a href=${tokenUrl()} target="_blank" rel="noopener">Create a token on GitHub</a>:
					the page opens with the permissions filled in (Contents and Issues: read and write). Under "Repository access" choose
					"Only select repositories" and pick ${this.#repo.get() ? t`<code>${this.#repo.get()}</code> (or your own data repository)` : 'the data repository'}, press Generate, then paste the token here.</p>
				<form @submit=${(e: Event) => { e.preventDefault(); void this.#signIn(); }}>
					<label>Personal access token
						<input type="password" autocomplete="off" required .value=${this.#token.get()} @input=${(e: Event) => this.#token.set((e.target as HTMLInputElement).value)} />
					</label>
					${this.#error.get() ? t`<p class="callout danger" role="alert">${this.#error.get()}</p>` : null}
					<p><button class="primary" type="submit" ?disabled=${this.#busy.get()}>${this.#busy.get() ? 'Checking...' : 'Sign in'}</button></p>
				</form>
				${this.#repoForm()}${this.#sourcesForm()}`;
		};
	}
}
