// Run button of js code blocks (old `script-run.ts` + the run part of `highlight.ts`).
//
// The old viewer ran the code with `new Function` in the app page, so a block could read everything the app can,
// including the GitHub token in localStorage. Here all blocks of a doc run in ONE hidden iframe with
// `sandbox="allow-scripts"` (no `allow-same-origin`): an opaque origin, so no access to the app's DOM, storage or
// cookies. Blocks still share state, as before: the same `this` object, `docScope`, `$share(obj)` and `scope.set(obj)`.
// Code and console output travel by `postMessage`. Limits: a block cannot touch the doc's DOM, and an endless loop
// can freeze the tab (a sandboxed iframe is not guaranteed its own thread); removing the doc view drops the iframe.
import type { Decorator } from '../../../../markdown/decorate.ts';

export type LogLevel = 'log' | 'info' | 'warn' | 'error' | 'debug';

/** Runs inside the iframe. Kept free of the closing script tag sequence, because it is embedded in a script element. */
const BOOTSTRAP = `
const post = (m) => parent.postMessage(m, '*');
let current = 0;
const fmt = (a) => {
	if (typeof a === 'string') return a;
	if (a instanceof Error) return a.stack || String(a);
	try { return JSON.stringify(a); } catch { return String(a); }
};
const con = {};
for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
	con[level] = (...args) => post({ type: 'log', id: current, level, text: args.map(fmt).join(' ') });
}
let scope = {};
const shared = {};
const docScope = {};
const operations = {
	scope: { set(o) { scope = { ...scope, ...o }; }, clear() { scope = {}; } },
	$share(o) { scope = { ...scope, ...o }; },
};
addEventListener('message', (e) => {
	const m = e.data;
	if (!m || m.type !== 'run') return;
	current = m.id;
	const context = { ...operations, ...scope, console: con, docScope };
	try {
		const run = new Function(...Object.keys(context), '"use strict";\\n' + m.code);
		run.apply(shared, Object.values(context));
	} catch (err) {
		con.error(err);
	}
	post({ type: 'done', id: m.id });
});
post({ type: 'ready' });
`;

export function sandboxDocument(): string {
	return `<!doctype html><html><head><meta charset="utf-8"></head><body><script>${BOOTSTRAP}<\/script></body></html>`;
}

export interface ScriptRunner {
	/** Runs `code` in the doc's sandbox; `onLog` gets what the code writes to `console`. Resolves when it returns (async work may log later). */
	run(code: string, onLog: (level: LogLevel, text: string) => void): Promise<void>;
	dispose(): void;
}

interface Pending {
	onLog: (level: LogLevel, text: string) => void;
	done: () => void;
}

export function createScriptRunner(host: HTMLElement = document.body): ScriptRunner {
	let frame: HTMLIFrameElement | undefined;
	let ready: Promise<void> | undefined;
	let lastId = 0;
	const pending = new Map<number, Pending>();
	let lastRun: Pending | undefined; // async output of the most recent run

	const onMessage = (e: MessageEvent) => {
		if (!frame || e.source !== frame.contentWindow) return;
		const m = e.data as { type?: string; id?: number; level?: LogLevel; text?: string } | undefined;
		if (m?.type === 'log' && typeof m.text === 'string') {
			(pending.get(m.id ?? -1) ?? lastRun)?.onLog(m.level ?? 'log', m.text);
		} else if (m?.type === 'done') {
			pending.get(m.id ?? -1)?.done();
			pending.delete(m.id ?? -1);
		}
	};

	function start(): Promise<void> {
		if (ready) return ready;
		window.addEventListener('message', onMessage);
		frame = document.createElement('iframe');
		frame.setAttribute('sandbox', 'allow-scripts');
		frame.setAttribute('aria-hidden', 'true');
		frame.tabIndex = -1;
		frame.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
		frame.srcdoc = sandboxDocument();
		ready = new Promise<void>((resolve) => {
			const f = frame!;
			const onReady = (e: MessageEvent) => {
				if (e.source !== f.contentWindow || e.data?.type !== 'ready') return;
				window.removeEventListener('message', onReady);
				resolve();
			};
			window.addEventListener('message', onReady);
		});
		host.appendChild(frame);
		return ready;
	}

	return {
		async run(code, onLog) {
			await start();
			const id = ++lastId;
			await new Promise<void>((resolve) => {
				lastRun = { onLog, done: resolve };
				pending.set(id, lastRun);
				frame!.contentWindow!.postMessage({ type: 'run', id, code }, '*');
			});
		},
		dispose() {
			window.removeEventListener('message', onMessage);
			frame?.remove();
			frame = ready = lastRun = undefined;
			pending.clear();
		},
	};
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
function stamp(d = new Date()): string {
	return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** Appends one console line (time and text, coloured by level, as the old viewer did) to a block's console area. */
export function appendConsoleLine(consoleEl: HTMLElement, level: LogLevel, text: string): void {
	const line = document.createElement('div');
	line.className = `code-console-line code-console-${level}`;
	line.textContent = `${stamp()}: ${text}`; // textContent: output is never parsed as html
	consoleEl.appendChild(line);
}

/** Wires the run buttons of the code blocks of an article; the sandbox is created on the first run. */
export const scriptDecorator: Decorator = (article) => {
	const runner = createScriptRunner();
	const onClick = (event: Event) => {
		const button = (event.target as Element).closest<HTMLElement>('[data-code-action="run"]');
		const block = button?.closest<HTMLElement>('.markdown-code');
		if (!button || !block || !article.contains(block)) return;
		const consoleEl = block.querySelector<HTMLElement>('.code-console');
		const code = block.querySelector('code')?.textContent ?? '';
		void runner.run(code, (level, text) => consoleEl && appendConsoleLine(consoleEl, level, text));
	};
	article.addEventListener('click', onClick);
	return () => {
		article.removeEventListener('click', onClick);
		runner.dispose();
	};
};
