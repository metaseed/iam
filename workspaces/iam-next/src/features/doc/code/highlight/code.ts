// Code blocks (old `fence.ts` + `highlight.ts`): Prism highlighting to a string (no DOM needed), a header with the
// language and buttons, and `{1,3-5}` line highlighting after the language.
//
// The buttons are plain `<button data-code-action="...">` and are wired by `codeActions()` with one delegated
// listener, so nothing has to be attached per block (the old viewer dispatched a fake "loaded" event from an `<img>`).
// Line numbers: every line is a `<span class="code-line">` (numbered by a CSS counter, so a wrapped line is numbered once).
// A button toggles them for the whole page, and the choice is remembered on this device.
import Prism from 'prismjs';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-csharp';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-docker';
import 'prismjs/components/prism-git';
import 'prismjs/components/prism-graphql';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-makefile';
import 'prismjs/components/prism-markdown';
import 'prismjs/components/prism-powershell';
import 'prismjs/components/prism-lisp';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-sass';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-vim';
import 'prismjs/components/prism-yaml';
import type { MarkdownIt } from 'markdown-it';
import { svgIcon } from '@std-ui/components';
import '../../../../ui/icons.ts';

const NUMBERS_KEY = 'iam.code.lineNumbers';
const readNumbers = (): boolean => {
	try { return localStorage.getItem(NUMBERS_KEY) !== '0'; } catch { return true; }
};
const writeNumbers = (on: boolean): void => {
	try { localStorage.setItem(NUMBERS_KEY, on ? '1' : '0'); } catch { /* storage unavailable: just not remembered */ }
};

/**
 * Wraps each line of highlighted html in <span class="code-line">. A token that spans lines is closed at the end of
 * its line and opened again on the next, so the spans stay balanced; each line keeps its newline, so `textContent` is unchanged.
 */
export function wrapLines(html: string): string {
	const open: string[] = [];
	let out = '<span class="code-line">';
	for (const part of html.split(/(<\/?span[^>]*>|\n)/)) {
		if (part === '\n') out += `${'</span>'.repeat(open.length)}\n</span><span class="code-line">${open.join('')}`;
		else {
			if (part.startsWith('</span')) open.pop();
			else if (part.startsWith('<span')) open.push(part);
			out += part;
		}
	}
	return out + '</span>';
}

const LINES = /\s*\{([\d\s,-]+)\}\s*$/;

/** `1,3-5` to `[[1,1],[3,5]]`; junk is ignored. */
export function parseLineRanges(spec: string): [number, number][] {
	const ranges: [number, number][] = [];
	for (const part of spec.split(',')) {
		const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
		if (!m) continue;
		const from = Number(m[1]);
		const to = m[2] ? Number(m[2]) : from;
		if (from >= 1 && to >= from) ranges.push([from, to]);
	}
	return ranges;
}

const BUTTONS = [
	['numbers', 'Line numbers', svgIcon('hash')],
	['wrap', 'Line wrap', svgIcon('wrap')],
	['copy', 'Copy code', svgIcon('copy-filled')],
	['fullscreen', 'Full screen', svgIcon('fullscreen')],
] as const;

export function renderCodeBlock(source: string, info: string, escape: (s: string) => string): string {
	const lines = LINES.exec(info);
	const name = info.replace(LINES, '').trim().split(/\s+/)[0] ?? '';
	// Unknown languages fall back to js, as the old viewer did.
	const lang = Prism.languages[name] ? name : 'js';
	let body: string;
	try {
		body = Prism.highlight(source.replace(/\n$/, ''), Prism.languages[lang]!, lang);
	} catch {
		body = escape(source);
	}
	const digits = String(source.replace(/\n$/, '').split('\n').length).length; // width of the line-number gutter
	const highlights = lines
		? parseLineRanges(lines[1]!)
				.map(([from, to]) => `<div class="code-line-highlight" style="--from:${from};--count:${to - from + 1}" aria-hidden="true"></div>`)
				.join('')
		: '';
	const runnable = name === 'js' || name === 'javascript';
	const all = runnable ? ([['run', 'Run code', svgIcon('play')], ...BUTTONS] as const) : BUTTONS;
	const buttons = all.map(([action, title, text]) => `<button type="button" class="code-button" data-code-action="${action}" title="${title}" aria-label="${title}">${text}</button>`).join('');
	return `<div class="markdown-code"><div class="markdown-code__lang">${escape(name)}</div><div class="code-buttons">${buttons}</div><pre class="language-${lang}${lines ? ' has-line-highlight' : ''}">${highlights}<code class="inner-code" style="--digits:${digits}">${wrapLines(body)}</code></pre>${runnable ? '<div class="code-console" aria-live="polite"></div>' : ''}</div>\n`;
}

/** markdown-it plugin: fences become highlighted code blocks. Math fences are handled by `math` (apply it after this). */
export function codeBlocks(md: MarkdownIt): void {
	md.renderer.rules.fence = (tokens, idx) => renderCodeBlock(tokens[idx]!.content, tokens[idx]!.info, md.utils.escapeHtml);
}

/** One click listener for the buttons of all code blocks inside `root`; returns the function that removes it. */
export function codeActions(root: HTMLElement): () => void {
	// Line numbers are on unless the user turned them off; the class on the root decides for every block inside it.
	const showNumbers = (on: boolean) => root.classList.toggle('code-no-numbers', !on);
	showNumbers(readNumbers());
	const onClick = (event: Event) => {
		const button = (event.target as Element).closest<HTMLElement>('[data-code-action]');
		const block = button?.closest<HTMLElement>('.markdown-code');
		if (!button || !block || !root.contains(block)) return;
		const code = block.querySelector('code')!;
		switch (button.dataset.codeAction) {
			case 'numbers': {
				const on = root.classList.contains('code-no-numbers');
				showNumbers(on);
				writeNumbers(on);
				break;
			}
			case 'wrap':
				block.classList.toggle('code-wrapped');
				break;
			case 'copy':
				void navigator.clipboard?.writeText(code.textContent ?? '');
				break;
			case 'fullscreen':
				if (document.fullscreenElement) void document.exitFullscreen();
				else void block.requestFullscreen?.();
				break;
		}
	};
	root.addEventListener('click', onClick);
	return () => root.removeEventListener('click', onClick);
}
