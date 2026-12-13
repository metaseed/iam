import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { esbuildTs } from './scripts/esbuild-ts.ts';
import { swStamp } from './scripts/sw-stamp.ts';

const stdUi = (p: string) => fileURLToPath(new URL(`../../../std-ui/src/${p}`, import.meta.url));

export default defineConfig({
	resolve: {
		alias: {
			'@std-ui/core': stdUi('core/src/index.ts'),
			'@std-ui/components/tokens.css': stdUi('components/src/styles/tokens.css'),
			'@std-ui/components/base.css': stdUi('components/src/styles/base.css'),
			'@std-ui/components': stdUi('components/src/index.ts'),
			'@std-ui/ext': stdUi('ext/src/index.ts'),
			'@std-ui/router/testing': stdUi('router/src/dev/index.ts'), // before the prefix below: first match wins
			'@std-ui/router': stdUi('router/src/index.ts'),
		},
	},
	plugins: [esbuildTs(), swStamp()],
	// host: true listens on the network and makes Vite print the "Network:" urls (open one on a phone on the same Wi-Fi)
	// allowedHosts: a cloudflared quick tunnel (`npm run tunnel`) gives an https://<random>.trycloudflare.com address
	server: { port: 5180, host: true, allowedHosts: ['.trycloudflare.com'] },
	test: { environment: 'jsdom' },
});
