import { describe, expect, it } from 'vitest';
import { state } from '@std-ui/core';
import './iam-editor.ts';
import type { IamEditor } from './iam-editor.ts';

// jsdom has no layout: CodeMirror's measuring needs these.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

function make(text = ''): IamEditor {
	const el = document.createElement('iam-editor') as IamEditor;
	(el.value as ReturnType<typeof state<string>>).set(text);
	document.body.append(el);
	return el;
}

describe('<iam-editor>', () => {
	it('shows the model value', () => {
		const el = make('# Hello');
		expect(el.view?.state.doc.toString()).toBe('# Hello');
		expect(el.querySelector('.cm-content')?.textContent).toContain('Hello');
		el.remove();
	});

	it('model changes replace the document without a value-change event', async () => {
		const el = make('a');
		let events = 0;
		el.addEventListener('value-change', () => events++);
		el.value.set('b');
		await Promise.resolve();
		expect(el.view?.state.doc.toString()).toBe('b');
		expect(events).toBe(0);
		el.remove();
	});

	it('user edits update the model and fire value-change', () => {
		const el = make('a');
		let events = 0;
		el.addEventListener('value-change', () => events++);
		el.view!.dispatch({ changes: { from: 1, insert: 'bc' } });
		expect(el.value.get()).toBe('abc');
		expect(events).toBe(1);
		el.remove();
	});

	it('offers pasted image files to the page instead of inserting text', () => {
		const el = make('a');
		const seen: File[][] = [];
		el.addEventListener('iam-image-files', (e) => seen.push((e as CustomEvent<File[]>).detail));
		const image = new File(['x'], 'p.png', { type: 'image/png' });
		const paste = (files: File[]) => {
			const event = new Event('paste', { bubbles: true, cancelable: true });
			Object.defineProperty(event, 'clipboardData', { value: { files, getData: () => '', types: [] } });
			el.view!.contentDOM.dispatchEvent(event);
			return event.defaultPrevented;
		};
		expect(paste([image])).toBe(true);
		expect(seen).toHaveLength(1);
		expect(seen[0]![0]!.name).toBe('p.png');
		paste([new File(['t'], 't.txt', { type: 'text/plain' })]); // other files are not offered as images
		expect(seen).toHaveLength(1);
		el.remove();
	});

	it('is destroyed on disconnect and rebuilt with the current value on reconnect', () => {
		const el = make('x');
		el.remove();
		expect(el.view).toBeUndefined();
		el.value.set('y');
		document.body.append(el);
		expect(el.view?.state.doc.toString()).toBe('y');
		el.remove();
	});
});
