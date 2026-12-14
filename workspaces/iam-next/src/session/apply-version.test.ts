import { describe, expect, it, vi } from 'vitest';
import { applyVersion, restoreNote } from './apply-version.ts';
import { ReadSession } from './read-session.ts';
import { createDocStoreForTest } from './test-support.ts';

const old = (repo: ReturnType<typeof createDocStoreForTest>['repo'], text: string | undefined) => {
	const deps = { repo, navigate: vi.fn() };
	const session = new ReadSession(deps, { id: 7, format: 'md', ver: 'abcdef1234' });
	session.versionText.set(text);
	return { deps, session };
};

describe('applyVersion', () => {
	it('saves the old text as the newest version with a change note', async () => {
		const update = vi.fn(async (meta: unknown, content: { content: string }) => ({ meta, content: { ...content, sha: 'b' } }));
		const { repo, store } = createDocStoreForTest({ update: update as never });
		const { deps, session } = old(repo, '# Old Seven');

		await expect(applyVersion(session, deps)).resolves.toBe('applied');

		expect(update).toHaveBeenCalledTimes(1);
		expect((update.mock.calls[0] as unknown[])[1]).toMatchObject({ content: '# Old Seven' });
		expect((update.mock.calls[0] as unknown[])[2]).toBe('restore version abcdef1');
		expect(store.getContent(7)?.content).toBe('# Old Seven');
	});

	it('puts the old note in the restore note, without nesting restores', () => {
		const at = new Date(Date.UTC(2022, 3, 21, 6, 29));
		const commit = (message: string) => ({ commit: { message, committer: { date: at.toISOString() } } }) as never;
		const when = 'of Apr 21, 2022, 6:29 AM UTC';
		expect(restoreNote('abcdef1234')).toBe('restore version abcdef1'); // commit unknown: the sha names it
		expect(restoreNote('abcdef1234', commit('T, ver: 1.0.0'))).toBe(`restore version ${when}`);
		expect(restoreNote('abcdef1234', commit('T, ver: 1.0.0, change: fix typo'))).toBe(`restore version ${when}: fix typo`);
		expect(restoreNote('abcdef1234', commit('T, ver: 1.0.0, change: restore version of Mar 1, 2022, 1:00 PM UTC: fix typo'))).toBe(`restore version ${when}: fix typo`);
		expect(restoreNote('abcdef1234', commit('T, ver: 1.0.0, change: restore version of Mar 1, 2022, 1:00 PM: fix typo'))).toBe(`restore version ${when}: fix typo`); // older notes had no zone
		expect(restoreNote('abcdef1234', commit('T, ver: 1.0.0, change: restore version 1234567'))).toBe(`restore version ${when}`);
	});

	it('does nothing when the old version is the newest text', async () => {
		const update = vi.fn();
		const { repo } = createDocStoreForTest({ update: update as never });
		const { deps, session } = old(repo, '# Seven');
		await expect(applyVersion(session, deps)).resolves.toBe('same');
		expect(update).not.toHaveBeenCalled();
	});

	it('throws when the save fails, and the doc is not changed on GitHub', async () => {
		const { repo } = createDocStoreForTest({ update: async () => { throw new Error('offline'); } });
		const { deps, session } = old(repo, '# Old Seven');
		await expect(applyVersion(session, deps)).rejects.toThrow('offline');
	});

	it('needs a loaded old version', async () => {
		const { repo } = createDocStoreForTest();
		const { deps, session } = old(repo, undefined);
		await expect(applyVersion(session, deps)).rejects.toThrow('no old version');
	});
});
