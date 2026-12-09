import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../../../markdown/render.ts';
import { appendConsoleLine, createScriptRunner, sandboxDocument } from './script-run.ts';

const html = (s: string) => renderMarkdown(s).html;

describe('run button', () => {
	it('is only on js blocks, which also get a console area', () => {
		expect(html('```js\n1\n```')).toContain('data-code-action="run"');
		expect(html('```js\n1\n```')).toContain('class="code-console"');
		expect(html('```javascript\n1\n```')).toContain('data-code-action="run"');
		expect(html('```python\n1\n```')).not.toContain('data-code-action="run"');
		expect(html('```nosuchlang\n1\n```')).not.toContain('data-code-action="run"');
	});
});

describe('script sandbox', () => {
	it('is a sandboxed iframe without same-origin, created on the first run only', async () => {
		const host = document.createElement('div');
		const runner = createScriptRunner(host);
		expect(host.querySelector('iframe')).toBeNull();
		void runner.run('1', () => {}); // never answers in jsdom (scripts do not run), only the frame is checked
		await Promise.resolve();
		const frame = host.querySelector('iframe')!;
		expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
		runner.dispose();
		expect(host.querySelector('iframe')).toBeNull();
	});
	it('has a bootstrap that can be embedded in a script element', () => {
		const doc = sandboxDocument();
		expect(doc.match(/<\/script>/g)?.length).toBe(1);
	});
	it('writes console output as text, never as html', () => {
		const el = document.createElement('div');
		appendConsoleLine(el, 'error', '<img src=x onerror=alert(1)>');
		expect(el.querySelector('img')).toBeNull();
		expect(el.textContent).toContain('<img src=x');
		expect(el.firstElementChild!.className).toContain('code-console-error');
	});
});
