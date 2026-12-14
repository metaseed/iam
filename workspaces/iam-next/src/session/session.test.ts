// The contract of the two modes: what a widget reads about a doc is the same in a ReadSession (doc page) and an
// EditSession (editor); only the edit actions differ.
import { describe, expect, it, vi } from 'vitest';
import { ReadSession } from './read-session.ts';
import { EditSession } from './edit-session.ts';
import { createDocStoreForTest } from './test-support.ts';

describe('sessions', () => {
	it('open an old version in the doc page, the same way in both modes', async () => {
		const navigate = vi.fn();
		const { repo } = createDocStoreForTest();
		const read = new ReadSession({ repo, navigate }, { id: 7, format: 'md' });
		const edit = await EditSession.open({ repo, navigate }, { id: '7', format: 'md' });
		for (const session of [read, edit]) {
			session.openVersion('abc');
			expect(navigate).toHaveBeenLastCalledWith(expect.stringMatching(/^\/doc\?.*ver=abc/));
			await expect(session.history()).resolves.toEqual([]);
		}
	});

	it('show the same doc data in both modes', async () => {
		const { repo } = createDocStoreForTest();
		const read = new ReadSession({ repo, navigate: vi.fn() }, { id: 7, format: 'md' });
		const edit = await EditSession.open({ repo, navigate: vi.fn() }, { id: '7', format: 'md' });
		for (const session of [read, edit]) expect(session.docMeta(7)?.title).toBe('Seven');
	});

	it('only the editor has edit actions', async () => {
		const { repo } = createDocStoreForTest();
		const read = new ReadSession({ repo, navigate: vi.fn() }, { id: 7, format: 'md' });
		const edit = await EditSession.open({ repo, navigate: vi.fn() }, { id: '7', format: 'md' });
		expect(read.actions).toBeUndefined();
		expect(edit.actions?.addSubPage).toBeTypeOf('function');
	});

	it('a draft has no id, so no history', async () => {
		const { repo } = createDocStoreForTest();
		const draft = await EditSession.open({ repo, navigate: vi.fn() }, { id: 'new', format: 'md' });
		expect(draft.key.id).toBeUndefined();
		await expect(draft.history()).resolves.toEqual([]);
	});
});
