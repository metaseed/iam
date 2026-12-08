// Cloudflare Worker entry for the sign-in proxy: all logic is in src/oauth/proxy.ts (tested there).
// Deploy: see worker/README.md.
import { handleTokenRequest, type ProxyEnv } from '../src/oauth/proxy.ts';

export default {
	fetch: (request: Request, env: ProxyEnv): Promise<Response> => handleTokenRequest(request, env),
};
