// `npm run tunnel`: starts a cloudflared quick tunnel to the dev server and prints its https address clearly
// (cloudflared's own log is long and the address scrolls away). Needs `cloudflared` on the PATH and the dev server running.
import { spawn } from 'node:child_process';

const port = process.argv[2] ?? '5180';
const child = spawn('cloudflared', ['tunnel', '--url', `http://localhost:${port}`], { stdio: ['ignore', 'pipe', 'pipe'] });

let printed = false;
let tail = '';
const onData = (chunk: Buffer): void => {
	tail = (tail + chunk.toString()).slice(-4000);
	const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(tail);
	if (m && !printed) {
		printed = true;
		const line = `  Open on your phone:  ${m[0]}/  `;
		const bar = '='.repeat(line.length);
		console.log(`\n${bar}\n${line}\n${bar}\n  (https: crypto, service worker and PWA work. Ctrl+C stops the tunnel.)\n`);
	}
};
child.stdout.on('data', onData);
child.stderr.on('data', onData);
child.on('error', (e) => {
	console.error(`Could not start cloudflared (${e.message}). Install it with: winget install Cloudflare.cloudflared (then open a new terminal).`);
	process.exit(1);
});
child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGINT', () => child.kill());
