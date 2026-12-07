import { describe, expect, it } from 'vitest';
import { state } from '@std-ui/core';
import './iam-editor.ts';
import type { IamEditor } from './iam-editor.ts';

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
