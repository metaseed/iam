import { describe, expect, it } from 'vitest';
import type { Commit } from '../../../../github/model.ts';
import { historyList, isChangeCommit } from './version-history.ts';

const commit = (message: string): Commit =>
	({
		sha: message,
		html_url: `https://github.com/x/y/commit/${message.length}`,
		commit: { message, author: { name: 'Ann' }, committer: { date: '2024-01-02T03:04:05Z' } },
	}) as unknown as Commit;

describe('history list', () => {
	it('recognises save commits with a change note', () => {
		expect(isChangeCommit(commit('update 1.md, change: fix typo'))).toBe(true);
		expect(isChangeCommit(commit('initial'))).toBe(false);
	});

	it('shows only change commits until "all" is switched on, and never as html', async () => {
		const el = historyList([commit('a, change: <b>x</b>'), commit('plain')]);
		document.body.append(el);
		const root = el.shadowRoot!;
		expect(root.querySelectorAll('li')).toHaveLength(1);
		expect(root.querySelector('li a.msg')!.textContent).toBe('a, change: <b>x</b>');
		expect(root.querySelector('li b')).toBeNull();
		const sw = root.querySelector('input[type=checkbox]') as HTMLInputElement;
		sw.checked = true;
		sw.dispatchEvent(new Event('change'));
		await Promise.resolve(); // the list is re-rendered in a microtask
		await Promise.resolve();
		expect(root.querySelectorAll('li')).toHaveLength(2);
	});
});
