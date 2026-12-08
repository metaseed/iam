// A link to GitHub's "new fine-grained token" page with the name and permissions the app needs already filled in,
// so the user only picks the repository and presses Generate. (The repository itself cannot be prefilled.)
//
// Permissions: Contents (docs and images), Issues (doc list, tags are labels) and Metadata (always read).

export interface TokenLinkOptions {
	/** Account the token is for, e.g. an organisation. Leave out for the signed-in GitHub user (GitHub's default; the app cannot know who that is before sign-in). */
	owner?: string;
	/** Days until the token expires (GitHub accepts 1-366). */
	expiresInDays?: number;
	now?: Date;
}

export function tokenUrl({ owner, expiresInDays = 90 }: TokenLinkOptions = {}): string {
	const params = new URLSearchParams({
		name: 'IAM',
		description: 'Read and write the docs of the IAM app',
		expires_in: String(Math.min(366, Math.max(1, Math.trunc(expiresInDays)))),
		contents: 'write',
		issues: 'write',
		metadata: 'read',
	});
	if (owner?.trim()) params.set('target_name', owner.trim());
	return `https://github.com/settings/personal-access-tokens/new?${params}`;
}
