// Checks a personal access token against `GET /user` and returns who it belongs to.
export interface GithubUser {
	login: string;
	name: string;
	email: string;
}

/** Throws an `Error` with a message fit for the user when the token is rejected or GitHub cannot be reached. */
export async function verifyToken(token: string, fetchFn: typeof fetch = fetch): Promise<GithubUser> {
	let response: Response;
	try {
		response = await fetchFn('https://api.github.com/user', {
			headers: { Authorization: `token ${token}`, Accept: 'application/vnd.github+json' },
		});
	} catch {
		throw new Error('Could not reach GitHub. Check the connection and try again.');
	}
	if (response.status === 401) throw new Error('GitHub rejected this token. Check that it is correct and not expired.');
	if (!response.ok) throw new Error(`GitHub answered ${response.status}.`);
	const user = (await response.json()) as { login?: string; name?: string | null; email?: string | null };
	if (!user.login) throw new Error('GitHub gave no user for this token.');
	return { login: user.login, name: user.name || user.login, email: user.email ?? '' };
}
