// Me page: sign in with a GitHub personal access token (kept in localStorage), or sign out. Signed out the app is
// read-only through the public raw endpoint. The caches were created for the old credentials, so the page reloads
// after a change instead of patching them.
import { state, t, tag, UIElement } from '@std-ui/core';
import { loadConfig, readRepoOverride, writeRepoOverride, type GithubRepoConfig } from '../config.ts';
import { credentials, signIn, signOut } from '../github/auth.ts';
import { verifyToken } from '../github/verify.ts';
import { pageStyles } from '../ui/page-styles.ts';

@tag('iam-me')
export class MePage extends UIElement {
	static override styles = pageStyles;

	readonly #token = state('');
	readonly #busy = state(false);
	readonly #error = state('');
	readonly #repo = state('');

	protected override connect(): void {
		void loadConfig().then(({ storage }) => this.#repo.set(`${storage.github.userName}/${storage.github.dataRepoName}`)).catch(() => {});
	}

	async #signIn(): Promise<void> {
		const token = this.#token.peek().trim();
		if (!token || this.#busy.peek()) return;
		this.#busy.set(true);
		this.#error.set('');
		try {
			const user = await verifyToken(token);
			signIn({ name: user.name, email: user.email, token });
			location.reload();
		} catch (e) {
			this.#error.set(e instanceof Error ? e.message : String(e));
			this.#busy.set(false);
		}
	}

	/** Repository settings: empty fields use `config.json`. Saved per browser; the page reloads to rebuild the caches. */
	#repoForm() {
		const stored = readRepoOverride() ?? {};
		const field = (label: string, key: keyof GithubRepoConfig) =>
			t`<label>${label}<input name=${key} autocomplete="off" .value=${stored[key] ?? ''} placeholder="from config.json" /></label>`;
		return t`<h2>Data repository</h2>
			<form @submit=${(e: Event) => {
				e.preventDefault();
				const data = new FormData(e.currentTarget as HTMLFormElement);
				const get = (k: string) => String(data.get(k) ?? '').trim();
				writeRepoOverride({ userName: get('userName'), dataRepoName: get('dataRepoName'), branch: get('branch') });
				location.reload();
			}}>
				${field('User', 'userName')}${field('Repository', 'dataRepoName')}${field('Branch', 'branch')}
				<p><button type="submit">Save and reload</button>
				<button type="button" @click=${() => { writeRepoOverride(undefined); location.reload(); }}>Use config.json</button></p>
			</form>`;
	}

	protected override template() {
		return () => {
			const me = credentials.get();
			if (me) {
				return t`<h1>Me</h1>
					<p role="status">Signed in as <strong>${me.name}</strong>${this.#repo.get() ? t`. Docs are saved to <code>${this.#repo.get()}</code>.` : null}</p>
					<p><button type="button" @click=${() => { signOut(); location.reload(); }}>Sign out</button></p>
					${this.#repoForm()}`;
			}
			return t`<h1>Me</h1>
				<p>Not signed in: docs can be read but not changed. Sign in with a GitHub personal access token that can write to ${this.#repo.get() ? t`<code>${this.#repo.get()}</code>` : 'the data repository'}. It is kept in this browser only.</p>
				<form @submit=${(e: Event) => { e.preventDefault(); void this.#signIn(); }}>
					<label>Personal access token
						<input type="password" autocomplete="off" required .value=${this.#token.get()} @input=${(e: Event) => this.#token.set((e.target as HTMLInputElement).value)} />
					</label>
					${this.#error.get() ? t`<p class="callout danger" role="alert">${this.#error.get()}</p>` : null}
					<p><button class="primary" type="submit" ?disabled=${this.#busy.get()}>${this.#busy.get() ? 'Checking...' : 'Sign in'}</button></p>
				</form>
				${this.#repoForm()}`;
		};
	}
}
