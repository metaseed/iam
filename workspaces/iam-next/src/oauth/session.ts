// Connects the stored GitHub App token to the proxy: when the token is about to expire, or GitHub answers 401, the
// refresh token goes to the proxy (config.json `oauth.proxyUrl`) and the new pair is stored (github/auth.ts).
import { setRefresher } from '../github/auth.ts';
import { loadBaseConfig } from '../config.ts';
import { refreshTokens } from './login.ts';

export function installRefresher(): void {
	setRefresher(async (refreshToken) => {
		const { oauth } = await loadBaseConfig();
		if (!oauth) throw new Error('Sign-in service is not configured.');
		return refreshTokens(oauth, refreshToken);
	});
}
